// ============================================================
// 本地全文搜索（离线 · 数据量小，评分式线性扫描足够快）
// 索引字段：标题(权重10) > 关键词(8) > 全文(2)
// 同时检索计算器注册表（名称/描述/关键词）
// ============================================================
import { DATA_INDEX } from '../data/index.js';
import { CALCULATORS } from '../calcs/registry.js';

let docsCache = null;
let docsLoading = null;          // 进行中的加载：并发调用共享同一轮，不重复发请求
let schemaCache = null;
const FETCH_CONCURRENCY = 16;    // 并发上限：文件多但单条小；既不慢也不一次打满对端

/** 加载类型注册表（318-F）：data/_schema/types.json 是加载/校验的唯一类型来源。
 *  未在注册表登记的分类会被拒绝加载（不再出现“数据已加载、校验器不知道”的盲区）。 */
export async function loadSchema() {
  if (schemaCache) return schemaCache;
  const res = await fetch('data/_schema/types.json');
  if (!res.ok) throw new Error('类型注册表加载失败: data/_schema/types.json');
  schemaCache = await res.json();
  return schemaCache;
}

/** 加载知识库全部 JSON（按 data/index.js 清单 + 类型注册表）
 *
 *  2026-09-11：原为串行 await，挂网页后 67s；改为并发抓取（FETCH_CONCURRENCY）。
 *  318-F：先读类型注册表；DATA_INDEX 的分类必须在 types.json 注册，每篇文档带 `_type` 元数据。
 *  语义保持不变：单条失败即跳过，返回顺序仍与 DATA_INDEX 清单一致。 */
export async function loadKnowledge() {
  if (docsCache) return docsCache;
  if (docsLoading) return docsLoading;   // 连续输入触发的重复调用，等同一次加载
  docsLoading = (async () => {
    const schema = await loadSchema();
    const types = schema.types || {};
    const tasks = [];
    for (const cat of Object.keys(DATA_INDEX)) {
      if (!types[cat]) throw new Error('未注册的知识类型: ' + cat);
      for (const file of DATA_INDEX[cat]) tasks.push({ cat, file, type: types[cat] });
    }
    const results = new Array(tasks.length);
    let next = 0;
    const worker = async () => {
      while (true) {
        const i = next++;
        if (i >= tasks.length) return;
        const { cat, file, type } = tasks[i];
        try {
          const res = await fetch(`data/${cat}/${file}`);
          results[i] = res.ok ? { ...(await res.json()), _cat: cat, _file: file, _type: type } : null;
        } catch (e) { results[i] = null; }   // 单条失败不影响整体
      }
    };
    await Promise.all(Array.from({ length: Math.min(FETCH_CONCURRENCY, tasks.length) }, worker));
    docsCache = results.filter(Boolean);
    return docsCache;
  })();
  try { return await docsLoading; }
  finally { docsLoading = null; }
}

/** 全部可用计算器（ready） */
export function getReadyCalcs() {
  return CALCULATORS.filter(c => c.status === 'ready');
}

// 318-J（P1）：案例记录类型中文标签（进入索引，可按“生产改善/失败经验/诊断过程/现场技巧”检索）
export const CASE_RECORD_LABEL = {
  case: '真实生产案例', failure: '失败经验', diagnostic: '诊断过程', tip: '现场技巧', improvement: '生产改善',
};

/* 318-J（P1）：检索同义词/相关词扩展表（纯数据 + 确定性规则；不引入外部服务/复杂系统）。
   设计约束：
   - 只扩大“去哪里找”，不合并工程概念：不同概念仍由各自卡片分别呈现，并在结果页显示口径提示（note）。
   - 触发词为用户可能输入的词（query 含 trigger 子串）；terms 为参与检索的相关词（原词始终保留并优先）。
   - 未命中触发词时，检索行为与 318-I 完全一致（保证旧测试与旧关键词不回归）。 */
