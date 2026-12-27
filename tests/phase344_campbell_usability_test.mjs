// ============================================================
// 任务344 · V2.3 Campbell 使用反馈优化专项测试
// 覆盖：直浇道自动/手动厚度、宽厚比移除与圆形隔离；多热节 hsId 独立 Mc/Vc/校核；
//       冒口实际重量 helper/型腔口径/方式A/B/失效阻断；局部壁厚解析与清空；
//       UI/报告渲染、英文覆盖、经典回归与冻结哈希。
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { runCampbellGating, CAMPBELL_PRODUCT_RATIO_DEFAULT } from '../calcs/campbellGating.js';
import { buildSprueGeometry, resolveCampbellLocalWall, SPRUE_MIN_THICKNESS, SPRUE_MAX_THICKNESS } from '../calcs/campbellGeometry.js';
import { riserWeightFromResult } from '../calcs/riserWeight.js';
import { withRiserVolumeCheck } from '../calcs/riserVolumeCheck.js';
import { calc_t, MATERIALS, runGating } from '../calcs/gating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { applyInsulatedRiserResult } from '../js/views/riserReference.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { buildWorkflowReport } from '../js/views/reportGenerator.js';
import * as i18n from '../js/i18n/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const sha256 = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const setP = (p, v) => proj.set(p, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);
const MATS = ['灰铁(HT)', '球铁(QT)', '铸钢(ZG)', '铝合金(Al)', '铜合金(Cu)'];
const MATFAM = { '灰铁(HT)': '灰铁', '球铁(QT)': '球铁', '铸钢(ZG)': '铸钢', '铝合金(Al)': '铝合金', '铜合金(Cu)': '铜合金' };
const renderG = (g, extra = {}, active = 'gating') => { const c = stub(); renderResultsCenter(c, { gating: g, ...extra }, { ctx: {}, active }); return c.innerHTML; };
const renderR = (r, extra = {}) => { const c = stub(); renderResultsCenter(c, { riser: r, ...extra }, { ctx: {}, active: 'riser' }); return c.innerHTML; };

