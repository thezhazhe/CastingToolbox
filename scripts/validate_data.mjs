// ============================================================
// 知识库 JSON 自动校验（318-F：类型注册表驱动）
// 唯一类型/枚举来源：data/_schema/types.json
// 来源登记：data/_sources/sources.json
// 检查：类型覆盖 / 文件加载 / 必填字段 / 分类一致 / ID 唯一 / 关联目标存在 /
//       来源引用 / 证据状态 / allowedUse / 领域数值范围 / 树 / 标签 / 场景 / 缺陷映射
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_INDEX } from '../data/index.js';
import { TAXONOMY, taxonomyPrimaryIds, taxonomyLinkIds } from '../data/taxonomy.js';
import { TAGS, TAG_PREFIXES } from '../data/tags.js';
import { SCENARIOS, LINES, PRODS, METHODS } from '../data/scenarios.js';
import { DEFECT_ALIASES, CATEGORY_OF, DEFECT_CATEGORIES } from '../data/defects.js';
import { CALCULATORS } from '../calcs/registry.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TYPES_PATH = path.join(ROOT, 'data', '_schema', 'types.json');
const SOURCES_PATH = path.join(ROOT, 'data', '_sources', 'sources.json');

// ---- 领域规则：字段 → 允许数值范围（抽取字符串中的每个数字校验） ----
const FIELD_RULES = {
  pour_temperature:   { min: 600,  max: 1800, label: '浇注温度℃' },
  density:            { min: 2.5,  max: 9.0,  label: '密度kg/dm³（铝2.6~2.8/铁6.9~7.4/铜7.5~8.9）' },
  carbon:             { min: 0.1,  max: 4.8,  label: '碳%（铸钢0.2~0.45，铸铁3.2~3.8）' },
  silicon:            { min: 0.3,  max: 14,   label: '硅%（铸铁2~3，铝硅合金6~13）' },
  manganese:          { min: 0,    max: 1.5,  label: '锰%' },
  phosphorus:         { min: 0,    max: 0.5,  label: '磷%' },
  sulfur:             { min: 0,    max: 0.2,  label: '硫%' },
  carbon_equivalent:  { min: 3.5,  max: 4.8,  label: '碳当量CE' },
  linear_shrinkage:   { min: 0.3,  max: 2.5,  label: '线收缩率%' },
  volumetric_shrinkage: { min: 1,  max: 8,    label: '体收缩率%' },
  riser_efficiency:   { min: 10,   max: 60,   label: '补缩效率%' },
  elongation:         { min: 0,    max: 30,   label: '延伸率%' },
};

