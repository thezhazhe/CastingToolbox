// ============================================================
// 自由结构 Network · 序列化 / 版本 / 本地草稿 / 文件交换
// ------------------------------------------------------------
// 这里只处理“输入数据”的持久化，不保存 H、G、Q、面积或任何派生结果。
//
// 统一信封：
// {
//   schema: 'casting-toolbox.vertical-network',
//   schemaVersion: 1,
//   savedAt: ISO,
//   data: { settings, layers, runners, segments, branches, castings, ingates, fixedAreas }
// }
//
// 本地草稿允许保存编辑中的空值/未完成结构（draft 模式），以便刷新后继续编辑；
// 文件导入/导出使用 exchange 模式，必须通过完整的 Engine 结构校验。
// 未知字段一律拒绝，不做静默丢弃；未来版本必须显式迁移后才能导入。
// ============================================================

import {
  validateVerticalNetwork, VG_NETWORK_VERSION, VG_NET_SYSTEMS,
} from '../../calcs/verticalGatingNetwork.js';
import { VG_MATERIALS } from '../../calcs/verticalGating.js';

export const VG_NETWORK_SCHEMA = 'casting-toolbox.vertical-network';
export const VG_NETWORK_SCHEMA_VERSION = 1;
export const VG_NETWORK_DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';

const POSITIONS = ['top', 'side', 'bottom'];
const TARGET_KINDS = ['runner', 'segment', 'branch', 'ingate'];
const SETTINGS_KEYS = ['material', 'system', 'position', 'wallMm', 't', 'moldSpeed', 'yieldRate', 'sIngate', 'mIngate', 'mRunner', 'cbMm'];
const NUMERIC_SETTINGS = ['wallMm', 't', 'moldSpeed', 'yieldRate', 'sIngate', 'mIngate', 'mRunner', 'cbMm'];
const DATA_KEYS = ['settings', 'layers', 'runners', 'segments', 'branches', 'castings', 'ingates', 'fixedAreas'];
const NETWORK_KEYS = ['version', ...DATA_KEYS];
const RUNNER_KEYS = ['id', 'label'];
const LAYER_KEYS = ['id', 'index', 'aMm'];
const SEGMENT_KEYS = ['id', 'runnerId', 'layerId'];
const BRANCH_KEYS = ['id', 'segmentId'];
const CASTING_KEYS = ['id', 'branchId', 'weightKg'];
const INGATE_KEYS = ['id', 'branchId', 'castingId', 'sMm'];
const FIXED_KEYS = ['id', 'targetKind', 'targetId', 'geometryMm2', 'designLimit'];
const LIMIT_KEYS = ['kind', 'areaMm2'];

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isNumOrNull = (x) => x == null || (typeof x === 'number' && Number.isFinite(x));
const nonEmpty = (x) => typeof x === 'string' && x.trim() !== '';
const issue = (code, path, message) => ({ code, path, message });
const fail = (code, message, path = '', issues = []) => ({ ok: false, code, path, error: message, issues });
const allowed = (keys) => new Set(keys);

function checkOnlyKeys(obj, keys, path, issues) {
  if (!isObj(obj)) { issues.push(issue('INVALID_TYPE', path, '必须是对象')); return false; }
  const allowedKeys = allowed(keys);
  for (const k of Object.keys(obj)) {
    if (!allowedKeys.has(k)) issues.push(issue('UNKNOWN_FIELD', `${path}.${k}`, `未知字段：${k}`));
  }
  return true;
}

function checkRequiredKeys(obj, keys, path, issues) {
  for (const k of keys) {
    if (!(k in obj)) issues.push(issue('MISSING_FIELD', `${path}.${k}`, `缺少必要字段：${k}`));
  }
}

function checkArray(value, path, issues) {
  if (!Array.isArray(value)) { issues.push(issue('INVALID_TYPE', path, '必须是数组')); return false; }
  return true;
}

function checkId(value, path, issues) {
  if (!nonEmpty(value)) { issues.push(issue('INVALID_ID', path, 'ID 必须是非空字符串')); return false; }
  return true;
}

function checkNumberOrNull(value, path, issues) {
  if (!isNumOrNull(value)) { issues.push(issue('INVALID_NUMBER', path, '必须是有限数字或 null')); return false; }
  return true;
}

