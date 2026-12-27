// ============================================================
// Casting Toolbox · 应用入口
// hash 路由：#/home · #/calculators[/id] · #/search[/docId] · #/knowledge[/cat] · #/wizard
// 顶栏搜索：实时下拉（Raycast 式）+ 回车进知识库
// ============================================================
import * as calculatorsView from './views/calculators.js';
import * as knowledgeView from './views/knowledge.js';
import * as wizardView from './views/wizard.js';
import * as homeView from './views/home.js';
import * as donateView from './views/donateView.js';
import * as searchView from './views/search.js';
import * as caseLibraryView from './views/caseLibrary.js';   // 318-F：工程案例与经验
import * as guideView from './views/guide.js';
import * as devmode from './devmode.js';
import * as context from './context.js';
import * as liveSearch from './liveSearch.js';
import { loadKnowledge } from './search.js';
// PHASE 72（80.txt）：界面语言切换（zh-CN / en-US）——只做显示层，不动项目/计算
import * as i18n from './i18n/index.js';
import * as viewState from './i18n/viewState.js';
import { VERSION_LABEL } from './version.js';

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const searchEl = document.getElementById('globalSearch');
liveSearch.attachLiveSearch(searchEl, goSearch);   // 顶栏搜索：实时下拉 + 回车进搜索页

const VIEWS = {
  home: homeView,
  calculators: calculatorsView,
  knowledge: knowledgeView,
  wizard: wizardView,
  donate: donateView,
  search: searchView,
  cases: caseLibraryView,
};
/* 168.txt B：工艺设计中心 / 工艺检测中心都依赖 ModelView3D → three.js。
   首页/普通计算器不 import 它们，只有真正进入这两个路由时才动态加载；
   已加载的 module 保留在 lazyModules 中，后续切换复用，不重复 import。 */
const LAZY_VIEWS = {
  designCenter: () => import('./views/designCenter.js'),
  inspection: () => import('./views/inspectionCenter.js'),
};
const lazyModules = new Map();
const lazyPromises = new Map();
const isKnownView = (v) => Object.prototype.hasOwnProperty.call(VIEWS, v)
  || Object.prototype.hasOwnProperty.call(LAZY_VIEWS, v);

function loadLazyView(view) {
  if (lazyModules.has(view)) return Promise.resolve(lazyModules.get(view));
  if (!lazyPromises.has(view)) {
    const p = LAZY_VIEWS[view]().then((mod) => {
      lazyModules.set(view, mod);
      lazyPromises.delete(view);
      return mod;
    }).catch((err) => {
      lazyPromises.delete(view);   // 失败后允许用户点击重试
      throw err;
    });
    lazyPromises.set(view, p);
  }
  return lazyPromises.get(view);
}

/* ---- 主题切换（auto / light / dark，localStorage 记忆） ---- */
const SUN_SVG  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const AUTO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>';

function applyTheme(mode) {
  document.documentElement.setAttribute('data-theme', mode);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.innerHTML = mode === 'light' ? SUN_SVG : mode === 'dark' ? MOON_SVG : AUTO_SVG;
}
function cycleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'auto';
  const next = cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto';
  try { localStorage.setItem('ct-theme', next); } catch (e) {}
  applyTheme(next);
}
try { applyTheme(localStorage.getItem('ct-theme') || 'auto'); } catch (e) { applyTheme('auto'); }
document.getElementById('themeBtn')?.addEventListener('click', cycleTheme);

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [view = 'home', ...rest] = h.split('/');
  return { view: isKnownView(view) ? view : 'home', params: { id: rest[0], cat: rest[0], sub: rest[1] || null } };
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function renderLazyLoading(view) {
  viewEl.innerHTML = `<div class="view-loading" data-lazy-view="${escapeHtml(view)}" data-lazy-state="loading" role="status" aria-live="polite">
    <div class="view-loading-card">
      <div class="view-loading-spinner" aria-hidden="true"></div>
      <div class="view-loading-title">${i18n.t('正在加载三维模块…')}</div>
      <div class="view-loading-sub">${i18n.t('首次进入工艺设计或工艺检测时需要加载本地三维资源；加载完成后会复用，不重复下载。')}</div>
      <div class="view-loading-track" aria-hidden="true"><span></span></div>
    </div>
  </div>`;
}

