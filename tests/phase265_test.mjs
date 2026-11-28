// ============================================================
// 265.txt · 工艺示意图入口集中到结果区
// 只锁入口位置/卡片契约；不重复 264 的 SVG/弹窗实现测试。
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
    name: '265 → 266：集中式结果图卡已被场景化折叠入口取代',
    fn: () => {
      const views = ['js/views/gatingView.js', 'js/views/riserView.js', 'js/views/resultsCenter.js', 'js/views/designCenter.js']
        .map(read).join('\n');
      assert(!views.includes('figureCard('), '不得再渲染集中式图卡');
      assert(!views.includes('figureButtons('), '不得再回退到输入区旧入口');
      const js = read('js/views/processFigures.js');
      assert(!js.includes('export function figureCard') && !js.includes('export function figureButtons'), '集中式图卡/旧按钮组件应移除');
    },
  },
  {
    name: '265 遗留契约：每图独立折叠、入口不集中、不复制图源',
    fn: () => {
      const gv = read('js/views/gatingView.js');
      const rv = read('js/views/riserView.js');
      const rc = read('js/views/resultsCenter.js');
      assert(gv.includes("figureAccordion('fig1')") && gv.includes("figureAccordion('fig2')"), '图1/2 应独立入口');
      assert(gv.includes("figureAccordion('fig3')") && gv.includes("figureAccordion('fig6')"), '图3/6 入口缺失');
      assert(rv.includes("figureAccordion('fig4')") && rv.includes("figureAccordion('fig5')"), '图4/5 入口缺失');
      assert(rc.includes("figureAccordion('fig4')") && rc.includes("figureAccordion('fig5')"), '设计中心冒口入口缺失');
      assert(rc.includes("figureAccordion('fig1')") && rc.includes("figureAccordion('fig2')") && rc.includes("figureAccordion('fig3')") && rc.includes("figureAccordion('fig6')"), '设计中心浇注入口缺失');
      assert(figureAccordion('fig1').includes('data-fig-fold="fig1"'), '单图折叠属性缺失');
      assert(!figureAccordion('fig1').includes('<svg'), '默认折叠不得内联 SVG');
    },
  },
];
