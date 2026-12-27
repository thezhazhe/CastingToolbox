// ============================================================
// 使用说明（PHASE V2.1-P1；任务351 专业版升级）
// 顶栏入口：按当前 hash 打开使用说明窗口并定位对应章节；
// 左侧章节导航 + 右侧可滚动正文；支持公式卡、重要提示、FAQ、折叠深入说明、相关章节跳转。
// 纯展示模块：不读计算状态、不写 CastingProject、不改变任何结果。
// 内容数据在 guideContent.js / guideCoreContent.js；本文件只负责渲染。
// ============================================================
import { GUIDE_GROUPS, GUIDE_TOPICS, GUIDE_BY_ID } from './guideContent.js';
import { t, getLocale, onChange } from '../i18n/index.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

let activeId = 'overview';
let returnFocus = null;
let bound = false;

function modalEl() { return document.getElementById('guideModal'); }
function rootEl() { return document.getElementById('guideRoot'); }
function lang() { return getLocale() === 'en-US' ? 'en' : 'zh'; }

function currentTopicId() {
  const h = String(location.hash || '').replace(/^#\/?/, '');
  const parts = h.split('/');
  if (parts[0] === 'calculators' && GUIDE_BY_ID[parts[1]]) return parts[1];
  if (parts[0] === 'designCenter') return 'designCenter';
  return 'overview';
}

function section(title, items) {
  if (!items || !items.length) return '';
  return `<section class="guide-sec"><h3>${esc(title)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}

function warningsHtml(warnings) {
  if (!Array.isArray(warnings) || !warnings.length) return '';
  return `<div class="guide-warnings" role="note"><div class="guide-warnings-title">⚠️ ${esc(t('guide.warnings'))}</div><ul>${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`;
}

function formulasHtml(formulas) {
  if (!Array.isArray(formulas) || !formulas.length) return '';
  const cards = formulas.map(f => {
    const vars = Array.isArray(f.vars) && f.vars.length
      ? `<dl class="guide-formula-vars">${f.vars.map(v => Array.isArray(v)
        ? `<dt>${esc(v[0])}</dt><dd>${esc(v[1])}</dd>`
        : `<dt>${esc(v.sym)}</dt><dd>${esc(v.text)}</dd>`).join('')}</dl>`
      : '';
    return `<div class="guide-formula">
      <div class="guide-formula-name">${esc(f.name)}</div>
      <div class="guide-formula-expr">${esc(f.expr)}</div>
      ${vars}
      ${f.note ? `<div class="guide-formula-note">${esc(f.note)}</div>` : ''}
    </div>`;
  }).join('');
  return `<section class="guide-sec"><h3>${esc(t('guide.formulas'))}</h3><div class="guide-formulas">${cards}</div></section>`;
}

function sectionsHtml(sections) {
  if (!Array.isArray(sections) || !sections.length) return '';
  return sections.map(s => `<section class="guide-sec">
    ${s.title ? `<h3>${esc(s.title)}</h3>` : ''}
    ${s.body ? `<p>${esc(s.body)}</p>` : ''}
    ${Array.isArray(s.items) && s.items.length ? `<ul>${s.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  </section>`).join('');
}

function faqHtml(faq) {
  if (!Array.isArray(faq) || !faq.length) return '';
  return `<section class="guide-sec"><h3>${esc(t('guide.faq'))}</h3>${faq.map(item => `<details class="guide-faq-item">
    <summary>${esc(item.q)}</summary>
    <div class="guide-faq-body">${esc(item.a)}</div>
  </details>`).join('')}</section>`;
}

function deepHtml(deep) {
  if (!Array.isArray(deep) || !deep.length) return '';
  return deep.map(item => `<details class="guide-deep">
    <summary>${esc(t('guide.deep'))} · ${esc(item.title)}</summary>
    <div class="guide-deep-body">${Array.isArray(item.items) && item.items.length
      ? `<ul>${item.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
      : `<p>${esc(item.body || '')}</p>`}</div>
  </details>`).join('');
}

function relatedHtml(related, curLang) {
  if (!Array.isArray(related) || !related.length) return '';
  const btns = related.map(id => {
    const x = GUIDE_BY_ID[id];
    if (!x) return '';
    return `<button type="button" data-guide-topic="${esc(id)}">${esc((x[curLang] || x.zh).title)}</button>`;
  }).join('');
  if (!btns) return '';
  return `<div class="guide-related"><span>${esc(t('guide.related'))}：</span>${btns}</div>`;
}

function render() {
  const modal = modalEl();
  const root = rootEl();
  if (!modal || !root) return;
  const l = lang();
  const topic = GUIDE_BY_ID[activeId] || GUIDE_BY_ID.overview;
  const content = topic[l] || topic.zh;
  const groups = GUIDE_GROUPS.map(g => {
    const items = GUIDE_TOPICS.filter(x => x.group === g.id);
    if (!items.length) return '';
    return `<div class="guide-nav-group"><div class="guide-nav-title">${esc(g.title[l] || g.title.zh)}</div>
      ${items.map(x => `<button type="button" class="guide-nav-item${x.id === topic.id ? ' on' : ''}" data-guide-topic="${esc(x.id)}"${x.id === topic.id ? ' aria-current="page"' : ''}>${esc(x.icon)} ${esc((x[l] || x.zh).title)}</button>`).join('')}
    </div>`;
  }).join('');

  root.innerHTML = `
    <div class="guide-head">
      <div>
        <div class="guide-kicker">${esc(t('guide.kicker'))}</div>
        <h2 class="guide-title" id="guideTitle">${esc(content.title)}</h2>
      </div>
      <button type="button" class="modal-close" data-close-guide aria-label="${esc(t('common.close'))}">✕</button>
    </div>
    <div class="guide-layout">
      <nav class="guide-nav" aria-label="${esc(t('guide.topicList'))}">${groups}</nav>
      <article class="guide-article">
        <p class="guide-purpose">${esc(content.purpose)}</p>
        ${warningsHtml(content.warnings)}
        ${formulasHtml(content.formulas)}
        ${sectionsHtml(content.sections)}
        ${section(t('guide.inputs'), content.inputs)}
        ${section(t('guide.steps'), content.steps)}
        ${section(t('guide.results'), content.results)}
        ${section(t('guide.notes'), content.notes)}
        ${faqHtml(content.faq)}
        ${deepHtml(content.deep)}
        ${relatedHtml(topic.related, l)}
        <div class="guide-foot">${esc(t('guide.footer'))}</div>
      </article>
    </div>`;

  root.querySelectorAll('[data-guide-topic]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeId = btn.dataset.guideTopic;
      render();
      root.querySelector('.guide-article')?.scrollTo?.({ top: 0 });
    });
  });
  root.querySelector('[data-close-guide]')?.addEventListener('click', closeGuide);
}

export function openGuide(topicId) {
  const modal = modalEl();
  if (!modal) return;
  activeId = GUIDE_BY_ID[topicId] ? topicId : currentTopicId();
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!bound) bindGuide();
  modal.hidden = false;
  render();
  modal.querySelector('[data-close-guide]')?.focus();
}

export function closeGuide() {
  const modal = modalEl();
  if (!modal) return;
  modal.hidden = true;
  if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
  returnFocus = null;
}

export function bindGuide() {
  if (bound) return;
  bound = true;
  const modal = modalEl();
  if (!modal) return;
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-close-guide]')) closeGuide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeGuide();
  });
  // 语言切换时，已打开的指南原地换成对应语言。
  onChange(() => { if (!modal.hidden) render(); });
}
