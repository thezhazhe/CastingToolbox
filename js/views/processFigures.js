// ============================================================
// 浇注系统与冒口示意图集 · 共享入口 / body 级单例弹窗
//
// 六图的原始 SVG 集中在 processFiguresData.js（由外部图源原样提取）：
//   · 本模块不重画、不缩放几何、不改图内文字；
//   · 原始页面的全局 CSS 不进入应用；所有样式限定在 #ct-fig-overlay / .ct-fig-*；
//   · 默认结果页不注入 SVG；展开单图折叠时才注入缩略图，点击图片仍走同一个 body 级大图弹窗。
// ============================================================
import { PROCESS_FIGURES } from './processFiguresData.js';
import { t as tr } from '../i18n/index.js';

const FIGURE_COPY = {
  fig1: {
    title: '开放式内浇口应该怎样连接？',
    hint: '典型结构参考：内浇口搭在横浇道偏上方。',
    note: '图示为典型结构参考，内浇口位置不等于软件开放式/封闭式的严格判定定义，也不表示所有工艺都必须照此布置。',
  },
  fig2: {
    title: '封闭式内浇口应该怎样连接？',
    hint: '典型结构参考：内浇口从横浇道下方引出。',
    note: '图示为典型结构参考，内浇口位置不等于软件开放式/封闭式的严格判定定义，也不表示所有工艺都必须照此布置。',
  },
  fig3: {
    title: '横浇道末端为什么要设置延长段？',
    hint: '末端延长段、上翘坡与集渣包的典型结构。',
    note: '仅表示典型结构思路，不增加未经确认的坡长、角度或尺寸要求，也不宣称该结构必然消除湍流。',
  },
  fig4: {
    title: '冒口顶部凹槽是什么结构？',
    hint: '特定 V 形槽参考结构，不是所有冒口的通用标准。',
    note: '图中尺寸关系仅适用于该参考结构；当前冒口计算器未建立对应的大气压力冒口模型，图示不参与本计算器结果。',
  },
  fig5: {
    title: '冒口应该放在热节正上方吗？',
    hint: '冒口偏置与短颈连接的基本思路。',
    note: '图中颈断面比例仅为经验示意，不是硬性设计标准；实际位置和颈部尺寸需结合材料、热节与具体工艺条件确定。',
  },
  fig6: {
    title: '直浇道底部为什么要设置浇口窝？',
    hint: '常规砂型重力浇注中，浇口窝帮助液流减速和转向。',
    note: '常规砂型重力浇注参考，不适用于直接指导所有浇注系统；不暗示所有浇注系统都必须设置传统浇口窝，具体窝径、窝深需按工艺确认。',
  },
  /* 任务353：Campbell 结果区两张工程参考图（仅在 Campbell 结果中显示；图源为原始 HTML 内嵌 SVG 逐字提取） */
  fig7: {
    title: '坎贝尔浇注系统整体参考',
    hint: '底注顶浇系统立体示意与截面示意：各组成部分及相对位置。',
    note: '以下为坎贝尔方法的工程结构参考，用于辅助理解浇注系统布局，不代表当前计算结果的实际结构尺寸或完整设计验证。',
  },
  fig8: {
    title: '坎贝尔推荐的偏置式浇口杯结构',
    hint: '偏置式浇口杯三个视图 (a)(b)(c) 的结构示意。',
    note: '以下为坎贝尔方法的工程结构参考，用于辅助理解浇注系统布局，不代表当前计算结果的实际结构尺寸或完整设计验证。',
  },
};