export const SEARCH_SYNONYM_GROUPS = [
  {
    id: 'pour-temp',
    triggers: ['铁液温度', '铁水温度', '铁液浇注温度'],
    terms: ['浇注温度', '出铁温度', '浇温'],
    note: '“铁液温度”不是单一标准术语：已同时查找“浇注温度”与“出铁温度”相关卡片。出铁温度 ≠ 浇注温度，二者定义与测点不同，请按卡片说明核对。',
  },
  {
    id: 'oxide-film',
    triggers: ['氧化膜', '氧化夹杂', '双氧化膜'],
    terms: ['双膜', 'bifilm', '氧化膜', '氧化褶皱'],
    note: '本库多把“氧化膜”表述为“双膜 / bifilm / 氧化褶皱”（Campbell 十规则）。相关词只用于查找，不表示所有氧化膜问题都是同一缺陷。',
  },
  {
    id: 'empirical-formula',
    triggers: ['经验公式', '经验关系式', '估算公式'],
    terms: ['经验关系式', '估算公式', '适用边界', '不能互换'],
    note: '已同时查找“经验关系式 / 估算公式 / 适用边界”等相关表述。经验公式各有适用条件，不能直接互换或替代验证（见卡片“适用边界 / 尚未确认”）。',
  },
  {
    id: 'core-box',
    triggers: ['芯盒', '砂芯模具', '制芯模具'],
    terms: ['芯盒', '芯头', '型芯排气'],
    note: '“芯盒 / 制芯模具”与“芯头 / 型芯排气”相关但不等同：已同时查找相关卡片（芯头、排气/型芯排气），请按具体问题核对。',
  },
  {
    id: 'production-improvement',
    triggers: ['生产改善', '工艺改善', '现场改进'],
    terms: ['生产改善', '工艺改善', '现场改进'],
    note: '案例已按记录类型（生产改善 / 失败经验 / 诊断过程 / 现场技巧）建立索引。单一案例经验不构成普遍规律，请核对案例的“局限与注意事项”。',
  },
  {
    id: 'shrinkage-slang',
    triggers: ['缩水'],
    // 口语“缩水”两义：模具放尺（主，权重 0.8）与 收缩缺陷（次，权重 0.65，避免与放尺卡同分混淆）
    terms: ['缩尺', '线收缩', '收缩率', ['缩孔', 0.65], ['缩松', 0.65]],
    note: '“缩水”是口语：模具放尺语境常指“缩尺 / 线收缩率”，缺陷语境可指“缩孔 / 缩松”等收缩缺陷。两类卡片是不同概念，已分别列出（放尺类在前），请按上下文选择，勿混用。',
  },
  {
    id: 'shrinkage-defect-syn',
    triggers: ['收缩缺陷'],
    terms: ['缩孔', '缩松', '收缩'],
    note: '“收缩缺陷”涵盖缩孔、缩松等相关缺陷；二者定义、判据与对策不同，请分别查看对应卡片。',
  },
];

/** 查询的同义词/相关词扩展（供搜索与结果页提示共用；无扩展时 terms 为空） */
export function getSearchExpansion(query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return { original: '', terms: [], triggered: [], notes: [] };
  const terms = [];
  const weighted = [];   // [{ term, weight }]（默认 0.8；可按组覆盖，如“缩水”的缺陷义项 0.65）
  const triggered = [];
  const notes = [];
  for (const g of SEARCH_SYNONYM_GROUPS) {
    if (g.triggers.some((t) => q.includes(t.toLowerCase()))) {
      triggered.push(g.id);
      for (const item of g.terms) {
        const t = Array.isArray(item) ? item[0] : item;
        const w = Array.isArray(item) ? item[1] : 0.8;
        if (!terms.some((x) => x.toLowerCase() === t.toLowerCase())) { terms.push(t); weighted.push({ term: t, weight: w }); }
      }
      if (g.note) notes.push(g.note);
    }
  }
  return { original: q, terms, weighted, triggered, notes };
}

function flatText(doc) {
  // PHASE 65.1：索引并入 reference（book/chapter/author/school/method）——可按 "Campbell/1:1:n" 搜到来源与方法元数据
  // 318-F：案例记录没有 content/reference，按案例叙事字段建索引（检索面：问题/调查/失败尝试/根因/措施/结果/条件）
  // 318-J：案例索引补 recordType 中文标签（生产改善/失败经验/诊断过程/现场技巧/真实生产案例）
  if (doc._cat === 'cases' || doc.recordType) {
    const c = {
      recordTypeLabel: CASE_RECORD_LABEL[doc.recordType] || doc.recordType || '',
      summary: doc.summary, problem: doc.problem, investigation: doc.investigation,
      failedAttempts: doc.failedAttempts, rootCause: doc.rootCause, solution: doc.solution,
      result: doc.result, quantitativeData: doc.quantitativeData, applicability: doc.applicability,
      limitations: doc.limitations, missingInformation: doc.missingInformation,
      material: doc.material, process: doc.process, product: doc.product, keywords: doc.keywords,
    };
    return JSON.stringify({ c, r: doc.source }).toLowerCase();
  }
  return JSON.stringify({ c: doc.content, r: doc.reference }).toLowerCase();
}

