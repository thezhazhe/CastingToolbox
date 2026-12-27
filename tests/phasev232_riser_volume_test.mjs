// ============================================================
// V2.3.0（332.txt）R阶段 · 冒口体积补缩校核（独立于模数法 · 仅提示）
// 覆盖：
//   RV-01 五种冒口类型 η 映射（内部枚举→项目确定值 15/15/20/15/67%）
//   RV-02 五种材料 ε 映射（沿用项目现有参数 2/3/4.5/4.5/4.5%）
//   RV-03 五种冒口形状 × 五种材料 = 25 组合：公式/边界/结果不改变既有字段
//   RV-04 发热/保温冒口：沿用现有几何模型 + 项目经验 η=67%，不新增物理模型
//   RV-05 公式正反边界：η·Vr ≥ ε·(Vc+Vr) ⇔ Vc ≤ (η−ε)/ε·Vr
//   RV-06 η < ε / η = ε / η > ε / 参数无效：η≤ε 绝不产生“通过”
//   RV-07 输入校验：空/0/负/NaN/Infinity/非数/极大值
//   RV-08 未填 Vc：既有结果逐字段不变（无 volumeCheck 字段）
//   RV-09 填写 Vc：正确计算；不改变 D/H/modOk/volOk/effV 等
//   RV-10 Vc 超过整件毛坯体积参考 → 警告（仍计算）
//   RV-11 换 STL / 清模型：Vc 清零（clearStlBoundData）
//   RV-12 结果页 / 报告：通过、不通过、来源性质、不夸大表述
//   RV-13 多热结（任务344）：逐热节独立 Vc/独立校核；未填/无效状态；旧单值不复制；汇总不冒充全部通过
//   RV-14 发热/保温结果页 / 报告：67% 项目经验说明
//   RV-15 英文界面渲染 + 无 undefined/NaN
//   RV-16 冻结文件与契约：riser.js/gating.js 哈希不变、RISER_EFF 不改、manifest/RUN_ORDER 9 项
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { CALC_MANIFEST, RUN_ORDER, getCalcManifest, castingBlankVolumeMm3 } from '../calcs/calcManifest.js';
import { runRiser, RISER_MATERIALS, RISER_SHAPES, RISER_EFF } from '../calcs/riser.js';
import {
  RISER_VOLUME_EFF_PCT, RISER_VOLUME_VC_MAX_MM3,
  parseRiserVolumeInput, riserVolumeEtaPct, riserVolumeEpsPct,
  evaluateRiserVolumeCheck, withRiserVolumeCheck,
} from '../calcs/riserVolumeCheck.js';
import { applyInsulatedRiserResult } from '../js/views/riserReference.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { buildWorkflowReport } from '../js/views/reportGenerator.js';
import * as i18n from '../js/i18n/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sha256 = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const FAM_LIST = ['灰铁', '球铁', '铸钢', '铝合金', '铜合金'];
const SHAPES = ['cyl', 'sphere_head', 'sphere', 'square'];
const ETA_EXPECT = { cyl: 15, sphere_head: 15, sphere: 20, square: 15, insulated: 67 };
const EPS_EXPECT = { 灰铁: 2, 球铁: 3, 铸钢: 4.5, 铝合金: 4.5, 铜合金: 4.5 };

