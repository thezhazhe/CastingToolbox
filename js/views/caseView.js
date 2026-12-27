// ============================================================
// 318-F：工程案例与经验 —— 共享渲染（案例卡片 / 案例详情）
// 供 knowledge.js（搜索结果、相关知识卡下的“相关案例”）与 caseLibrary.js 复用。
// 本模块不 import knowledge.js（避免循环依赖）；跳知识卡用 hash '#/search/<id>'。
// 展示原则：不显示内部 ID / JSON 字段名；状态用通俗中文；缺失信息写“原文未提供”。
// ============================================================
import { CALCULATORS } from '../../calcs/registry.js';

export const CASE_TYPE_LABEL = {
  case: '真实生产案例', failure: '失败经验', diagnostic: '诊断过程', tip: '现场技巧', improvement: '生产改善',
};
export const CASE_TYPE_ICON = { case: '📋', failure: '⚠️', diagnostic: '🔍', tip: '🧠', improvement: '📈' };

// 证据/审核状态 → 通俗中文（不向用户显示英文缩写）
export const EVIDENCE_PLAIN = {
  SOURCE_REGISTERED: '来源已登记',
  SOURCE_VERIFIED: '已核对原始资料',
  ENGINEERING_REVIEWED: '已完成工程评审',
  INDEPENDENTLY_CORROBORATED: '有独立来源佐证',
  READY_FOR_KNOWLEDGE_BASE: '符合入库条件',
};
export const EVIDENCE_CLS = {
  SOURCE_REGISTERED: 'conf-mid',
  SOURCE_VERIFIED: 'conf-high',
  ENGINEERING_REVIEWED: 'conf-high',
  INDEPENDENTLY_CORROBORATED: 'conf-high',
  READY_FOR_KNOWLEDGE_BASE: 'conf-high',
};
export const ALLOWED_USE_LABEL = {
  reference_only: '仅供工程参考，不直接用于计算',
  knowledge: '正式知识',
  do_not_use_for_calc: '禁止用于计算',
};
export const LINK_LABEL = {
  defects: '相关缺陷', materials: '相关材料', processes: '相关工艺',
  equipment: '相关设备', rules: '相关规则', calcs: '相关计算工具', cases: '相关案例',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const val = (v) => {
  if (v === undefined || v === null || v === '') return '';
  return String(v);
};

/* 318-I：使用/证据徽章（证据状态 + 使用限制）。供详情页顶部与底部“证据与使用说明”复用；
   徽章容器统一用 .case-badge-row / .case-badges（flex-wrap + nowrap），不再被挤成窄条换行。 */
export function caseUsageBadgesHtml(doc) {
  const out = [];
  for (const s of (Array.isArray(doc.evidenceStatus) ? doc.evidenceStatus : [])) {
    out.push(`<span class="kb-conf ${EVIDENCE_CLS[s] || 'conf-mid'}">${esc(EVIDENCE_PLAIN[s] || s)}</span>`);
  }
  if (doc.allowedUse && ALLOWED_USE_LABEL[doc.allowedUse]) {
    out.push(`<span class="kb-conf conf-mid">${esc(ALLOWED_USE_LABEL[doc.allowedUse])}</span>`);
  }
  return out.join('');
}

export function caseBadgesHtml(doc) {
  const out = [];
  const rt = CASE_TYPE_LABEL[doc.recordType] || doc.recordType || '';
  if (rt) out.push(`<span class="chip">${esc(rt)}</span>`);
  out.push(caseUsageBadgesHtml(doc));
  return out.join('');
}

/* 318-J（P1）：案例搜索结果/列表卡片上明确区分“原文事实 / 编者/作者解释 / 工程推断（非原文）/ 推荐方案验证状态”，
   避免单一案例经验被误读为普遍规律。数据全部来自案例已有字段（rootCause.* / result），不新增数据字段。 */
export function caseFacets(doc) {
  const rc = (doc && doc.rootCause) || {};
  const out = ['原文事实'];
  const ae = val(rc.authorExplanation).trim();
  if (ae && !/^无单独作者解释/.test(ae)) out.push('编者/作者解释');
  if (val(rc.engineeringAnalysis).trim()) out.push('工程推断（非原文）');
  return out;
}

export function caseValidationText(doc) {
  const r = val(doc && doc.result).trim();
  if (!r || /未提供/.test(r)) return '方案验证：未提供';
  return '结果：原文有结果句（未独立验证）';
}

/** 案例卡片（搜索结果 / 列表用；data-id 兼容 knowledge.js 的点击委托） */
export function caseCardHtml(doc, opts = {}) {
  const summary = val(doc.summary || doc.problem).slice(0, 120);
  const facets = caseFacets(doc).map((f) => `<span class="chip">${esc(f)}</span>`).join('');
  const validation = caseValidationText(doc);
  return `<div class="card hover kb-item cat-rule" data-id="${esc(doc.id)}" data-case="1">
    <div class="kb-item-main">
      <div class="kb-item-title">${CASE_TYPE_ICON[doc.recordType] || '🧾'} ${esc(doc.title)}</div>
      <div class="kb-item-summary">${esc(summary)}</div>
      <div class="case-facets">${facets}<span class="chip case-facet-validation">${esc(validation)}</span></div>
      <div class="kb-item-meta">${caseBadgesHtml(doc)}${doc.product ? ` · ${esc(doc.product)}` : ''}${doc.material ? ` · ${esc(doc.material)}` : ''}</div>
      <div class="field-hint case-disclaimer">单一案例经验，不构成普遍规律；原文事实 / 解释 / 推断与验证状态见详情分区。</div>
    </div>
    <div class="kb-item-right"><span class="kb-arrow">›</span></div>
  </div>`;
}

/** 知识卡下方的迷你案例卡：点击跳 #/cases/<id> */
export function caseMiniCardHtml(doc) {
  return `<div class="card hover kb-item kb-item-sm cat-rule" data-case-link="${esc(doc.id)}">
    <div class="kb-item-main">
      <div class="kb-item-title">${CASE_TYPE_ICON[doc.recordType] || '🧾'} ${esc(doc.title)}</div>
      <div class="kb-item-meta">${caseBadgesHtml(doc)}</div>
    </div>
    <div class="kb-item-right"><span class="kb-arrow">›</span></div>
  </div>`;
}

/** 某条知识 / 计算器 / 缺陷被哪些案例 links 引用 */
export function relatedCasesFor(docId, docs) {
  return (docs || []).filter((d) => {
    if (d._cat !== 'cases') return false;
    const links = d.links || {};
    return Object.values(links).some((arr) => Array.isArray(arr) && arr.includes(docId));
  });
}

function section(title, body, emptyText = '原文未提供') {
  return `<div class="card section-card">
    <div class="section-card-title">${title}</div>
    <div>${body && String(body).trim() ? body : `<div class="field-hint">${emptyText}</div>`}</div>
  </div>`;
}

function listHtml(arr) {
  if (!Array.isArray(arr) || !arr.length) return '';
  return `<ul class="kb-list-ul">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

function failedAttemptsHtml(arr) {
  if (!Array.isArray(arr) || !arr.length) return '';
  return arr.map((f, i) => `<div class="kb-stat" style="margin-bottom:8px">
    <div class="kb-stat-k">尝试 ${i + 1}</div>
    <div class="kb-stat-v" style="font-weight:400">${esc(f.attempt || '')}</div>
    ${f.outcome ? `<div class="field-hint">结果：${esc(f.outcome)}</div>` : ''}
    ${f.whyFailed ? `<div class="field-hint">为什么不行：${esc(f.whyFailed)}</div>` : ''}
    ${f.evidence ? `<div class="field-hint">出处：${esc(f.evidence)}</div>` : ''}
  </div>`).join('');
}

function rootCauseHtml(rc) {
  if (!rc || typeof rc !== 'object') return '';
  const parts = [];
  if (rc.original) parts.push(`<div class="kb-stat"><div class="kb-stat-k">原文记载</div><div class="kb-stat-v" style="font-weight:400">${esc(rc.original)}</div></div>`);
  if (rc.authorExplanation) parts.push(`<div class="kb-stat"><div class="kb-stat-k">原作者解释</div><div class="kb-stat-v" style="font-weight:400">${esc(rc.authorExplanation)}</div></div>`);
  if (rc.engineeringAnalysis) parts.push(`<div class="kb-stat"><div class="kb-stat-k">后续工程分析（非原文）</div><div class="kb-stat-v" style="font-weight:400">${esc(rc.engineeringAnalysis)}</div></div>`);
  return parts.join('');
}

function linksHtml(doc, docs, byId) {
  const links = doc.links || {};
  const blocks = [];
  for (const [key, arr] of Object.entries(links)) {
    if (!Array.isArray(arr) || !arr.length) continue;
    if (key === 'calcs') {
      blocks.push(`<div class="kb-group"><div class="kb-group-title">${LINK_LABEL.calcs}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${arr.map((id) => {
          const c = CALCULATORS.find((x) => x.id === id);
          return c ? `<button class="btn btn-ghost" data-open-calc="${esc(c.id)}" style="padding:4px 12px;font-size:.76rem">${c.icon || '🧮'} ${esc(c.name)} →</button>` : '';
        }).join('')}</div></div>`);
      continue;
    }
    const items = arr.map((id) => byId.get(id)).filter(Boolean);
    if (!items.length) continue;
    blocks.push(`<div class="kb-group"><div class="kb-group-title">${LINK_LABEL[key] || key}</div>
      <div class="kb-list" style="margin-top:6px">${items.map((d) => `<div class="card hover kb-item kb-item-sm" data-open-doc="${esc(d.id)}">
        <div class="kb-item-title">${esc(d.title)}</div><div class="kb-item-right"><span class="kb-arrow">›</span></div></div>`).join('')}</div></div>`);
  }
  return blocks.join('');
}

/** 案例详情页 */
export function renderCaseDetail(container, doc, docs) {
  window.scrollTo(0, 0);
  const byId = new Map((docs || []).map((d) => [d.id, d]));
  const src = doc.source || {};
  // 318-I（§4.2/§6.4）：原书图片不在产品中展示；案例详情页不再显示任何图号/图片登记（images 字段仅保留为内部来源定位元数据）。

  container.innerHTML = `
    <div class="page-head case-head" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
      <div style="min-width:0">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
          <button class="btn btn-ghost case-back" data-back>← 返回</button>
          <span class="tool-icon" style="width:36px;height:36px;font-size:1.05rem">🧾</span>
          <h1 class="page-title" style="font-size:1.2rem">案例参考</h1>
        </div>
        <p class="page-sub" style="color:var(--text);font-weight:600">${esc(doc.title)}</p>
        <div class="case-badge-row" style="margin-top:6px">${caseBadgesHtml(doc)}</div>
        <p class="page-sub">${(doc.keywords || []).map((k) => `<span class="chip">${esc(k)}</span>`).join(' ')}</p>
      </div>
      <span class="badge-status badge-ready">✓ 可用</span>
    </div>
    <div class="calc-single">
      <div class="calc-col">
        ${doc.summary ? section('一句话说明', esc(doc.summary)) : ''}
        ${section('① 遇到了什么问题', esc(val(doc.problem)))}
        ${section('② 当时怎么调查', esc(val(doc.investigation)))}
        ${section('③ 尝试过什么方法', failedAttemptsHtml(doc.failedAttempts))}
        ${section('④ 最后怎么解决', esc(val(doc.solution)))}
        ${section('⑤ 实际效果如何', `${doc.result ? `<div>${esc(doc.result)}</div>` : ''}${doc.quantitativeData ? `<div class="field-hint">数据：${esc(doc.quantitativeData)}</div>` : ''}`)}
        ${section('⑥ 原因分析（区分原文与后续分析）', rootCauseHtml(doc.rootCause))}
        ${section('⑦ 适用于什么情况', esc(val(doc.applicability)))}
        ${section('⑧ 局限与注意事项', esc(val(doc.limitations)))}
        ${section('⑨ 还缺什么信息', esc(val(doc.missingInformation)))}
        ${section('🔗 相关知识', linksHtml(doc, docs, byId))}
        ${section('📌 原始来源', `
          <div class="field-hint">《${esc(src.book || '—')}》${src.chapter ? ` · ${esc(src.chapter)}` : ''}${src.pdfPage ? ` · PDF p.${esc(src.pdfPage)}` : ''}${src.printedPage ? ` · 印刷 p.${esc(src.printedPage)}` : ''}</div>
          ${src.quote ? `<blockquote class="field-hint" style="margin:8px 0;padding-left:10px;border-left:3px solid var(--border,#ddd)">“${esc(src.quote)}”</blockquote>` : ''}
          <div class="field-hint">原始书籍仅作内部研究来源；此处只给出出处与短引，不复制原文与图片。</div>
        `)}
        ${section('✅ 证据与使用说明', `<div class="case-badge-row">${caseUsageBadgesHtml(doc)}</div>
          <div class="field-hint" style="margin-top:8px">单一案例经验不能当作通用工艺规律；涉及计算请以对应计算器及本厂工艺复核为准。</div>`)}
      </div>
    </div>
  `;

  container.querySelector('[data-back]')?.addEventListener('click', () => {
    const ret = (() => { try { return sessionStorage.getItem('ct-case-return'); } catch (e) { return null; } })();
    if (ret) { try { sessionStorage.removeItem('ct-case-return'); } catch (e) {} location.hash = ret; return; }
    location.hash = '#/cases';
  });
  container.querySelectorAll('[data-open-calc]').forEach((el) =>
    el.addEventListener('click', () => { location.hash = '#/calculators/' + el.dataset.openCalc; }));
  container.querySelectorAll('[data-open-doc]').forEach((el) =>
    el.addEventListener('click', () => { location.hash = '#/search/' + encodeURIComponent(el.dataset.openDoc); }));
  container.querySelectorAll('[data-case-link]').forEach((el) =>
    el.addEventListener('click', () => { location.hash = '#/cases/' + el.dataset.caseLink; }));
}
