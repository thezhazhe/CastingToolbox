// ============================================================
// 使用指南（PHASE V2.1-P1）
// 顶栏情境入口：按当前 hash 打开对应计算器 / 设计中心章节。
// 纯展示模块：不读计算状态、不写 CastingProject、不改变任何结果。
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

function render() {
  const modal = modalEl();
  const root = rootEl();
  if (!modal || !root) return;
  const topic = GUIDE_BY_ID[activeId] || GUIDE_BY_ID.overview;
  const content = topic[lang()] || topic.zh;
  const groups = GUIDE_GROUPS.map(g => {
    const items = GUIDE_TOPICS.filter(x => x.group === g.id);
    if (!items.length) return '';
    return `<div class="guide-nav-group"><div class="guide-nav-title">${esc(g.title[lang()] || g.title.zh)}</div>
      ${items.map(x => `<button type="button" class="guide-nav-item${x.id === topic.id ? ' on' : ''}" data-guide-topic="${esc(x.id)}"${x.id === topic.id ? ' aria-current="page"' : ''}>${esc(x.icon)} ${esc((x[lang()] || x.zh).title)}</button>`).join('')}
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
        ${section(t('guide.inputs'), content.inputs)}
        ${section(t('guide.steps'), content.steps)}
        ${section(t('guide.results'), content.results)}
        ${section(t('guide.notes'), content.notes)}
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