function extractNumbers(str) {
  if (typeof str === 'number') return [str];
  if (typeof str !== 'string') return [];
  return (str.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
}

let errors = 0, warnings = 0, total = 0;
const log = (type, msg) => console.error(`  ${type} ${msg}`);

// ---------- 加载注册表与来源 ----------
let typesDoc, sourcesDoc;
try { typesDoc = JSON.parse(fs.readFileSync(TYPES_PATH, 'utf8')); }
catch (e) { console.log(`FAILED: 类型注册表缺失或无法解析 ${TYPES_PATH}: ${e.message}`); process.exit(1); }
try { sourcesDoc = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8')); }
catch (e) { console.log(`FAILED: 来源登记表缺失或无法解析 ${SOURCES_PATH}: ${e.message}`); process.exit(1); }

const TYPES = typesDoc.types || {};
const ENUMS = typesDoc.enums || {};
const SOURCES = sourcesDoc.sources || {};
const sourceIds = new Set(Object.keys(SOURCES));
const calcIds = new Set(CALCULATORS.map(c => c.id));
const EVIDENCE_RANK = { SOURCE_REGISTERED: 0, SOURCE_VERIFIED: 1, ENGINEERING_REVIEWED: 2, INDEPENDENTLY_CORROBORATED: 3, READY_FOR_KNOWLEDGE_BASE: 4 };
const ALLOWED_USE = ENUMS.allowedUse || [];

// ---------- 注册表自检 ----------
if (typesDoc.schemaVersion !== 1) { errors++; log('ERROR', `types.json schemaVersion 非法：${typesDoc.schemaVersion}`); }
for (const [key, t] of Object.entries(TYPES)) {
  if (!t.dir || !Array.isArray(t.required) || !t.label) { errors++; log('ERROR', `类型 ${key} 缺 dir/required/label`); }
  if (!DATA_INDEX[key]) { errors++; log('ERROR', `注册类型 ${key} 未在 data/index.js 登记（会被加载器忽略）`); }
}
for (const cat of Object.keys(DATA_INDEX)) {
  if (!TYPES[cat]) { errors++; log('ERROR', `data/index.js 分类 ${cat} 未在 types.json 注册（未注册类型）`); }
}

// ---------- 来源登记表校验 ----------
if (sourcesDoc.schemaVersion !== 1) { errors++; log('ERROR', `sources.json schemaVersion 非法：${sourcesDoc.schemaVersion}`); }
const SRC_REQ = ['id', 'name', 'type', 'author', 'edition', 'language', 'locator', 'rights', 'notes'];
const SRC_TYPES = ENUMS.sourceType || [];
for (const [key, s] of Object.entries(SOURCES)) {
  if (s.id !== key) { errors++; log('ERROR', `来源 ${key} 的 id 字段不一致：${s.id}`); }
  for (const f of SRC_REQ) if (!(f in s)) { errors++; log('ERROR', `来源 ${key} 缺字段 ${f}`); }
  if (!SRC_TYPES.includes(s.type)) { errors++; log('ERROR', `来源 ${key} 的 type 非法：${s.type}`); }
}
const legacyMap = sourcesDoc.legacyBookMap || {};
for (const [book, sid] of Object.entries(legacyMap)) {
  if (!sourceIds.has(sid)) { errors++; log('ERROR', `legacyBookMap "${book}" 指向未登记来源：${sid}`); }
}
console.log(`[sources] ${Object.keys(SOURCES).length} 条来源 · legacyBookMap ${Object.keys(legacyMap).length} 条`);

// ---------- 文件覆盖 / 加载检查 ----------
const typeDirs = new Set(Object.values(TYPES).map(t => t.dir));
const typeDirToKey = Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t.dir, k]));
const dirsOnDisk = fs.existsSync(path.join(ROOT, 'data'))
  ? fs.readdirSync(path.join(ROOT, 'data'), { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('_')).map(d => d.name)
  : [];
for (const d of dirsOnDisk) {
  if (!typeDirs.has(d)) {
    const p = path.join(ROOT, 'data', d);
    const hasJson = fs.existsSync(p) && fs.readdirSync(p).some(f => f.endsWith('.json'));
    if (hasJson) { errors++; log('ERROR', `data/${d} 含 JSON 但该目录未在 types.json 注册（未注册类型目录）`); }
  }
}
for (const [key, t] of Object.entries(TYPES)) {
  const dir = path.join(ROOT, 'data', t.dir);
  if (!fs.existsSync(dir)) { errors++; log('ERROR', `类型 ${key} 的目录不存在：data/${t.dir}`); continue; }
  const onDisk = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  const inIndex = (DATA_INDEX[key] || []).slice().sort();
  for (const f of onDisk) if (!inIndex.includes(f)) { errors++; log('ERROR', `文件未在 DATA_INDEX 登记：${key}/${f}`); }
  for (const f of inIndex) if (!onDisk.includes(f)) { errors++; log('ERROR', `DATA_INDEX 登记的文件不存在：${key}/${f}`); }
  console.log(`[${key}] ${onDisk.length} file(s)`);
}

// ---------- 读取全部文档 ----------
const docs = [];          // {key, file, doc}
const idsByType = {};     // typeKey -> Set(ids)
const idOwner = new Map(); // id -> typeKey
for (const key of Object.keys(DATA_INDEX)) {
  idsByType[key] = new Set();
  for (const f of DATA_INDEX[key]) {
    const p = path.join(ROOT, 'data', TYPES[key] ? TYPES[key].dir : key, f);
    if (!fs.existsSync(p)) continue; // 已在文件覆盖检查中报错
    total++;
    let j;
    try { j = JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (e) { errors++; log('ERROR', `JSON 解析失败 ${key}/${f}: ${e.message}`); continue; }
    docs.push({ key, file: f, doc: j });
    if (j.id) {
      if (idOwner.has(j.id)) { errors++; log('ERROR', `id 重复：${j.id}（${idOwner.get(j.id)} 与 ${key}/${f}）`); }
      else { idOwner.set(j.id, key); idsByType[key].add(j.id); }
    }
  }
}

// 模板：允许的链接键 → 目标类型
const DEFAULT_LINK_TARGETS = { defects: 'defects', materials: 'materials', processes: 'process', equipment: 'equipment', rules: 'rules', calcs: '__calcs__', cases: 'cases' };

function linkExists(targetType, id) {
  if (targetType === '__calcs__') return calcIds.has(id);
  return idsByType[targetType] ? idsByType[targetType].has(id) : false;
}

function validateEvidenceStatus(states, where, { required = false } = {}) {
  if (states === undefined) { if (required) { errors++; log('ERROR', `缺 evidenceStatus ${where}`); } return; }
  if (!Array.isArray(states) || states.length === 0) { errors++; log('ERROR', `evidenceStatus 必须是非空数组 ${where}`); return; }
  const rank = [];
  for (const s of states) {
    if (!(s in EVIDENCE_RANK)) { errors++; log('ERROR', `evidenceStatus 非法值 "${s}" ${where}`); continue; }
    rank.push(EVIDENCE_RANK[s]);
  }
  if (new Set(rank).size !== rank.length) { errors++; log('ERROR', `evidenceStatus 有重复状态 ${where}`); }
  rank.sort((a, b) => a - b);
  if (!rank.includes(0)) { errors++; log('ERROR', `evidenceStatus 必须包含 SOURCE_REGISTERED（来源登记不是核验，但不能跳过）${where}`); }
  for (let i = 0; i < rank.length; i++) {
    if (rank[i] !== i) { errors++; log('ERROR', `evidenceStatus 状态跳跃：需先具备前序状态（${states.join(',')}）${where}`); break; }
  }
}

function validateSourceRefs(refs, where) {
  if (refs === undefined) return;
  if (!Array.isArray(refs)) { errors++; log('ERROR', `sourceRefs 必须是数组 ${where}`); return; }
  for (const r of refs) {
    if (!r || typeof r !== 'object') { errors++; log('ERROR', `sourceRefs 元素非法 ${where}`); continue; }
    if (!r.sourceId) { errors++; log('ERROR', `sourceRefs 缺 sourceId ${where}`); continue; }
    if (!sourceIds.has(r.sourceId)) { errors++; log('ERROR', `sourceRefs 指向未登记来源 "${r.sourceId}" ${where}`); }
    if (r.status !== undefined && !(r.status in EVIDENCE_RANK)) { errors++; log('ERROR', `sourceRefs.status 非法 "${r.status}" ${where}`); }
    for (const pk of ['pdfPage', 'printedPage']) {
      if (r[pk] !== undefined && !/^\d+(\s*[-–—]\s*\d+)?$/.test(String(r[pk]))) {
        errors++; log('ERROR', `sourceRefs.${pk} 页码格式非法 "${r[pk]}" ${where}`);
      }
    }
  }
}

function validateLinks(links, where, typeDef) {
  if (links === undefined) return 0;
  if (typeof links !== 'object' || links === null || Array.isArray(links)) { errors++; log('ERROR', `links 必须是对象 ${where}`); return 0; }
  const targets = typeDef.linkTargets || DEFAULT_LINK_TARGETS;
  let count = 0;
  for (const [key, arr] of Object.entries(links)) {
    if (!(key in targets)) { errors++; log('ERROR', `links 未知关联键 "${key}" ${where}`); continue; }
    if (!Array.isArray(arr)) { errors++; log('ERROR', `links.${key} 必须是数组 ${where}`); continue; }
    for (const id of arr) {
      count++;
      if (typeof id !== 'string' || !linkExists(targets[key], id)) {
        errors++; log('ERROR', `links.${key} 目标不存在：${id} ${where}`);
      }
    }
  }
  return count;
}

function validateEntry(j, file, key) {
  const where = `(${key}/${file})`;
  const t = TYPES[key];
  if (!t) return; // 未注册类型已在上面报错

  // ---- 必填字段 ----
  const required = t.required || [];
  for (const f of required) {
    if (j[f] === undefined || j[f] === null || j[f] === '') {
      errors++; log('ERROR', `缺少必填字段 [${f}] ${where}`);
      return;
    }
  }

  // ---- 分类一致 ----
  if (t.category) {
    if (j.category !== t.category) { errors++; log('ERROR', `category 非法 "${j.category}"（应为 ${t.category}）${where}`); }
  } else if (j.category !== undefined && j.category !== t.category) {
    // 例如 campbell：类型未要求 category；若写则不作强制
  }

  // ---- ID 与文件名一致 ----
  const stem = file.replace(/\.json$/, '');
  if (j.id && j.id !== stem) { errors++; log('ERROR', `id 与文件名不一致：id="${j.id}" file="${file}" ${where}`); }

  // ---- confidence ----
  if (t.confidenceRequired || j.confidence !== undefined) {
    if (!(ENUMS.confidence || []).includes(j.confidence)) {
      errors++; log('ERROR', `confidence 非法 "${j.confidence}"（应为 ${(ENUMS.confidence || []).join('/')}）${where}`);
    }
  }

  // ---- reference（非案例） ----
  if (key !== 'cases') {
    if (!j.reference || typeof j.reference !== 'object') { errors++; log('ERROR', `reference 缺失 ${where}`); }
    else {
      if (!j.reference.book) { errors++; log('ERROR', `reference.book 缺失 ${where}`); }
      if ('page' in j.reference) { errors++; log('ERROR', `reference.page 已废弃（不再维护页码），请改用 sourceRefs ${where}`); }
    }
  }

  // ---- 来源引用（所有类型均可选） ----
  validateSourceRefs(j.sourceRefs, where);
  if (j.reference && j.reference.sourceId && !sourceIds.has(j.reference.sourceId)) {
    errors++; log('ERROR', `reference.sourceId 未登记：${j.reference.sourceId} ${where}`);
  }

  // ---- evidenceStatus / allowedUse ----
  validateEvidenceStatus(j.evidenceStatus, where, { required: key === 'cases' });
  if (j.allowedUse !== undefined && !ALLOWED_USE.includes(j.allowedUse)) {
    errors++; log('ERROR', `allowedUse 非法 "${j.allowedUse}" ${where}`);
  }

  // ---- 案例专有 ----
  if (key === 'cases') {
    const rtEnum = ENUMS[t.recordTypeEnum || 'caseRecordType'] || [];
    if (!rtEnum.includes(j.recordType)) { errors++; log('ERROR', `recordType 非法 "${j.recordType}"（应为 ${rtEnum.join('/')}）${where}`); }
    if (t.allowedUseRequired && j.allowedUse !== t.allowedUseRequired) {
      errors++; log('ERROR', `案例 allowedUse 必须为 ${t.allowedUseRequired}（实际 ${j.allowedUse}）${where}`);
    }
    if (!j.source || typeof j.source !== 'object') { errors++; log('ERROR', `案例缺 source 对象 ${where}`); }
    else {
      if (!j.source.sourceId) { errors++; log('ERROR', `案例 source.sourceId 缺失 ${where}`); }
      else if (!sourceIds.has(j.source.sourceId)) { errors++; log('ERROR', `案例 source.sourceId 未登记：${j.source.sourceId} ${where}`); }
      for (const pk of ['pdfPage', 'printedPage']) {
        if (j.source[pk] !== undefined && !/^\d+(\s*[-–—]\s*\d+)?$/.test(String(j.source[pk]))) {
          errors++; log('ERROR', `案例 source.${pk} 页码格式非法 "${j.source[pk]}" ${where}`);
        }
      }
    }
    const linkCount = validateLinks(j.links, where, t);
    if (!j.links || typeof j.links !== 'object' || linkCount === 0) { errors++; log('ERROR', `案例至少需要 1 个有效 links 关联 ${where}`); }
    if (!Array.isArray(j.images)) { /* 可选 */ }
  } else {
    if (j.links !== undefined) validateLinks(j.links, where, t);
  }

  // ---- related_calcs ----
  for (const id of (j.related_calcs || [])) {
    if (!calcIds.has(id)) { errors++; log('ERROR', `related_calcs 指向未注册计算工具：${id} ${where}`); }
  }

  // ---- 领域规则（仅 content；案例不做数值范围校验） ----
  if (key !== 'cases') {
    const content = j.content || {};
    const walk = (obj, prefix) => {
      for (const [k, v] of Object.entries(obj)) {
        const rule = FIELD_RULES[k];
        if (rule) {
          const nums = extractNumbers(v);
          for (const n of nums) {
            if (n < rule.min || n > rule.max) {
              errors++;
              log('ERROR', `字段 ${prefix}${k} 值 ${n} 超出 ${rule.label} 允许范围 [${rule.min}~${rule.max}] ${where}`);
            }
          }
        } else if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
          walk(v, prefix + k + '.');
        } else if (Array.isArray(v)) {
          v.forEach((item, i) => {
            if (typeof item === 'object' && item !== null) walk(item, prefix + k + `[${i}].`);
            else if (rule === undefined) {
              const nums = extractNumbers(item);
              for (const n of nums) if (n > 30000) { warnings++; log('WARN', `数值 ${n} 偏大，请人工复核 ${prefix}${k}[${i}] ${where}`); }
            }
          });
        } else {
          const nums = extractNumbers(v);
          if (typeof v === 'string' && v.includes('℃')) {
            for (const n of nums) if (n > 3000) { errors++; log('ERROR', `温度值 ${n}℃ 异常（>3000℃）${prefix}${k} ${where}`); }
          }
          for (const n of nums) if (n > 30000) { warnings++; log('WARN', `数值 ${n} 偏大，请人工复核 ${prefix}${k} ${where}`); }
        }
      }
    };
    walk(content, 'content.');
  }
}

// ---------- 逐文档校验 ----------
for (const { key, file, doc } of docs) validateEntry(doc, file, key);

// 类型覆盖汇总
console.log(`[types] ${Object.keys(TYPES).length} 个注册类型 · ${total} 条文档（${Object.keys(DATA_INDEX).length} 个 DATA_INDEX 分类）`);

// ============================================================
// 分类树校验：不丢 / 不重 / links 指向合法主位置
// ============================================================
const indexIds = Object.values(DATA_INDEX).flat().map(f => f.replace(/\.json$/, ''));
const primaryIds = taxonomyPrimaryIds();
const linkIds = taxonomyLinkIds();
const primarySet = new Set();
for (const id of primaryIds) {
  if (primarySet.has(id)) { errors++; log('ERROR', `分类树中主位置条目重复：${id}`); }
  primarySet.add(id);
  if (!indexIds.includes(id)) { errors++; log('ERROR', `分类树主位置条目未在 data/index.js 登记：${id}`); }
}
const missing = indexIds.filter(id => !primarySet.has(id));
for (const id of missing) { errors++; log('ERROR', `data/index.js 中条目未挂到分类树：${id}`); }
for (const id of linkIds) {
  if (!indexIds.includes(id)) { errors++; log('ERROR', `分类树 links 指向未登记的条目：${id}`); }
  else if (!primarySet.has(id)) { errors++; log('ERROR', `分类树 links 指向无主位置的条目：${id}`); }
}
console.log(`[taxonomy] ${primaryIds.length} 条主位置 · ${linkIds.length} 条双显链接`);

// ============================================================
// 标签映射表校验：id 存在 / 前缀合法 / 值非空
// ============================================================
let tagCount = 0;
for (const [id, tags] of Object.entries(TAGS)) {
  if (!Array.isArray(tags) || tags.length === 0) { errors++; log('ERROR', `标签条目为空：${id}`); continue; }
  if (!indexIds.includes(id)) { errors++; log('ERROR', `标签条目 id 未在 data/index.js 登记：${id}`); }
  for (const tag of tags) {
    tagCount++;
    const colon = tag.indexOf(':');
    if (colon <= 0) { errors++; log('ERROR', `标签格式非法（缺少前缀 :）"${tag}"（id=${id}）`); continue; }
    const prefix = tag.slice(0, colon);
    if (!TAG_PREFIXES.includes(prefix)) { errors++; log('ERROR', `标签前缀非法 "${prefix}"（应属于 ${TAG_PREFIXES.join('/')}）id=${id}`); }
    if (tag.slice(colon + 1).trim() === '') { errors++; log('ERROR', `标签值为空："${tag}"（id=${id}）`); }
  }
}
console.log(`[tags] ${Object.keys(TAGS).length} 条已打标签 · ${tagCount} 个标签`);

// ============================================================
// 生产场景建议数据校验：材质族齐全 / 引用文档存在
// ============================================================
const FAMILY_KEYS = ['灰铁', '球铁', '铸钢', '铝合金', '铜合金'];
for (const fam of FAMILY_KEYS) {
  if (!SCENARIOS[fam]) { errors++; log('ERROR', `材质族 ${fam} 缺场景建议数据（data/scenarios.js）`); }
}
for (const [fam, s] of Object.entries(SCENARIOS)) {
  if (!FAMILY_KEYS.includes(fam)) { errors++; log('ERROR', `场景数据含非法材质族：${fam}`); }
  if (s.defDoc && !indexIds.includes(s.defDoc)) { errors++; log('ERROR', `场景[${fam}] defDoc 未在 data/index.js 登记：${s.defDoc}`); }
  for (const id of (s.defects || [])) {
    if (!indexIds.includes(id)) { errors++; log('ERROR', `场景[${fam}] 缺陷引用未登记：${id}`); }
  }
}
for (const [key, info] of [...Object.entries(LINES), ...Object.entries(PRODS), ...Object.entries(METHODS)]) {
  for (const id of (info.defects || [])) {
    if (!indexIds.includes(id)) { errors++; log('ERROR', `场景维度[${key}] 缺陷引用未登记：${id}`); }
  }
}
console.log(`[scenarios] ${Object.keys(SCENARIOS).length} 材质族 · 维度 ${Object.keys(LINES).length}/${Object.keys(PRODS).length}/${Object.keys(METHODS).length}`);

// ============================================================
// 缺陷查找数据校验：每个缺陷文档有分类+有别名；映射表 id 均登记
// ============================================================
for (const [id, cat] of Object.entries(CATEGORY_OF)) {
  if (!indexIds.includes(id)) { errors++; log('ERROR', `缺陷分类映射 id 未在 data/index.js 登记：${id}`); }
  if (!DEFECT_CATEGORIES.some(c => c.id === cat)) { errors++; log('ERROR', `缺陷分类非法 "${cat}"（id=${id}）`); }
}
for (const [id, aliases] of Object.entries(DEFECT_ALIASES)) {
  if (!indexIds.includes(id)) { errors++; log('ERROR', `缺陷别名表 id 未在 data/index.js 登记：${id}`); }
  if (!Array.isArray(aliases) || aliases.length === 0) { errors++; log('ERROR', `缺陷别名表为空：${id}`); }
}
const defectDir = path.join(ROOT, 'data', 'defects');
const defectIds = fs.existsSync(defectDir) ? fs.readdirSync(defectDir).filter(f => f.endsWith('.json')).map(f => { try { return JSON.parse(fs.readFileSync(path.join(defectDir, f), 'utf8')).id; } catch { return null; } }).filter(Boolean) : [];
for (const id of defectIds) {
  if (!CATEGORY_OF[id]) { errors++; log('ERROR', `缺陷 ${id} 缺少分类（data/defects.js CATEGORY_OF）`); }
  if (!DEFECT_ALIASES[id]) { errors++; log('ERROR', `缺陷 ${id} 缺少检索别名（data/defects.js DEFECT_ALIASES）`); }
}
console.log(`[defects] ${defectIds.length} 条缺陷 · ${Object.keys(DEFECT_ALIASES).length} 个别名组 · ${DEFECT_CATEGORIES.length} 个大类`);

console.log('');
if (errors === 0) {
  console.log(`OK: ${total} 条知识全部通过（覆盖 ${Object.keys(TYPES).length} 个注册类型${warnings ? `，${warnings} 条警告待复核` : ''}）。`);
} else {
  console.log(`FAILED: ${errors} 个错误${warnings ? `，${warnings} 条警告` : ''}。`);
}
process.exit(errors === 0 ? 0 : 1);