function validateSettings(settings, issues) {
  if (!checkOnlyKeys(settings, SETTINGS_KEYS, 'data.settings', issues)) return;
  checkRequiredKeys(settings, SETTINGS_KEYS, 'data.settings', issues);
  if (settings.material != null && !Object.prototype.hasOwnProperty.call(VG_MATERIALS, settings.material)) {
    issues.push(issue('INVALID_MATERIAL', 'data.settings.material', '未知材料'));
  } else if (typeof settings.material !== 'string') {
    issues.push(issue('INVALID_TYPE', 'data.settings.material', 'material 必须是字符串'));
  }
  if (settings.system != null && !VG_NET_SYSTEMS.includes(settings.system)) {
    issues.push(issue('INVALID_SYSTEM', 'data.settings.system', '未知浇注系统'));
  } else if (typeof settings.system !== 'string') {
    issues.push(issue('INVALID_TYPE', 'data.settings.system', 'system 必须是字符串'));
  }
  if (settings.position != null && !POSITIONS.includes(settings.position)) {
    issues.push(issue('INVALID_POSITION', 'data.settings.position', '未知引入位置'));
  } else if (typeof settings.position !== 'string') {
    issues.push(issue('INVALID_TYPE', 'data.settings.position', 'position 必须是字符串'));
  }
  for (const k of NUMERIC_SETTINGS) checkNumberOrNull(settings[k], `data.settings.${k}`, issues);
}

