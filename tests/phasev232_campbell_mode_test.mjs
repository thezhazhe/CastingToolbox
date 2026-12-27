// ============================================================
// V2.3.0 Campbell 设计中心接入 · 任务343 新算法适配测试
// 覆盖：默认经典不变 / Campbell 分派 / 模式隔离 / 口数语义 / 输入校验 /
//       数据复用与来源 / 液态密度覆盖 / yield 保护 / 结果页隔离 / 报告 /
//       摘要 / 旧项目与换模型 / 契约与英文。
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { CALC_MANIFEST, RUN_ORDER, getCalcManifest } from '../calcs/calcManifest.js';
import { MATERIALS as GATING_MATS } from '../calcs/gating.js';
import { runCampbellGating } from '../calcs/campbellGating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { gatingValidity, gatingFacts, collectRisks, isCampbellGating } from '../js/views/resultFacts.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { buildWorkflowReport } from '../js/views/reportGenerator.js';
import * as i18n from '../js/i18n/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const sha256 = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const setP = (path, v) => proj.set(path, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);
const MATKEY = { 灰铁: '灰铁(HT)', 球铁: '球铁(QT)', 铸钢: '铸钢(ZG)', 铝合金: '铝合金(Al)', 铜合金: '铜合金(Cu)' };

