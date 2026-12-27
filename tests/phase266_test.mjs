// ============================================================
// 266.txt · 场景化单图折叠入口 + 工程说明收敛
// 只锁入口位置/折叠/说明；不重复 264 的图源与弹窗测试。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { figureAccordion } from '../js/views/processFigures.js';
import { PROCESS_FIGURES } from '../js/views/processFiguresData.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, '..', p), 'utf8');
const assert = (c, m) => { if (!c) throw new Error(m); };

export const tests = [
  {
    name: '266-1 六图独立折叠：问题式标题、默认关闭、展开前无 SVG',
    fn: () => {
      const titles = {
        fig1: '开放式内浇口应该怎样连接？', fig2: '封闭式内浇口应该怎样连接？',
        fig3: '横浇道末端为什么要设置延长段？', fig4: '冒口顶部凹槽是什么结构？',
        fig5: '冒口应该放在热节正上方吗？', fig6: '直浇道底部为什么要设置浇口窝？',
      };
      for (const [k, title] of Object.entries(titles)) {
        const html = figureAccordion(k);
        assert(html.includes(`data-fig-fold="${k}"`), `${k} 折叠属性缺失`);
        assert(html.includes(title), `${k} 标题不是问题式文案`);
        assert(!/<details[^>]*\sopen\b/.test(html), `${k} 不得默认展开`);
        assert(!/<svg/i.test(html), `${k} 展开前不得内联 SVG`);
        assert(html.includes('data-fig-preview') && html.includes('查看大图 / 下载 SVG'), `${k} 缺少预览/大图入口`);
        assert(!/图[1-6]\s*·/.test(html), `${k} 标题不得以图号为主名`);
      }
      assert(PROCESS_FIGURES.fig4.disclaimer.includes('不参与本计算器结果'), '图4 免责声明必须保留');
      assert(PROCESS_FIGURES.fig6.disclaimer.includes('常规砂型重力浇注参考'), '图6 限定必须保留');
    },
  },
  {
    name: '266-2 六图入口：浇注四图集中独立教学区、冒口图5/4集中；集中式图卡已取消（任务346布局更新）',
    fn: () => {
      const gv = read('js/views/gatingView.js');
      const rv = read('js/views/riserView.js');
      const rc = read('js/views/resultsCenter.js');
      const dc = read('js/views/designCenter.js');
      assert(![gv, rv, rc, dc].some(x => x.includes('figureCard(') || x.includes('figureButtons(')), '不得再使用集中式图卡/旧按钮');
      assert(gv.indexOf("figureAccordion('fig1')") > gv.indexOf('id="g_ig_area"') && gv.indexOf("figureAccordion('fig2')") > gv.indexOf('id="g_ig_area"'), '图1/2 未靠近内浇口结果');
      assert(gv.indexOf("figureAccordion('fig3')") > gv.indexOf('id="g_runnerTrapNote"'), '图3 未靠近横浇道结果');
      assert(gv.indexOf("figureAccordion('fig6')") > gv.indexOf('id="g_sp_area"'), '图6 未靠近直浇道结果');
      assert(rv.indexOf("figureAccordion('fig4')") > rv.indexOf('id="r_results"'), '图4 未靠近冒口结果');
      assert(rv.indexOf("figureAccordion('fig5')") > rv.indexOf("figureAccordion('fig4')"), '图5 未放在冒口结果区域');
      /* 任务346：设计中心冒口图5在上、图4（顶凹槽）移到图5下方同区集中；浇注四图全部移出结果盒，
         统一到结果页靠下的独立「浇注系统结构说明」区域（默认折叠）。原“必须贴近各尺寸盒”的布局契约按新需求更新。 */
      const riserBlock = rc.slice(rc.indexOf('function riserSection'), rc.indexOf('function gatingTeachingHtml'));
      assert(riserBlock.includes("figureAccordion('fig5')") && riserBlock.includes("figureAccordion('fig4')") && riserBlock.indexOf("figureAccordion('fig5')") < riserBlock.indexOf("figureAccordion('fig4')"), '设计中心冒口教学图应在同一区且图5在前、图4（凹槽）在下');
      const teachFn = rc.slice(rc.indexOf('function gatingTeachingHtml()'), rc.indexOf('function gatingSection('));
      assert(["fig6", 'fig3', 'fig1', 'fig2'].every(k => teachFn.includes(`figureAccordion('${k}')`)), '四张浇注教学图应集中在 gatingTeachingHtml 独立教学区');
      const ingateBlock = rc.slice(rc.indexOf('function ingateBox'), rc.indexOf('function runnerBox'));
      const runnerBlock = rc.slice(rc.indexOf('function runnerBox'), rc.indexOf('function gatingTeachingHtml'));
      assert(!ingateBlock.includes('figureAccordion(') && !runnerBlock.includes('figureAccordion('), '任务346：图1/2/3/6 不得继续挤在浇道尺寸与截面各结果盒内');
      const gSec = rc.slice(rc.indexOf('function gatingSection('), rc.indexOf('function cgSrcTag('));
      assert(gSec.includes('${gatingTeachingHtml()}') && !gSec.includes('figureAccordion('), '浇注教学区独立挂载在结果页靠下位置');
      assert(rc.includes('data-gating-teaching') && /浇注系统结构说明/.test(rc), '独立教学区名称=浇注系统结构说明');
    },
  },
  {
    name: '266-3 工程说明：图5比例弱化、图6无百分比/窝径窝深常数',
    fn: () => {
      const f5 = PROCESS_FIGURES.fig5.notes;
      const f6 = PROCESS_FIGURES.fig6.notes;
      assert(!/一半以下/.test(f5), '图5 应删除“小于冒口直径一半”的硬比例');
      assert(/具体比例/.test(f5) && /材料、热节和工艺条件/.test(f5), '图5 应改为条件性说明');
      assert(!/31\.5|68\.5|40\.5|59\.5/.test(f6), '图6 不得保留水模拟百分比');
      assert(!/2\s*倍|2~3\s*倍/.test(f6), '图6 不得保留窝径/窝深倍数常数');
      assert(/定性佐证/.test(f6) && /不宜作为通用常数/.test(f6), '图6 必须弱化为定性参考');
      const f4 = figureAccordion('fig4');
      assert(/参考结构/.test(f4) && /不参与本计算器结果/.test(f4), '图4 必须说明参考结构且不参与计算');
      const f3 = figureAccordion('fig3');
      assert(/不宣称该结构必然消除湍流/.test(f3), '图3 必须明确不作必然消除湍流承诺');
    },
  },
  {
    name: '266-4 展开时才注入 SVG，点击图片仍打开 264 单例弹窗',
    fn: () => {
      const js = read('js/views/processFigures.js');
      assert(js.includes('function hydrateFigureFold') && js.includes('viewer.innerHTML = fig.svg'), '展开时必须注入共享 SVG');
      assert(js.includes('viewer.dataset.figureOpen = key'), '展开后的图片必须复用 data-figure-open');
      assert((js.match(/export function openProcessFigure/g) || []).length === 1, '不得建立第二套弹窗');
      assert(js.includes('data-fig-preview') && js.includes('hydrateFigureFold(details)'), '折叠入口必须绑定展开');
      const css = read('css/app.css');
      assert(css.includes('.ct-fig-fold-preview') && /max-width:\s*580px/.test(css), '图片必须限制最大宽度');
      assert(/width:\s*100%/.test(css) && /height:\s*auto/.test(css), '图片必须保持比例且不溢出');
    },
  },
];
