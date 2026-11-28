// ============================================================
// 垂直造型线 · 自由浇注结构（Network）数据模型与独立计算入口
// ------------------------------------------------------------
// 本模块只负责“自由结构基础”：
//   结构 ID / 树关系 / 几何→有效压头 H / 下游重量与流量汇总 /
//   单个内浇口面积 / 固定截面理论容量 / 结果状态。
//
// 严格边界（223 与 221）：
//   · 旧 runVerticalGating 默认 DISA 链不被改写，本模块独立。
//   · F 编号不进入内部主键；这里全部使用 R/S/B/C/I 结构 ID。
//   · 不同 H/m 的 gate 面积不得相加后冒充正式上游面积。
//   · 自由结构上游 F4/Branch 的正式定尺寸规则未确认 → UNVERIFIED。
//   · 自由减压/混合 F8/F9 无依据 → 不生成正式尺寸。
//   · 固定面积只做理论容量/设计限制校核，不自动改截面，
//     也不证明各分支实际流量分配或同时充满。
//   · 第一阶段所有铸件统一使用一个目标浇注时间 t。
// ============================================================

import {
  VG_MATERIALS, M_INGATE, M_RUNNER, T_FILL_S,
  expIngateM, recommendedPourTime, headFromPosition, secArea,
  gateVelocityMs, speedGrade, gateDims, recommendIngateSFree,
} from './verticalGating.js';

export const VG_NETWORK_VERSION = 1;

export const VG_NET_STATUS = Object.freeze({
  CALCULATED: 'CALCULATED',
  REFERENCE: 'REFERENCE',
  UNVERIFIED: 'UNVERIFIED',
  BLOCKED: 'BLOCKED',
  MISSING_INPUT: 'MISSING_INPUT',
});

export const VG_NET_STATUS_TEXT = Object.freeze({
  CALCULATED: { zh: '正式计算', en: 'Calculated' },
  REFERENCE: { zh: '工程参考', en: 'Reference' },
  UNVERIFIED: { zh: '未验证', en: 'Unverified' },
  BLOCKED: { zh: '已阻断', en: 'Blocked' },
  MISSING_INPUT: { zh: '缺少输入', en: 'Missing input' },
});

export const VG_NET_SYSTEMS = Object.freeze(['pressurized', 'decompressed', 'mixed']);
const POSITIONS = Object.freeze(['top', 'side', 'bottom']);
const TARGET_KINDS = Object.freeze(['runner', 'segment', 'branch', 'ingate']);

const pos = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
const text = (v) => typeof v === 'string' && v.trim() !== '';
const finite01 = (v) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 1;

const issue = (code, message, messageEn, nodeId = null) => ({ code, message, messageEn, nodeId });

function settingsOf(network) {
  return (network && typeof network.settings === 'object' && network.settings) ? network.settings : {};
}

/**
 * 结构校验。只检查“结构 + 必要模型字段”，不在此生成任何工程合格结论。
 * 失败返回 ok:false 与结构化 issues；成功时 warnings 提示空分支/空流道等。
 */