function renderLazyError(view, err) {
  const detail = err && err.message ? err.message : String(err || '');
  viewEl.innerHTML = `<div class="view-loading" data-lazy-view="${escapeHtml(view)}" data-lazy-state="error" role="alert">
    <div class="view-loading-card">
      <div class="view-loading-error-icon" aria-hidden="true">⚠️</div>
      <div class="view-loading-title">${i18n.t('三维模块加载失败')}</div>
      <div class="view-loading-sub">${i18n.t('请检查本地文件是否完整，然后重试。')}</div>
      <div class="view-loading-error">${escapeHtml(detail)}</div>
      <div class="view-loading-actions">
        <button type="button" class="btn btn-primary" data-lazy-retry>${i18n.t('重试')}</button>
        <button type="button" class="btn btn-ghost" data-lazy-back>${i18n.t('返回首页')}</button>
      </div>
    </div>
  </div>`;
  viewEl.querySelector('[data-lazy-retry]')?.addEventListener('click', () => render());
  viewEl.querySelector('[data-lazy-back]')?.addEventListener('click', () => { location.hash = '#/home'; });
}

let renderSeq = 0;
async function render(opts = {}) {
  const seq = ++renderSeq;
  const { view, params } = parseHash();
  // PHASE 72：语言切换触发的重渲染保留滚动位置（否则切语言会跳回页首）
  if (!opts.keepScroll) window.scrollTo(0, 0);   // 切换视图回顶部：点搜索结果进详情不再停留在旧滚动位置
  // 318-I：案例参考已归入「计算工具 → 方法与缺陷诊断」，打开 #/cases 时点亮“计算工具”
  const activeView = view === 'search' ? 'home' : (view === 'cases' ? 'calculators' : view);   // 搜索结果页时点亮首页
  document.body.classList.toggle('view-home', view === 'home');   // 首页隐藏顶栏搜索（首页自带大搜索框）
  // V2.0-P1-01 D2：工艺设计中心是"3D 主工作区"，需要比通用 1080px 更宽（142.txt §四 D2）。
  //   沿用同一套 body 级视图类机制（不引入 :has()，也不给 #view 加需要手工清理的状态）。
  document.body.classList.toggle('view-dc', view === 'designCenter');
  navEl.querySelectorAll('.nav-item').forEach(el =>
    el.classList.toggle('active', el.dataset.view === activeView));
  // PHASE 72：进入视图前复位"换语言钩子"——由视图自己声明支持（支持 → 切换语言时重渲染它）
  viewState.resetViewHooks();
  const mountLazy = (mod) => {
    try {
      const out = mod.render(viewEl, params);
      if (out && typeof out.then === 'function') {
        out.catch((err) => { if (seq === renderSeq) renderLazyError(view, err); });
      }
    } catch (err) {
      if (seq === renderSeq) renderLazyError(view, err);
    }
  };
  if (LAZY_VIEWS[view]) {
    const cached = lazyModules.get(view);
    if (cached) {
      mountLazy(cached);
      return;
    }
    renderLazyLoading(view);
    let mod;
    try {
      mod = await loadLazyView(view);
    } catch (err) {
      if (seq === renderSeq) renderLazyError(view, err);
      return;
    }
    if (seq !== renderSeq) return;   // 用户在加载期间切走了：不要覆盖新视图
    mountLazy(mod);
    return;
  }
  VIEWS[view].render(viewEl, params);
}

/* ---- 导航点击 ---- */
navEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-item');
  if (!btn) return;
  liveSearch.closeAll();
  history.pushState(null, '', '#/' + btn.dataset.view);
  render();
});