/** Shape / 版本 / 关系校验；draft 允许未完成数值，exchange 额外执行 Engine 完整校验。 */
export function validateVerticalNetworkDocument(doc, { mode = 'exchange' } = {}) {
  const issues = [];
  if (!isObj(doc)) return fail('INVALID_DOCUMENT', '文档必须是对象', '', [issue('INVALID_TYPE', '', '文档必须是对象')]);
  if (!checkOnlyKeys(doc, ['schema', 'schemaVersion', 'savedAt', 'data'], '', issues)) {
    return { ok: false, code: 'INVALID_DOCUMENT', error: '文档字段非法', issues };
  }
  if (doc.schema !== VG_NETWORK_SCHEMA) {
    return fail('SCHEMA_MISMATCH', `不是自由结构文档（schema=${String(doc.schema)}）`, 'schema');
  }
  if (!Number.isInteger(doc.schemaVersion)) {
    return fail('INVALID_VERSION', 'schemaVersion 必须是整数', 'schemaVersion');
  }
  if (doc.schemaVersion !== VG_NETWORK_SCHEMA_VERSION) {
    const future = doc.schemaVersion > VG_NETWORK_SCHEMA_VERSION;
    return fail('UNSUPPORTED_VERSION',
      future ? `不支持未来版本 schemaVersion=${doc.schemaVersion}` : `当前没有 schemaVersion=${doc.schemaVersion} 的迁移规则`,
      'schemaVersion');
  }
  if (doc.savedAt != null && typeof doc.savedAt !== 'string') {
    issues.push(issue('INVALID_TYPE', 'savedAt', 'savedAt 必须是字符串'));
  }
  if (!isObj(doc.data)) return fail('INVALID_DATA', 'data 必须是对象', 'data');
  if (!checkOnlyKeys(doc.data, DATA_KEYS, 'data', issues)) return { ok: false, code: 'INVALID_DOCUMENT', error: 'data 字段非法', issues };
  checkRequiredKeys(doc.data, DATA_KEYS, 'data', issues);
  validateSettings(doc.data.settings, issues);

  const arrays = ['layers', 'runners', 'segments', 'branches', 'castings', 'ingates', 'fixedAreas'];
  for (const key of arrays) checkArray(doc.data[key], `data.${key}`, issues);
  if (issues.length) return { ok: false, code: 'INVALID_DOCUMENT', error: issues[0].message, issues };

  const ids = new Set();
  const allId = (id, path) => {
    if (!checkId(id, path, issues)) return false;
    if (ids.has(id)) { issues.push(issue('DUPLICATE_ID', path, `ID 重复：${id}`)); return false; }
    ids.add(id);
    return true;
  };
  const layers = doc.data.layers;
  const layerIds = new Set();
  const layerIndexes = new Set();
  layers.forEach((l, i) => {
    const p = `data.layers[${i}]`;
    if (!checkOnlyKeys(l, LAYER_KEYS, p, issues)) return;
    checkRequiredKeys(l, LAYER_KEYS, p, issues);
    allId(l.id, `${p}.id`); layerIds.add(l.id);
    if (!Number.isInteger(l.index) || l.index < 1) issues.push(issue('INVALID_INDEX', `${p}.index`, '层号必须是正整数'));
    else if (layerIndexes.has(l.index)) issues.push(issue('DUPLICATE_INDEX', `${p}.index`, `层号重复：${l.index}`));
    else layerIndexes.add(l.index);
    checkNumberOrNull(l.aMm, `${p}.aMm`, issues);
  });
  const runnerIds = new Set();
  doc.data.runners.forEach((r, i) => {
    const p = `data.runners[${i}]`;
    if (!checkOnlyKeys(r, RUNNER_KEYS, p, issues)) return;
    if (!('id' in r)) issues.push(issue('MISSING_FIELD', `${p}.id`, '缺少必要字段：id'));
    if (r.id != null) runnerIds.add(r.id);
    allId(r.id, `${p}.id`);
    if (r.label != null && typeof r.label !== 'string') issues.push(issue('INVALID_TYPE', `${p}.label`, 'label 必须是字符串或 null'));
  });
  const segmentIds = new Set();
  const runnerLayerPairs = new Set();
  doc.data.segments.forEach((sg, i) => {
    const p = `data.segments[${i}]`;
    if (!checkOnlyKeys(sg, SEGMENT_KEYS, p, issues)) return;
    checkRequiredKeys(sg, SEGMENT_KEYS, p, issues);
    allId(sg.id, `${p}.id`); segmentIds.add(sg.id);
    if (!runnerIds.has(sg.runnerId)) issues.push(issue('BAD_PARENT', `${p}.runnerId`, 'Runner 不存在'));
    if (!layerIds.has(sg.layerId)) issues.push(issue('BAD_PARENT', `${p}.layerId`, 'Layer 不存在'));
    const pair = `${sg.runnerId}|${sg.layerId}`;
    if (runnerLayerPairs.has(pair)) issues.push(issue('DUPLICATE_SEGMENT', p, '同一 Runner/层存在重复 Segment'));
    else runnerLayerPairs.add(pair);
  });
  const branchIds = new Set();
  doc.data.branches.forEach((b, i) => {
    const p = `data.branches[${i}]`;
    if (!checkOnlyKeys(b, BRANCH_KEYS, p, issues)) return;
    checkRequiredKeys(b, BRANCH_KEYS, p, issues);
    allId(b.id, `${p}.id`); branchIds.add(b.id);
    if (!segmentIds.has(b.segmentId)) issues.push(issue('BAD_PARENT', `${p}.segmentId`, 'Segment 不存在'));
  });
  const castingIds = new Set();
  const castingBranch = new Map();
  doc.data.castings.forEach((c, i) => {
    const p = `data.castings[${i}]`;
    if (!checkOnlyKeys(c, CASTING_KEYS, p, issues)) return;
    checkRequiredKeys(c, CASTING_KEYS, p, issues);
    allId(c.id, `${p}.id`); castingIds.add(c.id);
    if (!branchIds.has(c.branchId)) issues.push(issue('BAD_PARENT', `${p}.branchId`, 'Branch 不存在'));
    else castingBranch.set(c.id, c.branchId);
    checkNumberOrNull(c.weightKg, `${p}.weightKg`, issues);
  });
  const ingatesPerCasting = new Map();
  doc.data.ingates.forEach((ig, i) => {
    const p = `data.ingates[${i}]`;
    if (!checkOnlyKeys(ig, INGATE_KEYS, p, issues)) return;
    checkRequiredKeys(ig, ['id', 'branchId', 'castingId'], p, issues);
    allId(ig.id, `${p}.id`);
    if (!branchIds.has(ig.branchId)) issues.push(issue('BAD_PARENT', `${p}.branchId`, 'Branch 不存在'));
    if (!castingIds.has(ig.castingId)) issues.push(issue('BAD_PARENT', `${p}.castingId`, 'Casting 不存在'));
    else if (castingBranch.get(ig.castingId) !== ig.branchId) issues.push(issue('BAD_PARENT', `${p}.castingId`, 'Ingate 与 Casting 不在同一 Branch'));
    checkNumberOrNull(ig.sMm, `${p}.sMm`, issues);
    ingatesPerCasting.set(ig.castingId, (ingatesPerCasting.get(ig.castingId) || 0) + 1);
  });
  for (const cid of castingIds) {
    const n = ingatesPerCasting.get(cid) || 0;
    if (n !== 1) issues.push(issue(n ? 'MULTIPLE_INGATE' : 'MISSING_INGATE', `data.castings`, `Casting ${cid} 的 Ingate 数量必须为 1（当前 ${n}）`));
  }
  const targetSets = { runner: runnerIds, segment: segmentIds, branch: branchIds, ingate: new Set(doc.data.ingates.map((x) => x.id)) };
  doc.data.fixedAreas.forEach((fa, i) => {
    const p = `data.fixedAreas[${i}]`;
    if (!checkOnlyKeys(fa, FIXED_KEYS, p, issues)) return;
    checkRequiredKeys(fa, ['id', 'targetKind', 'targetId', 'geometryMm2'], p, issues);
    allId(fa.id, `${p}.id`);
    if (!TARGET_KINDS.includes(fa.targetKind)) issues.push(issue('INVALID_TARGET', `${p}.targetKind`, '固定面积目标类型非法'));
    else if (!targetSets[fa.targetKind].has(fa.targetId)) issues.push(issue('BAD_TARGET', `${p}.targetId`, '固定面积目标不存在'));
    checkNumberOrNull(fa.geometryMm2, `${p}.geometryMm2`, issues);
    if (fa.designLimit != null) {
      const lp = `${p}.designLimit`;
      if (!checkOnlyKeys(fa.designLimit, LIMIT_KEYS, lp, issues)) return;
      checkRequiredKeys(fa.designLimit, LIMIT_KEYS, lp, issues);
      if (!['min', 'max'].includes(fa.designLimit.kind)) issues.push(issue('INVALID_LIMIT', `${lp}.kind`, '设计限制必须是 min 或 max'));
      checkNumberOrNull(fa.designLimit.areaMm2, `${lp}.areaMm2`, issues);
    }
  });

  if (issues.length) return { ok: false, code: 'INVALID_DOCUMENT', error: issues[0].message, issues };
  const network = hydrateNetwork(doc.data);
  if (mode === 'exchange') {
    const engineCheck = validateVerticalNetwork(network);
    if (!engineCheck.ok) {
      return {
        ok: false, code: 'INVALID_NETWORK',
        error: engineCheck.issues[0]?.message || '自由结构数据不合法',
        issues: engineCheck.issues.map((x) => issue(x.code, x.nodeId || '', x.message)),
      };
    }
  } else if (mode !== 'draft') {
    return fail('INVALID_MODE', `未知校验模式：${mode}`);
  }
  return { ok: true, network, document: doc, warnings: [] };
}

