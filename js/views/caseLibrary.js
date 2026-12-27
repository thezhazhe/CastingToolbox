// ============================================================
// 工程案例与经验（案例参考） 列表 / 详情（路由 #/cases、#/cases/<id>）
// 展示原则：简洁、通俗；只做简单类型筛选；不展示内部 ID / JSON 字段名。
// 318-J（P0）：页面头部/内容布局与「铸造原则」「缺陷查找」方法页一致（同一 page-head 组件模式、
//              tool-icon + 标题 + 说明 + ✓ 可用、calc-single 单列居中、section-card 卡片）；
//              旧路由 #/cases、#/cases/<id> 保持不变。
// ============================================================
import { loadKnowledge } from '../search.js';
import { caseCardHtml, renderCaseDetail, CASE_TYPE_LABEL, CASE_TYPE_ICON } from './caseView.js';

let activeFilter = 'all';

const FILTERS = [
  ['all', '全部'],
  ['case', '真实案例'],
  ['failure', '失败经验'],
  ['diagnostic', '诊断过程'],
  ['tip', '现场技巧'],
  ['improvement', '生产改善'],
];

/** 与方法页（principlesCalc/defectFinder）同一头部结构：← 返回 + tool-icon + 标题 + 说明 + ✓ 可用 */
function pageHeadHtml() {
  return `<div class="page-head case-head" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
    <div style="min-width:0">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
        <button class="btn btn-ghost case-back" data-back-calc>← 返回</button>
        <span class="tool-icon" style="width:36px;height:36px;font-size:1.05rem">🧾</span>
        <h1 class="page-title" style="font-size:1.2rem">案例参考</h1>
      </div>
      <p class="page-sub">来自专业书籍的真实生产案例、失败经验、诊断过程与生产改善；<b>仅供工程参考，不直接用于计算</b>。</p>
    </div>
    <span class="badge-status badge-ready">✓ 可用</span>
  </div>`;
}

export async function render(container, params = {}) {
  let docs;
  try {
    docs = await loadKnowledge();
  } catch (e) {
    container.innerHTML = `${pageHeadHtml()}
      <div class="card"><div class="empty"><div class="empty-title">知识库加载失败</div><div class="empty-sub">${String(e.message || e)}</div></div></div>`;
    container.querySelector('[data-back-calc]')?.addEventListener('click', () => { location.hash = '#/calculators'; });
    return;
  }
  const cases = docs.filter((d) => d._cat === 'cases');
  if (params.id) {
    const doc = cases.find((d) => d.id === params.id);
    if (doc) return renderCaseDetail(container, doc, docs);
    location.hash = '#/cases';
    return;
  }
  renderList(container, cases, docs);
}

function renderList(container, cases, docs) {
  const shown = activeFilter === 'all' ? cases : cases.filter((c) => c.recordType === activeFilter);
  container.innerHTML = `
    ${pageHeadHtml()}
    <div class="calc-single">
      <div class="calc-col">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${FILTERS.map(([k, label]) => `<button class="btn ${activeFilter === k ? 'btn-primary' : 'btn-ghost'}" data-case-filter="${k}" style="padding:5px 14px;font-size:.8rem">${label}</button>`).join('')}
        </div>
        <div class="field-hint">共 ${cases.length} 条（当前显示 ${shown.length} 条）。仅供工程参考，不直接用于计算；单一案例经验不构成普遍规律。</div>
        ${shown.length ? `<div class="kb-list">${shown.map((d) => caseCardHtml(d)).join('')}</div>` : `
          <div class="card section-card"><div class="empty"><div class="empty-icon">🧾</div><div class="empty-title">这个类型下还没有案例</div>
          <div class="empty-sub">${cases.length ? '换一个类型看看，或查看“全部”。' : '首批案例正在整理中。'}</div></div></div>`}
      </div>
    </div>
  `;
  container.querySelector('[data-back-calc]')?.addEventListener('click', () => { location.hash = '#/calculators'; });
  container.querySelectorAll('[data-case-filter]').forEach((el) =>
    el.addEventListener('click', () => { activeFilter = el.dataset.caseFilter; renderList(container, cases, docs); }));
  container.querySelectorAll('[data-id]').forEach((el) =>
    el.addEventListener('click', () => { location.hash = '#/cases/' + el.dataset.id; }));
}