export function validateVerticalNetwork(network) {
  const issues = [];
  const warnings = [];
  if (!network || typeof network !== 'object') {
    return { ok: false, issues: [issue('NETWORK_OBJECT', '自由结构数据必须是对象', 'Network must be an object')] };
  }
  const s = settingsOf(network);
  if (!VG_MATERIALS[s.material]) issues.push(issue('MATERIAL', '材料无手册系数', 'Material has no supported coefficient', 'settings.material'));
  if (!VG_NET_SYSTEMS.includes(s.system)) issues.push(issue('SYSTEM', '自由结构仅支持加压式、减压式、混合式', 'Free structure supports pressurized, decompressed and mixed systems only', 'settings.system'));
  if (!POSITIONS.includes(s.position || 'top')) issues.push(issue('POSITION', '内浇口引入方式非法', 'Invalid ingate entry position', 'settings.position'));
  if (!pos(s.wallMm)) issues.push(issue('WALL', '最薄壁厚需为 >0 的数字', 'Minimum wall must be > 0', 'settings.wallMm'));
  if (!finite01(s.yieldRate)) issues.push(issue('YIELD', '出品率需在 (0,1]', 'Yield must be in (0,1]', 'settings.yieldRate'));
  if (s.mRunner != null && !finite01(s.mRunner)) issues.push(issue('M_RUNNER', '流道损失因数 m 需在 (0,1]', 'Runner loss factor must be in (0,1]', 'settings.mRunner'));
  if (s.mIngate != null && !finite01(s.mIngate)) issues.push(issue('M_INGATE', '内浇口损失因数 m 需在 (0,1]', 'Ingate loss factor must be in (0,1]', 'settings.mIngate'));
  if (s.t != null && !pos(s.t)) issues.push(issue('TIME', '浇注时间需为 >0 的数字', 'Pouring time must be > 0', 'settings.t'));
  if (s.sIngate != null && (!pos(s.sIngate) || Number(s.sIngate) < 1)) issues.push(issue('INGATE_S', '内浇口厚度需 ≥1mm', 'Ingate thickness must be at least 1 mm', 'settings.sIngate'));
  if ((s.position === 'side' || s.position === 'bottom') && !pos(s.cbMm)) issues.push(issue('CB', '中入/底入必须提供 B 或 C 尺寸', 'Side/bottom entry requires dimension B or C', 'settings.cbMm'));

  for (const key of ['layers', 'runners', 'segments', 'branches', 'castings', 'ingates', 'fixedAreas']) {
    if (!Array.isArray(network[key])) issues.push(issue(`ARRAY_${key.toUpperCase()}`, `${key} 必须是数组`, `${key} must be an array`, key));
  }
  if (issues.length) return { ok: false, issues, warnings };

  const layers = network.layers, runners = network.runners, segments = network.segments;
  const branches = network.branches, castings = network.castings, ingates = network.ingates;
  if (layers.length < 1 || layers.length > 8) issues.push(issue('LAYER_COUNT', '层数需在 1~8 之间', 'Layer count must be 1–8', 'layers'));

  // 所有结构对象 ID 必须全局唯一（F 编号不参与内部主键）。
  // 父子关系使用强类型单亲字段 runnerId/segmentId/branchId/castingId；
  // 因而循环连接在数据结构层不可构造。任何自指、重复父节点或指向不存在父级的
  // 对象都会在这里被拒绝，后续若升级 DAG/多父，必须整体替换这套校验。
  const seenIds = new Set();
  const keySet = (node, nodeId, kind) => {
    if (!text(node.id)) { issues.push(issue('NO_ID', `${kind} 缺少唯一 ID`, `${kind} has no ID`, nodeId)); return null; }
    if (seenIds.has(node.id)) { issues.push(issue('DUP_ID', `结构 ID 重复：${node.id}`, `Duplicate structure ID: ${node.id}`, node.id)); return null; }
    seenIds.add(node.id);
    return node.id;
  };
  const layerIds = new Set(), layerIndexes = new Set();
  for (const l of layers) {
    keySet(l, 'layers', 'Layer');
    if (!Number.isInteger(l.index) || l.index < 1 || l.index > 8) issues.push(issue('LAYER_INDEX', '楼层号需为 1~8 的整数', 'Layer index must be an integer 1–8', l.id));
    if (layerIndexes.has(l.index)) issues.push(issue('DUP_LAYER_INDEX', `层号重复：${l.index}`, `Duplicate layer index: ${l.index}`, l.id));
    layerIndexes.add(l.index);
    if (!pos(l.aMm)) issues.push(issue('LAYER_A', `层 ${l.index ?? '?'} 的 A 需为 >0 的数字`, `Layer ${l.index ?? '?'} A must be > 0`, l.id));
    layerIds.add(l.id);
  }
  const runnerIds = new Set();
  for (const r of runners) { keySet(r, 'runners', 'Runner'); runnerIds.add(r.id); }
  const segmentIds = new Set();
  const runnerLayerPairs = new Set();
  for (const sg of segments) {
    keySet(sg, 'segments', 'Segment');
    segmentIds.add(sg.id);
    if (!runnerIds.has(sg.runnerId)) issues.push(issue('SEG_RUNNER', `Segment ${sg.id} 引用了不存在的 Runner`, `Segment ${sg.id} references a missing runner`, sg.id));
    if (!layerIds.has(sg.layerId)) issues.push(issue('SEG_LAYER', `Segment ${sg.id} 引用了不存在的 Layer`, `Segment ${sg.id} references a missing layer`, sg.id));
    const pair = `${sg.runnerId}|${sg.layerId}`;
    if (runnerLayerPairs.has(pair)) issues.push(issue('DUP_SEGMENT', `同一条垂直流道的同一层存在重复 Segment`, `Duplicate segment for the same runner and layer`, sg.id));
    runnerLayerPairs.add(pair);
  }
  const branchIds = new Set();
  for (const b of branches) {
    keySet(b, 'branches', 'Branch');
    branchIds.add(b.id);
    if (!segmentIds.has(b.segmentId)) issues.push(issue('BRANCH_SEGMENT', `Branch ${b.id} 引用了不存在的 Segment`, `Branch ${b.id} references a missing segment`, b.id));
  }
  const castingIds = new Set();
  for (const c of castings) {
    keySet(c, 'castings', 'Casting');
    castingIds.add(c.id);
    if (!branchIds.has(c.branchId)) issues.push(issue('CAST_BRANCH', `Casting ${c.id} 引用了不存在的 Branch`, `Casting ${c.id} references a missing branch`, c.id));
    if (!pos(c.weightKg)) issues.push(issue('CAST_WEIGHT', `Casting ${c.id} 重量需为 >0 的数字`, `Casting ${c.id} weight must be > 0`, c.id));
  }
  const castingBranch = new Map();
  for (const c of castings) castingBranch.set(c.id, c.branchId);
  const ingatesPerCasting = new Map();
  const ingateIds = new Set();
  for (const ig of ingates) {
    keySet(ig, 'ingates', 'Ingate');
    ingateIds.add(ig.id);
    if (!branchIds.has(ig.branchId)) issues.push(issue('ING_BRANCH', `Ingate ${ig.id} 引用了不存在的 Branch`, `Ingate ${ig.id} references a missing branch`, ig.id));
    if (!castingIds.has(ig.castingId)) issues.push(issue('ING_CAST', `Ingate ${ig.id} 引用了不存在的 Casting`, `Ingate ${ig.id} references a missing casting`, ig.id));
    else if (castingBranch.get(ig.castingId) !== ig.branchId) issues.push(issue('ING_LINK', `Ingate ${ig.id} 与其 Casting 不属于同一 Branch`, `Ingate ${ig.id} and its casting do not share the same branch`, ig.id));
    if (ig.sMm != null && (!pos(ig.sMm) || Number(ig.sMm) < 1)) issues.push(issue('ING_S', `Ingate ${ig.id} 厚度需 ≥1mm`, `Ingate ${ig.id} thickness must be at least 1 mm`, ig.id));
    ingatesPerCasting.set(ig.castingId, (ingatesPerCasting.get(ig.castingId) || 0) + 1);
  }
  for (const c of castings) {
    const n = ingatesPerCasting.get(c.id) || 0;
    if (n === 0) issues.push(issue('ING_MISSING', `Casting ${c.id} 缺少 Ingate`, `Casting ${c.id} has no ingate`, c.id));
    if (n > 1) issues.push(issue('ING_MULTI', `Casting ${c.id} 有多个 Ingate（第一阶段仅支持一口一件）`, `Casting ${c.id} has multiple ingates (one casting per ingate in stage 1)`, c.id));
  }

  const targetSets = { runner: runnerIds, segment: segmentIds, branch: branchIds, ingate: ingateIds };
  const fixedIds = new Set();
  for (const fa of network.fixedAreas) {
    if (!text(fa.id)) issues.push(issue('FA_NO_ID', '固定面积约束缺少唯一 ID', 'Fixed-area constraint has no ID', 'fixedAreas'));
    else if (fixedIds.has(fa.id) || seenIds.has(fa.id)) issues.push(issue('FA_DUP_ID', `固定面积约束 ID 重复：${fa.id}`, `Duplicate fixed-area ID: ${fa.id}`, fa.id));
    else fixedIds.add(fa.id);
    if (!TARGET_KINDS.includes(fa.targetKind)) issues.push(issue('FA_KIND', `固定面积目标类型非法：${fa.targetKind}`, `Invalid fixed-area target kind: ${fa.targetKind}`, fa.id));
    else if (!targetSets[fa.targetKind].has(fa.targetId)) issues.push(issue('FA_TARGET', `固定面积目标不存在：${fa.targetId}`, `Fixed-area target does not exist: ${fa.targetId}`, fa.id));
    if (!pos(fa.geometryMm2)) issues.push(issue('FA_GEOMETRY', '固定截面几何面积需为 >0 的数字', 'Fixed geometric area must be > 0', fa.id));
    if (fa.designLimit != null) {
      if (typeof fa.designLimit !== 'object'
        || !['min', 'max'].includes(fa.designLimit.kind)
        || !pos(fa.designLimit.areaMm2)) {
        issues.push(issue('FA_LIMIT', '设计限制需明确 min/max 与 >0 的面积', 'Design limit needs min/max and a positive area', fa.id));
      }
    }
  }

  for (const r of runners) {
    const segs = segments.filter((x) => x.runnerId === r.id);
    if (!segs.length) warnings.push(issue('RUNNER_EMPTY', `Runner ${r.id} 暂无 Segment`, `Runner ${r.id} has no segment`, r.id));
    for (const sg of segs) {
      const bs = branches.filter((x) => x.segmentId === sg.id);
      const cs = bs.reduce((a, b) => a + castings.filter((c) => c.branchId === b.id).length, 0);
      if (!bs.length) warnings.push(issue('SEGMENT_EMPTY', `Segment ${sg.id} 暂无 Branch`, `Segment ${sg.id} has no branch`, sg.id));
      else if (!cs) warnings.push(issue('BRANCH_EMPTY', `Segment ${sg.id} 有 Branch 但暂无 Casting`, `Segment ${sg.id} has branches but no castings`, sg.id));
    }
  }
  if (!castings.length) warnings.push(issue('NO_CASTING', '自由结构暂无铸件', 'The free structure has no casting', 'castings'));

  return { ok: issues.length === 0, issues, warnings };
}