function hydrateNetwork(data) {
  return {
    version: VG_NETWORK_VERSION,
    settings: Object.fromEntries(SETTINGS_KEYS.map((k) => [k, data.settings[k] ?? null])),
    layers: data.layers.map((l) => ({ id: l.id, index: l.index, aMm: l.aMm ?? null })),
    runners: data.runners.map((r) => ({ id: r.id, ...(r.label != null ? { label: r.label } : {}) })),
    segments: data.segments.map((sg) => ({ id: sg.id, runnerId: sg.runnerId, layerId: sg.layerId })),
    branches: data.branches.map((b) => ({ id: b.id, segmentId: b.segmentId })),
    castings: data.castings.map((c) => ({ id: c.id, branchId: c.branchId, weightKg: c.weightKg ?? null })),
    ingates: data.ingates.map((ig) => ({ id: ig.id, branchId: ig.branchId, castingId: ig.castingId, ...(ig.sMm != null ? { sMm: ig.sMm } : {}) })),
    fixedAreas: data.fixedAreas.map((fa) => ({
      id: fa.id, targetKind: fa.targetKind, targetId: fa.targetId,
      geometryMm2: fa.geometryMm2 ?? null,
      designLimit: fa.designLimit == null ? null : { kind: fa.designLimit.kind, areaMm2: fa.designLimit.areaMm2 ?? null },
    })),
  };
}

