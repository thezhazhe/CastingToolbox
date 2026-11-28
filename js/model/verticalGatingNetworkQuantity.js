// ============================================================
// 垂直造型线自由结构 · 产品重量与 Branch 数量
// ------------------------------------------------------------
// 纯数据辅助层，不改计算引擎、不改 JSON schema。
// 统一产品重量与“统一/混合”模式均从现有 Casting 重量推导：
//   · 无 Casting          → empty，产品重量为空
//   · 所有重量严格相等    → uniform，重量即产品单件重量
//   · 存在任意不同重量    → mixed，保留逐件重量，不自动统一
// 数量变化只处理目标 Branch 的末尾记录，保留既有 Casting ID。
// 固定面积约束引用待删除 Ingate 时整次操作拒绝，不静默删除约束。
// ============================================================

export const WEIGHT_MODE = Object.freeze({
  EMPTY: 'empty',
  UNIFORM: 'uniform',
  MIXED: 'mixed',
});

const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;

function arrays(network) {
  return {
    layers: Array.isArray(network?.layers) ? network.layers : [],
    runners: Array.isArray(network?.runners) ? network.runners : [],
    segments: Array.isArray(network?.segments) ? network.segments : [],
    branches: Array.isArray(network?.branches) ? network.branches : [],
    castings: Array.isArray(network?.castings) ? network.castings : [],
    ingates: Array.isArray(network?.ingates) ? network.ingates : [],
    fixedAreas: Array.isArray(network?.fixedAreas) ? network.fixedAreas : [],
  };
}

function collectIds(network) {
  const a = arrays(network);
  return new Set([
    ...a.layers.map((x) => x.id), ...a.runners.map((x) => x.id),
    ...a.segments.map((x) => x.id), ...a.branches.map((x) => x.id),
    ...a.castings.map((x) => x.id), ...a.ingates.map((x) => x.id),
    ...a.fixedAreas.map((x) => x.id),
  ]);
}

/**
 * 与自由结构视图原有 newId() 相同的 ID 规则：从“当前 ID 总数 + 1”起，
 * 按前缀递增并跳过冲突。可选 reserved 用于一次批量新增时共享占用集合。
 */
export function nextNetworkId(network, prefix, reserved = null) {
  const used = reserved || collectIds(network);
  let n = used.size + 1;
  let id = `${prefix}${n}`;
  while (used.has(id)) id = `${prefix}${++n}`;
  used.add(id);
  return id;
}

/**
 * 模式只由 Casting 实际重量推导，不使用近似容差。
 * 任一重量非法时按 mixed 处理，确保界面不会用“统一重量”覆盖异常数据。
 */
export function inspectWeightMode(network) {
  const castings = arrays(network).castings;
  const castingCount = castings.length;
  if (!castingCount) {
    return {
      mode: WEIGHT_MODE.EMPTY, productWeightKg: null,
      castingCount: 0, distinctWeights: 0, minWeightKg: null, maxWeightKg: null,
    };
  }
  const values = castings.map((c) => Number(c.weightKg));
  if (!values.every((w) => Number.isFinite(w) && w > 0)) {
    return {
      mode: WEIGHT_MODE.MIXED, productWeightKg: null,
      castingCount, distinctWeights: null, minWeightKg: null, maxWeightKg: null,
      invalid: true,
    };
  }
  const first = values[0];
  const equal = values.every((w) => w === first);
  if (equal) {
    return {
      mode: WEIGHT_MODE.UNIFORM, productWeightKg: first,
      castingCount, distinctWeights: 1, minWeightKg: first, maxWeightKg: first,
    };
  }
  const distinct = new Set(values);
  return {
    mode: WEIGHT_MODE.MIXED, productWeightKg: null,
    castingCount, distinctWeights: distinct.size,
    minWeightKg: Math.min(...values), maxWeightKg: Math.max(...values),
  };
}

export function branchCastings(network, branchId) {
  return arrays(network).castings.filter((c) => c.branchId === branchId);
}

export function branchQuantity(network, branchId) {
  return branchCastings(network, branchId).length;
}

export function fixedAreasReferencingIngates(network, ingateIds) {
  const ids = ingateIds instanceof Set ? ingateIds : new Set(ingateIds || []);
  return arrays(network).fixedAreas.filter((fa) =>
    fa && fa.targetKind === 'ingate' && ids.has(fa.targetId));
}

/**
 * 只改目标 Branch 的 Casting/Ingate 数量。
 * - 增加：保留全部已有记录，只追加缺少的 Casting + Ingate。
 * - 减少：只删除该 Branch 当前顺序中的末尾记录。
 * - 若被删 Ingate 存在固定面积引用，整次操作不修改数据并返回 blockedFixedAreas。
 * weightKg：增加时使用的统一单件重量；减少时不需要。
 */