function layerH(layer, settings) {
  const a = Number(layer && layer.aMm);
  const cb = Number(settings.cbMm);
  if (settings.position === 'bottom') return headFromPosition('bottom', a, cb);
  if (settings.position === 'side') return headFromPosition('side', a, cb);
  return headFromPosition('top', a, 0);
}

function statusCountAdd(bag, st) {
  if (!st) return;
  bag[st] = (bag[st] || 0) + 1;
}

/**
 * 计算自由结构。返回独立结果对象，不改变旧 runVerticalGating 的任何输出。
 * 核心事实：gate 面积是逐铸件的；上游只汇总重量/流量需求，不把各 gate
 * 面积直接相加当作正式上游面积。
 */
export function runVerticalNetwork(network) {
  const checked = validateVerticalNetwork(network);
  if (!checked.ok) {
    return {
      ok: false, code: 'INVALID_NETWORK', error: checked.issues[0]?.message || '自由结构数据非法',
      errorEn: checked.issues[0]?.messageEn || 'Invalid network', issues: checked.issues,
    };
  }
  const s = settingsOf(network);
  const mat = VG_MATERIALS[s.material];
  const system = s.system;
  const position = s.position || 'top';
  const layers = [...network.layers].sort((a, b) => a.index - b.index);
  const layerById = new Map(layers.map((l) => [l.id, l]));
  const runnerById = new Map(network.runners.map((r) => [r.id, r]));
  const segmentById = new Map(network.segments.map((x) => [x.id, x]));
  const branchById = new Map(network.branches.map((x) => [x.id, x]));
  const castingById = new Map(network.castings.map((x) => [x.id, x]));
  const ingateByCasting = new Map(network.ingates.map((x) => [x.castingId, x]));
  const castingsByBranch = new Map(network.branches.map((b) => [b.id, []]));
  for (const c of network.castings) castingsByBranch.get(c.branchId)?.push(c);
  const branchesBySegment = new Map(network.segments.map((x) => [x.id, []]));
  for (const b of network.branches) branchesBySegment.get(b.segmentId)?.push(b);
  const segmentsByRunner = new Map(network.runners.map((r) => [r.id, []]));
  for (const sg of network.segments) segmentsByRunner.get(sg.runnerId)?.push(sg);
  const ingateById = new Map(network.ingates.map((x) => [x.id, x]));

  // 状态传播只沿着明确的父子链进行；不会借此推断实际流量分配。
  const blockedNodes = new Set();
  const missingNodes = new Set();
  const markPath = (ids, set) => {
    for (const id of ids) if (id) set.add(id);
  };
  const markBranchPath = (branchId, set) => {
    const b = branchById.get(branchId);
    const sg = b ? segmentById.get(b.segmentId) : null;
    markPath([branchId, sg?.id, sg?.runnerId, 'source'], set);
  };
  const markSegmentDescendants = (segmentId, set) => {
    for (const b of network.branches.filter((x) => x.segmentId === segmentId)) {
      set.add(b.id);
    }
  };
  const markRunnerDescendants = (runnerId, set) => {
    for (const sg of network.segments.filter((x) => x.runnerId === runnerId)) {
      set.add(sg.id);
      markSegmentDescendants(sg.id, set);
    }
  };
  const markTargetPath = (kind, targetId, set) => {
    if (kind === 'runner') {
      markRunnerDescendants(targetId, set);
      return markPath([targetId, 'source'], set);
    }
    if (kind === 'segment') {
      const sg = segmentById.get(targetId);
      if (sg) markSegmentDescendants(targetId, set);
      return markPath([targetId, sg?.runnerId, 'source'], set);
    }
    if (kind === 'branch') return markBranchPath(targetId, set);
    if (kind === 'ingate') {
      const ig = ingateById.get(targetId);
      if (!ig) return markPath([targetId, 'source'], set);
      const c = castingById.get(ig.castingId);
      markPath([ig.id, c?.id], set);
      return markBranchPath(ig.branchId, set);
    }
    markPath([targetId, 'source'], set);
  };

  const totalCastingWeightKg = network.castings.reduce((a, c) => a + Number(c.weightKg), 0);
  const totalCastings = network.castings.length;
  const statusCounts = {};
  const warnings = [];
  const limits = [];
  const allH = new Map(layers.map((l) => [l.id, layerH(l, s)]));

  // 统一 t：显式输入优先；否则按“各铸件自身推荐时间的最大值”统一施加。
  let t, tSource, tRec = null;
  if (pos(s.t)) {
    t = Number(s.t); tSource = 'user';
  } else if (totalCastings > 0) {
    const recs = network.castings
      .map((c) => recommendedPourTime({ mat: s.material, Gc: Number(c.weightKg), wallMm: Number(s.wallMm), moldSpeed: s.moldSpeed }))
      .filter(Boolean);
    if (recs.length) {
      t = Math.max(...recs.map((x) => x.tRec));
      tSource = 'auto-max-casting';
      tRec = recs.reduce((a, x) => (x.tRec > a.tRec ? x : a), recs[0]);
    }
  }
  if (!pos(t) && totalCastings > 0) {
    limits.push({ id: 'N-T-MISSING', text: '缺少可用浇注时间：请填写 t 或检查重量/壁厚。', textEn: 'No usable pouring time: enter t or check weight/wall thickness.' });
  }

  const baseS = pos(s.sIngate) ? Number(s.sIngate) : (pos(s.wallMm) ? recommendIngateSFree(Number(s.wallMm)) : NaN);
  const mRunner = s.mRunner != null ? Number(s.mRunner) : M_RUNNER;
  const manualM = s.mIngate != null ? Number(s.mIngate) : null;
  const gateM = (sMm) => {
    const em = expIngateM(sMm);
    if (manualM != null) return { used: manualM, risk: manualM, src: 'user', exp: em };
    return em
      ? { used: em.lo, risk: em.hi, src: 'exp-safe-low', exp: em }
      : { used: M_INGATE, risk: M_INGATE, src: 'disa-example', exp: null };
  };

  // ── 逐铸件内浇口：唯一允许的正式 gate 面积计算 ──
  const gates = [];
  for (const c of network.castings) {
    const branch = branchById.get(c.branchId);
    const segment = segmentById.get(branch?.segmentId);
    const layer = layerById.get(segment?.layerId);
    const ingate = ingateByCasting.get(c.id);
    const H = layer ? allH.get(layer.id) : NaN;
    const sMm = ingate && pos(ingate.sMm) ? Number(ingate.sMm) : baseS;
    const mm = Number.isFinite(sMm) && sMm > 0 ? gateM(sMm) : null;
    // 几何输入存在但 A/C/B 组合不成立 → 计算前提违反，属于 BLOCKED；
    // t/m 未提供 → MISSING_INPUT。两者不能混用。
    const gateStatus = !pos(H)
      ? VG_NET_STATUS.BLOCKED
      : (!pos(t) || !mm ? VG_NET_STATUS.MISSING_INPUT
        : (system === 'decompressed' ? VG_NET_STATUS.UNVERIFIED : VG_NET_STATUS.CALCULATED));
    const canCalculateGate = pos(H) && pos(t) && !!mm;
    const Fsingle = canCalculateGate
      ? secArea(mat.k, Number(c.weightKg), mm.used, t, H) : null;
    const dims = Fsingle != null ? gateDims(Fsingle, sMm) : null;
    const vMs = canCalculateGate ? gateVelocityMs(mm.used, H) : null;
    const vRiskMs = canCalculateGate ? gateVelocityMs(mm.risk, H) : null;
    const g = {
      id: ingate?.id || `I-${c.id}`, castingId: c.id, branchId: branch?.id || null,
      runnerId: segment?.runnerId || null, segmentId: segment?.id || null, layerId: layer?.id || null,
      layerIndex: layer?.index ?? null, H, weightKg: Number(c.weightKg), t: pos(t) ? t : null,
      sMm: Number.isFinite(sMm) ? sMm : null, mUsed: mm?.used ?? null, mRisk: mm?.risk ?? null,
      mSrc: mm?.src || null, mRange: mm?.exp ? { lo: mm.exp.lo, hi: mm.exp.hi } : null,
      Fsingle, dims, vMs, vRiskMs,
      speedGrade: speedGrade(vRiskMs, mat.vGateMax / 1000),
      status: gateStatus,
      statusReason: gateStatus === VG_NET_STATUS.BLOCKED ? '几何输入组合不成立（例如 A 不大于 B/2 或 C/2），不能计算单口面积。'
        : gateStatus === VG_NET_STATUS.MISSING_INPUT ? '缺少有效 t/m，不能计算单口面积。'
          : gateStatus === VG_NET_STATUS.UNVERIFIED ? '自由减压结构 F9 无通用依据：此面积仅作参考，不能作为正式 F9。'
            : '单内浇口按自身重量、统一 t、所在层 H 与 m 计算。',
      statusReasonEn: gateStatus === VG_NET_STATUS.BLOCKED ? 'The geometric input combination is invalid (e.g. A is not greater than B/2 or C/2), so the gate area cannot be calculated.'
        : gateStatus === VG_NET_STATUS.MISSING_INPUT ? 'Valid t/m is missing; the gate area cannot be calculated.'
          : gateStatus === VG_NET_STATUS.UNVERIFIED ? 'A free decompressed F9 has no general basis; this area is reference only and is not a formal F9.'
            : 'Single ingate sized from its own weight, the common t, its layer H and m.',
    };
    gates.push(g);
    statusCountAdd(statusCounts, g.status);
    if (g.status === VG_NET_STATUS.BLOCKED) markPath([g.branchId, g.segmentId, g.runnerId, 'source'], blockedNodes);
    if (g.status === VG_NET_STATUS.MISSING_INPUT) markPath([g.branchId, g.segmentId, g.runnerId, 'source'], missingNodes);
    if (g.status === VG_NET_STATUS.CALCULATED && g.vRiskMs > mat.vGateMax / 1000) {
      warnings.push({
        code: 'GATE_SPEED', nodeId: g.id, level: 'warn',
        text: `Casting ${c.id}：口速风险 ${g.vRiskMs.toFixed(2)} m/s 超过 ${mat.vGateMax / 1000} m/s。`,
        textEn: `Casting ${c.id}: risk ingate speed ${g.vRiskMs.toFixed(2)} m/s exceeds ${mat.vGateMax / 1000} m/s.`,
      });
    }
  }
  const gateByCasting = new Map(gates.map((g) => [g.castingId, g]));

  // ── 下游需求汇总：同一 Casting 只计入一次 ──
  const branchResults = network.branches.map((b) => {
    const cs = castingsByBranch.get(b.id) || [];
    const G = cs.reduce((a, c) => a + Number(c.weightKg), 0);
    const segment = segmentById.get(b.segmentId);
    const layer = layerById.get(segment?.layerId);
    const H = layer ? allH.get(layer.id) : NaN;
    const reqRef = pos(t) && pos(H) ? secArea(mat.k, G, mRunner, t, H) : null;
    return {
      id: b.id, segmentId: b.segmentId, runnerId: segment?.runnerId || null, layerId: layer?.id || null,
      layerIndex: layer?.index ?? null, H,
      castingIds: cs.map((c) => c.id), castingCount: cs.length,
      weightKg: G, demandFlowKgS: pos(t) ? G / t : null,
      referenceUpstreamAreaMm2: reqRef,
      demandStatus: G > 0 ? VG_NET_STATUS.CALCULATED : VG_NET_STATUS.MISSING_INPUT,
      sizingStatus: VG_NET_STATUS.UNVERIFIED,
      status: VG_NET_STATUS.UNVERIFIED,
    };
  });
  const branchResultById = new Map(branchResults.map((b) => [b.id, b]));

  const segmentResults = network.segments.map((sg) => {
    const bs = branchesBySegment.get(sg.id) || [];
    const brs = bs.map((b) => branchResultById.get(b.id));
    const G = brs.reduce((a, x) => a + x.weightKg, 0);
    const layer = layerById.get(sg.layerId);
    const H = layer ? allH.get(layer.id) : NaN;
    return {
      id: sg.id, runnerId: sg.runnerId, layerId: sg.layerId, layerIndex: layer?.index ?? null,
      aMm: layer?.aMm ?? null, H,
      branchIds: bs.map((b) => b.id), castingIds: brs.flatMap((x) => x.castingIds),
      castingCount: brs.reduce((a, x) => a + x.castingCount, 0),
      weightKg: G, demandFlowKgS: pos(t) ? G / t : null,
      referenceUpstreamAreaMm2: pos(t) && pos(H) ? secArea(mat.k, G, mRunner, t, H) : null,
      demandStatus: G > 0 ? VG_NET_STATUS.CALCULATED : VG_NET_STATUS.MISSING_INPUT,
      sizingStatus: VG_NET_STATUS.UNVERIFIED,
      status: VG_NET_STATUS.UNVERIFIED,
    };
  });
  const segmentResultById = new Map(segmentResults.map((x) => [x.id, x]));

  const runners = network.runners.map((r) => {
    const sgs = (segmentsByRunner.get(r.id) || []).map((x) => segmentResultById.get(x.id));
    const G = sgs.reduce((a, x) => a + x.weightKg, 0);
    const validH = sgs.map((x) => x.H).filter((h) => Number.isFinite(h) && h > 0);
    return {
      id: r.id, label: r.label || r.id,
      segmentIds: sgs.map((x) => x.id), segmentCount: sgs.length,
      layerIndexes: [...new Set(sgs.map((x) => x.layerIndex).filter((x) => x != null))].sort((a, b) => a - b),
      castingIds: sgs.flatMap((x) => x.castingIds),
      castingCount: sgs.reduce((a, x) => a + x.castingCount, 0),
      weightKg: G, demandFlowKgS: pos(t) ? G / t : null,
      minH: validH.length ? Math.min(...validH) : null,
      maxH: validH.length ? Math.max(...validH) : null,
      demandStatus: G > 0 ? VG_NET_STATUS.CALCULATED : VG_NET_STATUS.MISSING_INPUT,
      sizingStatus: VG_NET_STATUS.UNVERIFIED,
      status: VG_NET_STATUS.UNVERIFIED,
    };
  });
  const runnerByIdResult = new Map(runners.map((r) => [r.id, r]));

  const source = {
    castingCount: totalCastings, weightKg: totalCastingWeightKg,
    demandFlowKgS: pos(t) ? totalCastingWeightKg / t : null,
    demandStatus: totalCastings > 0 ? VG_NET_STATUS.CALCULATED : VG_NET_STATUS.MISSING_INPUT,
    sizingStatus: VG_NET_STATUS.UNVERIFIED,
    status: VG_NET_STATUS.UNVERIFIED,
  };
  if (totalCastings > 0 && pos(t)) {
    const sumRunner = runners.reduce((a, r) => a + r.weightKg, 0);
    if (Math.abs(sumRunner - totalCastingWeightKg) > 1e-9) {
      return { ok: false, code: 'WEIGHT_CONSERVATION', error: '下游重量汇总不守恒', errorEn: 'Downstream weight conservation failed' };
    }
  }

  // 空 Runner / 空 Segment / 空 Branch 是未完成的必要结构 → MISSING_INPUT，
  // 并沿父链汇总；它们不是“计算成功”的节点。
  for (const r of network.runners) {
    if (!(segmentsByRunner.get(r.id) || []).length) markTargetPath('runner', r.id, missingNodes);
  }
  for (const sg of network.segments) {
    if (!(branchesBySegment.get(sg.id) || []).length) markTargetPath('segment', sg.id, missingNodes);
  }
  for (const b of network.branches) {
    if (!(castingsByBranch.get(b.id) || []).length) markBranchPath(b.id, missingNodes);
  }

  // ── 固定面积：理论容量/设计限制；不自动改截面，不证明实际分流 ──
  // targetKind=semantic：
  //   runner  = 整条垂直流道采用同一固定截面（控制位置取最小 H、总下游 G）
  //   segment = 某个具体层段截面（该段自己的 H 与下游 G）
  //   branch  = 某条层横浇道（该分支自己的 H 与下游 G）
  //   ingate  = 某个内浇口（该铸件自己的 H 与下游 G）
  const fixedAreas = network.fixedAreas.map((fa) => {
    let G = null, H = null, m = null, targetLabel = fa.targetId;
    let capacityBasis = '', capacityBasisEn = '';
    if (fa.targetKind === 'runner') {
      const r = runnerByIdResult.get(fa.targetId);
      const rn = runnerById.get(fa.targetId);
      const sgs = (segmentsByRunner.get(fa.targetId) || []).map((x) => segmentResultById.get(x.id));
      // 整条 Runner 等截面目标必须对全部 Segment 做完整性判断：
      // 只要有一个 Segment 的 H 无效，就不存在完整的“最小 H”，不能靠过滤无效值
      // 继续给出理论容量；没有 Branch/Casting 的 Segment 也不能自动排除。
      const hs = sgs.map((x) => x.H);
      const allHValid = hs.length > 0
        && hs.every((h) => Number.isFinite(h) && h > 0);
      G = r?.weightKg ?? null; H = allHValid ? Math.min(...hs) : null; m = mRunner;
      targetLabel = rn?.label || fa.targetId;
      capacityBasis = '整条 Runner 等截面：控制位置取全部 Segment 的最小 H，控制需求取该 Runner 全部下游 G';
      capacityBasisEn = 'Whole-runner uniform section: governing location uses the minimum H across all segments and the runner’s total downstream G';
    } else if (fa.targetKind === 'segment') {
      const sg = segmentResultById.get(fa.targetId);
      G = sg?.weightKg ?? null; H = sg?.H ?? null; m = mRunner;
      targetLabel = fa.targetId;
      capacityBasis = '指定层段截面：使用该 Segment 自身 H 与自身下游 G';
      capacityBasisEn = 'Specific segment section: uses that segment’s own H and downstream G';
    } else if (fa.targetKind === 'branch') {
      const b = branchResultById.get(fa.targetId);
      G = b?.weightKg ?? null; H = b?.H ?? null; m = mRunner;
      targetLabel = fa.targetId;
      capacityBasis = '指定分支截面：使用该 Branch 自身 H 与自身下游 G';
      capacityBasisEn = 'Specific branch section: uses that branch’s own H and downstream G';
    } else if (fa.targetKind === 'ingate') {
      const ig = ingateById.get(fa.targetId);
      const g = ig ? gateByCasting.get(ig.castingId) : null;
      G = g?.weightKg ?? null; H = g?.H ?? null; m = g?.mUsed ?? null;
      targetLabel = g?.castingId || fa.targetId;
      capacityBasis = '指定内浇口截面：使用该铸件自身 H、m 与重量 G';
      capacityBasisEn = 'Specific ingate section: uses that casting’s own H, m and weight G';
    }
    const complete = pos(fa.geometryMm2) && pos(G) && pos(H) && pos(m) && pos(t);
    const capacityKg = complete ? (Number(fa.geometryMm2) * m * t * Math.sqrt(H)) / mat.k : null;
    const requiredAreaMm2 = complete ? secArea(mat.k, G, m, t, H) : null;
    let limitOk = null;
    if (fa.designLimit) {
      const lim = Number(fa.designLimit.areaMm2), geom = Number(fa.geometryMm2);
      limitOk = fa.designLimit.kind === 'min' ? geom >= lim : geom <= lim;
    }
    const short = complete && capacityKg + 1e-12 < G;
    const geometryInvalid = (G != null && pos(G)) && (m != null && pos(m)) && pos(t)
      && (fa.geometryMm2 != null && pos(fa.geometryMm2)) && !pos(H);
    const blocked = geometryInvalid || short || limitOk === false;
    const missing = !blocked && !complete;
    const capacityStatus = blocked
      ? VG_NET_STATUS.BLOCKED
      : (complete ? VG_NET_STATUS.REFERENCE : VG_NET_STATUS.MISSING_INPUT);
    if (short) {
      warnings.push({
        code: 'FIXED_CAPACITY', nodeId: fa.id, level: 'blocked', targetId: fa.targetId,
        text: `固定截面 ${fa.id} 的理论容量 ${capacityKg.toFixed(3)} kg 小于下游需求 ${G.toFixed(3)} kg；该固定截面为 BLOCKED，未自动修改面积。`,
        textEn: `Fixed section ${fa.id}: theoretical capacity ${capacityKg.toFixed(3)} kg is below downstream demand ${G.toFixed(3)} kg. The fixed section is BLOCKED; its area was not auto-changed.`,
      });
    }
    if (limitOk === false) {
      warnings.push({
        code: 'FIXED_DESIGN_LIMIT', nodeId: fa.id, level: 'blocked', targetId: fa.targetId,
        text: `固定截面 ${fa.id} 不满足设计${fa.designLimit.kind === 'min' ? '下限' : '上限'} ${fa.designLimit.areaMm2} mm²；该固定截面为 BLOCKED。`,
        textEn: `Fixed section ${fa.id} violates the design ${fa.designLimit.kind} limit ${fa.designLimit.areaMm2} mm²; the fixed section is BLOCKED.`,
      });
    }
    if (geometryInvalid) {
      warnings.push({
        code: 'FIXED_GEOMETRY', nodeId: fa.id, level: 'blocked', targetId: fa.targetId,
        text: `固定截面 ${fa.id} 的目标位置没有有效的几何派生 H；该固定截面为 BLOCKED。`,
        textEn: `Fixed section ${fa.id} has no valid geometric H at its target; the fixed section is BLOCKED.`,
      });
    }
    if (missing) {
      limits.push({ id: `N-FA-${fa.id}`, text: `固定截面 ${fa.id} 缺少 t/m 或下游重量，未计算容量。`, textEn: `Fixed section ${fa.id} lacks t/m or downstream weight; capacity not calculated.` });
    }
    if (blocked) markTargetPath(fa.targetKind, fa.targetId, blockedNodes);
    else if (missing) markTargetPath(fa.targetKind, fa.targetId, missingNodes);
    return {
      id: fa.id, targetKind: fa.targetKind, targetId: fa.targetId, targetLabel,
      geometryMm2: Number(fa.geometryMm2),
      designLimit: fa.designLimit ? { kind: fa.designLimit.kind, areaMm2: Number(fa.designLimit.areaMm2) } : null,
      designLimitOk: limitOk,
      weightKg: G, H, mUsed: m, t: pos(t) ? t : null,
      capacityKg, requiredAreaMm2, capacityBasis, capacityBasisEn,
      capacityStatus,
      flowSplitStatus: VG_NET_STATUS.UNVERIFIED,
      short, blocked, missing,
    };
  });
  for (const fa of fixedAreas) statusCountAdd(statusCounts, fa.capacityStatus);

  if (!pos(t) || baseS == null || !Number.isFinite(baseS)) {
    limits.push({ id: 'N-GATE-INPUT', text: '部分内浇口缺少 s/t，单口面积未生成。', textEn: 'Some ingates lack s/t; no gate area was generated.' });
  }

  const anyGateMissing = gates.some((g) => g.status === VG_NET_STATUS.MISSING_INPUT);
  const anyGateBlocked = gates.some((g) => g.status === VG_NET_STATUS.BLOCKED);
  const anyFixedMissing = fixedAreas.some((x) => x.missing);
  const anyFixedBlocked = fixedAreas.some((x) => x.blocked);
  if (anyGateMissing) {
    limits.push({
      id: 'N-GATE-MISSING',
      text: '至少一个内浇口缺少有效的 t 或 m；该口面积保持空缺，不生成正式结果。',
      textEn: 'At least one ingate lacks valid t or m; its area is left blank and no formal result is generated.',
    });
  }
  if (anyGateBlocked) {
    limits.push({
      id: 'N-GATE-BLOCKED',
      text: '至少一个内浇口的几何输入组合不成立，相关节点为 BLOCKED；不会自动修改几何。',
      textEn: 'At least one ingate has an invalid geometry combination; the affected nodes are BLOCKED and geometry is not auto-changed.',
    });
  }
  if (anyFixedBlocked) {
    limits.push({
      id: 'N-FIXED-BLOCKED',
      text: '至少一个固定截面容量不足或违反设计限制，相关节点为 BLOCKED；固定面积未自动修改，实际分流仍未验证。',
      textEn: 'At least one fixed section is capacity-short or violates its design limit; affected nodes are BLOCKED. Fixed geometry is not auto-changed and actual flow split remains unverified.',
    });
  }

  // 汇总状态：BLOCKED > MISSING_INPUT > UNVERIFIED。
  // 局部 gate 的 CALCULATED 不会向父节点或整个 Network 提升。
  const nodeStatus = (id, empty = false) => (
    blockedNodes.has(id) ? VG_NET_STATUS.BLOCKED
      : (missingNodes.has(id) || empty ? VG_NET_STATUS.MISSING_INPUT : VG_NET_STATUS.UNVERIFIED)
  );
  for (const b of branchResults) b.status = nodeStatus(b.id, b.castingCount === 0);
  for (const sg of segmentResults) sg.status = nodeStatus(sg.id, sg.castingCount === 0);
  for (const rr of runners) rr.status = nodeStatus(rr.id, rr.castingCount === 0);
  source.status = nodeStatus('source', totalCastings === 0);

  const anyBlocked = blockedNodes.size > 0;
  const anyMissing = totalCastings === 0 || !pos(t) || anyGateMissing || anyFixedMissing || missingNodes.size > 0;
  const overallStatus = anyBlocked
    ? VG_NET_STATUS.BLOCKED
    : (anyMissing ? VG_NET_STATUS.MISSING_INPUT : VG_NET_STATUS.UNVERIFIED);
  statusCountAdd(statusCounts, overallStatus);

  const baseLimits = [
    {
      id: 'FREE-UPSTREAM',
      text: '自由结构的上游 F4/Branch 正式定尺寸规则尚未确认；本页只汇总下游需求，不把 gate 面积相加当作正式上游面积。',
      textEn: 'Formal F4/branch sizing for free structures is not confirmed; this page aggregates downstream demand and never treats a sum of gate areas as a formal upstream area.',
    },
    {
      id: 'FIXED-SPLIT',
      text: '固定面积容量只是理论值；容量足够不代表各分支实际流量已合理分配，也不代表所有铸件能同时充满。',
      textEn: 'Fixed-section capacity is theoretical only; sufficient capacity does not prove balanced branch flow or simultaneous filling of all castings.',
    },
    {
      id: 'COMMON-GEOMETRY',
      text: '第一阶段全结构的引入位置和 B/C 为共用值；同一层的不同 Runner 共用该层 A，并由此派生 H。不同铸件的几何差异暂不处理。',
      textEn: 'Stage 1 uses one common entry position and one common B/C for the whole structure; runners on the same layer share that layer A and derive H from it. Per-casting geometric differences are not supported yet.',
    },
    {
      id: 'COMMON-T',
      text: '第一阶段所有铸件统一使用一个目标浇注时间 t，不处理不同 t_i。',
      textEn: 'Stage 1 uses one common target pouring time t for every casting; different t_i values are not supported.',
    },
    {
      id: 'F567',
      text: 'F5/F6/F7 保持参考/未计算状态，不生成正式尺寸。',
      textEn: 'F5/F6/F7 remain reference/not-calculated; no formal sizes are generated.',
    },
  ];
  if (system === 'pressurized') {
    baseLimits.push({
      id: 'P-UPSTREAM',
      text: '加压式自由结构：单内浇口按自身条件计算；整系统尚未获得上游 F4/Branch 的正式依据。',
      textEn: 'Pressurized free structure: each ingate is calculated from its own conditions; formal upstream F4/branch evidence is not yet available for the whole system.',
    });
  } else if (system === 'decompressed') {
    baseLimits.push({
      id: 'D-F89',
      text: '自由减压结构 F8/F9 无通用依据；本页不生成正式 F8/F9，不套用默认对称结构的 1/2 规则。',
      textEn: 'Free decompressed structures have no general F8/F9 basis; no formal F8/F9 is generated and the default symmetric 1/2 rule is not applied.',
    });
  } else {
    baseLimits.push({
      id: 'M-LINK',
      text: '混合式自由结构仅显示逐 gate 结果；F4/F8 与 gate 的整体联动未校核，不能宣称整系统优化成功。',
      textEn: 'Mixed free structure shows per-gate results only; F4/F8-to-gate interaction is not verified and the whole system cannot be claimed optimised.',
    });
  }

  return {
    ok: true, version: VG_NETWORK_VERSION,
    material: s.material, system, position, wallMm: Number(s.wallMm),
    t: pos(t) ? t : null, t0: pos(t) ? t + T_FILL_S : null, tSource,
    tRec, tNote: tSource === 'auto-max-casting' ? '自动推荐按各铸件推荐时间的最大值统一施加。' : null,
    tNoteEn: tSource === 'auto-max-casting' ? 'Automatic recommendation applies the maximum per-casting recommended time as one common value.' : null,
    sBase: Number.isFinite(baseS) ? baseS : null,
    mRunner, mIngate: manualM,
    vLimitMs: mat.vGateMax / 1000,
    layers: layers.map((l) => ({ ...l, H: allH.get(l.id) })),
    source, runners, segments: segmentResults, branches: branchResults, gates,
    fixedAreas, overallStatus, statusCounts, warnings, limits: [...limits, ...baseLimits],
    blockedNodeIds: [...blockedNodes], missingNodeIds: [...missingNodes],
    totals: { castingCount: totalCastings, weightKg: totalCastingWeightKg, demandFlowKgS: pos(t) ? totalCastingWeightKg / t : null },
    basis: {
      gateFormula: 'F = k·G/(m·t·√H)，G=该内浇口对应铸件重量（DISA 6.9.2）',
      upstreamRule: '上游只汇总下游重量/流量；正式 F4/Branch 面积规则未确认',
      fixedArea: '容量 = A_fixed×m×t×√H / k（理论）；runner 目标取整条等截面的最小 H + 总下游 G，segment 目标取该段自身 H + 下游 G；不能据此证明实际分流',
      statusRules: 'BLOCKED > MISSING_INPUT > UNVERIFIED；局部 CALCULATED 不向父节点或 Network 提升',
      status: Object.keys(VG_NET_STATUS),
    },
    // 防止 UI 把不存在的父级静默画出来。
    warningsAll: [...checked.warnings, ...warnings],
  };
}

