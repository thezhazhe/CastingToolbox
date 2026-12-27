// ============================================================
// 任务343 · Campbell 新算法一次性实施专项验证
// 覆盖：A 核心公式/产品占比/重量反算/速度单位/几何；B 速度专项（五材料）；
//       C 几何联动/复用/顶部1.20/薄壁；D 经典回归；材料预估出品率全表；两入口一致性。
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { runCampbellGating, CAMPBELL_RULE_MM2_PER_KGS, CAMPBELL_PRODUCT_RATIO_DEFAULT } from '../calcs/campbellGating.js';
import { calc_t, MATERIALS, runGating } from '../calcs/gating.js';
import { calcTrapezoidRunner } from '../js/views/gatingReference.js';
import { buildPouringResult } from '../js/model/processInspection.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const MATS = ['灰铁(HT)', '球铁(QT)', '铸钢(ZG)', '铝合金(Al)', '铜合金(Cu)'];
const MATFAM = { '灰铁': '灰铁(HT)', '球铁': '球铁(QT)', '铸钢': '铸钢(ZG)', '铝合金': '铝合金(Al)', '铜合金': '铜合金(Cu)' };
const base = (o = {}) => ({ mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20, cavity: 1, gateCount: 4, ...o });
const setP = (p, v) => proj.set(p, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8');

export const tests = [
  {
    name: '343-A1 五材料 K 值 / 产品占比默认值 / 重量反算表（70/75/80/90/100%）',
    fn: () => {
      const expK = { '灰铁(HT)': 500, '球铁(QT)': 500, '铸钢(ZG)': 500, '铝合金(Al)': 1000, '铜合金(Cu)': 500 };
      const expP = { '灰铁(HT)': 0.80, '球铁(QT)': 0.70, '铝合金(Al)': 0.70, '铜合金(Cu)': 0.67, '铸钢(ZG)': 0.63 };
      for (const mat of MATS) {
        assert(CAMPBELL_RULE_MM2_PER_KGS[mat] === expK[mat], `${mat} K`);
        const d = runCampbellGating(base({ mat, weightKg: 25, cavity: 2 }));
        assert(near(d.productRatio, expP[mat]) && d.ruleMM2 === expK[mat], `${mat} 默认占比/K`);
        for (const pct of [70, 75, 80, 90, 100]) {
          const r = runCampbellGating(base({ mat, weightKg: 25, cavity: 2, productRatio: pct / 100 }));
          const Wp = 50, Wt = Wp / (pct / 100);
          assert(near(r.Wproduct, Wp) && near(r.Wtotal, Wt) && near(r.Wriser, Wt - Wp), `${mat} ${pct}% 重量反算`);
          assert(near(r.pourTime, calc_t(mat, 50, 20)), `${mat} ${pct}% calc_t 仍按产品本体重量`);
          assert(near(r.G_theory_mm2, expK[mat] * Wt / r.pourTime), `${mat} ${pct}% G=K×W_total/t`);
          if (pct === 100) assert(near(r.Wriser, 0), '100% 无冒口');
        }
      }
    },
  },
  {
    name: '343-A2 产品占比无效输入（0/负/>100%/非有限/非数）全部拒绝；100% 允许',
    fn: () => {
      for (const mat of MATS) {
        for (const bad of [0, -0.5, 1.0001, 2, NaN, Infinity, -Infinity, 'x']) {
          assert(runCampbellGating(base({ mat, productRatio: bad })) === null, `${mat} 非法比例 ${String(bad)} 应 null`);
        }
        assert(runCampbellGating(base({ mat, productRatio: 1 })) !== null, `${mat} 100% 允许`);
      }
      // manifest 防御：百分比 0=自动；>100 / 负数 → null
      proj.reset(); proj.set('material.family', '灰铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('geometry.blankWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED); proj.set('process.wallUsed', 20, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('production.cavities', 1, SRC.USER_INPUT, CONF.USER_CONFIRMED); setP('process.gatingMode', 'campbell');
      // 任务344：默认方式A不使用也不校验产品重量占比；验证方式B（ratio）下的非法输入拒绝
      setP('process.campbellWeightMode', 'ratio');
      for (const bad of [-1, 100.1, NaN, Infinity, 'abc']) {
        proj.set('process.campbellProductRatio', bad, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        assert(getCalcManifest('gating').calculate({}) === null, `manifest 非法 % ${String(bad)} 应 null`);
      }
      proj.set('process.campbellProductRatio', 100, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r = getCalcManifest('gating').calculate({});
      assert(r && r.productRatioPct === 100 && near(r.Wriser, 0), 'manifest 100% 可算');
      // 方式A忽略残留非法占比（不因不参与计算的字段阻断）
      setP('process.campbellWeightMode', 'actual');
      proj.set('process.campbellProductRatio', 'abc', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const riserForA = { Vr: 1000000, rhoUsed: 7.0, Mc: 10 };
      const ra = getCalcManifest('gating').calculate({ riser: riserForA });
      assert(ra && !ra.blocked && near(ra.Wriser, 7), '方式A忽略残留非法产品重量占比并使用实际冒口重量');
    },
  },
  {
    name: '343-A3 1.95 已从 Campbell 主链彻底移除（源码/输出/报告/进程链检索）',
    fn: () => {
      for (const rel of ['calcs/campbellGating.js', 'calcs/campbellGeometry.js', 'js/views/campbellGatingView.js']) {
        const s = src(rel);
        assert(!s.includes('1.95'), `${rel} 不应含 1.95`);
        assert(!s.includes('DESIGN_FLOW_FACTOR'), `${rel} 不应含 DESIGN_FLOW_FACTOR`);
        assert(!s.includes('velocityCheckSizing'), `${rel} 不应含 velocityCheckSizing`);
        assert(!s.includes('CAMPBELL_GATE_SPEED'), `${rel} 不应含旧速度限值表`);
      }
      // resultsCenter 的 Campbell 区间（不误伤经典 1.95/速度文脉）
      const rc = src('js/views/resultsCenter.js');
      const sec = rc.slice(rc.indexOf('function campbellGatingSection'), rc.indexOf('function yieldSection('));
      assert(!sec.includes('1.95') && !sec.includes('设计速度') && !sec.includes('速度校验') && !sec.includes('自动放大'), 'Campbell 结果区间无 1.95/旧速度校验');
      const rg = src('js/views/reportGenerator.js');
      const rep = rg.slice(rg.indexOf('function campbellReportHtml'), rg.indexOf('/** 单模块结果'));
      assert(!rep.includes('1.95') && !rep.includes('设计速度') && !rep.includes('速度校验') && !rep.includes('自动放大'), 'Campbell 报告区间无 1.95/旧速度校验');
      const r = runCampbellGating(base({ mat: '铝合金(Al)', weightKg: 0.5, wallMm: 3, localWallMm: 3, productRatio: 0.7 }));
      assert(!/1\.95|mdotDesign|vDesign|vAvg|adjusted|velocityOk/.test(JSON.stringify(r)), '结果对象无 1.95/旧速度字段');
    },
  },
  {
    name: '343-B1 速度专项（五材料）：v=1000×mdot/(rho×G_actual)；理论/实际面积差异；无放大无校验状态；面积变速度变',
    fn: () => {
      for (const mat of MATS) {
        // 取理论面积恰好等于实际面积的场景验证极限 1000/(rho×K) 的边界：v ≤ 极限，且实际面积越大 v 越小
        const r = runCampbellGating(base({ mat, weightKg: 50, wallMm: 20, localWallMm: 20, productRatio: 0.75 }));
        const vIdeal = 1000 / (r.rhoUsed * r.ruleMM2);
        assert(near(r.v, 1000 * r.mdot / (r.rhoUsed * r.G_actual_mm2)), `${mat} 公式`);
        assert(near(r.v, 1000 * r.Wtotal / (r.pourTime * r.rhoUsed * r.G_actual_mm2)), `${mat} W_total/t 口径`);
        assert(r.v <= vIdeal + 1e-9 && r.v > 0, `${mat} 取整向上 → v≤理论极限 ${vIdeal}，实际 ${r.v}`);
        assert(!('velocityOk' in r) && !('adjusted' in r) && !('vDesign' in r), `${mat} 无速度校验/放大状态`);
        // 改厚度使实际内浇口面积变大 → 速度同步降低
        const rBig = runCampbellGating(base({ mat, weightKg: 50, wallMm: 20, localWallMm: 20, productRatio: 0.75, gateThickness: 40 }));
        assert(rBig.G_actual_mm2 > r.G_actual_mm2 && rBig.v < r.v, `${mat} 面积变大→速度同步变小`);
        // 改大口数只分单口面积，G_actual 可能变但速度始终按 G_actual 重算
        const r8 = runCampbellGating(base({ mat, weightKg: 50, wallMm: 20, localWallMm: 20, productRatio: 0.75, gateCount: 8 }));
        assert(near(r8.v, 1000 * r8.mdot / (r8.rhoUsed * r8.G_actual_mm2)), `${mat} n=8 速度按新实际面积`);
      }
      // 理论面积恰好=实际面积时：v=1000/(rho*K)。构造 G_actual 精确等于理论值难以整数取整 → 直接以输出实际面积校验公式恒等。
      const r = runCampbellGating(base());
      assert(near(r.v * r.G_actual_mm2, 1000 * r.mdot / r.rhoUsed), 'v×G_actual 恒等');
    },
  },
  {
    name: '343-B2 rho 单位/密度覆盖：rho 用当前生效液态密度；默认表值 g/cm³；覆盖非法拒绝',
    fn: () => {
      const expRho = { '灰铁(HT)': 7.0, '球铁(QT)': 6.9, '铸钢(ZG)': 7.5, '铝合金(Al)': 2.6, '铜合金(Cu)': 8.4 };
      for (const mat of MATS) {
        const r = runCampbellGating(base({ mat }));
        assert(r.rhoUsed === expRho[mat], `${mat} 默认 rho ${r.rhoUsed}`);
        const r2 = runCampbellGating(base({ mat, rho: expRho[mat] * 2 }));
        assert(near(r2.v, r.v / 2) && r2.G_actual_mm2 === r.G_actual_mm2, `${mat} rho×2 → v/2，面积不变`);
      }
      for (const bad of [0, -7, NaN, Infinity, 'abc']) assert(runCampbellGating(base({ rho: bad })) === null, `rho=${String(bad)} 拒绝`);
    },
  },
  {
    name: '343-C1 几何专项：默认槽形+扁梯形；圆形+圆形；槽改圆跟随；手动不被覆盖；恢复跟随；实际面积≥目标',
    fn: () => {
      const cases = [
        ['slot', '', 'slot', 'flat', '', true, false],
        ['circle', '', 'circle', 'circle', '', true, false],
        ['circle', 'flat', 'circle', 'flat', 'flat', false, true],
        ['slot', 'circle', 'slot', 'circle', 'circle', false, true],
        ['slot', 'flat', 'slot', 'flat', 'flat', false, false],
        ['circle', 'circle', 'circle', 'circle', 'circle', false, false],
        ['circle', '', 'circle', 'circle', '', true, false],
      ];
      for (const [sp, sel, expSp, expRunner, expSel, follow, mismatch] of cases) {
        const r = runCampbellGating(base({ weightKg: 20, wallMm: 15, localWallMm: 12, sprueShape: sp, runnerShapeSelection: sel }));
        assert(r.sprueShape === expSp && r.runnerShape === expRunner && r.runnerShapeSelection === expSel && r.runnerFollowActive === follow && r.shapeMismatch === mismatch, `${sp}/${sel} 联动`);
        assert(r.sprue.bottom.areaActual >= r.A_sprue_target - 1e-9 && r.runner.area >= r.A_runner_base_target - 1e-9, `${sp}/${sel} 实际≥目标`);
      }
    },
  },
  {
    name: '343-C2 几何专项：扁梯形逐字段等于复用函数；圆形复用现有圆形 5mm；顶部/底部=1.20；内浇口实际≥需求',
    fn: () => {
      for (const mat of MATS) {
        const r = runCampbellGating(base({ mat, weightKg: 30, wallMm: 18, localWallMm: 15, productRatio: 0.75 }));
        const t = calcTrapezoidRunner({ area: r.sprue.bottom.areaActual, kind: 'flat', count: 1 });
        assert(r.runner.shape === 'flat' && r.runner.top === t.top && r.runner.bottom === t.bottom && r.runner.height === t.height && r.runner.area === t.actualEach, `${mat} 复用 calcTrapezoidRunner`);
        assert(Math.abs(r.sprue.areaRatioActual - 1.2) < 0.002 && r.sprue.top.areaActual >= 1.2 * r.sprue.bottom.areaActual - 1e-9, `${mat} 顶部面积=底部×1.20`);
        assert(r.G_actual_mm2 >= r.G_theory_mm2 - 1e-6 && r.slot.area >= r.A_gate_single_target - 1e-9, `${mat} 内浇口实际面积不低于需求`);
        assert(r.slot.length % 5 === 0 && r.slot.length >= 5, `${mat} 内浇口 5mm 网格`);
        assert(/^1 : \d+\.\d{2} : \d+\.\d{2}$/.test(r.ratioActual) && r.ratioActual !== '1:1:4', `${mat} 实际比例实算`);
      }
      // 大件/小件/薄壁下都不低于需求
      for (const o of [
        { mat: '铝合金(Al)', weightKg: 0.2, wallMm: 2, localWallMm: 2 },
        { mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20 },
        { mat: '球铁(QT)', weightKg: 20, wallMm: 15, localWallMm: 12 },
        { mat: '铸钢(ZG)', weightKg: 500, wallMm: 60, localWallMm: 60 },
      ]) {
        const r = runCampbellGating(base(o));
        assert(r.G_actual_mm2 >= r.G_theory_mm2 - 1e-9 && r.sprue.bottom.areaActual >= r.A_sprue_target - 1e-9 && r.runner.area >= r.A_runner_base_target - 1e-9, `面积保护 ${o.mat}/${o.weightKg}`);
      }
    },
  },
  {
    name: '343-C3 内浇口：局部壁厚/自动厚度 max(3,w/2)/薄壁警告/手动≥3/长度公式保留',
    fn: () => {
      const r20 = runCampbellGating(base({ localWallMm: 20 }));
      assert(r20.slot.thickness === 10 && r20.slot.status === 'AT_HALF_LIMIT' && r20.slot.warnings.length === 0, 'w20 → t10 等于上限不告警');
      const r3 = runCampbellGating(base({ localWallMm: 3 }));
      assert(r3.slot.thickness === 3 && r3.slot.status === 'MIN3_EXCEEDS_HALF' && r3.slot.warnings.some(w => w.includes('受3mm最小尺寸限制，未满足通常小于半壁厚的条件')), 'w3 指定句');
      assert(r3.slot.warnings.some(w => w.includes('等于局部壁厚')), 'w3 薄壁等于壁厚提示');
      const r4 = runCampbellGating(base({ localWallMm: 4 }));
      assert(r4.slot.thickness === 3 && r4.slot.warnings.some(w => w.includes('不宜薄于局部壁厚')), 'w4 低于壁厚提示');
      const r25 = runCampbellGating(base({ localWallMm: 2.5 }));
      assert(r25.slot.thickness === 3 && r25.slot.warnings.some(w => w.includes('已达到/超过局部壁厚')), 'w2.5 超壁厚提示');
      const man = runCampbellGating(base({ localWallMm: 20, gateThickness: 15 }));
      assert(man.slot.thickness === 15 && man.slot.status === 'MANUAL_EXCEEDS_HALF' && man.slot.warnings.some(w => w.includes('超过局部壁厚一半')), '手动超半壁警告');
      for (const bad of [0, -1, 2.999, 200.001, NaN, Infinity]) assert(runCampbellGating(base({ localWallMm: 20, gateThickness: bad })) === null, `厚度 ${bad} 拒绝`);
      const rManual = runCampbellGating(base({ localWallMm: 20, gateThickness: 12 }));
      const expL = Math.max(5, Math.ceil(rManual.A_gate_single_target / 12 / 5) * 5);
      assert(rManual.slot.length === expL && rManual.slot.area >= rManual.A_gate_single_target - 1e-9, '手动厚度长度公式');
    },
  },
  {
    name: '343-D1 材料预估出品率完整修改表：Al 80→65（明确）；其余 +5 百分点；默认项目/运行入口同步；无 >100%',
    fn: () => {
      const exp = { '灰铁(HT)': 80, '球铁(QT)': 70, '铸钢(ZG)': 63, '铝合金(Al)': 65, '铜合金(Cu)': 67 };
      for (const [mat, v] of Object.entries(exp)) {
        assert(MATERIALS[mat].y_sug === v, `${mat} y_sug=${MATERIALS[mat].y_sug} 应 ${v}`);
        assert(v > 0 && v <= 100, `${mat} 出品率 ≤100%`);
      }
      assert(MATERIALS['铝合金(Al)'].y_sug === 65 && MATERIALS['铝合金(Al)'].y_sug !== 85, 'Al 明确 65 而非 80+5');
      // 注：y_min/y_max 为原参考区间（任务未要求改）；铝合金新默认 65% 低于旧参考区间下限 70%，如实记录在报告，不改区间。
      assert(MATERIALS['铝合金(Al)'].y_min === 70 && MATERIALS['铝合金(Al)'].y_max === 90, 'Al 参考区间保持原值（未被擅自修改）');
      assert(proj.defaultProject().material.yieldSug.v === 80, '默认项目 yieldSug 80（灰铁口径）');
      // 经典浇注默认（不传 yr）使用新 y_sug → G=pw×cav/(y_sug/100)
      for (const [fam, mk] of Object.entries(MATFAM)) {
        proj.reset(); proj.set('material.family', fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        // 模拟设计中心材料切换 applyFamilyDefaults：按材料表带入新 y_sug（用户未覆盖）
        proj.set('material.yieldSug', MATERIALS[mk].y_sug, SRC.DERIVED, CONF.HIGH);
        proj.set('geometry.blankWeightKg', 50, SRC.USER_INPUT, CONF.USER_CONFIRMED); proj.set('process.wallUsed', 20, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        proj.set('production.cavities', 1, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        const r = getCalcManifest('gating').calculate({});
        assert(near(r.G, 50 / (exp[mk] / 100), 1e-9), `${fam} 经典默认 G 用新 y_sug`);
        // 出品率留空（0）→ runGating 内部回退 MATERIALS y_sug 新值
        proj.set('material.yieldSug', 0, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        const r0 = getCalcManifest('gating').calculate({});
        assert(near(r0.G, 50 / (exp[mk] / 100), 1e-9), `${fam} 出品率留空回退新 y_sug`);
      }
      // 工艺检测中心浇注结果缺省出品率同样使用材料表新值
      const pr = buildPouringResult({ matKey: '灰铁(HT)', product: { volumeMm3: 1e6, partCount: 1, closedCount: 1, excludedCount: 0 }, wallMm: 20, ingate: { totalMm2: 300 }, yieldPct: undefined });
      assert(pr && pr.yieldIsDefault === true && pr.yieldPct === 80, `processInspection 缺省出品率 80（实际 ${pr && pr.yieldPct}）`);
    },
  },
  {
    name: '343-D2 经典浇注系统回归：过滤网/自定义比例仍生效；公式与 Campbell 参数隔离；Campbell 改动不影响经典输出',
    fn: () => {
      const baseIn = { mat: '灰铁(HT)', pw: 46.8, cav: 2, yr: 80, wall: 37.5, pos: '顶注', Ho: 150, ph: 100, rh: 0 };
      const r0 = runGating(baseIn);
      const r1 = runGating({ ...baseIn, filterUsed: true });
      const r2 = runGating({ ...baseIn, custom: true, cs: 1, cr: 2, cg: 2 });
      assert(r0 && r1 && r2 && r1.filterUsed && r2.rd.type === '自定义', '经典过滤网/自定义可用');
      assert(r1.A > r0.A, '过滤网 fv−0.1 → A 增大');
      assert(Math.abs(r0.G - 46.8 * 2 / 0.80) < 1e-9, '经典 G = 铸件质量 / 出品率（80%）');
      assert(Math.abs(r0.t - calc_t('灰铁(HT)', 46.8 * 2, 37.5)) < 1e-9, '经典 t 仍用 calc_t');
      // 经典输出仍为经典字段，不混入 Campbell 字段
      for (const k of ['productRatio', 'Wtotal', 'Wriser', 'G_theory_mm2', 'sprueShape', 'runnerShape', 'sprue', 'runner']) assert(!(k in r0), `经典结果不得出现 ${k}`);
      // Campbell 结果存在时不影响直接经典调用
      const camp = runCampbellGating(base());
      assert(camp.G_theory_mm2 > 0 && JSON.stringify(runGating(baseIn)) === JSON.stringify(r0), 'Campbell 调用前后经典输出逐字节一致');
      // 自定义比例 1:1:4 经典预设仍在
      const r3 = runGating({ ...baseIn, ratioKey: '坎贝勒推荐' });
      assert(r3 && r3.rd.r.join(',') === '1,1,4', '经典坎贝勒推荐预设保持');
    },
  },
  {
    name: '343-E1 两入口一致性：设计中心 manifest 与公共核心 runCampbellGating 逐字段一致（覆盖材料/比例/形状/局部壁厚/厚度/口数）',
    fn: () => {
      const configs = [
        { fam: '灰铁', mat: '灰铁(HT)', pct: 0, sp: 'slot', rs: '', lw: 0, thk: 0, gc: 4, cav: 1, w: 10, wall: 20, sth: 0 },
        { fam: '球铁', mat: '球铁(QT)', pct: 75, sp: 'circle', rs: '', lw: 12, thk: 0, gc: 2, cav: 2, w: 20, wall: 15, sth: 0 },
        { fam: '铸钢', mat: '铸钢(ZG)', pct: 70, sp: 'slot', rs: 'circle', lw: 30, thk: 12, gc: 4, cav: 1, w: 500, wall: 60, sth: 18 },
        { fam: '铝合金', mat: '铝合金(Al)', pct: 70, sp: 'slot', rs: '', lw: 3, thk: 3, gc: 4, cav: 1, w: 0.5, wall: 3, sth: 0 },
        { fam: '铜合金', mat: '铜合金(Cu)', pct: 80, sp: 'circle', rs: 'flat', lw: 10, thk: 0, gc: 3, cav: 4, w: 5, wall: 10, sth: 0 },
      ];
      for (const c of configs) {
        proj.reset();
        proj.set('material.family', c.fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        proj.set('geometry.blankWeightKg', c.w, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        proj.set('process.wallUsed', c.wall, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        proj.set('production.cavities', c.cav, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        setP('process.gatingMode', 'campbell');
        setP('process.campbellGateCount', c.gc);
        if (c.pct > 0) setP('process.campbellProductRatio', c.pct);
        setP('process.campbellSprueShape', c.sp);
        setP('process.campbellRunnerShape', c.rs);
        setP('process.campbellWeightMode', 'ratio');
        if (c.sth > 0) setP('process.campbellSprueThk', c.sth);
        if (c.lw > 0) setP('process.campbellLocalWall', c.lw);
        if (c.thk > 0) setP('process.campbellGateThk', c.thk);
        const m = getCalcManifest('gating').calculate({});
        const d = runCampbellGating({
          mat: c.mat, weightKg: c.w, wallMm: c.wall, cavity: c.cav, gateCount: c.gc,
          productRatio: c.pct > 0 ? c.pct / 100 : undefined,
          gateThickness: c.thk > 0 ? c.thk : undefined,
          localWallMm: c.lw > 0 ? c.lw : c.wall,
          sprueShape: c.sp, runnerShapeSelection: c.rs,
          sprueThickness: c.sp === 'slot' && c.sth > 0 ? c.sth : undefined,
        });
        assert(m && d, `${c.mat} 可算`);
        assert(m.gatingMode === 'campbell', '分派标记');
        for (const k of Object.keys(d)) assert(JSON.stringify(m[k]) === JSON.stringify(d[k]), `${c.mat} 字段 ${k} 两入口一致`);
        // 结果单位/精度：t s / G mm² / v m/s / W kg
        assert(typeof m.pourTime === 'number' && typeof m.G_theory_mm2 === 'number' && typeof m.v === 'number' && typeof m.Wtotal === 'number', '结果数值字段');
      }
    },
  },
  {
    name: '343-E2 代码边界：Campbell 核心不引用经典 RATIO_PRESETS/runGating；经典 gating.js 不引用 Campbell；视图/报告调用同一公共核心',
    fn: () => {
      const cg = src('calcs/campbellGating.js');
      const geom = src('calcs/campbellGeometry.js');
      const gating = src('calcs/gating.js');
      assert(!/RATIO_PRESETS|runGating\(/.test(cg) && !/RATIO_PRESETS|runGating\(/.test(geom), 'Campbell 不引用经典比例/主函数');
      assert(!/runCampbellGating|from ['"]\.\/campbell/.test(gating), '经典 gating.js 不引用 Campbell 核心');
      const manifest = src('calcs/calcManifest.js');
      assert((manifest.match(/runCampbellGating/g) || []).length >= 2, 'manifest Campbell 分派调用公共核心');
      const view = src('js/views/campbellGatingView.js');
      assert(view.includes("from '../../calcs/campbellGating.js'") && view.includes('runCampbellGating({'), '独立工具调用公共核心');
      const rc = src('js/views/resultsCenter.js');
      assert(!/function runCampbell|calcCampbell/i.test(rc), '设计中心结果页不复制 Campbell 公式');
      const rg = src('js/views/reportGenerator.js');
      assert(!/function runCampbell|calcCampbell/i.test(rg), '报告不复制 Campbell 公式');
      const geomView = src('js/views/gatingReference.js');
      assert(geom.includes("calcTrapezoidRunner") && geomView.includes('export function calcTrapezoidRunner'), '扁梯形复用现有函数');
    },
  },
];