/* ---- 前进/后退 & 手动改 hash ---- */
window.addEventListener('popstate', render);
window.addEventListener('hashchange', (e) => {
  liveSearch.closeAll();
  // PHASE 65.3：记录知识卡详情的"来源页"——从计算工具/搜索列表点 ⓘ 进 #/search/<id>，
  //   详情页"← 返回"应回来源处而非首页（defectFinder 原有同类机制，这里做通用层）
  try {
    const now = location.hash, isDetail = /^#\/search\/[^/]+$/.test(now);
    const oldHash = e.oldURL ? new URL(e.oldURL).hash : '';
    const oldIsDetail = /^#\/search\/[^/]+$/.test(oldHash);
    if (isDetail && !oldIsDetail && oldHash && oldHash !== now) {
      sessionStorage.setItem('ct-detail-return', oldHash);
    }
  } catch (_) { /* sessionStorage 不可用则忽略 */ }
  render();
});

/* ---- 搜索：回车 / 实时下拉（共用 liveSearch.js） ---- */
function goSearch(q) {
  liveSearch.closeAll();
  searchView.setQuery(q);
  history.pushState(null, '', '#/search');
  render();
}

function showToast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  clearTimeout(showToast._h);
  showToast._h = setTimeout(() => t.remove(), 2200);
}

/* ---- 开发者模式：Logo 5 连击 → 密码解锁 ----
   事件委托：桌面侧栏 Logo（.logo）与首页大 Logo（.home-logo-mark，移动端可见）都有效。 */
let logoClicks = 0, logoTimer = null;
document.addEventListener('click', (e) => {
  if (!e.target.closest('.logo, .home-logo-mark')) return;
  logoClicks++;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(() => { logoClicks = 0; }, 5000);
  if (logoClicks >= 5) {
    logoClicks = 0;
    const m = document.getElementById('devModal');
    m.hidden = false;
    const pass = document.getElementById('devPass');
    pass.value = '';
    document.getElementById('devErr').textContent = '';
    setTimeout(() => pass.focus(), 60);
  }
});
const devModalEl = document.getElementById('devModal');
const tryUnlock = () => {
  if (devmode.checkPassword(document.getElementById('devPass').value)) {
    devModalEl.hidden = true;
    devmode.unlock();
    showToast('🔓 开发者模式已解锁');
    if ((location.hash || '').startsWith('#/knowledge')) render();
  } else {
    document.getElementById('devErr').textContent = '❌ 密码错误';
  }
};
document.getElementById('devConfirm').addEventListener('click', tryUnlock);
document.getElementById('devPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryUnlock(); });
document.getElementById('devCancel').addEventListener('click', () => { devModalEl.hidden = true; });
devModalEl.addEventListener('click', (e) => {
  if (e.target === devModalEl || e.target.closest('[data-close-dev]')) devModalEl.hidden = true;
});
const devLock = () => {
  devmode.lock();
  showToast('🔒 开发者模式已锁定');
  if ((location.hash || '').startsWith('#/knowledge')) render();
};
document.getElementById('devBadge').addEventListener('click', devLock);
document.getElementById('devLockBtn').addEventListener('click', devLock);

/* ---- 生产场景（Current Context） ---- */
context.onChange(() => context.renderContextBar());
document.getElementById('ctxEdit').addEventListener('click', () => context.openContextModal());
document.getElementById('ctxClear').addEventListener('click', () => { context.clear(); showToast('已清除生产场景'); });
document.getElementById('ctxSave').addEventListener('click', () => context.saveContextModal());
document.getElementById('ctxCancel').addEventListener('click', () => { document.getElementById('ctxModal').hidden = true; });
const ctxModalEl = document.getElementById('ctxModal');
ctxModalEl.addEventListener('click', (e) => {
  if (e.target === ctxModalEl || e.target.closest('[data-close-ctx]')) ctxModalEl.hidden = true;
});

/* ---- 使用指南：顶栏情境入口（指南弹窗由 guide.js 渲染） ---- */
document.getElementById('btnGuide')?.addEventListener('click', () => guideView.openGuide());
guideView.bindGuide();

/* ---- 关于 / 许可 / 反馈（任务351：原「反馈」独立窗口合并到此窗口，顶部只保留一个「关于」入口） ---- */
document.getElementById('btnAbout').addEventListener('click', () => {
  document.getElementById('aboutModal').hidden = false;
});
document.getElementById('aboutModal').addEventListener('click', (e) => {
  if (e.target.closest('[data-close-about]') || e.target === document.getElementById('aboutModal')) document.getElementById('aboutModal').hidden = true;
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-about-feedback-jump]')) return;
  document.getElementById('aboutFeedback')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
});