/**
 * 旧默认 DISA 输入 → 新 Network。
 * 只做结构性适配，不调用/不改写旧引擎；两侧结果可独立逐值对照。
 * 旧 n 是“每面每层件数”，默认模板两面 → 两条 Runner，各自 n 件。
 * 旧 H 是由几何算出的结果；这里用 top 位置 A=H 精确回放，避免新几何字段
 * 反向篡改旧结果。
 */
export function adaptLegacyVerticalNetwork(input) {
  const src = input || {};
  if (src.system === 'nonpressurized') {
    return { ok: false, error: '不加压式仅保留旧引擎，不转换为自由结构。', errorEn: 'Non-pressurized is retained in the legacy engine only and is not mapped to free structure.' };
  }
  if (!Array.isArray(src.H) || src.H.length < 1 || !VG_MATERIALS[src.mat]) {
    return { ok: false, error: '旧输入缺少有效 H 或材料。', errorEn: 'Legacy input lacks valid H or material.' };
  }
  const H = src.H.map(Number);
  if (H.some((h) => !pos(h))) {
    return { ok: false, error: '旧输入 H 必须是 >0 的数字。', errorEn: 'Legacy H values must be >0.' };
  }
  if (!Array.isArray(src.n) || src.n.length !== H.length || src.n.some((x) => !Number.isInteger(Number(x)) || Number(x) < 1 || Number(x) > 64)) {
    return { ok: false, error: '旧输入每层 n 必须与层数一致，且为 1~64 的整数。', errorEn: 'Legacy per-layer n must match the layer count and be integers 1–64.' };
  }
  const n = src.n.map(Number);
  const Gc = Number(src.Gc);
  if (!pos(Gc)) return { ok: false, error: '旧输入单件重量必须 >0。', errorEn: 'Legacy casting weight must be >0.' };
  const t = src.t != null && pos(src.t) ? Number(src.t) : null;
  const actualA = Array.isArray(src.aPerLayer) && src.aPerLayer.length === H.length
    ? src.aPerLayer.map(Number) : null;
  if (Array.isArray(src.aPerLayer) && src.aPerLayer.length !== H.length) {
    return { ok: false, error: '旧输入 A 层数与 H 层数不一致。', errorEn: 'Legacy A layer count does not match H.' };
  }
  const sourcePosition = src.position || 'top';
  if (!POSITIONS.includes(sourcePosition)) {
    return { ok: false, error: '旧输入引入位置非法。', errorEn: 'Invalid legacy entry position.' };
  }
  let cbMm = src.cbMm != null ? Number(src.cbMm) : null;
  let position = sourcePosition;
  let layers;
  let geometrySource;
  if (actualA) {
    if (actualA.some((a) => !pos(a))) {
      return { ok: false, error: '旧输入 A 必须是 >0 的数字。', errorEn: 'Legacy A values must be >0.' };
    }
    if (sourcePosition !== 'top' && !pos(cbMm)) {
      return { ok: false, error: '旧中入/底入输入缺少有效 B/C，不能恢复真实几何。', errorEn: 'Legacy side/bottom input lacks a valid B/C; real geometry cannot be restored.' };
    }
    const derivedH = actualA.map((a) => (
      sourcePosition === 'bottom' ? headFromPosition('bottom', a, cbMm)
        : sourcePosition === 'side' ? headFromPosition('side', a, cbMm)
          : headFromPosition('top', a, 0)
    ));
    for (let i = 0; i < H.length; i++) {
      if (!pos(derivedH[i]) || Math.abs(derivedH[i] - H[i]) > Math.max(1e-7, Math.abs(H[i]) * 1e-6)) {
        return {
          ok: false,
          error: `旧输入几何与 H 不一致（第 ${i + 1} 层：A/B/C 派生 H=${Number.isFinite(derivedH[i]) ? derivedH[i] : '无效'}，旧 H=${H[i]}）。`,
          errorEn: `Legacy geometry and H disagree at layer ${i + 1}; no silent substitution was made.`,
        };
      }
    }
    layers = actualA.map((a, i) => ({ id: `L${i + 1}`, index: i + 1, aMm: a }));
    geometrySource = 'legacy-geometry';
  } else {
    // 兼容只有 H 的历史输入：显式标记为 H 快照，不能伪装成真实 A/B/C 几何。
    position = 'top';
    cbMm = null;
    layers = H.map((h, i) => ({ id: `L${i + 1}`, index: i + 1, aMm: h }));
    geometrySource = 'historical-h-snapshot';
  }
  const runners = [{ id: 'R1', label: 'Face 1' }, { id: 'R2', label: 'Face 2' }];
  const segments = [], branches = [], castings = [], ingates = [];
  const applySPerLayer = (src.system === 'pressurized' || src.system === 'mixed')
    && Array.isArray(src.sPerLayer) && src.sPerLayer.length === H.length;
  for (const r of runners) {
    for (let i = 0; i < H.length; i++) {
      const sid = `${r.id}-S${i + 1}`;
      const bid = `${r.id}-B${i + 1}`;
      segments.push({ id: sid, runnerId: r.id, layerId: `L${i + 1}` });
      branches.push({ id: bid, segmentId: sid });
      for (let k = 0; k < n[i]; k++) {
        const cid = `${bid}-C${k + 1}`;
        castings.push({ id: cid, branchId: bid, weightKg: Gc });
        const ig = { id: `${bid}-I${k + 1}`, branchId: bid, castingId: cid };
        if (applySPerLayer && src.sPerLayer[i] != null) ig.sMm = Number(src.sPerLayer[i]);
        ingates.push(ig);
      }
    }
  }
  return {
    ok: true,
    network: {
      version: VG_NETWORK_VERSION,
      settings: {
        material: src.mat, system: src.system, position,
        cbMm: position === 'top' ? null : cbMm,
        wallMm: Number(src.wallMm), t, moldSpeed: src.moldSpeed,
        yieldRate: src.yieldRate ?? 0.7,
        sIngate: src.sIngate, mIngate: src.mIngate, mRunner: src.mRunner,
      },
      layers, runners, segments, branches, castings, ingates, fixedAreas: [],
    },
    meta: {
      geometrySource,
      sourceLabel: src.sourceLabel || 'DISA 默认模板',
      position,
      cbMm: position === 'top' ? null : cbMm,
    },
  };
}

