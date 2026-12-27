// ============================================================
// Campbell 结果页结构与参数边界（336 契约 → 任务343 新算法重写）
//   336-01 结果页：计算条件移入默认折叠详细信息（5 项），主界面含新算法输入；
//           方法披露在详细信息与来源之后最底部。
//   336-02 英文结果页：全英文、无中文残留、无 undefined/NaN。
//   336-03 兼容与回归边界：默认/旧项目；换 STL 保留 Campbell 参数；yieldSug/line/RH/method 不改变 Campbell。
// ============================================================
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { MATERIALS as GATING_MATS } from '../calcs/gating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import * as i18n from '../js/i18n/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const setP = (path, v) => proj.set(path, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const MATKEY = '灰铁(HT)';

function loadBase({ mode = 'campbell' } = {}) {
  proj.reset();
  proj.set('material.family', '灰铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.liquidDensity', GATING_MATS[MATKEY].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS['灰铁'].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.yieldSug', GATING_MATS[MATKEY].y_sug, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.blankWeightKg', 46.8, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', 46.8, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', 67, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('geometry.size', [100, 50, 50], SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', 37.5, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('production.cavities', 2, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.pourPos', '顶注', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  if (mode === 'campbell') { setP('process.gatingMode', 'campbell'); setP('process.campbellWeightMode', 'ratio'); }
}
const calcGating = () => getCalcManifest('gating').calculate({});
const renderCg = () => {
  const g = calcGating();
  const c = stub();
  renderResultsCenter(c, { gating: g }, { ctx: {}, active: 'gating' });
  return { g, html: c.innerHTML };
};
const tableSlice = (html) => {
  const start = html.indexOf('data-cg-input-reuse');
  const end = html.indexOf('</table>', start);
  return start >= 0 && end > start ? html.slice(start, end) : '';
};

export const tests = [
  {
    name: '336-01 结果页：计算条件在默认折叠详细信息（5 项）；主界面含产品占比/形状/局部壁厚；方法说明在最底部',
    fn: () => {
      loadBase({ mode: 'campbell' });
      const { html } = renderCg();
      const idxDetails = html.indexOf('data-cg-details');
      const idxAdv = html.indexOf('data-cg-adv');
      const idxReuse = html.indexOf('data-cg-input-reuse');
      const idxCondHead = html.indexOf('data-cg-conditions');
      const idxDisc = html.indexOf('data-cg-disclosure');
      const idxSource = html.indexOf('Campbell 浇注系统结果来自公共纯函数');
      assert(idxDetails > 0 && idxReuse > idxDetails && idxCondHead > idxDetails && idxAdv > idxDetails, '计算条件/高级参数位于 details 内');
      assert(html.indexOf('<details class="dc-adv-detail" data-cg-details>') >= 0 && !/<details class="dc-adv-detail" data-cg-details[^>]*\bopen\b/.test(html), '详细信息默认折叠');
      const main = html.slice(0, idxDetails);
      assert(!main.includes('data-cg-input-reuse'), '主界面无关键输入表');
      assert(main.includes('id="dc_cgProductRatio"') && main.includes('id="dc_cgSprueShape"') && main.includes('id="dc_cgRunnerShape"') && main.includes('id="dc_cgSprueThk"') && main.includes('id="dc_cgGateCount"'), '主界面含产品重量占比/形状/长条形厚度/口数输入');
      assert(main.includes('data-cg-localwall-used') && main.includes('data-edit-param="process.campbellLocalWall"'), '局部壁厚只读展示并指向参数面板唯一编辑入口');
      assert(!main.includes('id="dc_cgLocalWall"') && !main.includes('id="dc_cgGateThk"') && !main.includes('id="dc_cgSprueAspect"'), '局部壁厚无第二输入；厚度只在高级调整；无宽厚比');
      assert(!main.includes('dc_cgRunnerH'), '旧横浇道高度输入移除');
      const tbl = tableSlice(html);
      const rowKeys = [...tbl.matchAll(/<tr data-cg-input="([^"]+)"/g)].map(m => m[1]);
      assert(rowKeys.join(',') === 'family,weight,wall,cavities,liquidDensity', `计算条件应为 5 项（实际 ${rowKeys.join(',')}）`);
      assert((tbl.match(/data-cg-source="/g) || []).length >= 5, '保留五行数据来源');
      const edits = [...tbl.matchAll(/data-edit-param="([^"]+)"/g)].map(m => m[1]);
      assert(edits.join(',') === 'material.family,geometry.blankWeightKg,process.wallUsed,production.cavities', `保留 4 个修改入口（实际 ${edits.join(',')}）`);
      assert(/data-cg-conditions[^>]*>[^<]*计算条件/.test(html), '详细信息内标题为计算条件');
      assert(html.includes('基于 Campbell 思想的简化速算（工程参考）；与经典浇注系统结果不可混拼。'), '方法说明新文案');
      assert(!html.includes('非 Campbell 原著完整方法'), '方法说明不得含旧否定句');
      assert(idxDisc > idxDetails && idxDisc > idxAdv && idxDisc > idxSource, '方法说明在详细信息与来源之后最底部');
      const rest = html.slice(idxDisc);
      assert(/data-cg-disclosure/.test(rest) && /class="field-hint"/.test(html.slice(Math.max(0, idxDisc - 80), idxDisc + 10)), '方法说明保留 data-cg-disclosure 且低权重');
      assert(!tbl.includes('data-cg-input="gateCount"') && !tbl.includes('data-cg-input="gateThk"'), '计算条件不重复 Campbell 专属输入');
      assert(!/undefined|NaN/.test(html), '渲染无 undefined/NaN');
    },
  },
  {
    name: '336-02 英文结果页：新英文披露、Conditions/Details、无中文残留、无 undefined/NaN',
    fn: () => {
      try {
        loadBase({ mode: 'campbell' });
        i18n.setLocale('en-US');
        const { html } = renderCg();
        assert(html.includes('Simplified quick calculation based on Campbell') && html.includes('(engineering reference)') && html.includes('must not be mixed with classic gating system results'), '英文披露');
        assert(!html.includes('not the complete original Campbell method'), '英文不得出现旧否定句');
        const sec = html.slice(html.indexOf('data-campbell-section'));
        assert(sec.includes('Conditions') && sec.includes('Details'), '英文计算条件/详细信息');
        assert(!/[一-鿿]/.test(sec), `英文 Campbell 区无中文残留：${(sec.match(/[一-鿿]+/g) || []).slice(0, 8).join(',')}`);
        const tbl = tableSlice(html);
        assert((tbl.match(/<tr data-cg-input="/g) || []).length === 5, '英文计算条件 5 项');
        assert(!/undefined|NaN/.test(html), '英文渲染无 undefined/NaN');
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
  {
    name: '336-03 兼容与回归边界：默认/旧项目；换 STL 保留非模型 Campbell 参数、清空局部壁厚；yieldSug/line/RH/method 不改变 Campbell；method 仍驱动 machining',
    fn: () => {
      const def = proj.defaultProject();
      assert(def.process.campbellRunnerH.v === 0, '旧 runnerH 字段保留默认 0（不参与计算）');
      assert(def.process.campbellProductRatio.v === 0 && def.process.campbellWeightMode.v === 'actual' && def.process.campbellSprueShape.v === 'slot' && def.process.campbellRunnerShape.v === '' && def.process.campbellSprueThk.v === 0 && def.process.campbellLocalWall.v === 0 && def.process.riserVcByHs.v.length === 0, '新 Campbell 参数默认（默认方式A）');
      assert(def.material.yieldSug.v === 80 && def.production.line.v === '不指定' && def.production.cavities.v === 1 && def.production.method.v === '不指定' && def.process.riserHeight.v === 0, '默认字段值');
      const old = { process: { pourPos: { v: '中注', src: 'user_input', conf: 'user_confirmed', editable: true } }, material: { yieldSug: { v: 72, src: 'user_input', conf: 'user_confirmed', editable: true } }, production: { line: { v: '垂直线', src: 'user_input', conf: 'user_confirmed', editable: true } } };
      const merged = proj.mergeDeep(proj.defaultProject(), old);
      assert(merged.process.gatingMode.v === 'classic' && merged.material.yieldSug.v === 72 && merged.production.line.v === '垂直线' && merged.process.campbellProductRatio.v === 0 && merged.process.campbellWeightMode.v === 'actual' && merged.process.campbellRunnerShape.v === '' && merged.process.campbellSprueThk.v === 0 && merged.process.riserVcByHs.v.length === 0, '旧项目保留旧值并补新默认');
      loadBase({ mode: 'campbell' });
      setP('process.campbellProductRatio', 75); setP('process.campbellLocalWall', 25); setP('process.campbellSprueShape', 'circle'); setP('process.campbellRunnerShape', 'flat');
      const g0 = calcGating();
      const m0 = getCalcManifest('machining').calculate();
      setP('material.yieldSug', 40); setP('production.line', '水平线'); setP('process.riserHeight', 100);
      const g1 = calcGating();
      assert(JSON.stringify(g0) === JSON.stringify(g1), 'yieldSug/line/riserHeight 不改变 Campbell 结果');
      setP('production.method', '砂型 · 手工造型');
      const g2 = calcGating();
      const m1 = getCalcManifest('machining').calculate();
      assert(JSON.stringify(g0) === JSON.stringify(g2), 'production.method 不改变 Campbell 结果');
      assert(m0.methodLabel === '砂型 · 机器造型/壳型' && near(m0.min, 0.7) && near(m0.max, 1.4), 'machining 默认保持');
      assert(m1.methodLabel === '砂型 · 手工造型' && near(m1.min, 1) && near(m1.max, 2), 'machining 随 method 变化');
      setP('production.cavities', 2);
      proj.set('geometry.volumeCm3', 67, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.clearStlBoundData();
      assert(proj.getV('material.yieldSug') === 40 && proj.getV('production.line') === '水平线' && proj.getV('production.cavities') === 2 && proj.getV('process.campbellProductRatio') === 75 && proj.getV('process.campbellSprueShape') === 'circle' && proj.getV('process.campbellRunnerShape') === 'flat', 'clearStlBoundData 保留非模型相关 Campbell 参数/生产字段');
      assert(proj.getV('process.campbellLocalWall') === 0 && proj.get('process.campbellLocalWall').src === 'DEFAULT', '换 STL 清空旧模型手动局部壁厚并恢复自动识别（新模型不得带入旧值）');
    },
  },
];