function loadBase({ fam = '球铁', shape = 'cyl', vc } = {}) {
  proj.reset();
  const rho = RISER_MATERIALS[fam].rho;
  proj.set('material.family', fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.solidDensity', rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.netWeightKg', 10, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.blankWeightKg', 100, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', parseFloat((100 / rho * 1000).toFixed(2)), SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', 20, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.mcHotspot', 15, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.items', [{ id: 1, mc: 15 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('process.riserShape', shape, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  if (vc !== undefined) proj.set('process.riserVolumeMm3', vc, SRC.USER_INPUT, CONF.USER_CONFIRMED);
}

export const tests = [
  {
    name: 'RV-01 五种冒口类型 η 映射：cyl 15% / sphere_head 15% / sphere 20% / square 15% / insulated 67%（内部枚举对齐）',
    fn: () => {
      assert(JSON.stringify(Object.keys(RISER_SHAPES)) === JSON.stringify(SHAPES), 'RISER_SHAPES 键序/集合变化');
      assert(RISER_SHAPES.cyl.name === '圆柱形' && RISER_SHAPES.sphere_head.name === '球顶圆柱' && RISER_SHAPES.sphere.name === '球形' && RISER_SHAPES.square.name === '正方柱', 'UI 名称与内部枚举映射');
      for (const k of SHAPES) {
        assert(riserVolumeEtaPct({ shapeKey: k }) === ETA_EXPECT[k], `${k} η 映射`);
        assert(RISER_VOLUME_EFF_PCT[k] === ETA_EXPECT[k], `${k} 常量`);
      }
      assert(ETAsAll(), '常量表含预期五项');
      function ETAsAll() { return SHAPES.every(k => RISER_VOLUME_EFF_PCT[k] === ETA_EXPECT[k]) && RISER_VOLUME_EFF_PCT.insulated === 67; }
      assert(riserVolumeEtaPct({ designType: 'insulated' }) === 67, 'designType=insulated → 67%');
      assert(riserVolumeEtaPct({ riserShape: 'insulated' }) === 67, 'process.riserShape=insulated → 67%');
      assert(riserVolumeEtaPct({ shapeKey: 'nope' }) === null, '未知类型不猜默认值');
      // 旧 RISER_EFF 未被改（冻结经典参数）
      assert(RISER_EFF.eff_open === 14 && RISER_EFF.eff_blind === 20 && RISER_EFF.eff_sph === 25 && RISER_EFF.eff_heat === 35, 'RISER_EFF 经典效率表不得被改动');
    },
  },
  {
    name: 'RV-02 五种材料 ε 映射：沿用项目现有体积收缩率 灰铁2/球铁3/钢4.5/铝4.5/铜4.5（%）',
    fn: () => {
      for (const fam of FAM_LIST) {
        assert(riserVolumeEpsPct(fam) === EPS_EXPECT[fam], `${fam} ε`);
        assert(riserVolumeEpsPct(fam) === RISER_MATERIALS[fam].shrink * 100, `${fam} 应读 RISER_MATERIALS.shrink`);
      }
      assert(riserVolumeEpsPct('未知') === null && riserVolumeEpsPct('') === null && riserVolumeEpsPct(null) === null, '未知材料返回 null');
      // 通过 manifest 映射：material.family → ε 与形状 → η 一致（用户选择材料即正确取得参数）
      for (const fam of FAM_LIST) {
        loadBase({ fam, shape: 'cyl', vc: 500000 });
        const r = getCalcManifest('riser').calculate();
        assert(r.volumeCheck && r.volumeCheck.epsPct === EPS_EXPECT[fam], `${fam} manifest volumeCheck.epsPct`);
      }
    },
  },
  {
    name: 'RV-03 五种形状 × 五种材料（25 组合）：公式/结果正确；既有字段逐字段不变；横浇道/模数不受影响',
    fn: () => {
      for (const shape of SHAPES) {
        for (const fam of FAM_LIST) {
          loadBase({ fam, shape });
          const r0 = getCalcManifest('riser').calculate();
          assert(r0 && !r0.blocked, `${shape}/${fam} 基线结果`);
          assert(!('volumeCheck' in r0), `${shape}/${fam} 未填 Vc 不应有 volumeCheck`);
          const before = JSON.stringify(r0);
          proj.set('process.riserVolumeMm3', 500000, SRC.USER_INPUT, CONF.USER_CONFIRMED);
          const r1 = getCalcManifest('riser').calculate();
          assert(r1 && r1.volumeCheck, `${shape}/${fam} 填 Vc 应有 volumeCheck`);
          const vc = r1.volumeCheck;
          const eta = ETA_EXPECT[shape] / 100, eps = EPS_EXPECT[fam] / 100;
          assert(vc.applicable === true && vc.reason === null, `${shape}/${fam} applicable`);
          assert(vc.etaPct === ETA_EXPECT[shape] && vc.epsPct === EPS_EXPECT[fam], `${shape}/${fam} η/ε`);
          assert(vc.VrMm3 === r0.Vr, `${shape}/${fam} Vr 应取现有冒口几何体积`);
          assert(near(vc.V_effMm3, eta * r0.Vr, 1e-9), `${shape}/${fam} V_eff`);
          assert(near(vc.V_needMm3, eps * (500000 + r0.Vr), 1e-9), `${shape}/${fam} V_need（含冒口自耗 εVr）`);
          assert(near(vc.VcMaxMm3, ((eta - eps) / eps) * r0.Vr, 1e-6), `${shape}/${fam} VcMax`);
          assert(near(vc.marginMm3, vc.V_effMm3 - vc.V_needMm3, 1e-9), `${shape}/${fam} margin`);
          assert(vc.pass === (vc.V_effMm3 >= vc.V_needMm3), `${shape}/${fam} pass 判据`);
          // 既有字段逐字段不变（除新增 volumeCheck）
          const { volumeCheck, ...rest1 } = r1;
          assert(JSON.stringify(rest1) === before, `${shape}/${fam} 既有字段被改变`);
          for (const k of ['D', 'H', 'Mr_act', 'Vr', 'effV', 'modOk', 'volOk', 'd_neck', 'needVol', 'Vc']) {
            assert(JSON.stringify(r1[k]) === JSON.stringify(r0[k]), `${shape}/${fam} 字段 ${k} 变化`);
          }
        }
      }
    },
  },
  {
    name: 'RV-04 发热/保温冒口：沿用现有 V1=0.4V0 几何模型 + 项目经验 η=67%（不新增物理模型）',
    fn: () => {
      loadBase({ fam: '球铁', shape: 'insulated' });
      const raw = getCalcManifest('riser').calculate();
      assert(raw && !raw.blocked && !('volumeCheck' in raw), 'insulated 在 manifest 阶段不按普通圆柱误附 volumeCheck');
      proj.set('process.riserVolumeMm3', 500000, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const raw2 = getCalcManifest('riser').calculate();
      const conv = applyInsulatedRiserResult(raw2, { hdRatio: 1 });
      const withVc = withRiserVolumeCheck(conv, { mat: '球铁', vcMm3: 500000, castingVolumeMm3: castingBlankVolumeMm3() });
      const vc = withVc.volumeCheck;
      assert(conv.designType === 'insulated' && conv.V0 > 0 && conv.V1 > 0 && conv.volumeOk === true, '发热保温现有模型字段');
      assert(vc && vc.applicable === true && vc.etaPct === 67 && vc.epsPct === 3, 'insulated η=67% / ε=3%');
      assert(vc.VrMm3 === conv.Vr && vc.VrMm3 === conv.Vactual, 'Vr 取现有发热/保温几何体积 Vactual');
      assert(near(vc.V_effMm3, 0.67 * conv.Vactual, 1e-9), 'V_eff = 0.67×Vr');
      assert(near(vc.V_needMm3, 0.03 * (500000 + conv.Vactual), 1e-9), 'V_need 公式');
      assert(vc.pass === true, '该算例 67% 应通过');
      // 不填 Vc：不附加，发热/保温换算结果本身不变
      loadBase({ fam: '球铁', shape: 'insulated' });
      const a = applyInsulatedRiserResult(getCalcManifest('riser').calculate(), { hdRatio: 1 });
      assert(!('volumeCheck' in a) && a.Vactual > 0 && a.Vr === a.Vactual, '未填 Vc 时发热保温结果不变');
    },
  },
  {
    name: 'RV-05 公式正反边界：Vc = Vc,max 通过；略大不通过；略小通过；等价式一致',
    fn: () => {
      const Vr = 1_000_000;
      const base = { Vr, etaPct: 15, epsPct: 3, mat: '球铁', shapeKey: 'cyl' };
      const VcMax = ((0.15 - 0.03) / 0.03) * Vr; // 4,000,000
      const at = evaluateRiserVolumeCheck({ ...base, Vc: VcMax });
      assert(at.applicable && at.pass === true, '精确边界 Vc=Vc,max 应通过（≥）');
      assert(near(at.VcMaxMm3, VcMax, 1e-6) && near(at.VcMm3, VcMax, 1e-6), 'VcMax 公式');
      assert(near(at.V_effMm3, at.V_needMm3, 1e-6), '边界处有效=需求');
      const above = evaluateRiserVolumeCheck({ ...base, Vc: VcMax + 1 });
      assert(above.applicable && above.pass === false, 'Vc=Vc,max+1 应不通过');
      const below = evaluateRiserVolumeCheck({ ...base, Vc: VcMax - 1 });
      assert(below.applicable && below.pass === true, 'Vc=Vc,max−1 应通过');
      const big = evaluateRiserVolumeCheck({ ...base, Vc: VcMax * 2 });
      assert(big.pass === false && big.marginMm3 < 0 && big.ratio < 1, '大 Vc 不通过/差值为负/比值<1');
      // 等价式逐点核对
      for (const Vc of [1, 123456.7, VcMax * 0.5, VcMax, VcMax * 1.5, 1e9]) {
        const r = evaluateRiserVolumeCheck({ ...base, Vc });
        const lhs = 0.15 * Vr, rhs = 0.03 * (Vc + Vr);
        assert(r.pass === (lhs >= rhs), `Vc=${Vc} 判据应等于 ηVr≥ε(Vc+Vr)`);
        assert(r.pass === (Vc <= VcMax + 1e-9 * Math.max(1, VcMax)), `Vc=${Vc} 应与 Vc≤Vc,max 等价`);
      }
    },
  },
  {
    name: 'RV-06 η < ε、η = ε、η > ε 与参数无效：η≤ε 绝不产生错误通过',
    fn: () => {
      for (const [eta, eps] of [[2, 3], [3, 3], [0.5, 3]]) {
        for (const Vc of [0.001, 1, 1000, 1e9]) {
          const r = evaluateRiserVolumeCheck({ Vr: 1e9, Vc, etaPct: eta, epsPct: eps });
          assert(r.applicable === false && r.pass === null && r.reason === 'eta_le_eps', `η=${eta}%≤ε=${eps}% Vc=${Vc} 不得通过`);
        }
      }
      const gt = evaluateRiserVolumeCheck({ Vr: 1e6, Vc: 1000, etaPct: 4, epsPct: 3 });
      assert(gt.applicable === true && typeof gt.pass === 'boolean', 'η>ε 正常判定');
      const badParams = [
        { etaPct: 0, epsPct: 3 }, { etaPct: -1, epsPct: 3 }, { etaPct: 3, epsPct: 0 },
        { etaPct: NaN, epsPct: 3 }, { etaPct: 3, epsPct: Infinity }, { etaPct: null, epsPct: 3 },
      ];
      for (const p of badParams) {
        const r = evaluateRiserVolumeCheck({ Vr: 1e6, Vc: 1000, etaPct: p.etaPct, epsPct: p.epsPct });
        assert(r.applicable === false && r.pass === null, `非法 η/ε ${JSON.stringify(p)} 不得通过`);
      }
      const vrBad = evaluateRiserVolumeCheck({ Vr: 0, Vc: 1000, etaPct: 15, epsPct: 3 });
      assert(vrBad.applicable === false && vrBad.pass === null && vrBad.reason === 'vr_invalid', 'Vr≤0 不计算');
    },
  },
  {
    name: 'RV-07 输入校验：空/0 → 未填；负/NaN/Infinity/字符串/极大值 → 非法且不产生 NaN 或假通过',
    fn: () => {
      for (const raw of [undefined, null, '', '   ', 0, '0']) {
        const p = parseRiserVolumeInput(raw);
        assert(p.ok === true && p.provided === false, `空/0 应视为未填: ${JSON.stringify(raw)}`);
      }
      for (const raw of [-1, -1e-9, NaN, Infinity, -Infinity, 'abc', '1e309', {}, []]) {
        const p = parseRiserVolumeInput(raw);
        assert(p.ok === false && p.provided === true && p.reason === 'vc_invalid', `非法输入应拒绝: ${String(raw)} → ${JSON.stringify(p)}`);
      }
      const tooBig = parseRiserVolumeInput(RISER_VOLUME_VC_MAX_MM3 + 1);
      assert(tooBig.ok === false && tooBig.provided === true && tooBig.reason === 'vc_too_large', '超过上限 → vc_too_large');
      assert(parseRiserVolumeInput(RISER_VOLUME_VC_MAX_MM3).ok === true, '上限本身允许（边界）');
      assert(parseRiserVolumeInput(1).ok === true && parseRiserVolumeInput('500000').value === 500000, '合法正数/数字串');
      // 非法 Vc 经 evaluate：不适用 + pass=null，无 NaN
      for (const raw of [-5, NaN, Infinity, 'abc', 1e13]) {
        const r = evaluateRiserVolumeCheck({ Vr: 1e6, Vc: raw, etaPct: 15, epsPct: 3 });
        assert(r.provided === true && r.applicable === false && r.pass === null, `非法 Vc ${String(raw)} 不得给通过/不通过`);
        assert(!Number.isNaN(r.V_effMm3) && !Number.isNaN(r.V_needMm3) && r.V_effMm3 === null, '非法输入不产生 NaN 数值');
      }
      // manifest 防御：非法 Vc 不抛错、不改尺寸、不产生 NaN
      loadBase({ shape: 'cyl' });
      const base = getCalcManifest('riser').calculate();
      for (const raw of [-5, -1e6, 1e13, NaN, Infinity, 'abc']) {
        proj.set('process.riserVolumeMm3', raw, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        let out, threw = null;
        try { out = getCalcManifest('riser').calculate(); } catch (e) { threw = e; }
        assert(!threw, `非法 Vc 不得抛错: ${String(raw)} → ${threw && threw.message}`);
        assert(out && out.volumeCheck && out.volumeCheck.applicable === false && out.volumeCheck.pass === null, `非法 Vc ${String(raw)} 应不适用`);
        assert(out.D === base.D && out.H === base.H && out.Vr === base.Vr && out.modOk === base.modOk, '非法 Vc 不得改变既有结果');
        assert(!/NaN|Infinity/.test(JSON.stringify(out)), `结果对象不得含 NaN/Infinity: ${String(raw)}`);
      }
    },
  },
  {
    name: 'RV-08 未填 Vc：结果无 volumeCheck 字段、与既有 runRiser 口径逐字段一致；置 0/空后 JSON 逐字节一致',
    fn: () => {
      loadBase({ shape: 'cyl' });
      const r0 = getCalcManifest('riser').calculate();
      assert(!('volumeCheck' in r0), '未填 Vc 不得附加 volumeCheck 字段');
      const s0 = JSON.stringify(r0);
      proj.set('process.riserVolumeMm3', 0, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(JSON.stringify(getCalcManifest('riser').calculate()) === s0, 'Vc=0 应逐字段一致');
      proj.set('process.riserVolumeMm3', '', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(JSON.stringify(getCalcManifest('riser').calculate()) === s0, 'Vc 空串应逐字段一致');
      // 与直接 runRiser 的关键字段一致（既有公式零改动）
      const direct = runRiser({ mat: '球铁', cast_wt: 10, mc_mode: 'direct', mc: 15, shape: 'cyl', hd_ratio: 1, eff: undefined, rho: undefined });
      for (const k of ['D', 'H', 'Mr_act', 'Mr_target', 'Mr_need', 'Vr', 'effV', 'eff', 'd_neck', 'M_neck', 'cw', 'Vc', 'needVol', 'modOk', 'volOk', 'yieldPct', 'bind', 'converged']) {
        assert(JSON.stringify(r0[k]) === JSON.stringify(direct[k]), `未填 Vc 时 ${k} 应与 runRiser 一致（${JSON.stringify(r0[k])} vs ${JSON.stringify(direct[k])}）`);
      }
      // 结果页 / 报告：未填 Vc 时无体积校核块
      const c = stub(); renderResultsCenter(c, { riser: r0 }, { ctx: {}, active: 'riser' });
      assert(!c.innerHTML.includes('data-riser-volume-check'), '未填 Vc 结果页不得出现体积校核块');
      const rpt = buildWorkflowReport({ riser: r0 }, { fileName: 'x.stl' });
      assert(!rpt.includes('冒口补缩体积校核') && !rpt.includes('冒口体积补缩校核'), '未填 Vc 报告不得出现体积校核块');
      assert(!/undefined|NaN/.test(c.innerHTML) && !/undefined|NaN/.test(rpt), '渲染无 undefined/NaN');
    },
  },
  {
    name: 'RV-09 填写 Vc：正确计算；通过/不通过均不改变 D/H/推荐尺寸/modOk/volOk/effV',
    fn: () => {
      loadBase({ shape: 'cyl' });
      const r0 = getCalcManifest('riser').calculate();
      proj.set('process.riserVolumeMm3', 500000, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r1 = getCalcManifest('riser').calculate();
      const vc = r1.volumeCheck;
      const eta = 0.15, eps = 0.03;
      assert(vc.pass === true && near(vc.V_effMm3, eta * r0.Vr, 1e-9) && near(vc.V_needMm3, eps * (500000 + r0.Vr), 1e-9), '通过算例数值');
      assert(near(vc.VcMaxMm3, ((eta - eps) / eps) * r0.Vr, 1e-6), 'Vc,max');
      const { volumeCheck, ...rest } = r1;
      const { volumeCheck: _x, ...rest0 } = r0;
      assert(JSON.stringify(rest) === JSON.stringify(rest0), '填写 Vc 不得改动既有字段（通过）');
      // 不通过：只警告，不改尺寸
      proj.set('process.riserVolumeMm3', Math.ceil(vc.VcMaxMm3 * 2), SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r2 = getCalcManifest('riser').calculate();
      assert(r2.volumeCheck.pass === false && r2.volumeCheck.marginMm3 < 0, '大 Vc 不通过');
      for (const k of ['D', 'H', 'Mr_act', 'Mr_target', 'Vr', 'effV', 'd_neck', 'modOk', 'volOk', 'bind', 'converged']) {
        assert(JSON.stringify(r2[k]) === JSON.stringify(r0[k]), `不通过不得改变 ${k}`);
      }
      // 纯函数不改原对象
      const orig = { Vr: 1e6, matKey: '球铁', shapeKey: 'cyl' };
      const out = withRiserVolumeCheck(orig, { mat: '球铁', vcMm3: 1 });
      assert(!('volumeCheck' in orig) && out !== orig && out.volumeCheck, 'withRiserVolumeCheck 不应修改原对象');
    },
  },
  {
    name: 'RV-10 Vc 超过整件铸件毛坯体积参考值 → 明确警告（仍计算，不静默）',
    fn: () => {
      loadBase({ fam: '灰铁', shape: 'cyl' });
      const blank = castingBlankVolumeMm3();
      assert(blank > 0, '整件毛坯体积参考可得');
      const bigVc = Math.ceil(blank * 2);
      proj.set('process.riserVolumeMm3', bigVc, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r = getCalcManifest('riser').calculate();
      assert(r.volumeCheck.warnings.includes('exceeds_casting_volume'), '应标记 exceeds_casting_volume');
      assert(r.volumeCheck.applicable === true && typeof r.volumeCheck.pass === 'boolean', '仍给出计算值但不静默');
      const c = stub(); renderResultsCenter(c, { riser: r }, { ctx: {}, active: 'riser' });
      assert(c.innerHTML.includes('data-volume-warning="exceeds"') && c.innerHTML.includes('超过整件铸件毛坯体积参考值'), '结果页显示超过整件警告');
      const rpt = buildWorkflowReport({ riser: r }, { fileName: 'x.stl' });
      assert(rpt.includes('超过整件铸件毛坯体积参考值'), '报告显示超过整件警告');
      // 正常 Vc 不产生该警告
      proj.set('process.riserVolumeMm3', 500000, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(!getCalcManifest('riser').calculate().volumeCheck.warnings.includes('exceeds_casting_volume'), '正常 Vc 不应误报');
    },
  },
  {
    name: 'RV-11 换 STL / 更换模型：clearStlBoundData 清空 Vc（0），并可从清理清单确认',
    fn: () => {
      loadBase({ shape: 'cyl', vc: 123456 });
      assert(proj.getV('process.riserVolumeMm3') === 123456, '前置：Vc 已写入');
      proj.set('geometry.volumeCm3', 14080, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const cleared = proj.clearStlBoundData();
      assert(cleared.includes('process.riserVolumeMm3'), `清理清单应含 Vc（实际 ${cleared.join(',')}）`);
      assert(proj.getV('process.riserVolumeMm3') === 0, 'Vc 应清零');
      proj.set('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const clearedB = proj.clearStlBoundData();
      assert(clearedB.includes('process.riserVcByHs') && proj.getV('process.riserVcByHs').length === 0, '换 STL 清空逐热节 Vc（按 hsId 绑定旧模型）');
      proj.reset();
      proj.set('geometry.volumeCm3', 100, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const cleared2 = proj.clearStlBoundData();
      assert(!cleared2.includes('process.riserVolumeMm3'), 'Vc 已为 0 时不重复列入清理清单');
      // 默认值
      assert(proj.defaultProject().process.riserVolumeMm3.v === 0, '默认 Vc=0（不填不启用）');
      // 旧项目 mergeDeep 补默认
      const old = { process: { riserShape: { v: 'sphere', src: 'user_input', conf: 'user_confirmed', editable: true } } };
      const merged = proj.mergeDeep(proj.defaultProject(), old);
      assert(merged.process.riserVolumeMm3 && merged.process.riserVolumeMm3.v === 0 && merged.process.riserShape.v === 'sphere', '旧项目补 Vc 默认且保留旧值');
    },
  },
  {
    name: 'RV-12 结果页 / 报告（中文）：通过/不通过状态、公式、来源性质与“不代表致密/不改尺寸”声明一致',
    fn: () => {
      loadBase({ shape: 'cyl', vc: 500000 });
      const r = getCalcManifest('riser').calculate();
      const c = stub(); renderResultsCenter(c, { riser: r }, { ctx: {}, active: 'riser' });
      const html = c.innerHTML;
      assert(html.includes('data-riser-volume-check') && html.includes('data-volume-status="pass"') && html.includes('data-volume-pass="1"'), '结果页通过状态标记');
      assert(html.includes('通过（仅容量校核）') && html.includes('冒口体积补缩校核'), '结果页标题/状态（任务347精简标题，状态在折叠外层）');
      assert(/<details[^>]*class="[^"]*dc-volume-fold[^"]*"[^>]*data-riser-volume-check[^>]*>/.test(html) && !/<details[^>]*data-riser-volume-check[^>]*\bopen\b/.test(html), '任务347：校核详细内容默认折叠');
      assert(html.includes('项目经验参数') && html.includes('不是普遍适用行业标准或原著统一规定'), '来源性质声明');
      assert(html.includes('未计型壁移动/湿型胀大（V_e = 0）'), 'V_e=0 披露');
      assert(html.includes('不代表铸件已致密、无缩松或已完成凝固验证'), '通过不夸大声明');
      assert(html.includes('不改变冒口尺寸/模数结论'), '独立性声明');
      assert(html.includes('η（自动 · 冒口类型 圆柱形）') && html.includes('15%') && html.includes('3%'), 'η/ε 自动取值显示');
      assert(html.includes('Vc（用户输入 · 该冒口负责补缩区铸件毛坯体积）'), 'Vc 口径说明');
      assert(html.includes('Vr（自动 · 现有冒口几何体积）'), 'Vr 自动说明');
      assert(!/undefined|NaN/.test(html), '结果页无 undefined/NaN');
      // 报告
      const rpt = buildWorkflowReport({ riser: r }, { fileName: 'x.stl' });
      assert(rpt.includes('冒口补缩体积校核（用户输入 Vc · 仅提示）') && rpt.includes('通过（仅容量校核）'), '报告标题/状态');
      assert(rpt.includes('项目经验参数') && rpt.includes('不是普遍适用行业标准或原著统一规定'), '报告来源性质');
      assert(rpt.includes('不代表铸件已致密、无缩松或已完成凝固验证') && rpt.includes('不改变冒口直径、高度、推荐尺寸及模数法结论'), '报告不夸大/不改尺寸声明');
      assert(rpt.includes('未计型壁移动/湿型胀大（V_e = 0）'), '报告 V_e');
      assert(!rpt.includes('旧体积模型参考') && !rpt.includes('旧体积参考不足'), '报告不得混入旧体积参考提示');
      assert(!/undefined|NaN/.test(rpt), '报告无 undefined/NaN');
      // 不通过
      const VcMax = r.volumeCheck.VcMaxMm3;
      proj.set('process.riserVolumeMm3', Math.ceil(VcMax * 2), SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const rFail = getCalcManifest('riser').calculate();
      const c2 = stub(); renderResultsCenter(c2, { riser: rFail }, { ctx: {}, active: 'riser' });
      const h2 = c2.innerHTML;
      assert(h2.includes('data-volume-status="fail"') && h2.includes('data-volume-pass="0"'), '不通过状态标记');
      assert(h2.includes('不通过（仅提示）') && h2.includes('不通过仅作警告提示，不改变冒口直径、高度、推荐尺寸及模数法结论。'), '不通过仅警告声明');
      assert(h2.includes(rFail.D + ' mm') && h2.includes(rFail.H + ' mm'), '尺寸仍按原模数法显示');
      const rpt2 = buildWorkflowReport({ riser: rFail }, { fileName: 'x.stl' });
      assert(rpt2.includes('不通过（仅提示）') && rpt2.includes('不改变冒口直径、高度、推荐尺寸及模数法结论'), '报告不通过声明');
      assert(!/undefined|NaN/.test(h2) && !/undefined|NaN/.test(rpt2), '不通过渲染无 undefined/NaN');
    },
  },
  {
    name: 'RV-13 多热结（任务344）：逐热节独立 Vc/校核；旧单值不复制不平摊；未填/无效/失败逐项显示；汇总仅全通过才全部通过',
    fn: () => {
      loadBase({ shape: 'cyl', vc: 500000 });
      proj.set('hotspots.items', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      proj.set('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      // 1) 旧单值 Vc 在多热节时不得自动复制/平摊给各热节
      const rLegacy = getCalcManifest('riser').calculate();
      assert(rLegacy.items && rLegacy.items.length === 2 && rLegacy.multi === true, '多热结结果保留全部项');
      assert(!('volumeCheck' in rLegacy), '多热结顶层不再输出仅主冒口 volumeCheck');
      assert(rLegacy.items.every(it => it.volumeCheck && it.volumeCheck.provided === false && it.volumeCheck.status === 'not_provided'), '旧单值不复制：各项未填写/未校核');
      assert(rLegacy.volumeCheckSummary && rLegacy.volumeCheckSummary.total === 2 && rLegacy.volumeCheckSummary.notProvided === 2 && rLegacy.volumeCheckSummary.allPass === false && rLegacy.volumeCheckSummary.status === 'incomplete', '汇总：未填不得显示全部通过');
      assert(rLegacy.items.every(it => it.volumeCheck.multiPrimary === false && it.volumeCheck.hsId === it.hsId), '逐项 hsId 绑定且无主冒口限定');
      // 2) 每热节独立填写：H1 通过、H2 未填 -> 部分未校核
      proj.set('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: null }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const rPartial = getCalcManifest('riser').calculate();
      const it1 = rPartial.items.find(i => i.hsId === 1), it2 = rPartial.items.find(i => i.hsId === 2);
      assert(it1.volumeCheck.status === 'pass' && it1.volumeCheck.pass === true && it1.volumeCheck.VrMm3 === it1.Vr && it1.volumeCheck.VcMm3 === 500000, 'H1 用自身 Vr 与 Vc=500000 校核通过');
      assert(it2.volumeCheck.status === 'not_provided' && it2.volumeCheck.provided === false && it2.volumeCheck.pass === null && it2.vcSource === null, 'H2 显式空值未校核（不沿用旧单值）');
      assert(rPartial.volumeCheckSummary.pass === 1 && rPartial.volumeCheckSummary.notProvided === 1 && rPartial.volumeCheckSummary.status === 'incomplete' && rPartial.volumeCheckSummary.allPass === false, '只填一项不得全部通过');
      // 3) 全部填写且一通过一不通过：按每个冒口各自 Vr 判据（不按 Vc/N，不用 regionVolume）
      const vr2 = it2.Vr;
      const failVc2 = Math.ceil(((0.15 - 0.03) / 0.03) * vr2 * 2);
      proj.set('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: failVc2 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const rMix = getCalcManifest('riser').calculate();
      const m1 = rMix.items.find(i => i.hsId === 1), m2 = rMix.items.find(i => i.hsId === 2);
      assert(m1.volumeCheck.status === 'pass' && m2.volumeCheck.status === 'fail', '逐项独立：H1通过/H2不通过');
      assert(m2.volumeCheck.pass === false && m2.volumeCheck.VrMm3 === vr2 && m2.volumeCheck.VcMm3 === failVc2, 'H2 使用自身 Vr 与 Vc');
      assert(rMix.volumeCheckSummary.status === 'fail' && rMix.volumeCheckSummary.pass === 1 && rMix.volumeCheckSummary.fail === 1 && rMix.volumeCheckSummary.allPass === false, '汇总存在不通过，不显示全部通过');
      // 4) 全部通过才 all_pass
      proj.set('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: 100000 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const rAll = getCalcManifest('riser').calculate();
      assert(rAll.items.every(it => it.volumeCheck.status === 'pass') && rAll.volumeCheckSummary.status === 'all_pass' && rAll.volumeCheckSummary.allPass === true, '全部填写且通过才 all_pass');
      // 5) 结果页：逐项展示（页签内各一块）+ 汇总；不再只显示主冒口/旧说明
      const c = stub(); renderResultsCenter(c, { riser: rMix }, { ctx: {}, active: 'riser' });
      const html = c.innerHTML;
      assert(html.includes('data-riser-volume-summary') && html.includes('data-volume-overall-status="fail"'), '结果页有逐热节汇总且整体状态为不通过');
      assert((html.match(/data-riser-volume-check/g) || []).length >= 2, '结果页逐热节校核块（≥2项）');
      assert(html.includes('热节 H1') && html.includes('热节 H2'), '逐项标注热节');
      assert(!html.includes('多热结时仅校核主冒口') && !html.includes('仅校核主冒口'), '移除旧“仅校核主冒口”说明');
      // 未填状态单独可见
      const cU = stub(); renderResultsCenter(cU, { riser: rLegacy }, { ctx: {}, active: 'riser' });
      assert(cU.innerHTML.includes('未填写 Vc，未校核') && cU.innerHTML.includes('data-volume-status="not_provided"'), '未填写 Vc 明确显示未校核，不冒充通过');
      // 6) 报告逐项列出 + 汇总；无旧主冒口说明
      const rpt = buildWorkflowReport({ riser: rMix }, { fileName: 'x.stl' });
      assert(rpt.includes('热节 H1 · 冒口补缩体积校核') && rpt.includes('热节 H2 · 冒口补缩体积校核'), '报告逐热节列出校核');
      assert(rpt.includes('逐热节补缩校核汇总') && rpt.includes('存在不通过'), '报告汇总不隐藏不通过');
      assert(!rpt.includes('仅校核主冒口'), '报告移除旧“仅校核主冒口”');
      const rptLegacy = buildWorkflowReport({ riser: rLegacy }, { fileName: 'x.stl' });
      assert(rptLegacy.includes('未填写 Vc，未校核') && rptLegacy.includes('尚未全部校核'), '报告列出未填写项并汇总为尚未全部校核');
      assert(!/undefined|NaN/.test(html) && !/undefined|NaN/.test(rpt) && !/undefined|NaN/.test(rptLegacy), '无 undefined/NaN');
      // 7) 不修改任何冒口尺寸/既有字段
      assert(rMix.items.every((it, i) => it.D === rAll.items[i].D && it.H === rAll.items[i].H && it.Vr === rAll.items[i].Vr), 'Vc/校核不改变冒口尺寸/体积');
    },
  },
  {
    name: 'RV-14 发热/保温结果页 / 报告：显示 η=67% 为项目经验效率、实际可能有差异、不新增物理模型',
    fn: () => {
      loadBase({ fam: '球铁', shape: 'insulated', vc: 500000 });
      const raw = getCalcManifest('riser').calculate();
      const conv = applyInsulatedRiserResult(raw, { hdRatio: 1 });
      const r = withRiserVolumeCheck(conv, { mat: '球铁', vcMm3: 500000, castingVolumeMm3: castingBlankVolumeMm3() });
      assert(r.volumeCheck.etaPct === 67, 'η=67%');
      const c = stub(); renderResultsCenter(c, { riser: r }, { ctx: {}, active: 'riser' });
      const html = c.innerHTML;
      assert(html.includes('data-volume-insulated-note') && html.includes('发热/保温冒口采用项目经验效率 η = 67%'), '结果页 67% 说明');
      assert(html.includes('实际产品与工艺可能存在差异') && html.includes('不新增物理模型'), '结果页差异/不新增模型');
      assert(html.includes('67%'), 'η 值显示');
      const rpt = buildWorkflowReport({ riser: r }, { fileName: 'x.stl' });
      assert(rpt.includes('发热/保温冒口采用项目经验效率 η = 67%') && rpt.includes('实际产品与工艺可能存在差异') && rpt.includes('不新增物理模型'), '报告 67% 说明');
      assert(!/undefined|NaN/.test(html) && !/undefined|NaN/.test(rpt), '无 undefined/NaN');
    },
  },
  {
    name: 'RV-15 英文界面：体积校核标签/状态/说明为英文，无 undefined/NaN',
    fn: () => {
      try {
        loadBase({ shape: 'cyl', vc: 500000 });
        const r = getCalcManifest('riser').calculate();
        i18n.setLocale('en-US');
        const c = stub(); renderResultsCenter(c, { riser: r }, { ctx: {}, active: 'riser' });
        const html = c.innerHTML;
        assert(html.includes('Riser volume feeding check'), 'EN 标题（任务347精简标题）');
        assert(html.includes('Pass (capacity check only)'), 'EN 状态');
        assert(html.includes('project empirical parameter'), 'EN 来源性质');
        assert(html.includes('Formula: η·Vr ≥ ε·(Vc+Vr)'), 'EN 公式说明');
        assert(html.includes('does not mean the casting is sound'), 'EN 不夸大');
        assert(html.includes('Vr (automatic · existing riser geometric volume)'), 'EN Vr');
        assert(!/undefined|NaN/.test(html), 'EN 无 undefined/NaN');
        const i18nZh = i18n.t('冒口体积补缩校核（用户输入 Vc · 仅提示）');
        assert(typeof i18nZh === 'string' && i18nZh.length > 0, 'EN 词条可取出');
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
  {
    name: 'RV-16 冻结文件与契约：riser.js/gating.js 哈希不变；manifest 9 项 / RUN_ORDER 9 项不变',
    fn: () => {
      assert(sha256('calcs/riser.js') === '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a', 'calcs/riser.js 哈希未变');
      assert(sha256('calcs/gating.js') === 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7', 'calcs/gating.js 哈希（任务343：仅 y_sug 默认值修改）');
      assert(sha256('calcs/riserDreq.js') === 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8', 'calcs/riserDreq.js 哈希未变');
      assert(CALC_MANIFEST.length === 9 && RUN_ORDER.length === 9, 'manifest/RUN_ORDER 9 项不变');
      const riserM = getCalcManifest('riser');
      assert(riserM.optionalInputs.some(p => p.param === 'process.riserVolumeMm3' && p.input === 'riserVolumeMm3'), 'riser optionalInputs 登记 Vc');
      assert(proj.defaultProject().process.riserVolumeMm3.v === 0, '默认 Vc=0');
    },
  },
];