// 318-J：过泛的 2 字关键词不参与“query 包含关键词”匹配（避免 温度/工艺/缺陷 等噪词把无关卡排前）
const GENERIC_KEYWORDS = new Set(['温度', '时间', '工艺', '缺陷', '问题', '方法', '材料', '铸件', '铸造', '生产', '质量', '表面', '组织', '性能', '合金', '模具', '变化', '影响', '原因']);

// 单次命中评分（原 318-I 规则：标题 10 > 关键词 8 > 正文 2；318-J 增加案例记录类型标签 6）
function scoreTerm(term, title, kw, content, recordLabel) {
  let s = 0;
  if (title.includes(term) || term.includes(title)) s += 10;
  // 318-J：query 含关键词（term.includes(k)）保留原有中文连写检索能力，但排除极泛的 2 字关键词
  // （如“温度”会让“铁液温度”命中热处理规范卡）；关键词包含 query（k.includes(term)）不受影响。
  else if (kw.some((k) => k.includes(term) || (term.includes(k) && !GENERIC_KEYWORDS.has(k)))) s += 8;
  if (content.includes(term)) s += 2;
  if (recordLabel && (recordLabel.includes(term) || term.includes(recordLabel))) s += 6;
  return s;
}

/** 搜索知识库，返回 [{doc, score, cat, snippet, matchedExpansion?}] */
export function searchKnowledge(query, docs) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const ex = getSearchExpansion(q);
  const extra = ex.weighted
    .map((w) => ({ term: w.term.toLowerCase(), weight: w.weight }))
    .filter((w) => w.term && w.term !== q);
  const out = [];
  for (const d of docs) {
    const title = (d.title || '').toLowerCase();
    const kw = (d.keywords || []).map((k) => k.toLowerCase());
    const content = flatText(d);
    const recordLabel = d._cat === 'cases' ? (CASE_RECORD_LABEL[d.recordType] || '').toLowerCase() : '';
    const base = scoreTerm(q, title, kw, content, recordLabel);
    // 相关词按组权重（默认 0.8）只作补充：原词命中始终优先；扩展命中不取代原词排序
    let expBest = 0; let expTerm = '';
    for (const w of extra) {
      const s = scoreTerm(w.term, title, kw, content, recordLabel) * w.weight;
      if (s > expBest) { expBest = s; expTerm = w.term; }
    }
    const total = base + expBest;
    if (total <= 0) continue;
    const snipTerm = base > 0 ? q : expTerm;
    out.push({
      doc: d, score: Math.round(total * 100) / 100, cat: d._cat,
      snippet: snippetOf(content, snipTerm),
      ...(base <= 0 && expTerm ? { matchedExpansion: expTerm } : {}),
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 25);
}

// 计算器关键词匹配（318-J：同样支持相关词扩展；原词命中优先由布尔集合表达）
function calcMatches(c, q) {
  return c.name.toLowerCase().includes(q) ||
    c.desc.toLowerCase().includes(q) ||
    (c.keywords || []).some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()));
}

// 318-J：扩展词与计算器匹配用“严格包含”（避免用 2 字泛关键词反向匹配出无关计算器）
function calcMatchesExact(c, term) {
  return c.name.toLowerCase().includes(term) ||
    c.desc.toLowerCase().includes(term) ||
    (c.keywords || []).some((k) => k.toLowerCase().includes(term));
}

/** 搜索计算器（原词用原规则；同义词扩展词用严格包含；同一计算器只返回一次） */
export function searchCalcs(query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const ex = getSearchExpansion(q);
  const extra = ex.weighted.map((w) => w.term.toLowerCase()).filter((t) => t && t !== q);
  return getReadyCalcs().filter((c) => calcMatches(c, q) || extra.some((t) => calcMatchesExact(c, t)));
}

function snippetOf(text, q) {
  const idx = text.indexOf(q);
  if (idx < 0) return '';
  const start = Math.max(0, idx - 22);
  return '…' + text.slice(start, idx + q.length + 28).replace(/[":,{}[\]]/g, ' ') + '…';
}
