// ============================================================
// 任务353 · Campbell 结果展示增加两张工程参考示意图（fig7 整体参考 / fig8 偏置式浇口杯）
// 只锁：图源逐字提取与注册表、共享折叠/弹窗复用、两入口展示位置、
//       仅 Campbell 模式显示、默认折叠不内联 SVG、中英词条、计算核心未改。
// 真实浏览器交互（展开/弹窗/放大/下载/移动端/英文/重算/切换模式）由 browser_phase353_test.mjs 覆盖。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { MATERIALS } from '../calcs/gating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { PROCESS_FIGURES, PROCESS_FIGURE_KEYS } from '../js/views/processFiguresData.js';
import { figureAccordion } from '../js/views/processFigures.js';
import * as i18n from '../js/i18n/index.js';
import EN from '../js/i18n/en-US.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const sha = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const assert = (c, m) => { if (!c) throw new Error(m); };
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const setP = (p, v) => proj.set(p, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);

const BOUNDARY = '以下为坎贝尔方法的工程结构参考，用于辅助理解浇注系统布局，不代表当前计算结果的实际结构尺寸或完整设计验证。';
/* 提取产物指纹（extract_figures_353.mjs 输出，见任务目录 figures_353.json） */
const FIG7_SVG_SHA = '618a632c420f57ab79d69bb4d0c80bc5705d9f905fb681f6cbe5871298ebe97d';
const FIG7_DL_SHA = 'c962f4c58d1f0fa85f0bac17070f736963182ab2104720cc93af1e2c9ade7b2e';
const FIG8_SVG_SHA = '09f2a3b410a1a1ce12b648bf6ccd4bf91f43291240c2d7f9fd840cb241503796';
/* fig8 图面本体指纹（去掉 <style> 内容、根节点去掉作用域 class 后）：锁定绘图未改，与样式作用域化无关 */
const FIG8_BODY_SHA = '6b0b57ce3708e548f3c0bd88df5dfacfd9949dd907f33181872c91579c70df41';
/* fig8 源图 <style> 块指纹：把作用域前缀去掉后必须与源图逐字一致（只加选择器前缀，不改任何声明） */
const FIG8_STYLE_SHA = 'b035809c9f11645ee26675d3f56ee67f438bcf48e009c3f6b64d908f8b0d465d';
const shaText = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