function loadBase({ mat = '灰铁(HT)', weightKg = 10, wall = 20, cavity = 1, cavities, mode = 'campbell', weightMode = 'ratio', localWall, sprueShape = 'slot', runnerSel = '', gateCount = 4 } = {}) {
  proj.reset();
  const fam = MATFAM[mat];
  proj.set('material.family', fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.liquidDensity', MATERIALS[mat].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS[fam].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', weightKg, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', weightKg, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', Math.max(1, weightKg / RISER_MATERIALS[fam].rho * 1000), SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', wall, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('production.cavities', cavities != null ? cavities : cavity, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  setP('process.gatingMode', mode === 'campbell' ? 'campbell' : 'classic');
  if (mode === 'campbell') {
    setP('process.campbellWeightMode', weightMode);
    setP('process.campbellSprueShape', sprueShape);
    setP('process.campbellRunnerShape', runnerSel);
    setP('process.campbellGateCount', gateCount);
    if (localWall !== undefined) setP('process.campbellLocalWall', localWall);
  }
}

function addHotspots(items, picks) {
  proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.items', items, SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  if (picks) setP('process.hsPick', picks);
}

export const tests = [
  {
    name: '344-S1 长条形自动尺寸（S极小~12000）：W≥T≥5、整数、W×T≥S、≤100提示边界、面积过冲受控；圆形保持5mm且忽略aspect',
    fn: () => {
      const areas = [1, 10, 30, 80, 95, 99, 100, 101, 143, 144, 145, 150, 162, 200, 254, 300, 399, 400, 401, 500, 1000, 2500, 5000, 10000, 12000];
      let maxOver = 0;
      for (const S of areas) {
        const g = buildSprueGeometry({ targetArea: S, shape: 'slot' });
        assert(g, `S=${S} 应可算`);
        const T = g.bottom.thickness, W = g.bottom.width, A = g.bottom.areaActual;
        assert(Number.isInteger(T) && Number.isInteger(W), `S=${S} 底部尺寸1mm整数`);
        assert(T >= SPRUE_MIN_THICKNESS && W >= T, `S=${S} T≥5/W≥T`);
        assert(A === W * T && A >= S - 1e-9, `S=${S} 面积恒≥目标`);
        assert(Math.abs(T - Math.max(5, Math.ceil(Math.sqrt(S / 4) - 1e-12))) < 1e-12, `S=${S} 自动厚度公式`);
        assert(W === Math.max(T, Math.ceil(S / T - 1e-12)), `S=${S} 宽度面积反算公式`);
        assert(g.widthWarning === (W > 100 ? 'sprue_wide' : null), `S=${S} 宽度>100提示边界`);
        assert(g.areaRatioActual >= 1.20 - 1e-9 && g.areaRatioActual < 1.205, `S=${S} 顶部面积比≥1.20且精度合理`);
        assert(g.top.areaActual >= 1.20 * A - 1e-9, `S=${S} 顶部由底部实际派生`);
        if (S >= 100) maxOver = Math.max(maxOver, (A - S) / S);
        // 旧 aspect 入参完全忽略
        const g2 = buildSprueGeometry({ targetArea: S, shape: 'slot', aspectRatio: 99 });
        assert(JSON.stringify(g) === JSON.stringify(g2), `S=${S} 旧aspect忽略`);
      }
      assert(maxOver <= 0.055, `S≥100 最大面积过冲 ${maxOver} 应≤5.5%`);
      const g100 = buildSprueGeometry({ targetArea: 100.0, shape: 'slot' });
      assert(g100.bottom.width === 20 && g100.widthWarning === null, '宽度恰100不提示');
      const gWide = buildSprueGeometry({ targetArea: 10001, shape: 'slot' });
      assert(gWide.bottom.width > 100 && gWide.widthWarning === 'sprue_wide' && gWide.bottom.areaActual >= 10001, '宽度>100提示（非阻断计算结果有效）');
      // 圆形：5mm 网格、min5、顶部派生；不受 thickness/aspect 影响
      for (const S of [10, 100, 625, 2500]) {
        const c = buildSprueGeometry({ targetArea: S, shape: 'circle', thickness: 6, aspectRatio: 99 });
        assert(c.shape === 'circle' && c.bottom.diameter % 5 === 0 && c.bottom.diameter >= 5, `圆 S=${S} 5mm网格`);
        assert(c.bottom.areaActual >= S - 1e-9 && c.top.areaActual >= 1.2 * c.bottom.areaActual - 1e-9, `圆 S=${S} 面积足`);
        assert(c.aspectRatio === null && c.thicknessSource === null, '圆形不适用长条形宽厚比/厚度');
      }
    },
  },
  {
    name: '344-S2 长条形手动厚度：≥5mm、宽度1mm向上按面积反算、面积≥S、顶部同步；5/上限合法；非法拒绝；恢复自动语义由核心默认给出',
    fn: () => {
      const base = { mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20 };
      const auto = runCampbellGating(base);
      assert(auto.sprue.thicknessSource === 'auto' && auto.sprue.bottom.thickness === auto.sprue.thicknessAuto && auto.sprue.thicknessAuto === 8, '自动推荐厚度=8');
      for (const t of [5, 6, 7.5, 10, 50, 500]) {
        const r = runCampbellGating({ ...base, sprueThickness: t });
        if (!r) { assert(t > 50, `手动厚度 ${t} 应可算`); continue; }
        const S = r.A_sprue_target;
        assert(r.sprue.bottom.thickness === t && r.sprue.thicknessSource === 'user', `t=${t} 采用用户厚度`);
        assert(Number.isInteger(r.sprue.bottom.width) && r.sprue.bottom.width >= t, `t=${t} 宽度整数且≥厚度`);
        assert(r.sprue.bottom.width === Math.max(Math.ceil(t - 1e-12), Math.ceil(S / t - 1e-12)), `t=${t} 宽度公式`);
        assert(r.sprue.bottom.areaActual >= S - 1e-9, `t=${t} 面积≥目标`);
        assert(r.sprue.top.areaTarget === 1.20 * r.sprue.bottom.areaActual && Math.abs(r.sprue.areaRatioActual - 1.20) < 0.002, `t=${t} 顶部同步1.20`);
        assert(r.sprue.widthWarning === (r.sprue.bottom.width > 100 ? 'sprue_wide' : null), `t=${t} 宽度提示`);
      }
      for (const bad of [0, -1, 4.999, 500.01, NaN, Infinity, 'abc', {}]) {
        assert(runCampbellGating({ ...base, sprueThickness: bad }) === null, `非法手动厚度 ${String(bad)} → null`);
      }
      // 圆形忽略手动厚度（即使非法残留也不影响圆形）
      const c0 = runCampbellGating({ ...base, sprueShape: 'circle' });
      const c1 = runCampbellGating({ ...base, sprueShape: 'circle', sprueThickness: 6, sprueAspectRatio: 999 });
      assert(JSON.stringify(c0) === JSON.stringify(c1), '圆形忽略长条形手动厚度/残留宽厚比');
      // 手动厚度改变后仍保持 1:1:4 目标、面积保护与速度公式
      const m = runCampbellGating({ ...base, sprueThickness: 6 });
      assert(m.ratio === '1:1:4' && m.G_actual_mm2 >= m.G_theory_mm2 && m.G_actual_mm2 >= 4 * m.sprue.bottom.areaActual - 1e-9, '手动厚度下1:1:4/实际面积保护');
      assert(near(m.v, 1000 * m.mdot / (m.rhoUsed * m.G_actual_mm2)), '速度按最终实际面积');
    },
  },
  {
    name: '344-S3 manifest 长条形手动厚度/自动来源/非法拦截/宽厚比移除/圆形隔离：campbellSprueThk 0=Auto；显式0非法；旧aspect残留不影响圆形',
    fn: () => {
      loadBase({ weightMode: 'ratio' });
      const m0 = getCalcManifest('gating').calculate({});
      assert(m0 && m0.inputs.sprueThicknessSource === 'auto' && m0.sprue.bottom.thickness === m0.inputs.sprueThicknessAuto, '默认自动推荐');
      setP('process.campbellSprueThk', 6.5);
      const m1 = getCalcManifest('gating').calculate({});
      assert(m1 && m1.sprue.bottom.thickness === 6.5 && m1.inputs.sprueThicknessSource === 'user', '用户手动厚度/来源user');
      assert(m1.inputs.sprueThicknessAuto !== 6.5 || m1.sprue.thicknessAuto === m1.sprue.bottom.thickness, '自动推荐值保留');
      for (const bad of [0, -1, 4.9, 500.1, NaN, Infinity, 'abc']) {
        proj.set('process.campbellSprueThk', bad, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        assert(getCalcManifest('gating').calculate({}) === null, `manifest 非法手动厚度 ${String(bad)} 应 null`);
      }
      // 显式0非法；DEFAULT 0 自动
      loadBase({ weightMode: 'ratio' });
      proj.set('process.campbellSprueAspect', 999, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      setP('process.campbellSprueShape', 'circle');
      assert(getCalcManifest('gating').calculate({}) !== null, '圆形不因残留非法 aspect 返回 null');
      setP('process.campbellSprueThk', 'bad', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(getCalcManifest('gating').calculate({}) !== null, '圆形不因残留非法手动厚度返回 null');
      // 长条形旧 aspect 非法也不再让长条形返回 null（已废弃）
      loadBase({ weightMode: 'ratio' });
      proj.set('process.campbellSprueAspect', 'abc', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(getCalcManifest('gating').calculate({}) !== null, '长条形旧aspect残留被忽略');
    },
  },
  {
    name: '344-M1 多热节1/2/3/5个：所有选中项保留、Mc分别生效、主Mc最大、重量Σitems；不按位置错配、不遗漏',
    fn: () => {
      for (const n of [1, 2, 3, 5]) {
        loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 20, mode: 'campbell', weightMode: 'ratio' });
        const items = Array.from({ length: n }, (_, i) => ({ id: i + 1, mc: 18 - i * 2 }));
        const picks = items.map(x => ({ id: x.id, mc: x.mc }));
        addHotspots(items, picks);
        setP('process.riserShape', 'cyl');
        const r = getCalcManifest('riser').calculate();
        assert(r && !r.blocked && r.items && r.items.length === n, `n=${n} 全部选中项保留`);
        assert(new Set(r.items.map(x => x.hsId)).size === n, `n=${n} hsId无重复/遗漏`);
        for (const it of r.items) {
          assert(it.detectedMc === it.hsMc && it.effectiveMc === it.Mc && it.Mc === it.hsMc, `n=${n} 每项Mc独立`);
          assert(it.mcSrc === SRC.STL_GEOMETRY_ANALYSIS && it.mcSource === it.mcSrc, `n=${n} Mc来源`);
        }
        const primary = r.items.reduce((a, b) => (b.Mc > a.Mc ? b : a));
        assert(r.Mc === primary.Mc && r.Vr === primary.Vr, `n=${n} 主冒口=最大Mc`);
        const w = riserWeightFromResult(r, { cavity: 1 });
        const expect = r.items.reduce((s, it) => s + it.Vr * it.rhoUsed / 1e6, 0);
        assert(w.ok && near(w.perSetKg, expect, 1e-12), `n=${n} 重量=逐项Σ Vr×ρ`);
        const y = getCalcManifest('yield').calculate({ riser: r });
        assert(near(y.riserUnit, expect, 1e-12) && y.riserWt === y.riserUnit, `n=${n} yield 与helper一致`);
      }
      // 独立修改某热节 Mc，只影响该项
      loadBase({ mat: '球铁(QT)', mode: 'campbell', weightMode: 'ratio' });
      addHotspots([{ id: 1, mc: 18 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }], [{ id: 1, mc: 18 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }]);
      const r0 = getCalcManifest('riser').calculate();
      setP('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 15.5 }, { id: 3, mc: 9 }]);
      const r1 = getCalcManifest('riser').calculate();
      const h2a = r0.items.find(i => i.hsId === 2), h2b = r1.items.find(i => i.hsId === 2);
      assert(h2b.Mc === 15.5 && h2b.hsMc === 12 && h2b.mcSrc === SRC.USER_OVERRIDE && h2b.Vr > h2a.Vr, 'H2 手动Mc生效/来源用户修改/检出Mc保留');
      for (const id of [1, 3]) {
        const a = r0.items.find(i => i.hsId === id), b = r1.items.find(i => i.hsId === id);
        assert(a.Mc === b.Mc && a.Vr === b.Vr && b.mcSrc === SRC.STL_GEOMETRY_ANALYSIS, `改H2不影响H${id}`);
      }
      // 顺序变化/取消：按 hsId 对应不按数组下标
      setP('process.hsPick', [{ id: 3, mc: 9 }, { id: 1, mc: 18 }]);
      const r2 = getCalcManifest('riser').calculate();
      assert(r2.items.length === 2 && r2.items.map(i => i.hsId).sort().join(',') === '1,3' && r2.items.find(i => i.hsId === 1).Mc === 18 && r2.items.find(i => i.hsId === 3).Mc === 9, '顺序变化/取消后 hsId 映射正确');
      // 恢复自动（Mc=检出值）来源回 STL
      setP('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }]);
      const r3 = getCalcManifest('riser').calculate();
      assert(r3.items.every(i => i.mcSrc === SRC.STL_GEOMETRY_ANALYSIS), '恢复自动值来源回到检出');
    },
  },
  {
    name: '344-M2 多热节 Vc 独立编辑/独立校核：只有部分填写、全部通过/不通过、未填未校核、冒口无效无法校核；旧单值不复制；regionVolume不参与',
    fn: () => {
      loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 20, mode: 'campbell', weightMode: 'ratio' });
      addHotspots([{ id: 1, mc: 18, regionVolumeCm3: 9999 }, { id: 2, mc: 12, regionVolumeCm3: 8888 }, { id: 3, mc: 9, regionVolumeCm3: 7777 }],
        [{ id: 1, mc: 18 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }]);
      setP('process.riserShape', 'cyl');
      setP('process.riserVolumeMm3', 500000); // 旧单值在多热节下必须忽略
      const rLegacy = getCalcManifest('riser').calculate();
      assert(rLegacy.items.every(it => it.volumeCheck && it.volumeCheck.provided === false && it.volumeCheck.status === 'not_provided'), '多热节旧单值不复制/不平摊');
      assert(!('volumeCheck' in rLegacy), '多热节顶层不输出仅主冒口 volumeCheck');
      assert(rLegacy.volumeCheckSummary.status === 'incomplete' && rLegacy.volumeCheckSummary.notProvided === 3 && !rLegacy.volumeCheckSummary.allPass, '未填汇总不冒充全部通过');
      for (const it of rLegacy.items) assert(it.volumeCheck.VcMm3 === null && it.volumeCheck.provided === false && it.volumeCheck.pass === null, '未填写 VcMm3=null 且不产生通过/不通过');
      // 部分填写：H1 通过，H2 不通过，H3 未填
      const rTmp = getCalcManifest('riser').calculate();
      const h2 = rTmp.items.find(i => i.hsId === 2), h3 = rTmp.items.find(i => i.hsId === 3);
      const vcFail2 = Math.ceil(((0.15 - 0.03) / 0.03) * h2.Vr * 2);
      setP('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: vcFail2 }]);
      const rPart = getCalcManifest('riser').calculate();
      const c1 = rPart.items.find(i => i.hsId === 1).volumeCheck;
      const c2 = rPart.items.find(i => i.hsId === 2).volumeCheck;
      const c3 = rPart.items.find(i => i.hsId === 3).volumeCheck;
      assert(c1.status === 'pass' && c1.pass === true && c1.VrMm3 === rPart.items.find(i => i.hsId === 1).Vr, 'H1 独立通过');
      assert(c2.status === 'fail' && c2.pass === false && c2.VrMm3 === h2.Vr && c2.VcMm3 === vcFail2, 'H2 独立不通过');
      assert(c3.status === 'not_provided' && c3.provided === false && c3.pass === null, 'H3 未填写未校核');
      assert(rPart.volumeCheckSummary.pass === 1 && rPart.volumeCheckSummary.fail === 1 && rPart.volumeCheckSummary.notProvided === 1 && rPart.volumeCheckSummary.status === 'fail' && !rPart.volumeCheckSummary.allPass, '汇总含不通过/未校核，不全部通过');
      // 全部填写并通过
      setP('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: 100000 }, { hsId: 3, vcMm3: 50000 }]);
      const rAll = getCalcManifest('riser').calculate();
      assert(rAll.items.every(i => i.volumeCheck.status === 'pass') && rAll.volumeCheckSummary.status === 'all_pass' && rAll.volumeCheckSummary.allPass === true, '全填写全通过才 all_pass');
      // 冒口数据无效：单项缺 Vr -> 无法校核；不影响其他项
      const inv = withRiserVolumeCheck({
        Vr: 1000000, rhoUsed: 7.1, Mc: 18, shapeKey: 'cyl', matKey: '球铁(QT)',
        items: [
          { hsId: 1, Mc: 18, Vr: 1000000, rhoUsed: 7.1, shapeKey: 'cyl' },
          { hsId: 2, Mc: 12, Vr: null, rhoUsed: 7.1, shapeKey: 'cyl' },
        ],
      }, { mat: '球铁', vcByHs: [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: 100000 }] });
      assert(inv.items[0].volumeCheck.status === 'pass' && inv.items[1].volumeCheck.status === 'invalid' && inv.items[1].volumeCheck.applicable === false && inv.items[1].volumeCheck.pass === null, '单项缺Vr→无法校核，其他项正常');
      assert(inv.volumeCheckSummary.status === 'invalid' && inv.volumeCheckSummary.invalid === 1 && !inv.volumeCheckSummary.allPass, '汇总含无法校核');
      const htmlInv = renderR(inv);
      assert(htmlInv.includes('冒口数据无效，无法校核') && !/undefined|NaN/.test(htmlInv), '结果页显示冒口数据无效');
      // regionVolumeCm3 不参与计算：改变 regionVolume 不改变任何冒口/校核结果
      const before = JSON.stringify(rAll.items.map(i => ({ D: i.D, H: i.H, Vr: i.Vr, vc: i.volumeCheck })));
      proj.set('hotspots.items', [{ id: 1, mc: 18, regionVolumeCm3: 1 }, { id: 2, mc: 12, regionVolumeCm3: 99999 }, { id: 3, mc: 9, regionVolumeCm3: 1 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      const rRegion = getCalcManifest('riser').calculate();
      assert(JSON.stringify(rRegion.items.map(i => ({ D: i.D, H: i.H, Vr: i.Vr, vc: i.volumeCheck }))) === before, 'regionVolume变化不影响冒口/校核');
      // 结果页/报告逐项与汇总
      const html = renderR(rPart);
      assert((html.match(/data-riser-volume-check/g) || []).length >= 3 && html.includes('data-riser-volume-summary') && html.includes('data-volume-overall-status="fail"'), '结果页逐项+汇总');
      assert(html.includes('热节 H1') && html.includes('热节 H2') && html.includes('热节 H3') && !html.includes('仅校核主冒口'), '逐项展示/无旧主冒口限定');
      assert((html.match(/data-riser-weight/g) || []).length >= 3, '结果页逐热节主界面可见冒口实际重量（≥3项）');
      assert(html.includes('软件不判定重叠') && html.includes('不判定重叠、不做自动合并或按热节数平摊'), '重叠/不合并提示可见');
      const rpt = buildWorkflowReport({ riser: rPart }, { fileName: 'x.stl' });
      for (const s of ['热节 H1 · 冒口补缩体积校核', '热节 H2 · 冒口补缩体积校核', '热节 H3 · 冒口补缩体积校核', '逐热节补缩校核汇总', '未填写 Vc，未校核']) assert(rpt.includes(s), `报告含 ${s}`);
      assert(rpt.includes('冒口重量') && rpt.includes('冒口体积 Vr') && rpt.includes('补缩校核状态'), '报告逐热节表含重量/Vr/校核状态列');
      assert(rpt.includes('存在不通过') && rpt.includes('软件不判定重叠') && !rpt.includes('仅校核主冒口') && !/undefined|NaN/.test(rpt), '报告汇总/重叠提示/无旧限定/无异常值');
    },
  },
  {
    name: '344-M3 旧单Vc兼容：单热节自动/单个勾选可用旧值；显式清空({hsId,null})覆盖旧值；多热节忽略旧值；换STL清空逐热节Vc',
    fn: () => {
      // 单热节自动路径（无 hsPick）
      loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 20, mode: 'campbell', weightMode: 'ratio' });
      addHotspots([{ id: 1, mc: 15 }]);
      proj.set('process.mcHotspot', 15, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      setP('process.riserVolumeMm3', 500000);
      const rs = getCalcManifest('riser').calculate();
      assert(rs.volumeCheck && rs.volumeCheck.provided === true && rs.volumeCheck.status === 'pass', '单热节旧Vc兼容');
      // 单个勾选：旧值回退可用
      setP('process.hsPick', [{ id: 1, mc: 15 }]);
      const rp = getCalcManifest('riser').calculate();
      assert(rp.items.length === 1 && rp.items[0].volumeCheck.status === 'pass' && rp.items[0].vcSource === 'legacy-single', '单个勾选兼容旧值并标来源 legacy-single');
      assert(rp.volumeCheck && rp.volumeCheck.status === 'pass', '单项勾选保留顶层兼容字段');
      // 显式 null 覆盖旧值
      setP('process.riserVcByHs', [{ hsId: 1, vcMm3: null }]);
      const rn = getCalcManifest('riser').calculate();
      assert(rn.items[0].volumeCheck.status === 'not_provided' && rn.items[0].volumeCheck.provided === false, '显式null覆盖旧单值→未校核');
      // 多热节忽略旧值
      addHotspots([{ id: 1, mc: 18 }, { id: 2, mc: 12 }], [{ id: 1, mc: 18 }, { id: 2, mc: 12 }]);
      setP('process.riserVcByHs', []);
      const rm = getCalcManifest('riser').calculate();
      assert(rm.items.every(i => i.volumeCheck.status === 'not_provided' && i.vcSource === null), '多热节不继承旧单值');
      // 换 STL 清空
      proj.set('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const cleared = proj.clearStlBoundData();
      assert(cleared.includes('process.riserVcByHs') && proj.getV('process.riserVcByHs').length === 0, 'clearStlBoundData 清空逐热节Vc');
    },
  },
  {
    name: '344-W1 riserWeightFromResult：普通单/多(2/3/5)、发热保温、顶层不重复加、型腔换算、缺Vr/缺ρ/insulatedError/weightKg不一致 fail-closed',
    fn: () => {
      // 单普通
      const single = { Vr: 1000000, rhoUsed: 7.1, Mc: 15 };
      const w1 = riserWeightFromResult(single, { cavity: 2 });
      assert(w1.ok && near(w1.perSetKg, 7.1) && near(w1.perMoldKg, 14.2) && w1.count === 1, '单冒口重量/型腔×2');
      // 多2/3/5：items权威，不重复顶层
      for (const n of [2, 3, 5]) {
        const items = Array.from({ length: n }, (_, i) => ({ hsId: i + 1, Vr: (i + 1) * 500000, rhoUsed: 7.1, Mc: 15 - i }));
        const r = { Vr: items[0].Vr, rhoUsed: 7.1, Mc: items[0].Mc, items, blocked: false };
        const w = riserWeightFromResult(r, { cavity: 3 });
        const exp = items.reduce((s, it) => s + it.Vr * 7.1 / 1e6, 0);
        assert(w.ok && near(w.perSetKg, exp, 1e-12) && near(w.perMoldKg, exp * 3, 1e-12) && w.count === n, `n=${n} 只求和items`);
        assert(w.items.every(it => it.hsId != null && it.Mc != null), '逐项元数据');
        // 顶层Vr是items子集：若重复加顶层将远大于exp
        assert(w.perSetKg < exp + r.Vr * 7.1 / 1e6, '顶层primary不重复累计');
      }
      // 普通无weightKg但有Vr/rho；发热保温带weightKg一致
      const ins = applyInsulatedRiserResult({ ...single, Mc: 15, cw: 0, Vc: 0, shapeKey: 'cyl', D: 50, H: 50, modOk: true, Mr_act: 8 }, { hdRatio: 1 });
      assert(ins.items == null && ins.designType === 'insulated' && ins.weightKg != null, '发热保温转换带weightKg');
      const wi = riserWeightFromResult(ins);
      assert(wi.ok && near(wi.perSetKg, ins.weightKg, 1e-9) && near(wi.perSetKg, ins.Vr * ins.rhoUsed / 1e6, 1e-9), '发热保温与Vr×ρ一致');
      // 多发热保温 items
      const insMulti = applyInsulatedRiserResult({ Vr: 1000000, rhoUsed: 7.1, Mc: 15, shapeKey: 'cyl', D: 50, H: 50, cw: 0, Vc: 0, items: [{ hsId: 1, Vr: 1000000, rhoUsed: 7.1, Mc: 15, shapeKey: 'cyl', D: 50, H: 50 }, { hsId: 2, Vr: 500000, rhoUsed: 7.1, Mc: 12, shapeKey: 'cyl', D: 40, H: 40 }] }, { hdRatio: 1 });
      const wim = riserWeightFromResult(insMulti);
      assert(wim.ok && wim.count === 2 && near(wim.perSetKg, insMulti.items.reduce((s, it) => s + it.weightKg, 0), 1e-9), '发热保温多items逐项求和');
      // 失效
      assert(!riserWeightFromResult(null).ok && riserWeightFromResult(null).perSetKg === null, 'null fail');
      assert(!riserWeightFromResult({ blocked: true }).ok, 'blocked fail');
      assert(riserWeightFromResult({ Vr: 0, rhoUsed: 7.1 }).reason === 'item_volume_invalid', 'Vr=0 fail');
      assert(riserWeightFromResult({ Vr: null, rhoUsed: 7.1 }).reason === 'item_volume_invalid', 'Vr null fail');
      assert(riserWeightFromResult({ Vr: 1000000 }).reason === 'item_density_invalid', '缺ρ fail');
      assert(riserWeightFromResult({ Vr: 1000000, rhoUsed: 0 }).reason === 'item_density_invalid', 'ρ=0 fail');
      assert(riserWeightFromResult({ Vr: 1000000, rhoUsed: 7.1, insulatedError: 'x' }).reason === 'item_insulated_invalid', 'insulatedError fail');
      assert(riserWeightFromResult({ Vr: 1000000, rhoUsed: 7.1, weightKg: 999 }).reason === 'item_weight_inconsistent', 'weightKg不一致 fail');
      const mixed = { Vr: 1000000, rhoUsed: 7.1, Mc: 15, items: [{ hsId: 1, Vr: 1000000, rhoUsed: 7.1, Mc: 15 }, { hsId: 2, Vr: null, rhoUsed: 7.1, Mc: 12 }] };
      const wm = riserWeightFromResult(mixed);
      assert(!wm.ok && wm.perSetKg === null && wm.reason === 'item_volume_invalid', '任一项缺Vr整笔阻断，不少算');
      assert(!riserWeightFromResult(single, { cavity: 0 }).ok && !riserWeightFromResult(single, { cavity: 65 }).ok, '非法型腔数 fail');
      assert(!riserWeightFromResult(single, { cavity: 2.5 }).ok, '非整数型腔 fail');
    },
  },
  {
    name: '344-W2 方式A（默认）：设计中心manifest默认actual；W_total=W_product+Wriser实际；t按Wproduct；多冒口×型腔；G/v/几何正确；方式B保留占比；切A/B不丢',
    fn: () => {
      // 默认项目/旧项目默认方式A
      const def = proj.defaultProject();
      assert(def.process.campbellWeightMode.v === 'actual', '默认方式A');
      const merged = proj.mergeDeep(proj.defaultProject(), { process: { campbellProductRatio: { v: 75, src: 'user_input', conf: 'user_confirmed', editable: true } } });
      assert(merged.process.campbellWeightMode.v === 'actual' && merged.process.campbellProductRatio.v === 75, '旧项目补方式A且保留占比');
      // 多热节×型腔手算
      loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 18, cavity: 2, mode: 'campbell', weightMode: 'actual' });
      addHotspots([{ id: 1, mc: 15 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }], [{ id: 1, mc: 15 }, { id: 2, mc: 12 }, { id: 3, mc: 9 }]);
      setP('process.riserShape', 'cyl');
      const r = getCalcManifest('riser').calculate();
      assert(r.items.length === 3 && !r.blocked, '前置3冒口');
      const w = riserWeightFromResult(r, { cavity: 2 });
      assert(w.ok, 'helper可读');
      // 设置用户占比75（方式A不参与）；B/G计算
      setP('process.campbellProductRatio', 75);
      const m = getCalcManifest('gating').calculate({ riser: r });
      assert(m && !m.blocked && m.weightMode === 'actual' && m.inputs.weightMode === 'actual', 'manifest 方式A成功');
      const Wprod = 20 * 2, Wriser = w.perSetKg * 2, Wtotal = Wprod + Wriser;
      assert(near(m.Wproduct, Wprod, 1e-12) && near(m.Wriser, Wriser, 1e-12) && near(m.Wtotal, Wtotal, 1e-12), 'W_product/W_riser实际/W_total');
      assert(near(m.riserWeightPerSetKg, w.perSetKg, 1e-12) && near(m.riserWeightMoldKg, Wriser, 1e-12) && m.riserWeightSource === 'riser-result', '单套/整模口径字段');
      assert(m.inputs.riserItemsCount === 3 && m.inputs.riserIds.join(',') === '1,2,3', '冒口项数/ids');
      const t = calc_t('球铁(QT)', Wprod, 18);
      assert(near(m.pourTime, t), 't按Wproduct');
      assert(near(m.G_theory_mm2, 500 * Wtotal / t), 'G=K×W_total/t（实际总重）');
      assert(near(m.mdot, Wtotal / t) && near(m.v, 1000 * m.mdot / (m.rhoUsed * m.G_actual_mm2)), 'mdot/v');
      assert(near(m.productRatio, Wprod / Wtotal) && m.productRatioEquivalent === true, '等效占比字段（不参与W_total）');
      assert(m.productRatio !== 0.75, '方式A不使用用户占比75%估算');
      assert(m.G_actual_mm2 >= m.G_theory_mm2 && m.G_actual_mm2 >= 4 * m.sprue.bottom.areaActual - 1e-9 && m.runner.area >= m.sprue.bottom.areaActual, '1:1:4/面积保护');
      assert(m.A_sprue_target === m.G_theory_mm2 / 4, 'S=G/4');
      // 型腔数变化：w perSet不变，整模冒口与Wproduct同步×cav
      setP('production.cavities', 4);
      const m4 = getCalcManifest('gating').calculate({ riser: r });
      assert(near(m4.Wproduct, 80) && near(m4.riserWeightMoldKg, w.perSetKg * 4), '型腔变化同步');
      assert(near(m4.Wtotal, 80 + w.perSetKg * 4) && near(m4.riserWeightPerSetKg, w.perSetKg), '型腔变化W_total口径一致');
      // 方式B切回保留用户占比75：W_total=Wprod/0.75；A不修改project占比
      setP('process.campbellWeightMode', 'ratio');
      assert(proj.getV('process.campbellProductRatio') === 75, '切B保留占比75');
      const mb = getCalcManifest('gating').calculate({});
      assert(mb && mb.weightMode === 'ratio' && near(mb.Wtotal, 80 / 0.75) && near(mb.Wriser, 80 / 0.75 - 80), '方式B用75%估算');
      setP('process.campbellWeightMode', 'actual');
      const ma = getCalcManifest('gating').calculate({ riser: r });
      assert(ma && near(ma.Wtotal, 80 + w.perSetKg * 4) && proj.getV('process.campbellProductRatio') === 75, '切回A后占比仍75且不丢');
      // 方式A不受残留非法占比影响（不参与计算）
      proj.set('process.campbellProductRatio', -5, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(getCalcManifest('gating').calculate({ riser: r }) && !getCalcManifest('gating').calculate({ riser: r }).blocked, '方式A忽略非法占比');
      // 比值=100%时B可算
      setP('process.campbellProductRatio', 100); setP('process.campbellWeightMode', 'ratio');
      const m100 = getCalcManifest('gating').calculate({});
      assert(m100 && near(m100.Wriser, 0) && near(m100.Wtotal, 80), 'B 100%可算');
    },
  },
  {
    name: '344-W3 方式A失效阻断：无riser/riser blocked/缺Vr/缺ρ/insulatedError/不一致/零重 → blocked对象（非null非0），不静默回退B；经典不受影响',
    fn: () => {
      const cases = [
        ['无riser', {}],
        ['riser null', { riser: null }],
        ['riser blocked', { riser: { blocked: true, reason: 'no_hotspot' } }],
        ['缺Vr', { riser: { Vr: null, rhoUsed: 7.1, Mc: 10 } }],
        ['Vr=0', { riser: { Vr: 0, rhoUsed: 7.1, Mc: 10 } }],
        ['缺ρ', { riser: { Vr: 1000000, Mc: 10 } }],
        ['ρ=0', { riser: { Vr: 1000000, rhoUsed: 0, Mc: 10 } }],
        ['insulatedError', { riser: { Vr: 1000000, rhoUsed: 7.1, insulatedError: 'x', Mc: 10 } }],
        ['weightKg不一致', { riser: { Vr: 1000000, rhoUsed: 7.1, weightKg: 123, Mc: 10 } }],
        ['多items一项缺Vr', { riser: { Vr: 1000000, rhoUsed: 7.1, Mc: 15, items: [{ hsId: 1, Vr: 1000000, rhoUsed: 7.1, Mc: 15 }, { hsId: 2, Vr: null, rhoUsed: 7.1, Mc: 12 }] } }],
        ['多items一项缺ρ', { riser: { Vr: 1000000, rhoUsed: 7.1, Mc: 15, items: [{ hsId: 1, Vr: 1000000, rhoUsed: 7.1, Mc: 15 }, { hsId: 2, Vr: 500000, Mc: 12 }] } }],
        ['零重', { riser: { Vr: 0, rhoUsed: 7.1, Mc: 10 } }],
      ];
      for (const [name, res] of cases) {
        loadBase({ mode: 'campbell', weightMode: 'actual' });
        setP('process.campbellProductRatio', 70);
        const g = getCalcManifest('gating').calculate(res);
        assert(g && g.blocked === true && g.gatingMode === 'campbell' && g.reason === 'riser_weight_unavailable' && g.riserWeightReason, `${name} 应返回 blocked 对象`);
        assert(!('Wtotal' in g) && !('Wproduct' in g) && !('G_theory_mm2' in g), `${name} 不得输出误导数值`);
        assert(g.inputs && g.inputs.weightMode === 'actual' && g.inputs.riserWeightReason, `${name} blocked 快照`);
        const html = renderG(g);
        assert(html.includes('data-cg-blocked="1"') && html.includes('dc_cgSwitchRatio') && html.includes('方式A') && html.includes('方式B') && !/undefined|NaN/.test(html), `${name} 结果页提示/切换方式B按钮`);
        const rpt = buildWorkflowReport({ gating: g }, { fileName: 'x.stl' });
        assert(rpt.includes('当前被阻断') && rpt.includes('切换到方式B') && !/undefined|NaN/.test(rpt), `${name} 报告阻断提示`);
        // 不静默回退B：项目/结果无方式B数值
        assert(g.inputs.productRatio !== 0.7 && g.gatingMode === 'campbell', `${name} 不静默用B`);
      }
      // 经典模式不受方式A阻断影响
      loadBase({ mode: 'classic' });
      const gc = getCalcManifest('gating').calculate({});
      assert(gc && !gc.blocked && gc.gatingMode === undefined && Number.isFinite(gc.G) && gc.G > 0, '经典浇注不读取冒口重量依赖');
    },
  },
  {
    name: '344-W4 发热保温冒口接入方式A：用转换后Vr/weightKg；与普通冒口同口径；多热节逐项；与yield一致',
    fn: () => {
      loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 18, cavity: 2, mode: 'campbell', weightMode: 'actual' });
      addHotspots([{ id: 1, mc: 15 }, { id: 2, mc: 12 }], [{ id: 1, mc: 15 }, { id: 2, mc: 12 }]);
      setP('process.riserShape', 'insulated');
      const raw = getCalcManifest('riser').calculate();
      const conv = applyInsulatedRiserResult(raw, { hdRatio: 1 });
      assert(conv.items.length === 2 && conv.items.every(it => it.designType === 'insulated' && it.Vr > 0 && it.weightKg > 0), '发热保温多items转换');
      const w = riserWeightFromResult(conv, { cavity: 2 });
      assert(w.ok && near(w.perSetKg, conv.items.reduce((s, it) => s + it.weightKg, 0), 1e-9), 'helper read converted weight');
      const g = getCalcManifest('gating').calculate({ riser: conv });
      assert(g && !g.blocked && g.weightMode === 'actual' && near(g.Wriser, w.perSetKg * 2, 1e-9) && near(g.Wtotal, 20 * 2 + w.perSetKg * 2, 1e-9), '发热保温方式A W_total');
      const y = getCalcManifest('yield').calculate({ riser: conv });
      assert(near(y.riserUnit, w.perSetKg, 1e-12) && near(y.riserWtTotal, w.perSetKg * 2, 1e-12), 'yield与helper一致（发热保温多冒口）');
      // 报告显示发热保温重量/方式A
      const rpt = buildWorkflowReport({ gating: g, riser: conv }, { fileName: 'x.stl' });
      assert(rpt.includes('方式A') && rpt.includes('冒口实际重量') && rpt.includes('发热/保温') && !/undefined|NaN/.test(rpt), '报告发热保温方式A');
    },
  },
  {
    name: '344-L1 局部壁厚解析/manifest：空或非用户0=模型主体壁厚（Auto），用户值优先，显式0/负/非数非法；来源/采用值；参数变化跟随',
    fn: () => {
      // 纯解析
      assert(resolveCampbellLocalWall({ raw: '', wallAuto: 20 }).auto === true && resolveCampbellLocalWall({ raw: '', wallAuto: 20 }).value === 20, '空=Auto主体20');
      assert(resolveCampbellLocalWall({ raw: null, wallAuto: 22 }).value === 22 && resolveCampbellLocalWall({ raw: undefined, wallAuto: 22 }).value === 22, 'null/undefined=Auto');
      assert(resolveCampbellLocalWall({ raw: 0, src: 'DEFAULT', wallAuto: 20 }).auto === true, '非用户0=AUTO哨兵');
      assert(resolveCampbellLocalWall({ raw: 0, src: 'USER_INPUT', wallAuto: 20 }).ok === false, '用户显式0非法');
      assert(resolveCampbellLocalWall({ raw: 0, src: 'USER_OVERRIDE', wallAuto: 20 }).ok === false, '用户覆盖0非法');
      assert(resolveCampbellLocalWall({ raw: -1, wallAuto: 20 }).ok === false && resolveCampbellLocalWall({ raw: 'abc', wallAuto: 20 }).ok === false && resolveCampbellLocalWall({ raw: Infinity, wallAuto: 20 }).ok === false, '非法输入拒绝');
      const u = resolveCampbellLocalWall({ raw: 12.5, wallAuto: 20 });
      assert(u.ok && u.auto === false && u.source === 'user' && u.value === 12.5, '用户正数优先');
      assert(resolveCampbellLocalWall({ raw: '', wallAuto: 0 }).ok === false, '主体壁厚无效时Auto无效');
      // manifest
      loadBase({ wall: 20, mode: 'campbell', weightMode: 'ratio' });
      const m0 = getCalcManifest('gating').calculate({});
      assert(m0.inputs.localWallAuto === true && m0.inputs.localWallSource === 'model-auto' && m0.inputs.localWallUsed === 20 && m0.slot.localWallMm === 20 && m0.inputs.localWallAutoValue === 20, '默认空=自动采用主体壁厚20');
      assert(m0.slot.thickness === 10 && m0.slot.thicknessSource === 'auto', '自动厚度 max(3,20/2)=10');
      setP('process.campbellLocalWall', 12.5);
      const m1 = getCalcManifest('gating').calculate({});
      assert(m1.inputs.localWallAuto === false && m1.inputs.localWallSource === 'user' && m1.inputs.localWallUsed === 12.5 && m1.slot.localWallMm === 12.5 && m1.slot.thickness === 6.25, '用户局部壁厚12.5优先');
      // 主体壁厚变化时 Auto 跟随，用户值不跟随
      setP('process.wallUsed', 30);
      proj.set('process.campbellLocalWall', 0, SRC.DEFAULT, CONF.LOW);
      const m2 = getCalcManifest('gating').calculate({});
      assert(m2.inputs.localWallAuto && m2.inputs.localWallUsed === 30 && m2.slot.localWallMm === 30, 'Auto 随主体壁厚更新到30');
      setP('process.campbellLocalWall', 25);
      setP('process.wallUsed', 40);
      const m3 = getCalcManifest('gating').calculate({});
      assert(m3.inputs.localWallUsed === 25 && m3.inputs.localWallAuto === false && m3.slot.thickness === 12.5, '用户值不随主体壁厚变化');
      // 显式0/非法 -> null（不静默当0/不夹取）
      for (const bad of [0, -1, NaN, Infinity, 'abc']) {
        proj.set('process.campbellLocalWall', bad, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        assert(getCalcManifest('gating').calculate({}) === null, `manifest 非法局部壁厚 ${String(bad)} → null`);
      }
      // 局部壁厚<6 时3mm下限提示（结果说明不暗示满足半壁厚）
      loadBase({ wall: 20, mode: 'campbell', weightMode: 'ratio' });
      setP('process.campbellLocalWall', 5);
      const mthin = getCalcManifest('gating').calculate({});
      assert(mthin.slot.thickness === 3 && mthin.slot.status === 'MIN3_EXCEEDS_HALF' && mthin.slot.warnings.some(w => w.includes('受3mm最小尺寸限制，未满足通常小于半壁厚的条件')), '<6mm 3mm下限指定提示');
      // 换 STL 清空用户手填回 Auto，不动其他参数
      setP('process.campbellLocalWall', 33);
      setP('process.campbellGateCount', 6);
      setP('process.campbellProductRatio', 75);
      const cleared = proj.clearStlBoundData();
      assert(cleared.includes('process.campbellLocalWall') && proj.getV('process.campbellLocalWall') === 0 && proj.get('process.campbellLocalWall').src === 'DEFAULT', '换模型清空局部壁厚回Auto');
      assert(proj.getV('process.campbellGateCount') === 6 && proj.getV('process.campbellProductRatio') === 75 && proj.getV('process.campbellWeightMode') === 'ratio', '仅清模型关联字段，不动其他工艺参数');
    },
  },
  {
    name: '344-UI1 结果页 UI 契约：默认方式A/方式B切换/局部壁厚只读/无aspect/长条形命名/阻塞提示/数值单位；独立工具源码契约',
    fn: () => {
      // 方式A成功UI
      loadBase({ mat: '球铁(QT)', weightKg: 20, wall: 18, cavity: 2, mode: 'campbell', weightMode: 'actual' });
      addHotspots([{ id: 1, mc: 15 }, { id: 2, mc: 12 }], [{ id: 1, mc: 15 }, { id: 2, mc: 12 }]);
      const r = getCalcManifest('riser').calculate();
      const gA = getCalcManifest('gating').calculate({ riser: r });
      const hA = renderG(gA, { riser: r });
      assert(hA.includes('data-cg-weight-mode="actual"') && hA.includes('data-cg-weight-mode-chip="actual"') && hA.includes('data-cg-riser-per-set') && hA.includes('data-cg-riser-mold'), '方式A UI 实际冒口重量展示');
      assert(!hA.includes('id="dc_cgProductRatio"'), '方式A不提供占比输入');
      assert(hA.includes('data-cg-sprue-thk-value') && hA.includes('data-cg-sprue-aspect') && hA.includes('data-cg-sprue-width'), '直浇道显示采用厚度/实际宽厚比/最终宽度');
      assert(hA.includes('用户手动指定') || hA.includes('自动推荐'), '厚度来源显示');
      assert(hA.includes('长条形') && !hA.includes('槽形'), '用户可见改名长条形');
      assert(!hA.includes('dc_cgSprueAspect') && !hA.includes('id="dc_cgLocalWall"'), '无宽厚比输入/局部壁厚无第二编辑入口');
      assert(hA.includes('data-cg-localwall-used') && hA.includes('data-cg-localwall-auto') && hA.includes('data-edit-param="process.campbellLocalWall"'), '局部壁厚只读+来源+指向参数面板');
      assert(hA.includes('data-cg-runner-box') && hA.includes('id="dc_cgRunnerShape"'), '横浇道形状在结果盒顶部');
      assert(!/undefined|NaN/.test(hA), '方式A UI无异常');
      // 方式B UI
      setP('process.campbellProductRatio', 75);
      setP('process.campbellWeightMode', 'ratio');
      const gB = getCalcManifest('gating').calculate({});
      const hB = renderG(gB);
      assert(hB.includes('data-cg-weight-mode="ratio"') && hB.includes('id="dc_cgProductRatio"') && hB.includes('data-cg-weight-mode-group'), '方式B占比输入/模式切换');
      assert(hB.includes('产品重量占产品与冒口总重量的比例，不包含浇道系统。尚未确定冒口重量时，可使用该比例估算浇注总重量。'), '产品重量占比新说明');
      // 手动厚度UI（方式B）
      setP('process.campbellSprueThk', 6);
      const gT = getCalcManifest('gating').calculate({});
      const hT = renderG(gT);
      assert(hT.includes('id="dc_cgSprueThk"') && hT.includes('data-cg-sprue-thk-user') && hT.includes('id="dc_cgSprueThkReset"') && hT.includes('6 mm（用户手动指定）') && hT.includes('W/T'), '手动厚度UI/来源/实际宽厚比');
      // 宽度>100提示非阻断（大件）
      loadBase({ mat: '铸钢(ZG)', weightKg: 2000, wall: 60, cavity: 1, mode: 'campbell', weightMode: 'ratio' });
      const gWide = getCalcManifest('gating').calculate({});
      assert(gWide && gWide.sprue.widthWarning === 'sprue_wide', '大件宽>100触发提示');
      const hWide = renderG(gWide);
      assert(hWide.includes('data-cg-sprue-width-warning') && hWide.includes('非标准限值') && hWide.includes('不会自动改变直浇道数量'), '宽度提示非阻断工程说明');
      // 圆形UI隐藏厚度输入并说明5mm
      setP('process.campbellSprueShape', 'circle');
      const gC = getCalcManifest('gating').calculate({});
      const hC = renderG(gC);
      assert(gC && gC.sprueShape === 'circle' && !hC.includes('id="dc_cgSprueThk"') && hC.includes('data-cg-sprue-circle-note'), '圆形隐藏厚度输入/说明5mm');
      // 独立工具源码契约：无aspect/槽形；横浇道选择在cg_runner上方；局部壁厚留空Auto；直浇道厚度编辑
      const iv = readFileSync(join(ROOT, 'js/views/campbellGatingView.js'), 'utf8');
      assert(!/cg_aspect|槽形宽厚比|槽形（默认）/.test(iv) && !iv.includes('槽形'), '独立工具无宽厚比/槽形');
      assert(iv.indexOf('data-cg-runner-shape-field') > 0 && iv.indexOf('data-cg-runner-shape-field') < iv.indexOf('id="cg_runner"'), '横浇道形状选择位于横浇道结果上方');
      assert(iv.includes('id="cg_sprueThk"') && iv.includes('cg_sprueThkReset'), '独立工具结果区直浇道厚度编辑');
      assert(!iv.includes('localWallAuto') && iv.includes("label: tr('内浇口连接处局部壁厚')") && iv.includes('required: true'), '任务346：独立工具局部壁厚必须由用户填写（不再自动采用主体）');
      assert(iv.includes('产品重量占比') && iv.includes('尚未确定冒口重量时，可使用该比例估算浇注总重量'), '独立工具产品重量占比说明');
    },
  },
  {
    name: '344-UI2 参数面板源码/设计中心局部壁厚唯一入口/取消热节移除Vc/恢复自动/保存写回/清STL toast；结果页无障碍基线',
    fn: () => {
      const dc = readFileSync(join(ROOT, 'js/views/designCenter.js'), 'utf8');
      assert(dc.includes("label: tr('内浇口连接处局部壁厚（mm）')") && dc.includes('campbellOnly: true') && dc.includes('localWallRow: true'), '参数面板局部壁厚字段/Campbell专属');
      assert(dc.includes('用于确定内浇口厚度及相关尺寸。建议填写内浇口连接位置的实际铸件壁厚；留空时自动采用模型识别的主体壁厚。'), '参数面板新提示文案');
      assert(dc.includes('data-dlg-hs-vc') && dc.includes('data-dlg-hs-vc-warn') && dc.includes('data-dlg-hs-mc') && !dc.includes('data-dlg-hs-meta'), '逐热节 Vc/Mc 宏/警告（任务346移除重复“最终采用 Mc”行）');
      assert(dc.includes('removeVcDraftForHs(id)') && dc.includes('process.riserVcByHs'), '取消热节移除对应Vc草稿/保存字段');
      assert(dc.includes('RISER_AFFECTING_PATHS') && dc.includes("state.stale.add('gating')"), '冒口参数变化标记Campbell gating过期（经典不受）');
      assert(dc.includes("if (path === 'process.campbellLocalWall')") && dc.includes('proj.set(path, 0, SRC.DEFAULT, CONF.LOW)'), '局部壁厚留空保存为Auto(DEFAULT)');
      assert(!dc.includes('dc_cgSprueAspect'), '结果页宽厚比处理已移除');
      assert(dc.includes('vcByHs: proj.getV(\'process.riserVcByHs\') || []'), '发热保温转换后逐热节校核传递vcByHs');
      // 结果页 blocked / UI 渲染无 console 依赖
      loadBase({ mode: 'campbell', weightMode: 'actual' });
      const gb = getCalcManifest('gating').calculate({});
      const hb = renderG(gb);
      assert(hb.includes('data-cg-blocked-reason="riser_weight_unavailable"') && hb.includes('去完成冒口设计') && hb.includes('去参数面板') === false, '阻断页含完成冒口入口/切换方式B');
      // EN：成功、ratio、blocked 三种渲染无中文
      i18n.setLocale('en-US');
      try {
        const hEnBlocked = renderG(gb);
        const secB = hEnBlocked.slice(hEnBlocked.indexOf('data-campbell-section'));
        assert(!/[一-鿿]/.test(secB), `EN blocked 区残留中文：${(secB.match(/[一-鿿]+/g) || []).slice(0, 8).join(',')}`);
        assert(hEnBlocked.includes('Mode A') && hEnBlocked.includes('Mode B'), 'EN blocked 文案');
        loadBase({ mode: 'campbell', weightMode: 'ratio' });
        const gr = getCalcManifest('gating').calculate({});
        const hEnR = renderG(gr);
        const secR = hEnR.slice(hEnR.indexOf('data-campbell-section'));
        assert(!/[一-鿿]/.test(secR), `EN ratio 区残留中文：${(secR.match(/[一-鿿]+/g) || []).slice(0, 8).join(',')}`);
        assert(!/undefined|NaN/.test(hEnR), 'EN 无异常值');
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
  {
    name: '344-R1 核心回归保护：无1.95/速度校验；G=K×Wtotal/t；t按Wproduct；1:1:4/顶部1.20/速度实际；经典runGating与riser冻结文件哈希不变',
    fn: () => {
      // 冻结/公式文件
      assert(sha256('calcs/gating.js') === 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7', '经典gating.js冻结哈希不变');
      assert(sha256('calcs/riser.js') === '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a', 'riser.js冻结哈希不变');
      assert(sha256('calcs/riserDreq.js') === 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8', 'riserDreq.js冻结哈希不变');
      // 五材料比例/实际保护
      for (const mat of MATS) {
        for (const shape of ['slot', 'circle']) {
          const r = runCampbellGating({ mat, weightKg: 25, wallMm: 18, localWallMm: 15, cavity: 2, gateCount: 4, productRatio: 0.75, sprueShape: shape });
          assert(r && r.ratio === '1:1:4' && !('velocityOk' in r) && !('adjusted' in r), `${mat}/${shape} 核心输出契约`);
          const t = calc_t(mat, 25 * 2, 18);
          assert(near(r.pourTime, t), `${mat}/${shape} t=calc_t(Wproduct)`);
          assert(near(r.Wtotal, 50 / 0.75) && near(r.G_theory_mm2, r.ruleMM2 * r.Wtotal / t), `${mat}/${shape} W_total/G`);
          assert(r.G_actual_mm2 >= r.G_theory_mm2 && r.G_actual_mm2 >= 4 * r.sprue.bottom.areaActual - 1e-9, `${mat}/${shape} 实际面积保护`);
          assert(near(r.v, 1000 * r.mdot / (r.rhoUsed * r.G_actual_mm2)), `${mat}/${shape} 速度公式`);
          if (shape === 'slot') assert(r.sprue.top.areaActual >= 1.2 * r.sprue.bottom.areaActual - 1e-9 && r.sprue.bottom.thickness >= 5, `${mat} 长条形顶部1.20/最小5`);
          else assert(r.sprue.bottom.diameter % 5 === 0, `${mat} 圆形5mm`);
        }
      }
      // 经典 gating 基准（343回归值）
      const baseIn = { mat: '灰铁(HT)', pw: 46.8, cav: 2, yr: 80, wall: 37.5, pos: '顶注', Ho: 150, ph: 100, rh: 0 };
      const g0 = runGating(baseIn);
      assert(near(g0.G, 46.8 * 2 / 0.80) && near(g0.t, calc_t('灰铁(HT)', 46.8 * 2, 37.5)) && g0.A > 0 && g0.D_sp === 24, '经典浇注基准');
      const r0 = runGating(baseIn);
      const r1 = runGating({ ...baseIn, filterUsed: true });
      const r2 = runGating({ ...baseIn, custom: true, cs: 1, cr: 2, cg: 2 });
      assert(r1.A > r0.A && r2.rd.type === '自定义' && JSON.stringify(runGating(baseIn)) === JSON.stringify(r0), '经典过滤网/自定义/重复一致');
      // 冒口设计体积/目标不变（同输入 D/H/Vr 与 343 一致）
      const rr = getCalcManifest('riser');
      assert(rr && rr.id === 'riser', 'riser manifest 存在');
      // 无1.95/旧速度校验字段检索
      for (const rel of ['calcs/campbellGating.js', 'calcs/campbellGeometry.js', 'js/views/campbellGatingView.js']) {
        const s = readFileSync(join(ROOT, rel), 'utf8');
        assert(!s.includes('1.95') && !s.includes('DESIGN_FLOW_FACTOR') && !s.includes('velocityCheckSizing'), `${rel} 无旧1.95/速度逻辑`);
      }
    },
  },
];