function loadBase({ fam = '灰铁', pw = 46.8, cav = 2, wall = 37.5, pos = '顶注', mode = 'classic', yieldSug } = {}) {
  proj.reset();
  const mk = MATKEY[fam] || '灰铁(HT)';
  proj.set('material.family', fam, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.liquidDensity', GATING_MATS[mk].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS[fam].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.yieldSug', yieldSug != null ? yieldSug : GATING_MATS[mk].y_sug, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', pw, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', pw, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', 67, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', wall, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('production.cavities', cav, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.pourPos', pos, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  // 本文件保留 343 方式B（产品重量占比）口径的既有断言；方式A（默认实际冒口重量）由 phase344 专项覆盖。
  setP('process.campbellWeightMode', 'ratio');
  if (mode === 'campbell') setP('process.gatingMode', 'campbell');
}
const calcGating = () => getCalcManifest('gating').calculate({});
const addRiserFixture = () => {
  setP('process.mcHotspot', 15);
  proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.items', [{ id: 1, mc: 15 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  return getCalcManifest('riser').calculate();
};
const renderHtml = (g, extra = {}) => {
  const c = stub(); renderResultsCenter(c, { gating: g, ...extra }, { ctx: {}, active: 'gating' });
  return c.innerHTML;
};

export const tests = [
  {
    name: 'CB-01 默认经典模式：新/旧项目默认 classic；经典结果在相同输入下逐字段不变（含 y_sug=75 旧口径对照）',
    fn: () => {
      const def = proj.defaultProject();
      assert(def.process.gatingMode && def.process.gatingMode.v === 'classic', 'gatingMode 默认 classic');
      assert(def.process.campbellGateCount.v === 4 && def.process.campbellGateThk.v === 0, 'Campbell 参数默认 4/0');
      assert(def.process.campbellProductRatio.v === 0 && def.process.campbellWeightMode.v === 'actual' && def.process.campbellSprueShape.v === 'slot' && def.process.campbellRunnerShape.v === '' && def.process.campbellSprueThk.v === 0 && def.process.campbellLocalWall.v === 0 && Array.isArray(def.process.riserVcByHs.v) && def.process.riserVcByHs.v.length === 0, '新 Campbell 参数默认（方式A/无手动厚度/无逐热节Vc）');
      assert(def.material.yieldSug.v === 80, '默认预估出品率（灰铁）80%');
      const old = { process: { filterUsed: { v: true, src: 'user_input', conf: 'user_confirmed', editable: true }, ratioKey: { v: '开放式 标准型', src: 'user_input', conf: 'user_confirmed', editable: true } } };
      const merged = proj.mergeDeep(proj.defaultProject(), old);
      assert(merged.process.gatingMode.v === 'classic', '旧项目补 classic');
      assert(merged.process.campbellGateCount.v === 4 && merged.process.campbellProductRatio.v === 0 && merged.process.campbellWeightMode.v === 'actual' && merged.process.campbellSprueShape.v === 'slot' && merged.process.campbellSprueThk.v === 0, '旧项目补 Campbell 新默认');
      assert(merged.process.filterUsed.v === true && merged.process.ratioKey.v === '开放式 标准型', '旧项目已有参数保留');
      loadBase({ yieldSug: 75 });
      const g = calcGating();
      assert(g && g.gatingMode === undefined && !('inputs' in g), '经典结果不带 gatingMode/inputs');
      assert(near(g.A, 356.317609, 1e-6) && g.D_sp === 24 && g.L_g === 15 && g.Fg === 390 && g.ventN === 96, `经典结果数值锁定 A=${g.A} Dsp=${g.D_sp} Lg=${g.L_g} Fg=${g.Fg} ventN=${g.ventN}`);
      assert(near(g.vFinal, 1.695919, 1e-5) && g.chokePosition === 'ingate' && g.filterUsed === false, '经典下游/过滤网默认不变');
      const baseline = JSON.stringify(g);
      setP('process.gatingMode', 'classic');
      assert(JSON.stringify(calcGating()) === baseline, '显式 classic 与默认逐字段一致');
    },
  },
  {
    name: 'CB-02 切换 Campbell：manifest 分派等于 runCampbellGating；输入快照含新算法参数；方法隔离',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const m = calcGating();
      const d = runCampbellGating({ mat: '灰铁(HT)', weightKg: 46.8, wallMm: 37.5, localWallMm: 37.5, cavity: 2, gateCount: 4, sprueShape: 'slot', runnerShapeSelection: '', sprueAspectRatio: 4 });
      assert(m && m.gatingMode === 'campbell' && d, '分派与直接调用均成功');
      for (const k of Object.keys(d)) {
        assert(JSON.stringify(m[k]) === JSON.stringify(d[k]), `Campbell 字段 ${k} 应与直接调用一致`);
      }
      assert(!('G' in m) && !('Hp' in m) && !('fv' in m) && !('chokePosition' in m) && !('ventN' in m) && !('ratioKey' in m) && !('systemType' in m), 'Campbell 结果不得混入经典字段');
      assert(m.inputs && m.inputs.cavity === 2 && m.inputs.weightKg === 46.8 && m.inputs.wallMm === 37.5 && m.inputs.gateCount === 4, 'inputs 快照');
      assert(m.inputs.productRatioAuto === true && near(m.inputs.productRatioPct, 80) && m.inputs.localWallAuto === true && near(m.inputs.localWallUsed, 37.5), '产品占比默认/局部壁厚 Auto');
      assert(m.inputs.gateThicknessAuto === true && near(m.inputs.gateThicknessDefault, 18.75) && near(m.inputs.gateThicknessUsed, 18.75), '内浇口厚度自动 = max(3, 局部壁厚/2)');
      assert(m.inputs.sprueShape === 'slot' && m.inputs.runnerShapeSelection === '' && m.inputs.runnerShape === 'flat' && m.inputs.runnerFollowActive === true, '默认槽形+扁梯形跟随');
      assert(m.inputs.rhoUsed === 7.0 && m.inputs.rhoSource === 'material-table', '默认用材料表密度');
      assert(m.nTotal === 8 && m.ratio === '1:1:4', '整模总口数=2×4 / 固定 1:1:4');
      assert(JSON.stringify(d) === JSON.stringify(runCampbellGating({ mat: '灰铁(HT)', weightKg: 46.8, wallMm: 37.5, localWallMm: 37.5, cavity: 2, gateCount: 4, sprueShape: 'slot', runnerShapeSelection: '', sprueAspectRatio: 4 })), '纯函数可重复');
    },
  },
  {
    name: 'CB-03 切换模式保留两套参数、互不覆盖；经典结果不被 Campbell 影响；切回逐字节一致',
    fn: () => {
      loadBase();
      setP('process.pourPos', '底注'); setP('process.Ho', 200); setP('process.ph', 150); setP('process.riserHeight', 80);
      setP('process.ratioKey', '__custom'); setP('process.ratioCustomS', 1); setP('process.ratioCustomR', 2); setP('process.ratioCustomG', 0.85);
      setP('process.filterUsed', true);
      setP('process.campbellGateCount', 8); setP('process.campbellGateThk', 5); setP('process.campbellProductRatio', 70); setP('process.campbellSprueShape', 'circle'); setP('process.campbellRunnerShape', 'flat'); setP('process.campbellLocalWall', 20);
      const classic0 = calcGating();
      assert(classic0.filterUsed === true && classic0.rd.type === '自定义' && classic0.pos === '底注', '前置：经典参数生效');
      const classicJson = JSON.stringify(classic0);
      setP('process.gatingMode', 'campbell');
      const camp = calcGating();
      assert(camp.gatingMode === 'campbell' && camp.gateCount === 8 && camp.nTotal === 16 && near(camp.slot.thickness, 5) && camp.productRatioPct === 70 && camp.sprueShape === 'circle' && camp.runnerShape === 'flat' && camp.runnerShapeSelection === 'flat' && camp.shapeMismatch === true, 'Campbell 使用自己的新参数');
      assert(camp.ratio === '1:1:4' && near(camp.slot.localWallMm, 20), 'Campbell 不读经典 filterUsed/比例');
      const vals = proj.getV.bind(proj);
      assert(vals('process.pourPos') === '底注' && vals('process.ratioKey') === '__custom' && vals('process.filterUsed') === true, '经典参数保留');
      assert(vals('process.campbellGateCount') === 8 && vals('process.campbellGateThk') === 5 && vals('process.campbellProductRatio') === 70 && vals('process.campbellSprueShape') === 'circle' && vals('process.campbellRunnerShape') === 'flat' && vals('process.campbellLocalWall') === 20, 'Campbell 参数保留');
      setP('process.gatingMode', 'classic');
      assert(JSON.stringify(calcGating()) === classicJson, '切回经典逐字节一致');
      assert(vals('process.campbellProductRatio') === 70 && vals('process.campbellSprueShape') === 'circle', '切回经典后 Campbell 参数仍在');
    },
  },
  {
    name: 'CB-04 单件物理内浇口数语义：整模总口数 = 型腔数 × 单件口数；只分配单口面积，不改变 G/1:1:4',
    fn: () => {
      loadBase({ mode: 'campbell' });
      setP('process.campbellGateCount', 4);
      const a = calcGating();
      assert(a.gateCount === 4 && a.cavity === 2 && a.nTotal === 8, '单件 4 口 × 2 件 = 8');
      assert(near(a.A_gate_single_target, a.sprue.bottom.areaActual * 4 / 8, 1e-9), '单口 = 4×S_实际/8');
      setP('process.campbellGateCount', 2);
      const b = calcGating();
      assert(b.gateCount === 2 && b.nTotal === 4 && near(b.G_theory_mm2, a.G_theory_mm2, 1e-9) && near(b.A_gate_single_target, b.sprue.bottom.areaActual * 4 / 4, 1e-9), '单件 2 口 → 总 4 口 / 单口=4S/4；G 不变');
      setP('process.campbellGateCount', 1);
      const c = calcGating();
      assert(c.nTotal === 2 && near(c.A_gate_single_target, c.sprue.bottom.areaActual * 4 / 2, 1e-9), '单件 1 口 × 2 件 = 2 口');
      setP('production.cavities', 3);
      const e = calcGating();
      assert(e.cavity === 3 && e.gateCount === 1 && e.nTotal === 3 && near(e.Wproduct, 46.8 * 3, 1e-9), '3 件 × 1 口 = 3 口');
    },
  },
  {
    name: 'CB-05 非法/边界输入：gateCount/thk/productRatio/localWall/sprueThk/shape/weight/wall/总口数 → null；旧aspect被忽略',
    fn: () => {
      const runWith = (path, val) => {
        loadBase({ mode: 'campbell' });
        setP('process.campbellGateCount', 4);
        proj.set(path, val, SRC.USER_INPUT, CONF.USER_CONFIRMED);
        let out, threw = null;
        try { out = calcGating(); } catch (e) { threw = e; }
        assert(!threw, `${path}=${String(val)} 不应抛错: ${threw && threw.message}`);
        return out;
      };
      for (const v of [0, -1, 2.5, 65, NaN, Infinity, 'abc']) assert(runWith('process.campbellGateCount', v) === null, `非法 gateCount=${String(v)} 应 null`);
      assert(runWith('process.campbellGateCount', 1) !== null && runWith('process.campbellGateCount', 64) !== null, 'gateCount 1/64 边界');
      for (const v of [-1, 0.5, 2.99, 201, NaN, Infinity, 'abc']) assert(runWith('process.campbellGateThk', v) === null, `非法 campbellGateThk=${String(v)} 应 null`);
      assert(runWith('process.campbellGateThk', 0) !== null && runWith('process.campbellGateThk', 3) !== null && runWith('process.campbellGateThk', 200) !== null, 'gateThk 0(自动)/3/200 边界');
      for (const v of [-1, 101, NaN, Infinity, 'abc']) assert(runWith('process.campbellProductRatio', v) === null, `非法 productRatio=${String(v)} 应 null`);
      assert(runWith('process.campbellProductRatio', 0) !== null && runWith('process.campbellProductRatio', 70) !== null && runWith('process.campbellProductRatio', 100) !== null, '比例 0(自动)/70/100 边界');
      for (const v of [0, -1, NaN, Infinity, 'abc']) assert(runWith('process.campbellLocalWall', v) === null, `非法 localWall=${String(v)} 应 null（显式0非法；Auto为DEFAULT 0/留空）`);
      loadBase({ mode: 'campbell' });
      assert(calcGating() !== null && calcGating().inputs.localWallAuto === true, 'localWall 默认 Auto 可算');
      assert(runWith('process.campbellLocalWall', 12.5) !== null, 'localWall 12.5 合法');
      assert(runWith('process.campbellSprueThk', 5) !== null && runWith('process.campbellSprueThk', 500) !== null, 'sprueThk 5/500 边界');
      for (const v of [0, 4.9, -1, 500.1, NaN, Infinity, 'abc']) assert(runWith('process.campbellSprueThk', v) === null, `非法 sprueThk=${String(v)} 应 null`);
      // 旧宽厚比已废弃：残留非法值不再影响长条形或圆形计算
      for (const v of [-1, 0.5, 11, NaN, Infinity, 'abc']) assert(runWith('process.campbellSprueAspect', v) !== null, `旧 sprueAspect=${String(v)} 应被忽略`);
      assert(runWith('process.campbellSprueShape', 'circle') !== null, '圆形可算');
      // 圆形忽略长条形手动厚度残留（不因长条形字段阻断）
      loadBase({ mode: 'campbell' }); proj.set('process.campbellSprueThk', 'bad-value', SRC.USER_INPUT, CONF.USER_CONFIRMED); setP('process.campbellSprueShape', 'circle');
      assert(calcGating() !== null, '圆形忽略残留手动厚度');
      assert(runWith('process.campbellSprueShape', 'rect') === null && runWith('process.campbellRunnerShape', 'rect') === null, '非法形状 → null');
      assert(runWith('process.campbellSprueShape', 'circle') !== null && runWith('process.campbellRunnerShape', 'circle') !== null, '合法形状可算');
      assert(runWith('geometry.blankWeightKg', 0) === null && runWith('geometry.blankWeightKg', -5) === null, '非法重量');
      assert(runWith('process.wallUsed', -5) === null && runWith('process.wallUsed', 0) !== null, '非法壁厚 → null（0 走默认兜底）');
      assert(runWith('production.cavities', 65) === null && runWith('production.cavities', 2.5) === null, '非法型腔数');
      loadBase({ mode: 'campbell' }); setP('production.cavities', 64); setP('process.campbellGateCount', 5);
      assert(calcGating() === null, '64×5=320 >256 → null');
      setP('process.campbellGateCount', 4);
      const edge = calcGating();
      assert(edge && edge.nTotal === 256, '64×4=256 边界');
    },
  },
  {
    name: 'CB-06 数据复用与来源：自动/用户覆盖；结果页含新输入与指定提示；形状联动/不匹配建议',
    fn: () => {
      loadBase();
      proj.set('geometry.blankWeightKg', 46.8, SRC.DERIVED, CONF.HIGH);
      proj.set('process.wallUsed', 37.5, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('production.cavities', 2, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      setP('process.gatingMode', 'campbell');
      const m0 = calcGating();
      const s0 = m0.inputs.sources;
      assert(s0.weight.src === 'DERIVED' && s0.wall.src === 'STL_GEOMETRY_ANALYSIS' && s0.cavities.src === 'USER_INPUT' && s0.family === 'USER_INPUT', '来源快照');
      assert(s0.liquidDensity && s0.liquidDensity.src === 'SCENARIO', '密度来源快照');
      assert(m0.inputs.weightKg === 46.8 && m0.inputs.wallMm === 37.5 && m0.inputs.cavity === 2, '复用现有数据');
      const html = renderHtml(m0);
      assert(html.includes('data-cg-input-reuse') && html.includes('data-cg-input="weight"') && html.includes('data-cg-input="wall"') && html.includes('data-cg-input="cavities"') && html.includes('data-cg-input="liquidDensity"'), '结果页显示复用输入项');
      assert(html.includes('data-cg-source="auto"') && html.includes('>Auto<'), '自动数据带 Auto 标识');
      assert(html.includes('产品重量占比') && html.includes('产品重量占产品与冒口总重量的比例，不包含浇道系统。尚未确定冒口重量时，可使用该比例估算浇注总重量。'), '产品重量占比及新解释');
      assert(html.includes('id="dc_cgProductRatio"') && html.includes('id="dc_cgSprueShape"') && html.includes('id="dc_cgRunnerShape"') && html.includes('id="dc_cgSprueThk"') && html.includes('id="dc_cgGateThk"') && html.includes('id="dc_cgGateCount"'), '结果页输入齐全（方式B）');
      assert(!html.includes('id="dc_cgLocalWall"') && !html.includes('dc_cgSprueAspect') && !html.includes('dc_cgRunnerH') && !html.includes('过滤网') && !html.includes('1.95'), '移除局部壁厚第二编辑入口/宽厚比/横浇道高度/过滤网/1.95');
      assert(html.includes('data-cg-localwall-used') && html.includes('data-edit-param="process.campbellLocalWall"'), '局部壁厚只读展示+编辑指向参数面板');
      assert(html.includes('用于确定内浇口厚度及相关尺寸。建议填写内浇口连接位置的实际铸件壁厚；留空时自动采用模型识别的主体壁厚。'), '局部壁厚新提示');
      assert(html.includes('目标比例 1 : 1 : 4') && html.includes('最终速度'), '目标 1:1:4 与最终速度显示');
      assert(!/undefined|NaN/.test(html), '结果页无 undefined/NaN');
      proj.set('geometry.blankWeightKg', 60);
      assert(proj.get('geometry.blankWeightKg').src === SRC.USER_OVERRIDE && proj.get('geometry.blankWeightKg').orig?.v === 46.8, '覆盖来源/orig');
      setP('process.campbellProductRatio', 75);
      setP('process.campbellRunnerShape', 'circle');
      setP('process.campbellLocalWall', 25);
      const m1 = calcGating();
      assert(m1.inputs.weightKg === 60 && near(m1.Wproduct, 120) && m1.productRatioPct === 75 && m1.runnerShape === 'circle' && m1.shapeMismatch === true && m1.inputs.localWallAuto === false && near(m1.slot.localWallMm, 25), '用户覆盖生效');
      const html1 = renderHtml(m1);
      assert(html1.includes('data-cg-source="user-override"') && html1.includes('用户覆盖') && html1.includes('60 kg'), '结果页显示用户覆盖');
      assert(html1.includes('data-cg-localwall-user') && html1.includes('25 mm'), '局部壁厚用户来源只读显示');
      assert(html1.includes('data-cg-shape-hint') && html1.includes('建议直浇道与横浇道采用相匹配的形状，有利于金属液平稳过渡。'), '不匹配时显示简短建议');
      assert(html1.includes('data-cg-ratio-user') && html1.includes('用户设置'), '比例用户状态');
      setP('process.campbellRunnerShape', 'flat');
      const htmlMatch = renderHtml(calcGating());
      assert(!htmlMatch.includes('data-cg-shape-hint'), '匹配时建议消失');
      proj.set('material.family', '球铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('material.liquidDensity', GATING_MATS['球铁(QT)'].rho, SRC.DERIVED, CONF.HIGH);
      const m2 = calcGating();
      assert(m2.mat === '球铁(QT)' && m2.productRatioPct === 75 && m2.ruleMM2 === 500, '用户比例不因材料切换被覆盖');
      proj.set('process.campbellProductRatio', 0, SRC.DEFAULT, CONF.LOW);
      const m3 = calcGating();
      assert(m3.productRatioPct === 70 && m3.inputs.productRatioAuto === true, 'Auto 比例按新材料默认 70%');
    },
  },
  {
    name: 'CB-07 液态密度覆盖：可选 rho 入参；用户覆盖优先；速度随 rho 变化、面积不变；非法 rho 拒绝',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const m0 = calcGating();
      assert(m0.inputs.rhoUsed === 7.0 && m0.inputs.rhoSource === 'material-table', '默认材料表密度');
      const d14 = runCampbellGating({ mat: '灰铁(HT)', weightKg: 46.8, wallMm: 37.5, localWallMm: 37.5, cavity: 2, gateCount: 4, productRatio: 0.8, rho: 14 });
      assert(d14 && d14.rhoUsed === 14 && near(d14.v, m0.v / 2, 1e-9), 'rho 翻倍 → 速度减半');
      assert(near(d14.G_theory_mm2, m0.G_theory_mm2, 1e-9) && near(d14.G_actual_mm2, m0.G_actual_mm2, 1e-9), 'rho 不影响面积');
      for (const bad of [0, -1, NaN, Infinity, 'abc']) assert(runCampbellGating({ mat: '灰铁(HT)', weightKg: 46.8, wallMm: 37.5, localWallMm: 37.5, cavity: 2, gateCount: 4, rho: bad }) === null, `非法 rho=${String(bad)} → null`);
      proj.set('material.liquidDensity', 14, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);
      const m1 = calcGating();
      assert(m1.inputs.rhoUsed === 14 && m1.inputs.rhoSource === 'project-user', '用户覆盖优先');
      assert(near(m1.v, m0.v / 2, 1e-9) && near(m1.G_actual_mm2, m0.G_actual_mm2, 1e-9), '速度随覆盖密度变化、面积不变');
      proj.set('material.liquidDensity', 8, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(calcGating().inputs.rhoUsed === 8, 'USER_INPUT 亦优先');
      proj.set('material.liquidDensity', 14, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);
      const m3 = calcGating();
      const html = renderHtml(m3);
      assert(html.includes('14 g/cm³') && html.includes('用户覆盖'), '结果页显示覆盖密度与来源');
      const rpt = buildWorkflowReport({ gating: m3 }, { fileName: 'x.stl' });
      assert(rpt.includes('14 g/cm³') && rpt.includes('用户覆盖（项目当前生效值）'), '报告显示覆盖密度与来源');
    },
  },
  {
    name: 'CB-08 yield/charge 保护：Campbell 不进经典账本；yield 走材料默认（含新 y_sug）无 undefined/NaN',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const gCamp = calcGating();
      const r = addRiserFixture();
      const y = getCalcManifest('yield').calculate({ gating: gCamp, riser: r });
      assert(y && Number.isFinite(y.pourWt) && Number.isFinite(y.runnerWt), 'yield 数值有限');
      assert(y.gatingWtResidual === null && y.designYield === null, 'Campbell 不进经典整模残差/设计出品率');
      const yDefault = GATING_MATS['灰铁(HT)'].y_sug;
      assert(yDefault === 80, '灰铁新 y_sug=80');
      assert(near(y.pourWt, 46.8 / 0.80, 1e-9) && near(y.runnerWt, 46.8 / 0.80 - 46.8, 1e-9), 'yield 走无 gating 默认兜底（HT 80%）');
      assert(near(y.castingMass, 93.6, 1e-9), 'castingMass 仍为单件×型腔');
      assert(!/undefined|NaN/.test(JSON.stringify(y)), 'yield 无 undefined/NaN');
      const ch = getCalcManifest('charge').calculate({ yield: y, gating: gCamp });
      assert(ch && !ch.unsupported && near(ch.pourWt, y.pourWt, 1e-9), 'charge 使用 yield.pourWt');
      assert(!/undefined|NaN/.test(JSON.stringify(ch)), 'charge 无 undefined/NaN');
      assert(getCalcManifest('charge').calculate({ gating: gCamp }) === null, '仅 Campbell gating → charge null');
      loadBase();
      const gClassic = calcGating();
      const yc = getCalcManifest('yield').calculate({ gating: gClassic, riser: r });
      assert(yc && near(yc.pourWt, gClassic.G, 1e-9) && near(yc.runnerWt, gClassic.G - 46.8, 1e-9), '经典 yield 仍用 gating.G');
      assert(yc.designYield === gClassic.yv && Number.isFinite(yc.gatingWtResidual), '经典设计出品率/残差照旧');
      assert(gClassic.yv === 80, '经典默认 y_sug 使用新值 80');
    },
  },
  {
    name: 'CB-09 resultFacts / collectRisks / 结果页隔离：Campbell 不触发经典 P0/P1；无速度校验/自动放大/过滤网旧文案',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const g = calcGating();
      assert(isCampbellGating(g) === true, 'isCampbellGating');
      assert(gatingValidity(g).ok === true && gatingValidity(g).code === null, 'gatingValidity(Campbell) 不报经典 P0');
      assert(gatingFacts(g, {}) === null, 'gatingFacts(Campbell) null');
      const r = addRiserFixture();
      const risks = collectRisks({ gating: g, riser: r }, {});
      for (const code of ['gating_hp_invalid', 'gating_a_invalid', 'ingate_velocity_high', 'vent_ratio_out', 'rh_not_user_specified']) {
        assert(!risks.some(x => x.code === code), `Campbell 不得产生经典风险 ${code}`);
      }
      const fakeCamp = { gatingMode: 'campbell', vState: 'high', vr_ok: false, vFinal: 3, vTargetHi: 1 };
      assert(!collectRisks({ gating: fakeCamp }, {}).some(x => ['ingate_velocity_high', 'vent_ratio_out', 'gating_hp_invalid'].includes(x.code)), 'Campbell 结果隔离于经典风险');
      assert(gatingValidity({ Hp: 0, A: 1 }).code === 'gating_hp_invalid' && gatingValidity({ Hp: 10, A: 0 }).code === 'gating_a_invalid', '经典 P0 判定保留');
      const html = renderHtml(g, { riser: r });
      assert(html.includes('data-campbell-section') && html.includes('data-cg-disclosure'), 'Campbell 结果页分支');
      assert(html.includes('③ Campbell浇注系统设计') && html.includes('简化速算 · 工程参考'), '结果页标题/徽标');
      assert(html.includes('基于 Campbell 思想的简化速算（工程参考）') && html.includes('与经典浇注系统结果不可混拼') && !html.includes('非 Campbell 原著完整方法'), '方法披露');
      for (const forbidden of ['阻流截面 A', '整模重量口径核对', '阻流位置', '排气面积比', 'data-gating-ratio-chip', 'data-gating-filter-chip', '浇注重量 G', '奥赞', '1.95', '设计速度', '速度校验', '自动放大', '过滤网']) {
        assert(!html.includes(forbidden), `Campbell 结果页不得出现旧口径/经典字段：${forbidden}`);
      }
      assert(html.includes('固定基础比例 1:1:4') && html.includes('产品重量占比只含产品与冒口') && html.includes('不等同于整体出品率'), '口径披露');
      assert(html.includes('速度仅按最终实际内浇口面积显示'), '速度口径披露');
      assert(!/undefined|NaN/.test(html), '结果页无 undefined/NaN');
      loadBase();
      const gc = calcGating();
      const htmlC = renderHtml(gc);
      assert(htmlC.includes('阻流截面 A') && htmlC.includes('data-gating-ratio-chip') && !htmlC.includes('data-campbell-section'), '经典结果页仍为经典展示');
    },
  },
  {
    name: 'CB-10 报告 Campbell 分支：新算法字段/输入来源/披露；无经典字段/旧口径；经典报告照旧',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const g = calcGating();
      const r = addRiserFixture();
      const y = getCalcManifest('yield').calculate({ gating: g, riser: r });
      const rpt = buildWorkflowReport({ gating: g, riser: r, yield: y }, { fileName: 'x.stl' });
      assert(rpt.includes('5. 🏗️ Campbell浇注系统设计（简化速算）'), '报告章节标题');
      assert(rpt.includes('目标比例') && rpt.includes('1:1:4'), '报告含目标比例');
      assert(rpt.includes('产品重量占比') && rpt.includes('反算冒口重量') && rpt.includes('最终速度') && rpt.includes('内浇口连接处局部壁厚'), '报告新算法字段');
      assert(rpt.includes('长条形') && rpt.includes('扁梯形') && rpt.includes('calcTrapezoidRunner'), '报告几何');
      assert(rpt.includes('顶部=底部实际×1.20'), '报告顶部规则');
      assert(rpt.includes('单件物理内浇口数') && rpt.includes('单件毛坯重量') && rpt.includes('液态密度（当前生效'), '报告输入映射');
      assert(rpt.includes('Campbell 模式下不展示经典整模重量账本'), '报告不并入经典账本');
      for (const forbidden of ['阻流截面 A', '浇注重量 G', '浇注重量 G（单件', '整模重量口径与出品率', '出品率口径：', '排气面积比', '1.95', '设计速度', '速度校验', '自动放大']) {
        assert(!rpt.includes(forbidden), `Campbell 报告不得出现旧口径/经典字段：${forbidden}`);
      }
      assert(!/undefined|NaN/.test(rpt), 'Campbell 报告无 undefined/NaN');
      assert(rpt.includes('浇注系统计算模式') && rpt.includes('Campbell新型浇注系统（简化速算）') && rpt.includes('单件物理内浇口数'), '关键输入 Campbell 化');
      assert(rpt.includes('产品重量占比（Campbell，方式B）') && rpt.includes('内浇口连接处局部壁厚（Campbell）') && rpt.includes('直浇道形状（Campbell）') && rpt.includes('横浇道形状（Campbell）'), '关键输入含新参数');
      assert(!rpt.includes('<td>过滤网</td>'), 'Campbell 关键输入不列经典过滤网');
      loadBase();
      const gc = calcGating();
      const rptC = buildWorkflowReport({ gating: gc }, { fileName: 'x.stl' });
      assert(rptC.includes('5. 🏗️ 浇注系统设计') && rptC.includes('浇注重量 G') && rptC.includes('阻流截面 A'), '经典报告照旧');
      assert(!rptC.includes('Campbell浇注系统设计') && !rptC.includes('Campbell 简化速算'), '经典报告不出现 Campbell 章节');
    },
  },
  {
    name: 'CB-11 摘要：Campbell KPI 用 t/G/最终速度，不含经典阻流；经典摘要照旧',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const g = calcGating();
      const rpt = buildWorkflowReport({ gating: g }, { fileName: 'x.stl' });
      assert(rpt.includes('浇注系统（Campbell 简化速算）') && rpt.includes('总内浇口目标面积') && rpt.includes('最终速度'), 'Campbell 摘要 KPI');
      const summary = rpt.slice(rpt.indexOf('0. 报告摘要'), rpt.indexOf('1. 零件与模型信息'));
      assert(!summary.includes('阻流截面'), 'Campbell 摘要不含经典阻流截面');
      assert(!/undefined|NaN/.test(summary), '摘要无 undefined/NaN');
      loadBase();
      const gc = calcGating();
      const rptC = buildWorkflowReport({ gating: gc }, { fileName: 'x.stl' });
      const sumC = rptC.slice(rptC.indexOf('0. 报告摘要'), rptC.indexOf('1. 零件与模型信息'));
      assert(sumC.includes('浇注系统') && sumC.includes('阻流截面') && sumC.includes(' kg · '), '经典摘要照旧');
      assert(!sumC.includes('Campbell'), '经典摘要不出现 Campbell');
    },
  },
  {
    name: 'CB-12 旧项目加载/换模型：Campbell 参数（含新参数）保留；自动数据随新模型进入计算',
    fn: () => {
      const old = { process: { pourPos: { v: '中注', src: 'user_input', conf: 'user_confirmed', editable: true } } };
      const merged = proj.mergeDeep(proj.defaultProject(), old);
      assert(merged.process.gatingMode.v === 'classic' && merged.process.pourPos.v === '中注', '旧项目默认经典并保留旧参数');
      assert(merged.process.campbellProductRatio.v === 0 && merged.process.campbellSprueShape.v === 'slot' && merged.process.campbellRunnerShape.v === '' && merged.process.campbellSprueAspect.v === 4 && merged.process.campbellLocalWall.v === 0, '旧项目补新参数默认');
      loadBase({ mode: 'campbell', pw: 46.8, wall: 37.5 });
      setP('process.campbellGateCount', 6); setP('process.campbellProductRatio', 75); setP('process.campbellLocalWall', 30);
      const before = calcGating();
      assert(before.inputs.weightKg === 46.8 && before.inputs.wallMm === 37.5 && before.gateCount === 6 && before.productRatioPct === 75 && near(before.slot.localWallMm, 30), '前置');
      proj.set('geometry.blankWeightKg', 46.8, SRC.DERIVED, CONF.HIGH);
      proj.set('process.wallUsed', 37.5, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.clearStlBoundData();
      assert(proj.getV('process.gatingMode') === 'campbell' && proj.getV('process.campbellGateCount') === 6 && proj.getV('process.campbellProductRatio') === 75 && proj.getV('process.campbellLocalWall') === 0, '非 STL 绑定参数保留；模型相关局部壁厚清空回 Auto');
      assert(proj.get('process.campbellLocalWall').src === 'DEFAULT', '局部壁厚清理后来源 DEFAULT(Auto)');
      proj.set('geometry.blankWeightKg', 30, SRC.DERIVED, CONF.HIGH);
      proj.set('process.wallUsed', 25, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const after = calcGating();
      assert(after.inputs.weightKg === 30 && after.inputs.wallMm === 25 && after.gateCount === 6 && near(after.slot.localWallMm, 25) && after.inputs.localWallAuto === true, '重算读取新模型数据；局部壁厚自动采用新主体壁厚25（旧用户值30不带入）');
      assert(after.pourTime !== before.pourTime, '浇注时间随新数据变化');
      assert(after.inputs.sources.weight.src === 'DERIVED' && after.inputs.sources.wall.src === 'STL_GEOMETRY_ANALYSIS', '来源更新');
    },
  },
  {
    name: 'CB-13 契约：manifest 9 项 / RUN_ORDER 9 项；gating.js 新 y_sug、campbellGating 新算法、riser/riserDreq 冻结哈希；optionalInputs 新参数',
    fn: () => {
      assert(CALC_MANIFEST.length === 9 && CALC_MANIFEST.map(c => c.id).join(',') === 'shrinkage,gating,riser,yield,chill,sandbox,machining,charge,shakeout', 'manifest 9 项顺序');
      assert(RUN_ORDER.length === 9 && RUN_ORDER.indexOf('riser') < RUN_ORDER.indexOf('gating'), 'RUN_ORDER 9 项');
      const hGating = sha256('calcs/gating.js');
      const hCamp = sha256('calcs/campbellGating.js');
      const hGeom = sha256('calcs/campbellGeometry.js');
      assert(hGating === 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7', `calcs/gating.js 哈希（实际 ${hGating}）`);
      assert(hCamp === '94ce4435e0572cdb4108990c17ff211c80f1fe57132a56b5fe47d6866e41aa1e', `calcs/campbellGating.js 哈希（实际 ${hCamp}）`);
      assert(hGeom === 'f8c35637b5de531cc01c48ca30a03dd03c15bd37a14387b2b00f7b2a97f13fd2', `calcs/campbellGeometry.js 哈希（实际 ${hGeom}）`);
      assert(sha256('calcs/riser.js') === '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a', 'calcs/riser.js 哈希未变');
      assert(sha256('calcs/riserDreq.js') === 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8', 'calcs/riserDreq.js 哈希未变');
      const gM = getCalcManifest('gating');
      for (const [param, input] of [
        ['process.gatingMode', 'gatingMode'], ['process.campbellGateCount', 'campbellGateCount'], ['process.campbellGateThk', 'campbellGateThk'],
        ['process.campbellProductRatio', 'campbellProductRatio'], ['process.campbellWeightMode', 'campbellWeightMode'],
        ['process.campbellSprueShape', 'campbellSprueShape'], ['process.campbellRunnerShape', 'campbellRunnerShape'],
        ['process.campbellSprueThk', 'campbellSprueThk'], ['process.campbellLocalWall', 'campbellLocalWall'],
      ]) {
        const it = gM.optionalInputs.find(p => p.param === param);
        assert(it && it.input === input, `gating optionalInputs 应含 ${param}`);
      }
      assert(!gM.optionalInputs.some(p => p.param === 'process.campbellRunnerH'), 'campbellRunnerH 不再参与计算/声明');
      assert(!gM.optionalInputs.some(p => p.param === 'process.campbellSprueAspect'), '宽厚比输入已从 manifest 移除');
    },
  },
  {
    name: 'CB-14 英文界面：Campbell 结果页标题/新输入/披露为英文，无中文残留、无 undefined/NaN',
    fn: () => {
      try {
        loadBase({ mode: 'campbell' });
        const g = calcGating();
        i18n.setLocale('en-US');
        const html = renderHtml(g);
        assert(html.includes('Campbell Gating System Design'), 'EN 标题');
        assert(html.includes('Simplified quick calc · engineering reference'), 'EN 方法徽标');
        assert(html.includes('Physical ingates per casting'), 'EN gate count 标签');
        assert(html.includes('Auto'), 'EN Auto 标识');
        assert(html.includes('Simplified quick calculation based on Campbell') && html.includes('must not be mixed with classic gating system results'), 'EN 披露');
        assert(html.includes('Fixed base ratio 1:1:4'), 'EN 固定比例');
        assert(!/undefined|NaN/.test(html), 'EN 无 undefined/NaN');
        const sec = html.slice(html.indexOf('data-campbell-section'));
        assert(!/[一-鿿]/.test(sec), `EN Campbell 区不应残留中文：${(sec.match(/[一-鿿]+/g) || []).slice(0, 12).join(',')}`);
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
];