/**
 * 从当前 Network 构造文档。只接受已知输入字段；未知字段抛出错误，不静默丢弃。
 * @param {object} network
 * @param {{savedAt?:string}} [opts]
 */
export function toVerticalNetworkDocument(network, { savedAt = new Date().toISOString() } = {}) {
  if (!isObj(network)) throw new Error('Network 必须是对象');
  checkNetworkKeysOrThrow(network, NETWORK_KEYS, 'network');
  const s = network.settings;
  checkNetworkKeysOrThrow(s, SETTINGS_KEYS, 'network.settings');
  for (const key of ['layers', 'runners', 'segments', 'branches', 'castings', 'ingates', 'fixedAreas']) {
    if (!Array.isArray(network[key])) throw new Error(`network.${key} 必须是数组`);
  }
  const data = {
    settings: Object.fromEntries(SETTINGS_KEYS.map((k) => [k, s[k] ?? null])),
    layers: (network.layers || []).map((l, i) => {
      checkNetworkKeysOrThrow(l, LAYER_KEYS, `network.layers[${i}]`);
      return { id: l.id, index: l.index, aMm: l.aMm ?? null };
    }),
    runners: (network.runners || []).map((r, i) => {
      checkNetworkKeysOrThrow(r, RUNNER_KEYS, `network.runners[${i}]`);
      return { id: r.id, label: r.label ?? null };
    }),
    segments: (network.segments || []).map((sg, i) => {
      checkNetworkKeysOrThrow(sg, SEGMENT_KEYS, `network.segments[${i}]`);
      return { id: sg.id, runnerId: sg.runnerId, layerId: sg.layerId };
    }),
    branches: (network.branches || []).map((b, i) => {
      checkNetworkKeysOrThrow(b, BRANCH_KEYS, `network.branches[${i}]`);
      return { id: b.id, segmentId: b.segmentId };
    }),
    castings: (network.castings || []).map((c, i) => {
      checkNetworkKeysOrThrow(c, CASTING_KEYS, `network.castings[${i}]`);
      return { id: c.id, branchId: c.branchId, weightKg: c.weightKg ?? null };
    }),
    ingates: (network.ingates || []).map((ig, i) => {
      checkNetworkKeysOrThrow(ig, INGATE_KEYS, `network.ingates[${i}]`);
      return { id: ig.id, branchId: ig.branchId, castingId: ig.castingId, sMm: ig.sMm ?? null };
    }),
    fixedAreas: (network.fixedAreas || []).map((fa, i) => {
      checkNetworkKeysOrThrow(fa, FIXED_KEYS, `network.fixedAreas[${i}]`);
      if (fa.designLimit != null) checkNetworkKeysOrThrow(fa.designLimit, LIMIT_KEYS, `network.fixedAreas[${i}].designLimit`);
      return {
        id: fa.id, targetKind: fa.targetKind, targetId: fa.targetId,
        geometryMm2: fa.geometryMm2 ?? null,
        designLimit: fa.designLimit == null ? null : { kind: fa.designLimit.kind, areaMm2: fa.designLimit.areaMm2 ?? null },
      };
    }),
  };
  const doc = { schema: VG_NETWORK_SCHEMA, schemaVersion: VG_NETWORK_SCHEMA_VERSION, savedAt, data };
  const check = validateVerticalNetworkDocument(doc, { mode: 'draft' });
  if (!check.ok) throw new Error(`持久化数据校验失败：${check.error}`);
  return doc;
}

function checkNetworkKeysOrThrow(obj, keys, path) {
  if (!isObj(obj)) throw new Error(`${path} 必须是对象`);
  const allowedKeys = allowed(keys);
  const unknown = Object.keys(obj).filter((k) => !allowedKeys.has(k));
  if (unknown.length) throw new Error(`${path} 含未知字段：${unknown.join(', ')}`);
}

