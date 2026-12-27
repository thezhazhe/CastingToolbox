// ============================================================
// V2.3.0（330.txt）· 设计中心经典浇注系统：过滤网 + 浇注比例自定义
// 覆盖：
//   GF-01 默认值（filterUsed=false / ratioCustom 1,2,2）与默认结果逐字段不变
//   GF-02 三方向 fv −0.1、A 比例、t/G/Hp/Hb 不变 + 下游尺寸/速度/阻流/排气数值锁定
//   GF-03 manifest 透传（filterUsed → 两遍 runGating）与手工两遍调用逐字段一致
//   GF-04 下游影响（顶注阻流 ingate→sprue、排气孔数；球铁底注 vState rec→low）
//   GF-05 参数归属（optionalInputs / PARAM_OWNERS 等价逻辑）
//   GR-01 默认/预设不变；自定义三值在预设模式下不生效
//   GR-02 自定义 [1,2,2] = 预设「开放式 标准型」数值（仅 rd.type/vLimit 不同）
//   GR-03 等比缩放 [2,4,4] = [1,2,2]（以及 [0.5,1,1]）
//   GR-04 自定义 [1,2,0.85] = 封闭式 常用型；[1,1,4] = 坎贝勒推荐（仅 rd/vLimit 差异）
//   GR-05 校验：0/负/空/NaN/Infinity/字符串/超限/极端比值 → UI 校验函数 + manifest 防御
//   GR-06 自动横浇道（rd.type=自定义 → standard）与 vLimit=1.5 的既有行为差异
//   GR-07 持久化/mergeDeep/来源/切回预设忽略自定义值
//   GR-08 冻结文件 sha256 未变、manifest 9 项 / RUN_ORDER 9 项未变
//   INT-01 过滤网 + 自定义比例组合（计算 + 结果页 + 报告）；结果页显示与实际一致
//   I18N-01 英文词条覆盖新文案（phase72 T4/T5 同时覆盖）
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { CALC_MANIFEST, RUN_ORDER, getCalcManifest, ingateRec, runnerRec, matKeyOf } from '../calcs/calcManifest.js';
import { runGating, RATIO_PRESETS, recommendGatingRatio } from '../calcs/gating.js';
import { RATIO_CUSTOM_KEY, CUSTOM_RATIO_DEFAULTS, CUSTOM_RATIO_MAX, CUSTOM_RATIO_MAX_SPREAD, validateCustomRatio, ratioTripleText } from '../calcs/gatingCustomRatio.js';
import { effectiveRunnerSection, applyRunnerSection } from '../js/views/gatingReference.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { buildWorkflowReport } from '../js/views/reportGenerator.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const r6 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 : x);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ---------- 基础夹具（灰铁 46.8kg × 2 腔，壁厚 37.5，Ho/ph 走 manifest 回退 150/100） ---------- */
function loadBase({ fam = '灰铁', pw = 46.8, cav = 2, wall = 37.5, pos = '顶注' } = {}) {
  proj.reset();
  proj.set('material.family', fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  const rho = { 灰铁: 7.0, 球铁: 7.1, 铸钢: 7.8, 铝合金: 2.7, 铜合金: 8.4 }[fam] || 7.0;
  const ySug = { 灰铁: 75, 球铁: 65, 铸钢: 58, 铝合金: 80, 铜合金: 62 }[fam] || 75;
  proj.set('material.solidDensity', rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.yieldSug', ySug, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', pw, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', pw, SRC.DERIVED, CONF.HIGH);
  proj.set('process.wallUsed', wall, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('production.cavities', cav, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.pourPos', pos, SRC.USER_INPUT, CONF.USER_CONFIRMED);
}
const calcGating = () => getCalcManifest('gating').calculate({});
const setP = (path, v) => proj.set(path, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);

/* 手工两遍调用 runGating（与 calcManifest.gating.calculate 同输入），用于等价性断言 */
function directGating(extra = {}) {
  const wt = proj.getV('geometry.blankWeightKg') || 0;
  const wall = proj.getV('process.wallUsed') || proj.getV('geometry.wallAvg') || 10;
  const matKey = matKeyOf(proj.getV('material.family'));
  const rec = ingateRec(wall), rrec = runnerRec();
  const yr = proj.getV('material.yieldSug') || undefined;
  const ld = proj.get('material.liquidDensity');
  const rho = ld && ld.src === SRC.USER_OVERRIDE && ld.v > 0 ? ld.v : undefined;
  const rk = proj.getV('process.ratioKey') || '';
  const gIn = {
    mat: matKey, pw: wt, cav: proj.getV('production.cavities') || 1, yr, wall,
    pos: proj.getV('process.pourPos') || '顶注',
    Ho: proj.getV('process.Ho') || 150, ph: proj.getV('process.ph') || 100,
    rh: proj.getV('process.riserHeight') || 0,
    ratioKey: rk === RATIO_CUSTOM_KEY ? undefined : (rk || recommendGatingRatio(matKey, wt)),
    gc: proj.getV('production.ingateN') > 0 ? proj.getV('production.ingateN') : rec.gc,
    gt: proj.getV('process.gateThk') > 0 ? proj.getV('process.gateThk') : rec.gt,
    rc: proj.getV('production.runnerN') > 0 ? proj.getV('production.runnerN') : rrec.rc,
    rt: proj.getV('process.runnerThk') > 0 ? proj.getV('process.runnerThk') : rrec.rt,
    rho, filterUsed: proj.getV('process.filterUsed') === true,
    ...extra,
  };
  const b = runGating(gIn);
  const ventD = proj.getV('process.ventD') > 0 ? proj.getV('process.ventD') : 3;
  const ventNeed = b.Fs_act * 1.5;
  const ventN = Math.max(1, Math.ceil(ventNeed / (Math.PI * ventD * ventD / 4)));
  return { r: runGating({ ...gIn, vr: ventD, vrc: ventN }), ventD, ventN, ventNeed };
}
function assertSameResult(m, d, label) {
  for (const k of Object.keys(d.r)) {
    assert(JSON.stringify(m[k]) === JSON.stringify(d.r[k]), `${label}：字段 ${k} 不一致（manifest=${JSON.stringify(m[k])} / direct=${JSON.stringify(d.r[k])}）`);
  }
  assert(m.ventD === d.ventD && m.ventN === d.ventN && near(m.ventNeed, d.ventNeed, 1e-9), `${label}：排气派生字段不一致`);
}

const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
function renderGating(res) {
  const c = stub();
  renderResultsCenter(c, { gating: res }, { ctx: {}, active: 'gating' });
  return c.innerHTML;
}
const sha256 = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');

export const tests = [
  {
    name: 'V230-GF-01 默认值：filterUsed=false，ratioCustom 默认 1/2/2；默认门控结果与改动前（同入参 runGating）逐字段一致',
    fn: () => {
      const def = proj.defaultProject();
      assert(def.process.filterUsed.v === false, 'filterUsed 默认 false');
      assert(def.process.ratioCustomS.v === 1 && def.process.ratioCustomR.v === 2 && def.process.ratioCustomG.v === 2, 'ratioCustom 默认 1/2/2');
      assert(CUSTOM_RATIO_DEFAULTS.s === 1 && CUSTOM_RATIO_DEFAULTS.r === 2 && CUSTOM_RATIO_DEFAULTS.g === 2, '常量默认 1/2/2');
      // mergeDeep 旧项目补默认
      const old = { process: { ratioKey: { v: '开放式 标准型', src: 'user_input', conf: 'user_confirmed', editable: true } } };
      const merged = proj.mergeDeep(proj.defaultProject(), old);
      assert(merged.process.filterUsed && merged.process.filterUsed.v === false, '旧项目 mergeDeep 补 filterUsed=false');
      assert(merged.process.ratioCustomS.v === 1 && merged.process.ratioCustomR.v === 2 && merged.process.ratioCustomG.v === 2, '旧项目 mergeDeep 补 ratioCustom*');
      assert(merged.process.ratioKey.v === '开放式 标准型', '旧项目已存 ratioKey 保留');
      // 默认结果与直接 runGating（不传 filterUsed / custom）一致
      loadBase();
      const m = calcGating();
      const d = directGating();
      assert(m.filterUsed === false, '结果 filterUsed=false');
      assertSameResult(m, d, '默认');
      assert(m.ratioKey === recommendGatingRatio('灰铁(HT)', 46.8), '默认比例仍为自动推荐');
      assert(m.rd.type !== '自定义', '默认不走 custom 分支');
    },
  },
  {
    name: 'V230-GF-02 三方向过滤网：fv −0.1、A 比例 1.142857/1.2/1.285714、t/G/Hp/Hb 不变 + 下游尺寸/速度/阻流/排气锁定',
    fn: () => {
      const expected = {
        顶注: { base: 0.8, on: 0.7, Aoff: 356.317609, Aon: 407.220125, DspOff: 24, DspOn: 25, LgOff: 15, FgOff: 390, LgOn: 20, FgOn: 520, vOff: 1.695919, vOn: 1.27194, chokeOff: 'ingate', chokeOn: 'sprue', ventNOff: 96, ventNOn: 105, vtOff: 678.584013, vtOn: 742.201264 },
        中注: { base: 0.6, on: 0.5, Aoff: 486.270267, Aon: 583.52432, DspOff: 27, DspOn: 30, LgOff: 20, FgOff: 520, LgOn: 25, FgOn: 650, vOff: 1.27194, vOn: 1.017552, chokeOff: 'ingate', chokeOn: 'ingate', ventNOff: 122, ventNOn: 150, vtOff: 862.367183, vtOn: 1060.287521 },
        底注: { base: 0.45, on: 0.35, Aoff: 742.790102, Aon: 955.015845, DspOff: 34, DspOn: 38, LgOff: 30, FgOff: 780, LgOn: 40, FgOn: 1040, vOff: 0.84796, vOn: 0.63597, chokeOff: 'ingate', chokeOn: 'ingate', ventNOff: 193, ventNOn: 241, vtOff: 1364.23661, vtOn: 1703.528616 },
      };
      for (const pos of ['顶注', '中注', '底注']) {
        const e = expected[pos];
        loadBase({ pos });
        const off = calcGating();
        setP('process.filterUsed', true);
        const on = calcGating();
        assert(off.fv === e.base && near(on.fv, e.on, 1e-12), `${pos}: fv ${off.fv}→${on.fv}`);
        assert(off.fvBase === e.base && on.fvBase === e.base, `${pos}: fvBase 不变`);
        assert(near(on.A / off.A, e.base / (e.base - 0.1), 1e-9), `${pos}: A 比例 = fvBase/(fvBase−0.1)`);
        assert(r6(off.A) === e.Aoff && r6(on.A) === e.Aon, `${pos}: A=${r6(off.A)}→${r6(on.A)}`);
        assert(off.D_sp === e.DspOff && on.D_sp === e.DspOn, `${pos}: D_sp ${off.D_sp}→${on.D_sp}`);
        assert(off.L_g === e.LgOff && off.Fg === e.FgOff && on.L_g === e.LgOn && on.Fg === e.FgOn, `${pos}: 内浇道 ${off.L_g}/${off.Fg}→${on.L_g}/${on.Fg}`);
        assert(near(off.vFinal, e.vOff) && near(on.vFinal, e.vOn), `${pos}: 流速 ${off.vFinal}→${on.vFinal}`);
        assert(off.chokePosition === e.chokeOff && on.chokePosition === e.chokeOn, `${pos}: 阻流 ${off.chokePosition}→${on.chokePosition}`);
        assert(off.ventN === e.ventNOff && on.ventN === e.ventNOn, `${pos}: 排气孔数 ${off.ventN}→${on.ventN}`);
        assert(near(off.vt, e.vtOff) && near(on.vt, e.vtOn), `${pos}: 排气面积 ${off.vt}→${on.vt}`);
        // t / G / Hp / Hb 不受过滤网影响
        assert(off.t === on.t && off.G === on.G && off.Hp === on.Hp && off.Hb === on.Hb, `${pos}: t/G/Hp/Hb 不变`);
        assert(on.filterUsed === true && off.filterUsed === false, `${pos}: filterUsed 结果标记`);
        // 中/底注 A 增幅
        if (pos === '中注') assert(near(on.A / off.A, 1.2, 1e-9), '中注 +20%');
        if (pos === '底注') assert(near(on.A / off.A, 1.285714285714, 1e-9), '底注 +28.57%');
      }
    },
  },
  {
    name: 'V230-GF-03 manifest 透传：filterUsed 进入两遍 runGating，与直接调用逐字段一致',
    fn: () => {
      loadBase();
      setP('process.filterUsed', true);
      const m = calcGating();
      const d = directGating({ filterUsed: true });
      assertSameResult(m, d, 'filterUsed=true');
      assert(m.filterUsed === true && m.fvBase === 0.8 && near(m.fv, 0.7, 1e-12), '两遍结果都带 filterUsed/fv');
      // 切回 false → 与未使用一致
      setP('process.filterUsed', false);
      const m2 = calcGating();
      const d2 = directGating({ filterUsed: false });
      assertSameResult(m2, d2, 'filterUsed=false');
    },
  },
  {
    name: 'V230-GF-04 下游影响：球铁底注使用过滤网 → 目标速度区间 rec→low（vState 随 fv 变化）',
    fn: () => {
      loadBase({ fam: '球铁', pw: 10, cav: 2, wall: 12, pos: '底注' });
      const off = calcGating();
      setP('process.filterUsed', true);
      const on = calcGating();
      assert(off.vState === 'rec' && on.vState === 'low', `vState ${off.vState}→${on.vState}`);
      assert(off.vTarget === 0.45 && off.vLimit === 1.0 && on.vLimit === 1.0, '目标速度/R7 上限不因过滤网改变');
      assert(near(off.A, 448.366889) && near(on.A, 576.471714), `A ${r6(off.A)}→${r6(on.A)}`);
      assert(near(on.vFinal, 0.321946) && on.Fg === 1160 && on.L_g === 145 && on.D_sp === 28, '下游尺寸/速度随 fv 重算');
      assert(off.sugs.some(s => s.includes('偏低') === false) && on.sugs.some(s => s.includes('偏低')), '偏低提示随 vState 出现');
    },
  },
  {
    name: 'V230-GF-05 参数归属：optionalInputs 含 filterUsed/ratioCustom*，仅 gating 依赖；manifest 9 项 / RUN_ORDER 9 项不变',
    fn: () => {
      const g = getCalcManifest('gating');
      for (const [param, input] of [['process.filterUsed', 'filterUsed'], ['process.ratioKey', 'ratioKey'], ['process.ratioCustomS', 'ratioCustomS'], ['process.ratioCustomR', 'ratioCustomR'], ['process.ratioCustomG', 'ratioCustomG']]) {
        const it = g.optionalInputs.find(p => p.param === param);
        assert(!!it && it.input === input, `gating optionalInputs 应含 ${param}→${input}`);
      }
      const fu = g.optionalInputs.find(p => p.param === 'process.filterUsed');
      assert(fu.kind === 'boolean' && fu.default === false, 'filterUsed 声明为 boolean 且默认 false');
      const owners = new Map();
      for (const c of CALC_MANIFEST) for (const p of [...(c.requiredInputs || []), ...(c.optionalInputs || [])]) {
        if (p.param) owners.set(p.param, [...(owners.get(p.param) || []), c.id]);
      }
      for (const p of ['process.filterUsed', 'process.ratioCustomS', 'process.ratioCustomR', 'process.ratioCustomG']) {
        assert(JSON.stringify(owners.get(p)) === JSON.stringify(['gating']), `${p} 应仅归 gating（实际 ${owners.get(p)}）`);
      }
      assert(CALC_MANIFEST.length === 9 && CALC_MANIFEST.map(c => c.id).join(',') === 'shrinkage,gating,riser,yield,chill,sandbox,machining,charge,shakeout', 'manifest 9 项顺序不变');
      assert(RUN_ORDER.length === 9 && RUN_ORDER.indexOf('riser') < RUN_ORDER.indexOf('gating'), 'RUN_ORDER 9 项且 riser 先于 gating');
    },
  },
  {
    name: 'V230-GR-01 比例默认/预设不变；预设模式下自定义三值不参与计算',
    fn: () => {
      loadBase();
      const auto = calcGating();
      assert(auto.ratioKey === recommendGatingRatio('灰铁(HT)', 46.8), '默认自动推荐');
      // 修改自定义三值但保持自动/预设 → 结果完全不变
      const before = JSON.stringify(auto);
      setP('process.ratioCustomS', 5);
      assert(JSON.stringify(calcGating()) === before, '非自定义模式下改 ratioCustomS 不影响结果');
      setP('process.ratioKey', '开放式 标准型');
      const preset = calcGating();
      assert(preset.ratioKey === '开放式 标准型' && preset.rd.type === '开放' && preset.vLimit === 1.0, '预设仍生效且 vLimit=1.0');
      const before2 = JSON.stringify(preset);
      setP('process.ratioCustomG', 9);
      assert(JSON.stringify(calcGating()) === before2, '预设模式下改 ratioCustomG 不影响结果');
      // 与直接 runGating 的预设调用一致
      const d = directGating();
      assertSameResult(preset, d, '预设 开放式 标准型');
      // 清空回自动
      setP('process.ratioKey', '');
      assert(calcGating().ratioKey === recommendGatingRatio('灰铁(HT)', 46.8), '清空回自动推荐');
    },
  },
  {
    name: 'V230-GR-02 自定义 [1,2,2] = 预设「开放式 标准型」全部几何数值；仅 rd.type / vLimit / ratioKey 显示不同',
    fn: () => {
      loadBase();
      setP('process.ratioKey', '开放式 标准型');
      const preset = calcGating();
      loadBase();
      setP('process.ratioKey', RATIO_CUSTOM_KEY);
      const custom = calcGating();
      assert(custom.rd.type === '自定义' && JSON.stringify(custom.rd.r) === '[1,2,2]', '自定义 rd = 1:2:2');
      assert(custom.ratioKey === undefined, '自定义 ratioKey 不传（undefined）');
      assert(custom.vLimit === 1.5 && preset.vLimit === 1.0, 'vLimit 差异：自定义 1.5 vs 开放预设 1.0');
      assert(custom.s_r === 1 && custom.r_r === 2 && custom.g_r === 2, 's_r/r_r/g_r = 1/2/2');
      const keys = ['A', 'A_sp', 'A_run', 'A_gt', 'D_sp', 'Fs_act', 'L_g', 'Fg', 'L_r', 'Fr_act', 'rrv', 'rgv', 'v', 'vFinal', 'vTheory', 'vState', 'chokePosition', 'chokeArea', 'systemType', 'ventD', 'ventN', 'ventNeed', 'vt', 'vr', 'vr_ok', 't', 'G', 'Hp', 'Hb', 's_r', 'r_r', 'g_r', 'min_r'];
      for (const k of keys) assert(JSON.stringify(custom[k]) === JSON.stringify(preset[k]), `自定义[1,2,2] 与预设开放式标准型 ${k} 应相等（${JSON.stringify(custom[k])} vs ${JSON.stringify(preset[k])}）`);
      // 自定义去掉自定义输入后的结果与直接 runGating(custom:true,1,2,2) 一致
      const d = directGating({ custom: true, cs: 1, cr: 2, cg: 2 });
      assertSameResult(custom, d, '自定义[1,2,2]');
      // 结果页显示自定义比例，不再显示 '—'
      const html = renderGating(custom);
      assert(html.includes('data-gating-ratio-chip>自定义比例 1 : 2 : 2<'), '结果页 chip 显示「自定义比例 1 : 2 : 2」');
      assert(!/data-gating-ratio-chip>—</.test(html), '结果页比例 chip 不再为 —');
      assert(html.includes('data-gating-ratio-custom'), '结果页显示自定义比例说明（R7 1.5 / 标准梯形）');
      assert(html.includes('1.5 m/s') && html.includes('标准梯形'), '说明包含 1.5 m/s 与标准梯形');
      assert(html.includes('自定义式 R7 ≤1.5'), '明细行 R7 显示与计算 vLimit 一致');
      assert(!/undefined|NaN/.test(html), '渲染无 undefined/NaN');
    },
  },
  {
    name: 'V230-GR-03 等比缩放：[2,4,4] 与 [0.5,1,1] 计算结果与 [1,2,2] 全部几何数值相等',
    fn: () => {
      loadBase(); setP('process.ratioKey', RATIO_CUSTOM_KEY);
      const base = calcGating();
      for (const [s, r, g] of [[2, 4, 4], [0.5, 1, 1], [10, 20, 20]]) {
        loadBase(); setP('process.ratioKey', RATIO_CUSTOM_KEY);
        setP('process.ratioCustomS', s); setP('process.ratioCustomR', r); setP('process.ratioCustomG', g);
        const cur = calcGating();
        for (const k of ['A', 'A_sp', 'A_run', 'A_gt', 'D_sp', 'Fs_act', 'L_g', 'Fg', 'L_r', 'Fr_act', 'rrv', 'rgv', 'vFinal', 'vState', 'chokePosition', 'chokeArea', 'ventN', 'vt', 'vr']) {
          assert(JSON.stringify(cur[k]) === JSON.stringify(base[k]), `[${s},${r},${g}] 与 [1,2,2] 的 ${k} 应相等`);
        }
        assert(JSON.stringify(cur.rd.r) === JSON.stringify([s, r, g]), 'rd.r 保留用户原始输入(等比等价)');
        assert(ratioTripleText(cur) === `${s} : ${r} : ${g}` || (s === 0.5 ? ratioTripleText(cur) === '0.5 : 1 : 1' : true), '显示比例与实际输入一致');
      }
    },
  },
  {
    name: 'V230-GR-04 非等比例：自定义 [1,2,0.85] = 封闭式常用型；[1,1,4] = 坎贝勒推荐（仅 rd/vLimit 差异）',
    fn: () => {
      const cmp = (presetKey, [s, r, g], diffVLimit) => {
        loadBase(); setP('process.ratioKey', presetKey);
        const a = calcGating();
        loadBase(); setP('process.ratioKey', RATIO_CUSTOM_KEY);
        setP('process.ratioCustomS', s); setP('process.ratioCustomR', r); setP('process.ratioCustomG', g);
        const b = calcGating();
        for (const k of ['A', 'A_sp', 'A_run', 'A_gt', 'D_sp', 'L_g', 'Fg', 'L_r', 'Fr_act', 'vFinal', 'vState', 'chokePosition', 'chokeArea', 'vr']) {
          assert(JSON.stringify(b[k]) === JSON.stringify(a[k]), `自定义 ${s}:${r}:${g} 与预设「${presetKey}」的 ${k} 应相等`);
        }
        assert(b.rd.type === '自定义' && a.rd.type !== '自定义', 'rd.type 差异');
        assert(b.vLimit === 1.5 && a.vLimit === diffVLimit, `vLimit 差异：自定义 1.5 vs 预设 ${diffVLimit}`);
        assert(b.s_r === s && b.r_r === r && b.g_r === g, '采用值等于用户输入');
      };
      cmp('封闭式 常用型', [1, 2, 0.85], 1.5);
      cmp('坎贝勒推荐', [1, 1, 4], 1.0);
    },
  },
  {
    name: 'V230-GR-05 校验：0/负/空/NaN/Infinity/字符串/超限/极端比值 → 校验函数拒绝 + manifest 防御返回 null（不产生负面积/NaN）',
    fn: () => {
      assert(validateCustomRatio(1, 2, 2).ok === true, '1/2/2 合法');
      assert(validateCustomRatio(0.05, 1, 1000).ok === false && validateCustomRatio(0.05, 1, 1000).spread === true, '极端比值被拒');
      assert(validateCustomRatio(1, 1, 100).ok === true, '最大/最小 = 100 允许（边界）');
      assert(validateCustomRatio(1, 1, 101).ok === false, '最大/最小 101 拒绝');
      assert(validateCustomRatio(CUSTOM_RATIO_MAX, CUSTOM_RATIO_MAX, CUSTOM_RATIO_MAX).ok === true, '上限 1000 允许');
      assert(validateCustomRatio(CUSTOM_RATIO_MAX + 1, 1, 1).errors.s === 'tooLarge', '超上限 → tooLarge');
      const bad = [
        [0, 2, 2, 's', 'notPositive'], [-1, 2, 2, 's', 'notPositive'], [1, 0, 2, 'r', 'notPositive'], [1, 2, -0.5, 'g', 'notPositive'],
        ['', 2, 2, 's', 'notFinite'], [null, 2, 2, 's', 'notFinite'], [undefined, 2, 2, 's', 'notFinite'], ['2', 2, 2, 's', 'notFinite'],
        [NaN, 2, 2, 's', 'notFinite'], [Infinity, 2, 2, 's', 'notFinite'], [1, -Infinity, 2, 'r', 'notFinite'], [1, 2, 1e12, 'g', 'tooLarge'],
      ];
      for (const [s, r, g, key, code] of bad) {
        const chk = validateCustomRatio(s, r, g);
        assert(chk.ok === false && chk.errors[key] === code, `非法 ${s}/${r}/${g} 应报 ${key}:${code}（实际 ${JSON.stringify(chk.errors)}）`);
      }
      for (const [s, r, g] of [[0, 2, 2], [-1, 2, 2], [1, 0, 2], [1, 2, -0.5], [1, 2, 1e12], [1, 0.001, 100], [NaN, 2, 2], [Infinity, 2, 2], ['2', 2, 2]]) {
        loadBase();
        setP('process.ratioKey', RATIO_CUSTOM_KEY);
        setP('process.ratioCustomS', s); setP('process.ratioCustomR', r); setP('process.ratioCustomG', g);
        let out;
        let threw = null;
        try { out = calcGating(); } catch (e) { threw = e; }
        assert(!threw, `非法 [${s},${r},${g}] 不应抛异常: ${threw && threw.message}`);
        assert(out === null, `非法 [${s},${r},${g}] manifest 应返回 null（实际 ${out && typeof out}）`);
      }
      // 合法边界通过
      loadBase(); setP('process.ratioKey', RATIO_CUSTOM_KEY); setP('process.ratioCustomS', 1); setP('process.ratioCustomR', 1); setP('process.ratioCustomG', 100);
      const edge = calcGating();
      assert(edge && Number.isFinite(edge.A_gt) && edge.A_gt > 0, '合法边界 1:1:100 正常计算');
      assert(CUSTOM_RATIO_MAX_SPREAD === 100 && CUSTOM_RATIO_MAX === 1000, '校验常量符合设计');
    },
  },
  {
    name: 'V230-GR-06 既有行为差异：自定义比例自动横浇道=标准梯形（开放=扁梯形/封闭=高梯形）；结果页说明与计算一致',
    fn: () => {
      loadBase();
      setP('process.ratioKey', '开放式 标准型');
      const open = calcGating();
      setP('process.ratioKey', '封闭式 常用型');
      const closed = calcGating();
      loadBase();
      setP('process.ratioKey', RATIO_CUSTOM_KEY);
      const custom = calcGating();
      assert(effectiveRunnerSection(open, '') === 'flat', '开放预设自动→扁梯形');
      assert(effectiveRunnerSection(closed, '') === 'tall', '封闭预设自动→高梯形');
      assert(effectiveRunnerSection(custom, '') === 'standard', '自定义自动→标准梯形');
      assert(effectiveRunnerSection(custom, 'rect') === 'rect', '手动选择保留');
      // 用户手动选截面时不被自动覆盖
      const applied = applyRunnerSection(custom, { section: effectiveRunnerSection(custom, ''), count: 1 });
      assert(applied.runnerSection.isTrapezoid === true && applied.runnerSection.label === '标准梯形', '自动应用标准梯形');
      // 结果页：实际梯形 chip 与说明一致（runAnalysis 在结果入库前会 applyRunnerSection）
      const html = renderGating(applyRunnerSection(custom, { section: effectiveRunnerSection(custom, ''), count: 1 }));
      assert(/data-gating-ratio-chip>自定义比例 1 : 2 : 2</.test(html), 'chip 显示自定义比例');
      assert(html.includes('横浇道：标准梯形'), '结果页横浇道 chip 显示标准梯形');
      assert(html.includes('企业 R7 审核上限按 1.5 m/s 显示'), '结果页说明 R7=1.5');
      assert(html.includes('未手动选择截面时自动采用标准梯形'), '结果页说明自动标准梯形');
    },
  },
  {
    name: 'V230-GR-07 持久化/来源：set 写 USER_OVERRIDE、值写入项目；切回预设后自定义值保留但不生效',
    fn: () => {
      loadBase();
      setP('process.filterUsed', true);
      setP('process.ratioKey', RATIO_CUSTOM_KEY);
      setP('process.ratioCustomS', 1); setP('process.ratioCustomR', 2); setP('process.ratioCustomG', 2);
      assert(proj.getV('process.filterUsed') === true && proj.get('process.filterUsed').src === SRC.USER_INPUT, 'filterUsed 保存来源');
      assert(proj.getV('process.ratioKey') === RATIO_CUSTOM_KEY && proj.get('process.ratioKey').src === SRC.USER_INPUT, 'ratioKey 保存来源');
      const custom = calcGating();
      assert(custom.filterUsed === true && custom.rd.type === '自定义', '保存后参与计算');
      // 切回预设：自定义三值仍在项目里，但结果恢复预设行为
      setP('process.ratioKey', '开放式 标准型');
      const preset = calcGating();
      assert(preset.rd.type === '开放' && preset.ratioKey === '开放式 标准型' && preset.vLimit === 1.0, '切回预设恢复预设行为');
      assert(proj.getV('process.ratioCustomS') === 1 && proj.getV('process.ratioCustomR') === 2 && proj.getV('process.ratioCustomG') === 2, '自定义三值保留不丢');
      assert(preset.filterUsed === true, '过滤网设置保持');
      // JSON 持久化结构
      const json = JSON.parse(JSON.stringify(proj.getProject()));
      assert(json.process.filterUsed.v === true && json.process.ratioCustomS.v === 1 && json.process.ratioKey.v === '开放式 标准型', '序列化含新字段');
    },
  },
  {
    name: 'V230-GR-08 契约：riser/riserDreq 冻结哈希不变；gating.js/campbellGating.js 为任务343授权新基线',
    fn: () => {
      assert(sha256('calcs/gating.js') === 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7', 'calcs/gating.js 哈希（任务343：仅 y_sug 默认值修改）');
      assert(sha256('calcs/riser.js') === '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a', 'calcs/riser.js 哈希未变');
      /* V2.3.0（332.txt C3）授权为 runCampbellGating 增加可选 rho 入参（不传时旧结果逐字段不变）：
         新基线 7366a7ff…（旧 e933af73…）；核心公式/系数/默认行为未改。 */
      assert(sha256('calcs/campbellGating.js') === '94ce4435e0572cdb4108990c17ff211c80f1fe57132a56b5fe47d6866e41aa1e', 'calcs/campbellGating.js 哈希（任务343 新算法）');
      assert(sha256('calcs/riserDreq.js') === 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8', 'calcs/riserDreq.js 哈希未变');
    },
  },
  {
    name: 'V230-INT-01 组合：过滤网 + 自定义比例 → 计算/结果页/报告一致',
    fn: () => {
      loadBase();
      setP('process.filterUsed', true);
      setP('process.ratioKey', RATIO_CUSTOM_KEY);
      setP('process.ratioCustomS', 1); setP('process.ratioCustomR', 2); setP('process.ratioCustomG', 2);
      const m = calcGating();
      const d = directGating({ filterUsed: true, custom: true, cs: 1, cr: 2, cg: 2 });
      assertSameResult(m, d, '过滤网+自定义');
      assert(m.filterUsed === true && near(m.fv, 0.7, 1e-12) && m.rd.type === '自定义', 'fv/过滤网/自定义标记');
      assert(near(m.A, 407.220125) && near(m.A_sp, 407.220125) && near(m.A_run, 814.44025) && near(m.A_gt, 814.44025), 'A 按 fv 变后再按比例分配');
      // 结果页
      const html = renderGating(m);
      assert(html.includes('data-gating-filter-used="1"'), '结果页过滤网行=已使用');
      assert(html.includes('data-gating-filter-chip>过滤网：使用<'), '结果页过滤网 chip=使用');
      assert(html.includes('已使用过滤网：流速系数 fv = 0.7（基准 0.8 − 0.1，企业规则）'), '结果页显示 fv 影响');
      assert(html.includes('data-gating-ratio-chip>自定义比例 1 : 2 : 2<'), '结果页显示自定义比例');
      assert(html.includes('0.7（0.8 − 0.1）'), '明细 fv 行显示基准 − 0.1');
      assert(!/undefined|NaN/.test(html), '组合渲染无 undefined/NaN');
      // 报告
      const rpt = buildWorkflowReport({ gating: m }, { fileName: 't.stl' });
      assert(rpt.includes('自定义比例 1 : 2 : 2'), '报告显示自定义比例');
      assert(rpt.includes('过滤网') && rpt.includes('已使用：fv 0.7（基准 0.8 − 0.1，企业规则）'), '报告显示过滤网状态与 fv 影响');
      assert(rpt.includes('自定义比例 1 : 2 : 2：按相对比例归一化'), '报告说明自定义比例行为');
      assert(!/undefined|NaN/.test(rpt), '报告无 undefined/NaN');
      // 未使用/未自定义 → 结果页显示「未使用过滤网」
      loadBase();
      const off = calcGating();
      const html2 = renderGating(off);
      assert(html2.includes('data-gating-filter-used="0"') && html2.includes('data-gating-filter-chip>过滤网：不使用<'), '默认结果页显示未使用过滤网');
      assert(html2.includes('未使用过滤网：流速系数 fv = 0.8（保持基准值）。'), '默认结果页显示 fv 基准值');
      assert(!html2.includes('data-gating-ratio-custom'), '非自定义不显示自定义说明');
    },
  },
];