export function setBranchQuantity(network, branchId, nextCount, { weightKg = null } = {}) {
  if (!network || typeof network !== 'object') {
    return { ok: false, code: 'INVALID_NETWORK', error: '自由结构数据无效', errorEn: 'Invalid network data' };
  }
  const a = arrays(network);
  const branch = a.branches.find((b) => b.id === branchId);
  if (!branch) {
    return { ok: false, code: 'BRANCH_NOT_FOUND', error: '分支不存在', errorEn: 'Branch not found' };
  }
  if (nextCount == null || String(nextCount).trim() === '') {
    return { ok: false, code: 'INVALID_QUANTITY', error: '铸件数量需为 ≥0 的整数', errorEn: 'Casting quantity must be an integer ≥ 0' };
  }
  const next = Number(nextCount);
  if (!Number.isInteger(next) || next < 0) {
    return { ok: false, code: 'INVALID_QUANTITY', error: '铸件数量需为 ≥0 的整数', errorEn: 'Casting quantity must be an integer ≥ 0' };
  }
  const current = branchCastings(network, branchId);
  const delta = next - current.length;
  if (delta === 0) {
    return {
      ok: true, changed: false, branchId, previousCount: current.length, count: next,
      addedCastingIds: [], addedIngateIds: [], removedCastingIds: [], removedIngateIds: [],
    };
  }

  if (delta < 0) {
    const removeCastings = current.slice(next);
    const removeCastingIds = new Set(removeCastings.map((c) => c.id));
    const removeIngates = a.ingates.filter((ig) => removeCastingIds.has(ig.castingId));
    const removeIngateIds = new Set(removeIngates.map((ig) => ig.id));
    const blocked = fixedAreasReferencingIngates(network, removeIngateIds);
    if (blocked.length) {
      return {
        ok: false,
        code: 'FIXED_AREA_REFERENCE',
        error: `固定截面约束引用了将被删除的内浇口：${blocked.map((x) => x.id).join('、')}`,
        errorEn: `Fixed-section constraints reference ingates that would be removed: ${blocked.map((x) => x.id).join(', ')}`,
        branchId,
        blockedFixedAreas: blocked.map((x) => ({ ...x })),
        removedCastingIds: [...removeCastingIds],
        removedIngateIds: [...removeIngateIds],
      };
    }
    network.castings = a.castings.filter((c) => !removeCastingIds.has(c.id));
    network.ingates = a.ingates.filter((ig) => !removeCastingIds.has(ig.castingId));
    return {
      ok: true, changed: true, branchId, previousCount: current.length, count: next,
      addedCastingIds: [], addedIngateIds: [],
      removedCastingIds: [...removeCastingIds], removedIngateIds: [...removeIngateIds],
    };
  }

  const w = Number(weightKg);
  if (!Number.isFinite(w) || w <= 0) {
    return {
      ok: false,
      code: 'WEIGHT_REQUIRED',
      error: '新增铸件需要有效的单件重量',
      errorEn: 'A valid casting weight is required to add castings',
      branchId,
    };
  }

  const reserved = collectIds(network);
  const newCastings = [];
  const newIngates = [];
  for (let i = 0; i < delta; i++) {
    const id = nextNetworkId(network, 'C', reserved);
    const ingateId = nextNetworkId(network, 'I', reserved);
    newCastings.push({ id, branchId, weightKg: w });
    newIngates.push({ id: ingateId, branchId, castingId: id });
  }
  network.castings = [...a.castings, ...newCastings];
  network.ingates = [...a.ingates, ...newIngates];
  return {
    ok: true, changed: true, branchId, previousCount: current.length, count: next,
    addedCastingIds: newCastings.map((x) => x.id),
    addedIngateIds: newIngates.map((x) => x.id),
    removedCastingIds: [], removedIngateIds: [],
  };
}

/**
 * 统一产品重量修改：只允许 empty/uniform。
 * 无 Casting 时不写入任何虚构重量（由视图保存为本会话输入草稿）。
 */
export function applyUniformProductWeight(network, weightKg) {
  const w = Number(weightKg);
  if (!Number.isFinite(w) || w <= 0) {
    return { ok: false, code: 'INVALID_WEIGHT', error: '产品单件重量需为 >0 的数字', errorEn: 'Product weight must be > 0' };
  }
  const info = inspectWeightMode(network);
  if (info.mode === WEIGHT_MODE.MIXED) {
    return { ok: false, code: 'MIXED_MODE', error: '混合重量数据不能通过统一输入覆盖', errorEn: 'Mixed weights cannot be overwritten by the uniform input' };
  }
  const a = arrays(network);
  if (!a.castings.length) return { ok: true, changed: false, count: 0 };
  for (const c of a.castings) c.weightKg = w;
  return { ok: true, changed: true, count: a.castings.length };
}

/**
 * 用户明确确认后的混合 → 统一操作。不能在普通产品重量输入中隐式调用。
 */
export function unifyCastingWeights(network, weightKg) {
  const w = Number(weightKg);
  if (!Number.isFinite(w) || w <= 0) {
    return { ok: false, code: 'INVALID_WEIGHT', error: '统一重量需为 >0 的数字', errorEn: 'Unified weight must be > 0' };
  }
  const info = inspectWeightMode(network);
  if (!info.castingCount) {
    return { ok: false, code: 'NO_CASTINGS', error: '当前没有铸件可统一', errorEn: 'There are no castings to unify' };
  }
  const previousDistinctWeights = info.distinctWeights;
  for (const c of arrays(network).castings) c.weightKg = w;
  return { ok: true, changed: true, count: info.castingCount, weightKg: w, previousDistinctWeights };
}
