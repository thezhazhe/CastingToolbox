// ============================================================
// 264.txt · 六图接入 / 补缩位置壁厚 / 梯形几何
// 只锁本轮新增契约；不替代既有 R8 / R7 回归。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROCESS_FIGURES, PROCESS_FIGURE_KEYS } from '../js/views/processFiguresData.js';
import { calcTrapezoidRunner, defaultTrapezoidKind, TRAPEZOID_TYPES, applyRunnerSection } from '../js/views/gatingReference.js';
import { calcFeedingReference, renderRiserReferenceCards } from '../js/views/riserReference.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, '..', p), 'utf8');
const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t, m) => { if (!(Math.abs(a - b) <= t)) throw new Error(`${m}（期望 ${b}±${t}，实际 ${a}）`); };

export const tests = [
  {
    name: '264-A1 注册表完整、保留原始 SVG、中文文件名与限定说明（任务353 扩充为 8 张：fig1–fig6 + Campbell fig7/fig8）',
    fn: () => {
      /* 任务353：共享图示注册表新增 Campbell 结果区两张工程参考图 fig7/fig8；原六图全部断言保留并同样覆盖新增两图。 */
      assert(PROCESS_FIGURE_KEYS.length === 8, '必须正好八张图（fig1–fig6 + fig7/fig8）');
      const must = ['fig1', 'fig2', 'fig3', 'fig4', 'fig5', 'fig6', 'fig7', 'fig8'];
      for (const k of must) {
        const f = PROCESS_FIGURES[k];
        assert(f && f.key === k, `${k} 缺失`);
        assert(/<svg[\s\S]*<\/svg>/.test(f.svg), `${k} 必须保留原始 SVG`);
        assert(/[一-龥]/.test(f.filename) && f.filename.endsWith('.svg'), `${k} 下载名必须是清楚的中文 SVG 名`);
        assert(f.disclaimer && f.disclaimer.length > 8, `${k} 必须有工程限定说明`);
      }
      assert(PROCESS_FIGURES.fig4.disclaimer.includes('不参与本计算器结果') && PROCESS_FIGURES.fig4.disclaimer.includes('大气压力冒口'), '图4 必须明确不参与计算/无大气压力冒口模型');
      assert(PROCESS_FIGURES.fig6.disclaimer.includes('常规砂型重力浇注参考') && PROCESS_FIGURES.fig6.disclaimer.includes('水模拟'), '图6 必须限定常规砂型/水模拟');
      assert(PROCESS_FIGURES.fig5.title === '冒口偏置布置示意', '图5 主标题必须是冒口偏置布置示意');
      assert(!PROCESS_FIGURES.fig5.title.includes('T 字'), '图5 主标题不得以 T 字为主名');
      const ids = [];
      for (const k of must) for (const m of PROCESS_FIGURES[k].svg.matchAll(/id="([^"]+)"/g)) ids.push(m[1]);
      assert(new Set(ids).size === ids.length, '六图 SVG ID 不得重复');
      for (const k of must) assert(!/href="#fig/.test(PROCESS_FIGURES[k].svg), `${k} 不得使用 SPA hash 锚点`);
    },
  },
  {
    name: '264-A2 图集为 body 级单例弹窗，支持打开/放大/关闭/下载，且有作用域 CSS',
    fn: () => {
      const js = read('js/views/processFigures.js');
      const css = read('css/app.css');
      assert(js.includes('document.body.appendChild(overlay)') && js.includes("id = 'ct-fig-overlay'"), '必须是 body 级单例弹窗');
      assert(js.includes('data-fig-zoom') && js.includes('data-fig-close') && js.includes('data-fig-download'), '必须提供放大/关闭/下载');
      assert(js.includes('URL.createObjectURL') && js.includes('a.download = fig.filename'), '下载必须使用本地 Blob 与中文文件名');
      assert(js.includes('data-figure-open') && js.includes('bindProcessFigureButtons'), '入口按钮必须走统一事件委托');
      assert(css.includes('.ct-fig-overlay') && css.includes('.ct-fig-svg svg'), '弹窗必须有自己的作用域样式');
      const figCss = css.slice(css.indexOf('.ct-fig-overlay'));
      assert(!/(^|\n)\s*:root\s*\{[^}]*--bg/.test(figCss), '图集 CSS 不得重定义全局 :root 变量');
    },
  },
  {
    name: '264-A3 三个工具均有入口，结果页不内联 SVG，现有 gatingDiagramSvg 未改',
    fn: () => {
      const gv = read('js/views/gatingView.js');
      const rv = read('js/views/riserView.js');
      const dc = read('js/views/designCenter.js');
      const rc = read('js/views/resultsCenter.js');
      const diagram = read('js/views/gatingDiagram.js');
      assert(gv.includes("figureAccordion('fig1')") && gv.includes("figureAccordion('fig2')") && gv.includes("figureAccordion('fig3')") && gv.includes("figureAccordion('fig6')"), '浇注计算器结果区缺图1/2/3/6入口');
      assert(rv.includes("figureAccordion('fig4')") && rv.includes("figureAccordion('fig5')"), '冒口计算器结果区缺图4/5入口');
      assert(!dc.includes('figureButtons(') && !dc.includes('figureCard('), '设计中心输入区不再放图示入口，统一由结果页折叠入口承载');
      assert(rc.includes("figureAccordion('fig1')") && rc.includes("figureAccordion('fig2')") && rc.includes("figureAccordion('fig3')") && rc.includes("figureAccordion('fig6')") && rc.includes("figureAccordion('fig4')") && rc.includes("figureAccordion('fig5')"), '设计中心两个结果区域缺对应入口');
      assert(!gv.includes('figureButtons(') && !rv.includes('figureButtons(') && !rc.includes('figureButtons('), '输入区旧零散入口应移除');
      assert(!gv.includes('<svg') && !rv.includes('<svg') && !rc.includes('<svg'), '工具/结果视图不得直接内联新 SVG');
      assert(diagram.includes('export function gatingDiagramSvg'), '现有 gatingDiagramSvg 必须保留');
    },
  },
  {
    name: '264-B1 264 目标几何：高 1.8A²、扁 1.9A²；默认开放扁/封闭高；标准兼容',
    fn: () => {
      near(TRAPEZOID_TYPES.tall.areaFactor, 1.8, 1e-12, '高梯形面积系数');
      near(TRAPEZOID_TYPES.flat.areaFactor, 1.9, 1e-12, '扁梯形面积系数');
      near(TRAPEZOID_TYPES.tall.topFactor, 0.8, 1e-12, '高梯形上底');
      near(TRAPEZOID_TYPES.tall.bottomFactor, 1, 1e-12, '高梯形下底');
      near(TRAPEZOID_TYPES.tall.hFactor, 2, 1e-12, '高梯形高');
      near(TRAPEZOID_TYPES.flat.topFactor, 1.8, 1e-12, '扁梯形上底');
      near(TRAPEZOID_TYPES.flat.bottomFactor, 2, 1e-12, '扁梯形下底');
      near(TRAPEZOID_TYPES.flat.hFactor, 1, 1e-12, '扁梯形高');
      assert(TRAPEZOID_TYPES.standard.areaFactor === 3, '标准梯形必须保留兼容几何');
      assert(defaultTrapezoidKind('开放') === 'flat' && defaultTrapezoidKind('封闭') === 'tall' && defaultTrapezoidKind('自定义') === 'standard', '默认形式');
    },
  },
  {
    name: '264-B2 实际面积不得小于目标；尺寸由显示取整值回算；两工具共用同一模块',
    fn: () => {
      for (const kind of ['standard', 'flat', 'tall']) {
        for (const area of [1, 3.7, 100, 1200, 98765.4]) {
          const r = calcTrapezoidRunner({ area, kind, count: 2 });
          assert(r.ok, `${kind}/${area} 应成功`);
          assert(r.actualTotal >= area - 1e-9, `${kind}/${area} 实际面积小于目标`);
          near(r.actualEach, (r.top + r.bottom) * r.height / 2, 1e-12, `${kind}/${area} 面积未由显示尺寸回算`);
          assert(r.top > 0 && r.bottom > 0 && r.height > 0, `${kind}/${area} 尺寸必须为正`);
        }
      }
      const gv = read('js/views/gatingView.js');
      const dc = read('js/views/designCenter.js');
      const rc = read('js/views/resultsCenter.js');
      assert(gv.includes("from './gatingReference.js'") && dc.includes("from './gatingReference.js'") && rc.includes("from './gatingReference.js'"), '两个工具必须共用 gatingReference.js');
      assert(!gv.includes('topFactor *') && !rc.includes('topFactor *'), '视图不得自行实现第二套梯形公式');
      const base = { blocked: false, A_run: 1200, A_sp: 800, Fs_act: 1000, Fg: 900, rc: 2, rt: 25, L_r: 30,
        Fr_act: 1500, rrv: 1.5, rgv: 0.9, chokeArea: 900, chokePosition: 'ingate', systemType: 'old',
        ingateChoke: true, boundaryChoke: false, sugs: [], optimized: false, rd: { type: '开放' } };
      for (const section of ['flat', 'tall']) {
        const out = applyRunnerSection(base, { section, count: 2 });
        assert(out.runnerSection.isTrapezoid && out.runnerSection.actualTotal >= out.runnerSection.targetTotal, `${section} 主结果实际面积不足`);
        assert(out.rrv > 0 && out.Fr_act === out.runnerSection.actualTotal, `${section} 下游面积未按实际截面积更新`);
      }
    },
  },
  {
    name: '264-C1 补缩壁厚：默认 process.wallUsed、本地输入、即时更新、无壁厚明确提示',
    fn: () => {
      const mod = read('js/views/riserReference.js');
      const rc = read('js/views/resultsCenter.js');
      const rv = read('js/views/riserView.js');
      assert(mod.includes('data-ref-wall') && mod.includes('calcFeedingReference({ wallThickness: wall.value })'), '参考卡必须有本地壁厚输入并即时重算');
      assert(mod.includes('需要补缩位置的壁厚'), '输入名称必须使用指定文案');
      assert(mod.includes('默认取 STL 主体壁厚'), '必须说明默认值来源');
      assert(!mod.includes('回算实际 M_N') && !mod.includes('上限取整后超出') && !mod.includes('不写入 CastingProject'), '普通界面不应保留内部推导/开发说明');
      assert(mod.includes('经验参考，需结合材料、连接和工艺复核。'), '必须保留简短经验提醒');
      assert(mod.includes('无法计算：请输入有效'), '无有效壁厚时必须提示，不得显示假结果');
      assert(rc.includes("proj.getV('process.wallUsed')") && rv.includes("proj.getV('process.wallUsed')"), '两个入口都必须默认取 process.wallUsed');
      assert(!/proj\.set\([^)]*wall/.test(mod) && !/proj\.set\([^)]*wall/.test(rc) && !/proj\.set\([^)]*wall/.test(rv), '不得把补缩壁厚写入项目');
      assert(mod.includes('data-ref-card data-ref-feed'), '补缩卡必须参与 bindRiserReference 的绑定循环');
      const noWall = renderRiserReferenceCards({ modulus: 20, wallThickness: null });
      assert(noWall.includes('未获得默认壁厚') && noWall.includes('请输入实际补缩位置壁厚'), '无默认壁厚时必须提示输入');
    },
  },
  {
    name: '264-C2 公式保持 2s/1.2s，非法值不产生结果',
    fn: () => {
      const r = calcFeedingReference({ wallThickness: 10 });
      near(r.plate, 20, 1e-12, '板状 2s');
      near(r.bar, 12, 1e-12, '杆状 1.2s');
      for (const s of [0, -1, '', null, NaN]) {
        assert(calcFeedingReference({ wallThickness: s }).ok === false, `非法 s=${String(s)} 不得计算`);
      }
      const mod = read('js/views/riserReference.js');
      assert(mod.includes('2 * s') && mod.includes('1.2 * s'), '不得改变现有公式数值');
    },
  },
];