function loadBase({ mat = '灰铁', mode = 'campbell', localWall, weightMode = 'ratio', withHotspotMc = false } = {}) {
  proj.reset();
  proj.set('material.family', mat, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  const matKey = { '灰铁': '灰铁(HT)', '球铁': '球铁(QT)', '铝合金': '铝合金(Al)' }[mat] || '灰铁(HT)';
  proj.set('material.liquidDensity', MATERIALS[matKey].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS[mat].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', 10, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', 10 / RISER_MATERIALS[mat].rho * 1000, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', 20, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('production.cavities', 1, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('hotspots.status', 'NO_HOTSPOT', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  setP('process.mcHotspot', 15);
  setP('process.riserShape', 'cyl');
  setP('process.gatingMode', mode);
  if (mode === 'classic') {
    setP('process.pourPos', '顶注'); setP('process.Ho', 150); setP('process.ph', 100);
  } else {
    setP('process.campbellWeightMode', weightMode);
    setP('process.campbellSprueShape', 'slot');
    setP('process.campbellGateCount', 4);
    if (localWall !== undefined) setP('process.campbellLocalWall', localWall);
  }
  if (withHotspotMc && mode === 'campbell') {
    proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
    proj.set('hotspots.items', [{ id: 1, mc: 15 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  }
}
const render = (res, active = 'gating') => {
  const c = stub();
  renderResultsCenter(c, res, { ctx: {}, active });
  return c.innerHTML;
};
const campbellHtml = (opts = {}) => {
  loadBase({ mode: 'campbell', weightMode: 'ratio', ...opts });
  const g = getCalcManifest('gating').calculate({});
  assert(g && g.G_theory_mm2 > 0 && !g.blocked, 'Campbell 前置计算失败');
  return render({ gating: g }, 'gating');
};
/** 取 `<details ... data-fig-fold="key" ...>...</details>` 片段（嵌套 details 不交叉：本折叠内部无 details） */
function foldBlock(html, key) {
  const i = html.indexOf(`data-fig-fold="${key}"`);
  if (i < 0) return '';
  const start = html.lastIndexOf('<details', i);
  const end = html.indexOf('</details>', i);
  return start >= 0 && end > i ? html.slice(start, end + '</details>'.length) : '';
}

export const tests = [
  {
    name: '353-1 图源与注册表：fig7 双 SVG（立体+截面原文）逐字保留；fig8 单 SVG 图面逐字、原 style 仅作用域化；无外部依赖；ID 全表唯一',
    fn: () => {
      assert(PROCESS_FIGURE_KEYS.length === 8 && PROCESS_FIGURE_KEYS.join(',') === 'fig1,fig2,fig3,fig4,fig5,fig6,fig7,fig8', '注册表应为 fig1–fig8');
      const f7 = PROCESS_FIGURES.fig7, f8 = PROCESS_FIGURES.fig8;
      for (const [k, f] of [['fig7', f7], ['fig8', f8]]) {
        assert(f && f.key === k && f.title && f.filename && f.filename.endsWith('.svg') && /[一-龥]/.test(f.filename), `${k} 字段/中文文件名缺失`);
        assert(f.disclaimer === BOUNDARY, `${k} 限定说明须为任务指定边界句`);
        assert(f.notes && f.notes.includes('图示内容'), `${k} 需有简短图示说明`);
        assert(/<svg[\s\S]*<\/svg>/.test(f.svg), `${k} 原始 SVG 缺失`);
      }
      /* fig7 = bottom-gating-system.html 的两个 <svg> 原文（立体图 1800×900 + 截面图 1032×790） */
      assert((f7.svg.match(/<svg\b/g) || []).length === 2 && (f7.svg.match(/<\/svg>/g) || []).length === 2, 'fig7 应为两张原始 SVG');
      assert(f7.svg.includes('viewBox="0 0 1800 900"') && f7.svg.includes('viewBox="0 0 1032 790"'), 'fig7 两图 viewBox 保留');
      assert(f7.svg.includes('底注顶浇系统立体图') && f7.svg.includes('底注顶浇系统截面图'), 'fig7 原图 aria-label 保留');
      for (const txt of ['偏置阶梯', '浇口盆', '正确锥度', '直浇道', '无浇口窝', '锥形', '横浇道', '最高点冒口', '上箱铸件', '上箱内浇道', '塞棒', '上箱型腔']) {
        assert(f7.svg.includes(txt), `fig7 原图文字缺失：${txt}`);
      }
      assert(f7.svg.includes('<marker id="ah"') && f7.svg.includes('<marker id="ah2"') && f7.svg.includes('<pattern id="hA"') && f7.svg.includes('<pattern id="hB"'), 'fig7 原图 defs（箭头/剖面线）逐字保留');
      /* fig8 = offset-sprue-cups.html 的单个 <svg> 原文（含原 <style> 与 (a)(b)(c)） */
      assert((f8.svg.match(/<svg\b/g) || []).length === 1 && f8.svg.includes('viewBox="0 0 1536 873"'), 'fig8 应为单张原始 SVG');
      assert(f8.svg.includes('aria-label="偏置式浇口杯侧视图与俯视图"'), 'fig8 原图 aria-label 保留');
      assert(f8.svg.includes('>(a)<') && f8.svg.includes('>(b)<') && f8.svg.includes('>(c)<'), 'fig8 原图 (a)(b)(c) 标注保留');
      assert((f8.svg.match(/<text\b/g) || []).length === 3, 'fig8 仅保留原图 3 个标注，不擅自添加文字/尺寸/角度');
      assert(f8.svg.includes('<style>') && f8.svg.includes('.ct-fig-cup .o{fill:none;stroke:#464646'), 'fig8 原内嵌样式保留（不改绘图）');
      assert(f8.svg.startsWith('<svg class="ct-fig-cup" viewBox="0 0 1536 873"'), 'fig8 根节点作用域类 ct-fig-cup（样式限定在本图内，不泄漏到页面）');
      assert((f8.svg.match(/\.ct-fig-cup \.(o|w|h|c|cl|s)\{/g) || []).length === 6, 'fig8 6 条原单字母类规则全部限定作用域');
      assert(shaText(f8.svg.match(/<style>[\s\S]*?<\/style>/)[0].replace(/\.ct-fig-cup \./g, '.')) === FIG8_STYLE_SHA, 'fig8 样式声明须与源图逐字一致（仅选择器加作用域前缀）');
      assert(!/\n\s*\.(o|w|h|c|cl|s)\{/.test(f8.svg.match(/<style>[\s\S]*?<\/style>/)[0].replace(/\.ct-fig-cup \.(o|w|h|c|cl|s)\{/g, '')), 'fig8 不得残留未作用域化的单字母类规则');
      assert(shaText(f8.svg.replace(/<style>[\s\S]*?<\/style>/, '<style></style>').replace(/^<svg class="ct-fig-cup"/, '<svg')) === FIG8_BODY_SHA, 'fig8 图面本体（除样式作用域化外）须与源图逐字一致');
      assert(!/[一-龥]/.test(f8.svg.replace(/aria-label="[^"]*"/g, '')), 'fig8 原图无中文文字标注（不擅自添加尺寸/角度/文字）');
      /* 指纹：与提取脚本产物一致（防止后续被误改几何/文字） */
      assert(shaText(f7.svg) === FIG7_SVG_SHA, 'fig7.svg 指纹与提取产物不一致');
      assert(shaText(f8.svg) === FIG8_SVG_SHA, 'fig8.svg 指纹与提取产物不一致');
      assert(f7.downloadSvg && shaText(f7.downloadSvg) === FIG7_DL_SHA, 'fig7.downloadSvg 指纹不一致');
      assert(f7.downloadSvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1714"') && (f7.downloadSvg.match(/<svg\b/g) || []).length === 3, 'fig7 下载版须为单根嵌套 SVG（外层 + 两原图）');
      assert(f8.downloadSvg === undefined, 'fig8 单根 SVG 直接下载，无需 downloadSvg');
      /* 无外部资源依赖（离线可显示） */
      for (const [k, f] of [['fig7', f7], ['fig8', f8]]) {
        const s = f.svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
        assert(!/https?:\/\//i.test(s), `${k} 不得含外部 URL`);
        assert(!/xlink:href|<image\b|<script\b|@import/i.test(f.svg), `${k} 不得引用外部图片/脚本`);
        assert(!/href="(?!#)/i.test(f.svg), `${k} 不得有非锚点 href`);
      }
      /* 全表 ID 唯一（8 张图） */
      const ids = [];
      for (const k of PROCESS_FIGURE_KEYS) for (const m of PROCESS_FIGURES[k].svg.matchAll(/id="([^"]+)"/g)) ids.push(m[1]);
      assert(new Set(ids).size === ids.length, `八图 SVG ID 重复：${ids.join(',')}`);
      for (const k of ['fig7', 'fig8']) assert(!/href="#fig/.test(PROCESS_FIGURES[k].svg), `${k} 不得使用 SPA hash 锚点`);
    },
  },
  {
    name: '353-2 折叠入口复用 266 figureAccordion：清晰标题、默认折叠、展开前无 SVG、边界说明同句、大图入口同套',
    fn: () => {
      const h7 = figureAccordion('fig7'), h8 = figureAccordion('fig8');
      assert(h7.includes('data-fig-fold="fig7"') && h8.includes('data-fig-fold="fig8"'), '折叠属性缺失');
      assert(h7.includes('坎贝尔浇注系统整体参考') && h8.includes('坎贝尔推荐的偏置式浇口杯结构'), '折叠标题不符任务指定标题');
      for (const [k, h] of [['fig7', h7], ['fig8', h8]]) {
        assert(!/<details[^>]*\sopen\b/.test(h), `${k} 不得默认展开`);
        assert(!/<svg/i.test(h), `${k} 默认折叠不得内联 SVG`);
        assert(h.includes('data-fig-preview') && h.includes(`data-figure-open="${k}"`), `${k} 缺少缩略图/大图入口`);
        assert(h.includes('展开查看工艺示意') && h.includes('查看大图 / 下载 SVG'), `${k} 未复用统一入口文案`);
        assert(h.includes(BOUNDARY), `${k} 折叠内缺少任务指定边界说明`);
      }
      assert(h7.includes('立体示意与截面示意') && h8.includes('(a)(b)(c)'), '两张图副标题未说明图面内容');
    },
  },
  {
    name: '353-3 独立 Campbell 工具位置：fig7 跟随总体结果卡、fig8 跟随直浇道卡内直浇道说明（同一 figureAccordion，无第二套逻辑）',
    fn: () => {
      const iv = read('js/views/campbellGatingView.js');
      assert(iv.includes("import { figureAccordion } from './processFigures.js';"), '独立工具须复用 processFigures.figureAccordion');
      assert(!iv.includes('<svg') && !iv.includes('ct-fig-overlay'), '独立工具不得内联 SVG 或另建弹窗');
      const iSummary = iv.indexOf('data-cg-group="summary"'), iProduct = iv.indexOf('data-cg-group="product"');
      const summaryBlock = iv.slice(iSummary, iProduct);
      assert(summaryBlock.indexOf("figureAccordion('fig7')") > summaryBlock.indexOf('id="cg_head"'), 'fig7 应位于总体结果卡内、#cg_head 之后');
      const iSprue = iv.indexOf('data-cg-group="sprue"'), iRunner = iv.indexOf('data-cg-group="runner"');
      const sprueBlock = iv.slice(iSprue, iRunner);
      const iHelp = sprueBlock.indexOf('data-cg-sprue-help');
      assert(iHelp > 0 && sprueBlock.indexOf("figureAccordion('fig8')") > iHelp, 'fig8 应位于直浇道结果卡内、直浇道说明折叠之后');
      assert((iv.match(/figureAccordion\('fig7'\)/g) || []).length === 1 && (iv.match(/figureAccordion\('fig8'\)/g) || []).length === 1, 'fig7/fig8 各仅一处入口');
      assert(!iv.includes("figureAccordion('fig1'") && !iv.includes("figureAccordion('fig6'"), '独立工具不涉及经典浇注四图');
      assert(!/figureAccordion\('fig[78]'\)[\s\S]{0,80}\?/.test(iv), '图示入口不依赖条件渲染分支（工具本身即 Campbell 模式）');
    },
  },
  {
    name: '353-4 设计中心：Campbell 结果两图显示（总体结果后 / 浇道三卡组后），经典模式与阻断态不显示；默认折叠无 SVG；英文无中文残留',
    fn: () => {
      const html = campbellHtml();
      const sec = html.slice(html.indexOf('data-campbell-section'));
      assert(sec.includes('data-fig-fold="fig7"') && sec.includes('data-fig-fold="fig8"'), 'Campbell 结果区缺少 fig7/fig8');
      assert((sec.match(/data-fig-fold="fig7"/g) || []).length === 1 && (sec.match(/data-fig-fold="fig8"/g) || []).length === 1, 'fig7/fig8 各只出现一次');
      assert(!/<details[^>]*data-fig-fold="fig[78]"[^>]*\bopen\b/.test(sec), 'fig7/fig8 必须默认折叠');
      assert(!/<svg/i.test(sec), '默认折叠不得内联 SVG');
      /* 位置：fig7 在核心 4 卡之后、总重计算方式之前；fig8 在浇道三卡组之后、详细信息之前 */
      const iCore = sec.indexOf('data-cg-core'), i7 = sec.indexOf('data-fig-fold="fig7"');
      const iPick = sec.indexOf('data-cg-method-pick'), iAreas = sec.indexOf('class="dc-gating-areas"');
      const i8 = sec.indexOf('data-fig-fold="fig8"'), iDet = sec.indexOf('data-cg-details');
      const i8det = sec.lastIndexOf('<details', i8);
      assert(iCore > 0 && i7 > iCore && i7 < iPick, 'fig7 必须在核心结果卡之后、总重计算方式之前');
      assert(iAreas > 0 && i8 > iAreas && i8 < iDet && i8det > iAreas, 'fig8 必须在浇道三卡组之后、详细信息之前');
      const areasBlock = sec.slice(iAreas, i8det);
      assert(areasBlock.includes('data-cg-sprue-box') && areasBlock.includes('data-cg-runner-box') && areasBlock.includes('data-cg-ingate-box'), '三卡组保留直/横/内三卡');
      assert(!areasBlock.includes('data-fig-fold'), 'fig8 不得塞进三卡组网格内部（三卡直接子级保持 sprue/runner/ingate）');
      assert(/<\/div>\s*<\/div>\s*$/.test(areasBlock.trimEnd()), 'fig8 紧随三卡组外层 div 关闭之后');
      assert(!/data-fig-fold="fig(1|2|3|4|5|6)"/.test(sec), 'Campbell 结果区不混入经典六图');
      const b7 = foldBlock(sec, 'fig7'), b8 = foldBlock(sec, 'fig8');
      assert(b7.includes('坎贝尔浇注系统整体参考') && b8.includes('坎贝尔推荐的偏置式浇口杯结构'), '设计中心折叠标题');
      assert(b7.includes(BOUNDARY) && b8.includes(BOUNDARY), '设计中心折叠内边界说明');
      /* 经典模式：两图均不显示，经典四图保留 */
      loadBase({ mode: 'classic' });
      const gc = getCalcManifest('gating').calculate({});
      assert(gc && Number.isFinite(gc.G), '经典浇注前置计算失败');
      const hClassic = render({ gating: gc }, 'gating');
      assert(!/data-fig-fold="fig[78]"/.test(hClassic), '经典浇注模式不得显示 fig7/fig8');
      assert(!hClassic.includes('坎贝尔浇注系统整体参考') && !hClassic.includes('坎贝尔推荐的偏置式浇口杯结构'), '经典模式不得出现 Campbell 参考图标题');
      for (const k of ['fig1', 'fig2', 'fig3', 'fig6']) assert(hClassic.includes(`data-fig-fold="${k}"`), `经典模式 ${k} 保留`);
      /* 阻断态（方式A无有效冒口）：无最终结果 → 不显示 */
      loadBase({ mode: 'campbell', weightMode: 'actual' });
      const gb = getCalcManifest('gating').calculate({});
      assert(gb && gb.blocked, '阻断前置');
      const hBlocked = render({ gating: gb }, 'gating');
      assert(hBlocked.includes('data-cg-blocked="1"') && !/data-fig-fold="fig[78]"/.test(hBlocked), '阻断态不显示工程参考图');
      /* 英文：可读文本无中文残留；两图入口文案本地化 */
      i18n.setLocale('en-US');
      try {
        const hEn = campbellHtml();
        const secEn = hEn.slice(hEn.indexOf('data-campbell-section'));
        assert(/<details class="ct-fig-fold" data-fig-fold="fig7">/.test(secEn) && secEn.includes('Campbell gating system overall reference'), '英文 fig7 标题');
        assert(secEn.includes('Offset sprue cup structure recommended by Campbell'), '英文 fig8 标题');
        assert(secEn.includes('does not represent the actual structural dimensions or a complete design verification of the current calculation results'), '英文边界说明');
        assert(!/[一-鿿]/.test(secEn), `英文 Campbell 区残留中文：${(secEn.match(/[一-鿿]+/g) || []).slice(0, 8).join(',')}`);
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
  {
    name: '353-5 共享复用与单源：同一注册表/同一弹窗/同一下载；fig7 下载用单根 downloadSvg；弹窗标题/限定走 tr()；样式仅追加堆叠间距',
    fn: () => {
      const js = read('js/views/processFigures.js');
      assert((js.match(/export function openProcessFigure/g) || []).length === 1 && js.includes("id = 'ct-fig-overlay'") && js.includes('document.body.appendChild(overlay)'), '保持 body 级单例弹窗（不新建第二套）');
      assert(js.includes('new Blob([fig.downloadSvg || fig.svg]'), '下载必须优先用 downloadSvg（fig7 合法单根 SVG）');
      assert(js.includes('a.download = fig.filename'), '下载文件名沿用注册表 filename');
      assert(js.includes("overlay.querySelector('#ct-fig-title').textContent = tr(fig.title)") && js.includes("overlay.querySelector('#ct-fig-disclaimer').textContent = tr(fig.disclaimer)"), '弹窗标题/限定说明走 tr()（既有六图无英文词条时原样中文，行为不变）');
      assert(js.includes('function hydrateFigureFold') && js.includes('viewer.innerHTML = fig.svg'), '展开时才注入 SVG 机制保留');
      /* 两视图不复制图源/样式 */
      const rc = read('js/views/resultsCenter.js'), iv = read('js/views/campbellGatingView.js');
      assert(!rc.includes('<svg') && !iv.includes('<svg'), '视图不得直接内联 SVG');
      assert(!rc.includes('ct-fig-overlay') && !iv.includes('ct-fig-overlay'), '视图不得各自实现弹窗');
      const rcg = rc.slice(rc.indexOf('function campbellGatingSection'), rc.indexOf('function yieldSection'));
      assert(rcg.includes("figureAccordion('fig7')") && rcg.includes("figureAccordion('fig8')"), '设计中心仅在 campbellGatingSection 放两图');
      const classicG = rc.slice(rc.indexOf('function gatingSection('), rc.indexOf('function cgSrcTag('));
      assert(!classicG.includes("figureAccordion('fig7')") && !classicG.includes("figureAccordion('fig8')"), '经典 gatingSection 不得含 fig7/fig8');
      /* 样式：仅追加双 SVG 堆叠间距，未改原有折叠/弹窗规则 */
      const css = read('css/app.css');
      assert(css.includes('.ct-fig-svg svg + svg, .ct-fig-fold-preview svg + svg { margin-top: 10px; }'), '缺少 fig7 双图堆叠间距规则');
      assert(css.includes('.ct-fig-svg svg { display: block; width: 100%; height: auto; min-width: 640px; }'), '既有弹窗图规则不得改');
      assert(css.includes('max-width: 580px') && css.includes('.ct-fig-fold-preview svg {'), '既有折叠预览规则不得改');
    },
  },
  {
    name: '353-6 英文词条：5 条新中文 key 均有英文且无中文残留',
    fn: () => {
      const keys = [
        '坎贝尔浇注系统整体参考',
        '底注顶浇系统立体示意与截面示意：各组成部分及相对位置。',
        BOUNDARY,
        '坎贝尔推荐的偏置式浇口杯结构',
        '偏置式浇口杯三个视图 (a)(b)(c) 的结构示意。',
      ];
      for (const k of keys) {
        const v = EN[k];
        assert(typeof v === 'string' && v.length > 0 && !/[一-鿿]/.test(v), `英文词条缺失或含中文：${k}`);
      }
      const EN7 = EN['坎贝尔浇注系统整体参考'], EN8 = EN['坎贝尔推荐的偏置式浇口杯结构'];
      assert(EN7 !== EN8 && /Campbell/i.test(EN7) && /sprue cup/i.test(EN8), '两图英文标题须可区分且语义正确');
    },
  },
  {
    name: '353-7 计算保护：Campbell/经典浇注/冒口/清单核心文件 SHA256 与任务352基线逐字节一致',
    fn: () => {
      const baseline = {
        'calcs/campbellGating.js': '94ce4435e0572cdb4108990c17ff211c80f1fe57132a56b5fe47d6866e41aa1e',
        'calcs/campbellGeometry.js': 'f8c35637b5de531cc01c48ca30a03dd03c15bd37a14387b2b00f7b2a97f13fd2',
        'calcs/gating.js': 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7',
        'calcs/riser.js': '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a',
        'calcs/riserDreq.js': 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8',
        'calcs/calcManifest.js': 'e5df1e904566e76fece04124a4cdb8813b687d059f7dedf08f5813b00487e9b2',
      };
      for (const [f, h] of Object.entries(baseline)) assert(sha(f) === h, `核心文件被改动：${f}`);
    },
  },
];