export function serializeVerticalNetworkDocument(network, opts) {
  return JSON.stringify(toVerticalNetworkDocument(network, opts), null, 2);
}

/** 解析并校验 JSON 文档；mode='exchange' 要求完整 Engine 校验。 */
export function parseVerticalNetworkDocument(text, { mode = 'exchange' } = {}) {
  if (typeof text !== 'string' || text.trim() === '') {
    return fail('EMPTY_DOCUMENT', 'JSON 文件为空');
  }
  const normalized = text.replace(/^﻿/, '');
  let doc;
  try { doc = JSON.parse(normalized); } catch (e) {
    return fail('INVALID_JSON', 'JSON 格式错误');
  }
  const checked = validateVerticalNetworkDocument(doc, { mode });
  if (!checked.ok) return checked;
  return { ok: true, document: checked.document || doc, network: checked.network, savedAt: doc.savedAt || null, warnings: checked.warnings || [] };
}

function defaultStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch (e) { /* 隐私模式/安全策略 */ }
  return null;
}

/** 读取本地草稿；损坏/不支持版本时不删除、不覆盖原始内容。 */
export function loadVerticalNetworkDraft({ storage = defaultStorage() } = {}) {
  if (!storage) return { status: 'unavailable', error: '浏览器本地存储不可用' };
  let raw;
  try { raw = storage.getItem(VG_NETWORK_DRAFT_KEY); } catch (e) {
    return { status: 'unavailable', error: '读取本地草稿失败' };
  }
  if (raw == null || raw === '') return { status: 'none' };
  const parsed = parseVerticalNetworkDocument(raw, { mode: 'draft' });
  if (!parsed.ok) {
    const unsupported = parsed.code === 'UNSUPPORTED_VERSION' || parsed.code === 'SCHEMA_MISMATCH';
    return { status: unsupported ? 'unsupported' : 'corrupt', raw, error: parsed.error, code: parsed.code, issues: parsed.issues || [] };
  }
  return { status: 'ok', raw, network: parsed.network, document: parsed.document, savedAt: parsed.savedAt };
}

/**
 * 保存本地草稿。先完整构造/校验字符串，再单次 setItem；失败不删除旧值。
 * 不保存任何派生结果。
 */
export function saveVerticalNetworkDraft(network, { storage = defaultStorage(), savedAt = new Date().toISOString() } = {}) {
  if (!storage) return { ok: false, code: 'STORAGE_UNAVAILABLE', error: '浏览器本地存储不可用' };
  let text;
  try {
    text = serializeVerticalNetworkDocument(network, { savedAt });
  } catch (e) {
    return { ok: false, code: 'SERIALIZE_FAILED', error: e.message || '数据序列化失败' };
  }
  try {
    storage.setItem(VG_NETWORK_DRAFT_KEY, text);
  } catch (e) {
    return { ok: false, code: 'STORAGE_WRITE_FAILED', error: '本地保存失败（可能存储空间不足）' };
  }
  return { ok: true, savedAt, text };
}

export function clearVerticalNetworkDraft({ storage = defaultStorage() } = {}) {
  if (!storage) return { ok: false, code: 'STORAGE_UNAVAILABLE', error: '浏览器本地存储不可用' };
  try { storage.removeItem(VG_NETWORK_DRAFT_KEY); } catch (e) {
    return { ok: false, code: 'STORAGE_REMOVE_FAILED', error: '清除本地草稿失败' };
  }
  return { ok: true };
}

/** 导出前必须通过 exchange 校验；不完整/非法数据不生成文件。 */
export function createVerticalNetworkExport(network, { savedAt = new Date().toISOString(), filename } = {}) {
  let doc;
  try { doc = toVerticalNetworkDocument(network, { savedAt }); } catch (e) {
    return { ok: false, code: 'SERIALIZE_FAILED', error: e.message || '数据序列化失败' };
  }
  const checked = validateVerticalNetworkDocument(doc, { mode: 'exchange' });
  if (!checked.ok) return checked;
  return {
    ok: true,
    document: doc,
    text: JSON.stringify(doc, null, 2),
    filename: filename || verticalNetworkFilename(),
    savedAt,
  };
}

export function verticalNetworkFilename(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `垂直造型线自由结构_${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}.json`;
}