/** 新视图启动用的示例结构（只是 UI 示例，不参与引擎默认值）。 */
export function createDefaultVerticalNetwork() {
  return {
    version: VG_NETWORK_VERSION,
    settings: {
      material: '灰铸铁', system: 'pressurized', position: 'top',
      wallMm: 20, t: null, moldSpeed: 480, yieldRate: 0.7,
      sIngate: null, mIngate: null, mRunner: M_RUNNER,
    },
    layers: [
      { id: 'L1', index: 1, aMm: 135 },
      { id: 'L2', index: 2, aMm: 260 },
    ],
    runners: [{ id: 'R1', label: '垂直流道 1' }],
    segments: [
      { id: 'R1-S1', runnerId: 'R1', layerId: 'L1' },
      { id: 'R1-S2', runnerId: 'R1', layerId: 'L2' },
    ],
    branches: [
      { id: 'R1-S1-B1', segmentId: 'R1-S1' },
      { id: 'R1-S2-B1', segmentId: 'R1-S2' },
    ],
    castings: [
      { id: 'R1-S1-B1-C1', branchId: 'R1-S1-B1', weightKg: 0.7 },
      { id: 'R1-S2-B1-C1', branchId: 'R1-S2-B1', weightKg: 0.7 },
    ],
    ingates: [
      { id: 'R1-S1-B1-I1', branchId: 'R1-S1-B1', castingId: 'R1-S1-B1-C1' },
      { id: 'R1-S2-B1-I1', branchId: 'R1-S2-B1', castingId: 'R1-S2-B1-C1' },
    ],
    fixedAreas: [],
  };
}