function ensureOverlay() {
  let overlay = document.getElementById('ct-fig-overlay');
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = 'ct-fig-overlay';
  overlay.className = 'ct-fig-overlay';
  overlay.hidden = true;
  overlay.innerHTML = `<div class="ct-fig-dialog" role="dialog" aria-modal="true" aria-labelledby="ct-fig-title">
    <div class="ct-fig-head">
      <div class="ct-fig-heading">
        <div class="ct-fig-title" id="ct-fig-title"></div>
        <div class="ct-fig-sub" id="ct-fig-sub"></div>
      </div>
      <div class="ct-fig-actions">
        <button type="button" class="ct-fig-btn" data-fig-zoom>放大</button>
        <button type="button" class="ct-fig-btn" data-fig-download>下载 SVG</button>
        <button type="button" class="ct-fig-close" data-fig-close aria-label="关闭">×</button>
      </div>
    </div>
    <div class="ct-fig-disclaimer" id="ct-fig-disclaimer"></div>
    <div class="ct-fig-svg" id="ct-fig-svg"></div>
    <div class="ct-fig-notes" id="ct-fig-notes"></div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-fig-close]')) {
      closeProcessFigure();
      return;
    }
    if (e.target.closest('[data-fig-zoom]')) {
      const on = overlay.classList.toggle('is-zoomed');
      const btn = overlay.querySelector('[data-fig-zoom]');
      if (btn) btn.textContent = on ? '还原' : '放大';
      return;
    }
    if (e.target.closest('[data-fig-download]')) downloadCurrentFigure();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) closeProcessFigure();
  });
  return overlay;
}

/** 结果区的单图折叠入口；展开时才注入 SVG，默认不把 SVG 放进 DOM。 */
export function figureAccordion(key, { title, hint, note } = {}) {
  const fig = PROCESS_FIGURES[key];
  if (!fig) return '';
  const copy = FIGURE_COPY[key] || {};
  const ttl = title || copy.title || fig.title;
  const sub = hint || copy.hint || '';
  const bodyNote = note || copy.note || fig.disclaimer;
  return `<details class="ct-fig-fold" data-fig-fold="${key}">
    <summary class="ct-fig-fold-summary">
      <span class="ct-fig-fold-icon" aria-hidden="true">🖼️</span>
      <span class="ct-fig-fold-copy">
        <span class="ct-fig-fold-title">${tr(ttl)}</span>
        <span class="ct-fig-fold-sub">${tr(sub)}</span>
      </span>
      <span class="ct-fig-fold-hint">${tr('展开查看工艺示意')}</span>
      <span class="ct-fig-fold-arrow" aria-hidden="true">⌄</span>
    </summary>
    <div class="ct-fig-fold-body">
      <div class="ct-fig-fold-preview" data-fig-preview role="button" tabindex="0"
        aria-label="${tr('点击查看大图')}"></div>
      <div class="ct-fig-fold-note">${tr(bodyNote)}</div>
      <button type="button" class="ct-fig-fold-open" data-figure-open="${key}">${tr('查看大图 / 下载 SVG')}</button>
    </div>
  </details>`;
}

/** 首次展开时才把 SVG 注入当前折叠，避免默认结果页中携带六份 SVG。 */
function hydrateFigureFold(details) {
  if (!details || !details.open) return;
  const key = details.dataset.figFold;
  const fig = PROCESS_FIGURES[key];
  const viewer = details.querySelector('[data-fig-preview]');
  if (!fig || !viewer || viewer.dataset.hydrated === '1') return;
  viewer.innerHTML = fig.svg;
  viewer.dataset.hydrated = '1';
  viewer.dataset.figureOpen = key;
  viewer.setAttribute('title', tr('点击查看大图'));
}

/** 打开 body 级弹窗；重复打开只替换内容，不重建容器。 */
export function openProcessFigure(key) {
  const fig = PROCESS_FIGURES[key];
  if (!fig) return;
  const overlay = ensureOverlay();
  overlay.dataset.figure = key;
  overlay.classList.remove('is-zoomed');
  const zoomBtn = overlay.querySelector('[data-fig-zoom]');
  if (zoomBtn) zoomBtn.textContent = '放大';
  /* 任务353：标题/限定说明走 tr()（中文原文即 key）。既有 fig1–fig6 在英文词典中无对应词条，
     查表落空仍原样返回中文，行为不变；fig7/fig8 补充英文词条后英文界面弹窗标题/限定说明为英文。 */
  overlay.querySelector('#ct-fig-title').textContent = tr(fig.title);
  overlay.querySelector('#ct-fig-sub').textContent = tr('中文示意图 · 原始几何与工程文字保留');
  overlay.querySelector('#ct-fig-disclaimer').textContent = tr(fig.disclaimer);
  overlay.querySelector('#ct-fig-svg').innerHTML = fig.svg;
  overlay.querySelector('#ct-fig-notes').innerHTML = fig.notes;
  overlay.hidden = false;
  document.body.classList.add('ct-fig-open');
  overlay.querySelector('[data-fig-close]')?.focus();
}

export function closeProcessFigure() {
  const overlay = document.getElementById('ct-fig-overlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  overlay.classList.remove('is-zoomed');
  document.body.classList.remove('ct-fig-open');
}

/** 下载当前弹窗中的图；Blob 本地生成，不请求网络。 */
export function downloadCurrentFigure() {
  const overlay = document.getElementById('ct-fig-overlay');
  const fig = overlay && PROCESS_FIGURES[overlay.dataset.figure];
  if (!fig) return;
  /* 任务353：fig7 屏显为两张原始 SVG 上下堆叠；下载用单根节点 downloadSvg（嵌套两图，合法 .svg 文件）。 */
  const blob = new Blob([fig.downloadSvg || fig.svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fig.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 全站只挂一次事件委托，避免各视图重复绑定。 */
export function bindProcessFigureButtons() {
  if (window.__ctFigureDelegation) return;
  window.__ctFigureDelegation = true;
  document.addEventListener('click', (e) => {
    const summary = e.target.closest('.ct-fig-fold > summary');
    if (summary) {
      const details = summary.parentElement;
      setTimeout(() => hydrateFigureFold(details), 0);
    }
    const btn = e.target.closest('[data-figure-open]');
    if (btn) openProcessFigure(btn.dataset.figureOpen);
  });
  document.addEventListener('toggle', (e) => {
    if (e.target?.matches?.('.ct-fig-fold') && e.target.open) hydrateFigureFold(e.target);
  }, true);
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[data-fig-preview][data-figure-open]')) {
      e.preventDefault();
      openProcessFigure(e.target.dataset.figureOpen);
    }
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  bindProcessFigureButtons();
}
