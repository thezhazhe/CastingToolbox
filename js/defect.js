// ============================================================
// 缺陷查找 · 逻辑层（只读，不写数据）
// 依赖：data/defects.js（分类+别名）· data/defects/*.json（对策正文）
//       data/tags.js（mat: 材质过滤）
// 入口：searchDefects(query, { mat, cat }) → { hits:[{doc,score,how}], total }
// ============================================================
import { loadKnowledge } from './search.js';
import { DEFECT_ALIASES, categoryOf } from '../data/defects.js';
import { TAGS } from '../data/tags.js';

/** 全部缺陷文档（知识库缓存，一次性加载） */
export async function defectDocs() {
  return (await loadKnowledge()).filter(d => d._cat === 'defects');
}

/** 各分类下的缺陷数量（顶部分类 chips 显示用） */
export function categoryCounts(docs) {
  const counts = { all: docs.length };
  for (const d of docs) {
    const c = categoryOf(d.id) || '其他';
    counts[c] = (counts[c] || 0) + 1;
  }
  return counts;
}

/**
 * 检索缺陷：
 *   query — 缺陷名 / 俗称 / 症状关键词，支持空格/逗号分词（任一词命中即算）
 *   mat   — 材质族（灰铁/球铁/铸钢/铝合金/铜合金），按 TAGS mat: 过滤
 *   cat   — 大类 id（DEFECT_CATEGORIES），按 CATEGORY_OF 过滤
 * 命中权重（318-J 收紧俗称匹配）：
 *   别名完全相等(100) > 查询包含别名(90) > 标题(60) > 别名部分包含(55，≥2 字词且非泛词) > 关键词(40) > 正文全文(20)
 * 318-J 修复的问题（318-I 审计）：
 *   ① 旧逻辑 aliases.some(a => a.includes(t)) 让 2 字泛词（如“铸件”）命中所有含“铸件××”别名的不同缺陷
 *      （搜“铸件 缩孔”时 burning_on/hot_crack/flash 也按“俗称”得 100 分）。现过滤泛词，并要求完全/包含/长度≥3。
 *   ② 部分匹配（如“氧化膜”命中 cold_shut 的别名“氧化膜夹层”、“冒口”命中 shrinkage_defect 的别名“冒口下缩孔”）
 *      降为 55 分并明确标注 how='按相关俗称（部分匹配）'，不再与完全俗称等同，也不丢失相关召回。
 */
const GENERIC_TOKENS = new Set(['铸件', '铸造', '缺陷', '问题', '原因', '处理', '检查', '排查', '方法', '如何', '为什么', '什么', '怎么办', '怎样']);

export async function searchDefects(query, { mat = '', cat = '' } = {}) {
  const docs = await defectDocs();
  let list = docs;
  if (mat) list = list.filter(d => (TAGS[d.id] || []).includes('mat:' + mat));
  if (cat) list = list.filter(d => categoryOf(d.id) === cat);

  const q = String(query || '').trim().toLowerCase();
  if (!q) return { hits: list.map(d => ({ doc: d, score: 0, how: '' })), total: docs.length };

  const tokens = q.split(/[\s,，、/]+/).filter(Boolean);
  const matchTokens = tokens.filter(t => !GENERIC_TOKENS.has(t));
  if (!matchTokens.length) return { hits: [], total: docs.length };
  const hits = [];
  for (const d of list) {
    const aliases = DEFECT_ALIASES[d.id] || [];
    const title = d.title.toLowerCase();
    const keywords = (d.keywords || []).map(k => k.toLowerCase());
    const content = JSON.stringify(d.content).toLowerCase();
    let score = 0, how = '';
    const multi = matchTokens.length > 1;
    const titleHit = multi ? matchTokens.every(t => title.includes(t)) : title.includes(matchTokens[0]);
    const kwHit = multi
      ? matchTokens.every(t => keywords.some(k => k.includes(t) || t.includes(k)))
      : keywords.some(k => k.includes(matchTokens[0]) || matchTokens[0].includes(k));
    if (matchTokens.some(t => aliases.some(a => a === t))) { score = 100; how = '按名称/俗称'; }
    else if (matchTokens.some(t => aliases.some(a => a.length >= 2 && t.includes(a)))) { score = 90; how = '按名称/俗称'; }
    else if (titleHit) { score = 60; how = '按名称'; }
    else if (matchTokens.some(t => aliases.some(a => a.includes(t)))) { score = 55; how = '按相关俗称（部分匹配）'; }
    else if (kwHit) { score = 40; how = '按关键词'; }
    else if (matchTokens.every(t => content.includes(t))) { score = 20; how = '按内容'; }
    if (score) hits.push({ doc: d, score, how });
  }
  hits.sort((a, b) => b.score - a.score);
  return { hits, total: docs.length };
}