/* ---- 二维码放大层（支持与资源页 #/donate 的支付宝/微信收款码由此放大；按被点击图片设置大图） ---- */
const qrLightbox = document.getElementById('qrLightbox');
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-open-lightbox]');
  if (!trigger) return;
  // 占位态（img hidden / 加载失败）不打开放大层，避免显示破损图片
  if (trigger.tagName === 'IMG' && (trigger.hidden || !(trigger.naturalWidth > 0))) return;
  const big = qrLightbox.querySelector('.lightbox-img');
  if (big && trigger.tagName === 'IMG') {
    const src = trigger.currentSrc || trigger.src;
    if (src) big.src = src;
    if (trigger.alt) big.alt = trigger.alt;
  }
  qrLightbox.hidden = false;
});
qrLightbox.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-lightbox]') || e.target.tagName !== 'IMG') qrLightbox.hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    qrLightbox.hidden = true; devModalEl.hidden = true; ctxModalEl.hidden = true;
    // 计算工具的报告弹窗（每次渲染重建，全局兜底关闭）
    document.querySelectorAll('.modal-overlay').forEach(m => { if (!m.hidden) m.hidden = true; });
  }
});

/* ============================================================
   PHASE 72（80.txt §四/§五/§十八）：界面语言切换
   · 右上角「中文 | English」：当前语言高亮，点击立即切换（不刷新页面）
   · 切换只做两件事：① 外壳静态文案原地换（applyDom）② 当前视图重渲染换语言
     —— 视图重渲染前快照表单值、渲染后写回并重算，**计算结果与用户输入完全不变**
   · 视图没声明支持换语言（非核心工具/知识库）→ 不重渲染，整页保持原状
   ============================================================ */
const langSwitchEl = document.getElementById('langSwitch');
const syncLangSwitch = () => {
  const cur = i18n.getLocale();
  langSwitchEl?.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('on', b.dataset.lang === cur));
};
const applyTitle = () => {
  document.title = i18n.isEn() ? 'Casting Toolbox · Foundry Engineering Toolkit' : 'Casting Toolbox · 铸造工具箱';
};
i18n.initLocale();
i18n.applyDom(document);
syncLangSwitch();
applyTitle();

langSwitchEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('.lang-btn');
  if (btn) i18n.setLocale(btn.dataset.lang);
});
i18n.onChange(() => {
  i18n.applyDom(document);     // 外壳（侧栏/顶栏/弹窗）原地换语言
  syncLangSwitch();
  applyTitle();
  context.renderContextBar();  // 场景条由 JS 渲染，随语言重建（只读 context，不改数据）
  // 当前视图：支持换语言的 → 快照 + 重渲染 + 还原 + 重算（结果数值不变）
  viewState.relocalizeView(viewEl, () => render({ keepScroll: true }));
});

/* ---- 侧栏左下角版本显示：与 version.js 单一来源一致（V2.0.0 正式版不再显示候选代际文案）。 ---- */
(function applyVersion() {
  const a = document.getElementById('appVersion');
  if (a) a.textContent = VERSION_LABEL;
})();

/* ---- 启动 ---- */
devmode.applyNav();
context.renderContextBar();
render();

/* ---- 首屏后预取知识库（2026-09-11 挂 GitHub Pages 时加） ----
   172 个 JSON 合计仅 252KB，但走网络时瓶颈是往返次数：不预取的话用户第一次
   搜索 / 开缺陷查找 / 开工艺向导要现等几秒（本地磁盘无感，网页版明显）。
   延后 1.2s 让首屏先画完；失败静默忽略——真正用到时会再取一次。 */
setTimeout(() => { loadKnowledge().catch(() => {}); }, 1200);
