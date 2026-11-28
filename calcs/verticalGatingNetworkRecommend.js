// ============================================================
// 垂直造型线自由结构 · 全浇注系统推荐（纯计算 / 不修改正式结果）
// ------------------------------------------------------------
// 输入：现有 network + runVerticalNetwork(network) 的结果
// 输出：Runner / Segment / Branch / Ingate 的推荐面积、标准截面、
//       Ingate 速度校核、固定面积对照、内部诊断。
//
// 严格边界：
//   · 不修改 network / result / settings / fixedAreas / localStorage；
//   · 不写 JSON，不改变正式计算状态；
//   · 不调用 runVerticalNetwork，不修改旧默认垂直造型线链；
//   · 减压 F9 按 Runner 统一，取该 Runner 内最大需求；
//   · 加压 F4 的 1.15 只在 Runner 总量应用一次；
//   · 目标速度只用于 Ingate，不用于上游；
//   · H 无效或必要输入缺失时不编造面积。
// ============================================================

import {
  VG_MATERIALS, M_RUNNER, RUNNER_MARGIN_P, V_CAVITY_MAX_MS,
  V_RUNNER_MIN_MM2, H_RUNNER_MIN_MM2,
  secArea, runnerStd, gateDims, gateVelocityMs, flowVelocityMs,
} from './verticalGating.js';

export const VG_RECOMMEND_VERSION = 1;

export const RECOMMEND_STATUS = Object.freeze({
  FORMAL: 'FORMAL',             // 手册关系可直接支撑
  REFERENCE: 'REFERENCE',       // 工程参考/扩展
  MISSING_INPUT: 'MISSING_INPUT',
  BLOCKED: 'BLOCKED',
});

/**
 * 243 号确认的 Ingate 初始工程目标速度。
 * ⚠️ 这是用户提出的工程目标，不是 DISA 6.9.2.11 原文；
 *    只作用于 Ingate，不作用于 Runner/Segment/Branch。
 * 铜合金/其他材料不自动补目标值。
 */
export const INGATE_TARGET_SPEED_MS = Object.freeze({
  '灰铸铁': 1.0,
  '球铁(QT)': 0.5,
  '铝合金': 0.5,
});

const EPS = 1e-12;
const pos = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
const num = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const finite = (v) => v != null && v !== '' && Number.isFinite(Number(v));
const round3 = (v) => Math.round(Number(v) * 1000) / 1000;
const r3 = (v) => (
  v == null || v === '' || !Number.isFinite(Number(v)) ? null : round3(v)
);

const failure = (code, error, errorEn = error) => ({ ok: false, code, error, errorEn });

/** 手册简单梯形：上宽2a / 下宽a / 高2a，A=3a²。 */
function standardSection(areaMm2, minMm2 = 0) {
  if (!pos(areaMm2)) return null;
  const req = Math.max(Number(areaMm2), Number(minMm2) || 0);
  const st = runnerStd(req, Number(minMm2) || 0);
  return {
    shape: 'simple-trapezoid',
    aMm: r3(st.a),
    topWidthMm: r3(st.a * 2),
    bottomWidthMm: r3(st.a),
    heightMm: r3(st.a * 2),
    areaMm2: r3(st.area),
    dims: `${r3(st.a * 2)}/${r3(st.a)}×${r3(st.a * 2)}`,
  };
}

/** 内浇口：厚 s × 长 l（0.5mm 向上）。 */
function ingateSection(areaMm2, sMm) {
  if (!pos(areaMm2) || !pos(sMm)) return null;
  const g = gateDims(Number(areaMm2), Number(sMm));
  return {
    shape: 'ingate',
    sMm: r3(g.s),
    lengthMm: r3(g.l),
    areaMm2: r3(g.area),
    dims: `${r3(g.s)}×${r3(g.l)}`,
  };
}

function warning(code, nodeId, text, textEn = text) {
  return { code, nodeId, text, textEn };
}

/** 同一简化容量公式，供 Branch 推荐和专项边界测试复用。 */
export function sectionCapacityKg(areaMm2, mRunner, t, Hmm, k) {
  if (!pos(areaMm2) || !pos(mRunner) || !pos(t) || !pos(Hmm) || !pos(k)) return null;
  return Number(areaMm2) * Number(mRunner) * Number(t) * Math.sqrt(Number(Hmm)) / Number(k);
}

function resultGateStatusToRecommend(g) {
  // 只有明确的 CALCULATED 才能作为正式推荐；
  // UNVERIFIED / REFERENCE 降级为工程参考；未知状态保守阻断。
  switch (g?.status) {
    case 'CALCULATED': return RECOMMEND_STATUS.FORMAL;
    case 'REFERENCE': return RECOMMEND_STATUS.REFERENCE;
    case 'UNVERIFIED': return RECOMMEND_STATUS.REFERENCE;
    case 'MISSING_INPUT': return RECOMMEND_STATUS.MISSING_INPUT;
    case 'BLOCKED': return RECOMMEND_STATUS.BLOCKED;
    default: return RECOMMEND_STATUS.BLOCKED;
  }
}

function safeArea(g) {
  return g && pos(g.Fsingle) ? Number(g.Fsingle) : null;
}

function targetStatusOf(speedMs, targetMs) {
  if (!finite(speedMs)) return 'MISSING';
  if (!finite(targetMs)) return 'NO_TARGET';
  return speedMs <= Number(targetMs) + EPS ? 'PASS' : 'ABOVE_TARGET';
}

function limitStatusOf(speedMs, limitMs) {
  if (!finite(speedMs) || !finite(limitMs)) return 'MISSING';
  return speedMs <= Number(limitMs) + EPS ? 'PASS' : 'ABOVE_LIMIT';
}

/**
 * 推荐入口。
 * @param {object} network 当前自由网络（只读）
 * @param {object} result runVerticalNetwork(network) 的结果（只读）
 * @param {object|null} settings 可选；默认取 network.settings
 */
export function recommendVerticalNetwork(network, result, settings = null) {
  if (!network || typeof network !== 'object') return failure('NETWORK', '缺少自由结构网络');
  if (!result || result.ok !== true) return failure('RESULT', '需要有效的 runVerticalNetwork 结果');

  const s = settings || network.settings || {};
  const materialKey = s.material || result.material;
  const mat = VG_MATERIALS[materialKey];
  const system = s.system || result.system;
  if (!mat) return failure('MATERIAL', `材料「${materialKey}」无可用系数`);
  if (!['pressurized', 'decompressed', 'mixed'].includes(system)) {
    return failure('SYSTEM', `不支持的浇注方式：${system}`);
  }
  // settings 若被显式传入，必须与 result 的材料/方式一致；不能静默混算。
  if (settings && result.material != null && s.material != null && s.material !== result.material) {
    return failure('SETTINGS_MISMATCH', 'settings.material 与 runVerticalNetwork 结果材料不一致');
  }
  if (settings && result.system != null && s.system != null && s.system !== result.system) {
    return failure('SETTINGS_MISMATCH', 'settings.system 与 runVerticalNetwork 结果浇注方式不一致');
  }

  const t = num(result.t ?? s.t);
  const mRunner = num(s.mRunner ?? result.mRunner ?? M_RUNNER);
  const sBase = num(result.sBase ?? s.sIngate);
  const vLimitMs = mat.vGateMax / 1000;
  const targetMs = Object.prototype.hasOwnProperty.call(INGATE_TARGET_SPEED_MS, materialKey)
    ? INGATE_TARGET_SPEED_MS[materialKey] : null;
  const warnings = [];
  const limitations = [];
  const mixedBranchAreaInfo = [];
  const areaRelations = [];

  // 只读索引：所有数组都复制后再排序，避免修改 result。
  const runners = Array.isArray(result.runners) ? result.runners.slice() : [];
  const segments = Array.isArray(result.segments) ? result.segments.slice() : [];
  const branches = Array.isArray(result.branches) ? result.branches.slice() : [];
  const gates = Array.isArray(result.gates) ? result.gates.slice() : [];
  const segmentById = new Map(segments.map((x) => [x.id, x]));
  const gatesByBranch = new Map(branches.map((b) => [b.id, []]));
  for (const g of gates) gatesByBranch.get(g.branchId)?.push(g);
  const branchesBySegment = new Map(segments.map((x) => [x.id, []]));
  for (const b of branches) branchesBySegment.get(b.segmentId)?.push(b);
  const segmentsByRunner = new Map(runners.map((r) => [r.id, []]));
  for (const sg of segments) segmentsByRunner.get(sg.runnerId)?.push(sg);

  /**
   * 同一 Runner 的段：layer.index 越小越靠上，越大越靠下。
   * 纵向累积从底部（layer.index 最大）向上计算。
   */
  const orderedByRunner = new Map();
  for (const r of runners) {
    const ss = (segmentsByRunner.get(r.id) || []).slice().sort((a, b) => {
      const ai = finite(a.layerIndex) ? Number(a.layerIndex) : -Infinity;
      const bi = finite(b.layerIndex) ? Number(b.layerIndex) : -Infinity;
      return bi - ai;
    });
    orderedByRunner.set(r.id, ss);
  }

  const segmentInfo = new Map();
  const runnerInfo = new Map();
  for (const r of runners) {
    const ordered = orderedByRunner.get(r.id) || [];
    let cumWeight = 0;
    let cumGateArea = 0;
    let hBrokenBelow = false;
    let gateBrokenBelow = false;
    const entries = [];
    for (const sg of ordered) {
      const bs = branchesBySegment.get(sg.id) || [];
      const ownWeightRaw = Number(sg.weightKg);
      const ownWeight = Number.isFinite(ownWeightRaw) && ownWeightRaw >= 0 ? ownWeightRaw : null;
      const validH = pos(sg.H);
      const gateList = bs.flatMap((b) => gatesByBranch.get(b.id) || []);
      const gateAreas = gateList.map((g) => ({ g, area: safeArea(g), st: resultGateStatusToRecommend(g) }));
      const gatesOk = gateAreas.length > 0 && gateAreas.every((x) => x.area != null && x.st === RECOMMEND_STATUS.FORMAL);
      const ownGateArea = gatesOk ? gateAreas.reduce((a, x) => a + x.area, 0) : null;
      const anyGateBlocked = gateAreas.some((x) => x.st === RECOMMEND_STATUS.BLOCKED);

      if (ownWeight != null) cumWeight += ownWeight;
      const hBroken = hBrokenBelow || !validH;
      const gateBroken = gateBrokenBelow || !gatesOk;
      if (gatesOk && !gateBrokenBelow) cumGateArea += ownGateArea;
      hBrokenBelow = hBroken;
      gateBrokenBelow = gateBroken;

      const info = {
        segment: sg,
        ownWeight,
        cumWeight: ownWeight != null && !hBroken ? cumWeight : null,
        validH,
        hBroken,
        ownGateArea,
        cumGateArea: gateBroken ? null : cumGateArea,
        gateBroken,
        anyGateBlocked,
        gateList,
      };
      segmentInfo.set(sg.id, info);
      entries.push(info);
    }
    const allGates = entries.flatMap((x) => x.gateList);
    const allGatesOk = allGates.length > 0 && allGates.every((g) => safeArea(g) != null && resultGateStatusToRecommend(g) === RECOMMEND_STATUS.FORMAL);
    const anyBlocked = entries.some((x) => x.hBroken || x.anyGateBlocked) || allGates.some((g) => g.status === 'BLOCKED');
    runnerInfo.set(r.id, {
      runner: r,
      entries,
      totalWeight: entries.reduce((a, x) => a + (x.ownWeight || 0), 0),
      allGates,
      allGatesOk,
      anyBlocked,
    });
  }

  // 固定面积的只读对照使用 network.fixedAreas；不修改。
  const fixedInput = Array.isArray(network.fixedAreas) ? network.fixedAreas.slice() : [];

  // ------------------------------------------------------------
  // 各节点推荐
  // ------------------------------------------------------------
  const segmentsOut = [];
  const branchesOut = [];
  const gateOut = [];
  const runnersOut = [];

  const sectionOfSegment = (info, systemType) => {
    if (!t || !pos(mRunner)) return { req: null, sec: null, status: RECOMMEND_STATUS.MISSING_INPUT, basis: '缺少 t 或 mRunner' };
    if (!info.validH) {
      return { req: null, sec: null, status: RECOMMEND_STATUS.BLOCKED, basis: '该段 H 无效，不计算' };
    }
    if (info.hBroken) {
      return { req: null, sec: null, status: RECOMMEND_STATUS.BLOCKED, basis: '下游段 H 无效，不能声称整个 Runner 完整' };
    }
    if (!pos(info.cumWeight)) {
      return { req: null, sec: null, status: RECOMMEND_STATUS.MISSING_INPUT, basis: '缺少该段累计重量' };
    }
    const req = secArea(mat.k, info.cumWeight, mRunner, t, info.segment.H);
    const sec = standardSection(req, V_RUNNER_MIN_MM2);
    return {
      req,
      sec,
      status: systemType === 'decompressed' ? RECOMMEND_STATUS.FORMAL : RECOMMEND_STATUS.REFERENCE,
      basis: '纵向累积重量 + 该段 H，最小 48mm²',
    };
  };

  /**
   * 减压/混合的 F1 及 F8。
   * F1 取每个 Runner 最底部的有效段；F8 由该 F1 的标准化面积派生。
   */
  const decInfo = new Map();
  for (const r of runners) {
    const ri = runnerInfo.get(r.id);
    const ordered = ri?.entries || [];
    const bottom = ordered[0]; // layer.index 最大 = 最底部
    let f1 = null;
    if (bottom && bottom.validH && !bottom.hBroken && pos(t) && pos(mRunner) && bottom.cumWeight > 0) {
      const req = secArea(mat.k, bottom.cumWeight, mRunner, t, bottom.segment.H);
      f1 = {
        segmentId: bottom.segment.id,
        H: bottom.segment.H,
        weightKg: bottom.cumWeight,
        requiredAreaMm2: req,
        section: standardSection(req, V_RUNNER_MIN_MM2),
        status: RECOMMEND_STATUS.FORMAL,
      };
    }
    let f8Base = null, v1Ms = null, f8Section = null;
    if (f1 && f1.section) {
      v1Ms = gateVelocityMs(mRunner, f1.H);
      f8Base = 0.5 * f1.section.areaMm2 * Math.max(v1Ms / V_CAVITY_MAX_MS, 1);
      f8Section = standardSection(f8Base, H_RUNNER_MIN_MM2);
    }
    decInfo.set(r.id, { f1, f8Base, v1Ms, f8Section });
  }

  // 先构建 Segment 输出（D/M 使用纵向累计；P 使用下游门面积累计）。
  for (const r of runners) {
    const ri = runnerInfo.get(r.id);
    if (!ri) continue;
    for (const info of ri.entries) {
      const sg = info.segment;
      let req = null, sec = null, status, basis;
      if (system === 'pressurized') {
        if (!t || !pos(mRunner)) {
          status = RECOMMEND_STATUS.MISSING_INPUT; basis = '缺少 t 或 mRunner';
        } else if (!info.validH) {
          status = RECOMMEND_STATUS.BLOCKED; basis = '该段 H 无效';
        } else if (info.gateBroken || !pos(info.cumGateArea)) {
          status = info.anyGateBlocked ? RECOMMEND_STATUS.BLOCKED : RECOMMEND_STATUS.MISSING_INPUT;
          basis = '下游 Ingate 面积不完整，未生成 Segment 推荐';
        } else {
          req = info.cumGateArea;
          sec = standardSection(req, 0);
          status = RECOMMEND_STATUS.REFERENCE;
          basis = '下游 Ingate 面积累计；不额外乘 1.15';
        }
      } else {
        const x = sectionOfSegment(info, system);
        req = x.req; sec = x.sec; status = x.status; basis = x.basis;
        if (system === 'mixed' && status === RECOMMEND_STATUS.FORMAL) status = RECOMMEND_STATUS.REFERENCE;
      }
      segmentsOut.push({
        id: sg.id, runnerId: sg.runnerId, layerId: sg.layerId, layerIndex: sg.layerIndex,
        H: sg.H, downstreamWeightKg: info.cumWeight,
        requiredAreaMm2: r3(req),
        recommendedAreaMm2: sec ? r3(sec.areaMm2) : null,
        section: sec,
        status,
        basis,
        statusHint: status === RECOMMEND_STATUS.REFERENCE ? '工程参考，不是手册直接规定' : null,
      });
    }
  }

  // Branch：D/M 按 Branch 自己的下游重量和自身 H 独立计算；P 仍用下游门面积汇总。
  for (const r of runners) {
    const ri = runnerInfo.get(r.id);
    if (!ri) continue;
    for (const b of branches.filter((x) => (segmentsByRunner.get(r.id) || []).some((sg) => sg.id === x.segmentId))) {
      const bs = gatesByBranch.get(b.id) || [];
      const bWeight = Number(b.weightKg);
      const bInfo = segmentInfo.get(b.segmentId);
      let req = null, sec = null, capacity = null, status, basis;
      if (system === 'pressurized') {
        const areas = bs.map((g) => ({ area: safeArea(g), st: resultGateStatusToRecommend(g) }));
        if (!areas.length) {
          status = RECOMMEND_STATUS.MISSING_INPUT; basis = 'Branch 暂无 Ingate';
        } else if (areas.some((x) => x.st === RECOMMEND_STATUS.BLOCKED)) {
          status = RECOMMEND_STATUS.BLOCKED; basis = '下游 Ingate 被阻断';
        } else if (areas.some((x) => x.area == null || x.st === RECOMMEND_STATUS.MISSING_INPUT)) {
          status = RECOMMEND_STATUS.MISSING_INPUT; basis = '下游 Ingate 面积缺失';
        } else {
          req = areas.reduce((a, x) => a + x.area, 0);
          sec = standardSection(req, 0);
          status = RECOMMEND_STATUS.REFERENCE;
          basis = '自身下游 Ingate 面积汇总；不乘 1.15';
        }
      } else if (!bInfo?.validH || bInfo.hBroken) {
        status = RECOMMEND_STATUS.BLOCKED;
        basis = '该 Branch 所在 Segment 的 H 无效，F8 不生成';
      } else if (!pos(t) || !pos(mRunner)) {
        status = RECOMMEND_STATUS.MISSING_INPUT;
        basis = '缺少 t 或 mRunner，Branch F8 不生成';
      } else if (!pos(bWeight)) {
        status = RECOMMEND_STATUS.MISSING_INPUT;
        basis = 'Branch 下游铸件重量缺失，F8 不生成';
      } else {
        // 只汇总本 Branch 的铸件；不加入浇道自重、不加入兄弟 Branch。
        req = secArea(mat.k, bWeight, mRunner, t, b.H);
        sec = standardSection(req, H_RUNNER_MIN_MM2);
        const capacityKg = sec
          ? sectionCapacityKg(sec.areaMm2, mRunner, t, b.H, mat.k) : null;
        const capacityOk = capacityKg != null && capacityKg + EPS >= bWeight;
        capacity = {
          areaMm2: sec ? r3(sec.areaMm2) : null,
          weightKg: r3(bWeight),
          H: r3(b.H),
          capacityKg: r3(capacityKg),
          ok: capacityOk,
        };
        status = RECOMMEND_STATUS.REFERENCE;
        basis = 'Branch 下游全部铸件重量 + 该层 H；自由结构工程参考，不是 DISA 正式规则';
        if (!capacityOk) {
          warnings.push(warning('BRANCH_F8_CAPACITY', b.id,
            `Branch ${b.id}: 推荐截面理论容量 ${r3(capacityKg)} kg 小于下游需求 ${r3(bWeight)} kg；该工程参考尺寸不足，未自动修改。`,
            `Branch ${b.id}: recommended section theoretical capacity ${r3(capacityKg)} kg is below downstream demand ${r3(bWeight)} kg; this engineering reference is insufficient and was not auto-changed.`));
        }
      }
      branchesOut.push({
        id: b.id, runnerId: r.id, segmentId: b.segmentId, layerId: segmentById.get(b.segmentId)?.layerId ?? null,
        downstreamWeightKg: Number.isFinite(bWeight) ? bWeight : null,
        requiredAreaMm2: r3(req),
        recommendedAreaMm2: sec ? r3(sec.areaMm2) : null,
        section: sec,
        capacity,
        status,
        basis,
        statusHint: status === RECOMMEND_STATUS.REFERENCE ? '工程参考，不是手册直接规定' : null,
      });
    }
  }

  // Runner / F4 / 总量。
  for (const r of runners) {
    const ri = runnerInfo.get(r.id);
    const di = decInfo.get(r.id);
    if (!ri) continue;
    let req = null, sec = null, status, basis;
    if (system === 'pressurized') {
      if (!t || !pos(mRunner)) {
        status = RECOMMEND_STATUS.MISSING_INPUT; basis = '缺少 t 或 mRunner';
      } else if (!ri.allGatesOk) {
        status = ri.anyBlocked ? RECOMMEND_STATUS.BLOCKED : RECOMMEND_STATUS.MISSING_INPUT;
        basis = 'Ingate 面积不完整，未生成 F4 总量';
      } else {
        const totalGate = ri.allGates.reduce((a, g) => a + safeArea(g), 0);
        req = (1 + RUNNER_MARGIN_P) * totalGate;
        sec = standardSection(req, V_RUNNER_MIN_MM2);
        status = RECOMMEND_STATUS.FORMAL;
        basis = 'F4 = 1.15 × 全部下游 Ingate 面积；只应用一次';
      }
    } else {
      const allSegs = segmentsOut.filter((x) => x.runnerId === r.id);
      const xs = allSegs.filter((x) => x.recommendedAreaMm2 != null);
      const segBlocked = allSegs.some((x) => x.status === RECOMMEND_STATUS.BLOCKED);
      if (!xs.length || allSegs.some((x) => x.status === RECOMMEND_STATUS.BLOCKED || x.status === RECOMMEND_STATUS.MISSING_INPUT)) {
        status = segBlocked ? RECOMMEND_STATUS.BLOCKED : RECOMMEND_STATUS.MISSING_INPUT;
        basis = 'Runner 的 Segment 不完整，不输出整条推荐';
      } else {
        req = Math.max(...xs.map((x) => x.requiredAreaMm2));
        sec = standardSection(req, V_RUNNER_MIN_MM2);
        status = RECOMMEND_STATUS.REFERENCE;
        basis = '整条 Runner 等截面取各 Segment 需求最大值；仅供统一截面参考';
      }
    }
    runnersOut.push({
      id: r.id, label: r.label || r.id,
      downstreamWeightKg: ri.totalWeight,
      requiredAreaMm2: r3(req),
      recommendedAreaMm2: sec ? r3(sec.areaMm2) : null,
      section: sec,
      status,
      basis,
      f1: di?.f1 ? {
        segmentId: di.f1.segmentId, H: di.f1.H, requiredAreaMm2: r3(di.f1.requiredAreaMm2),
        recommendedAreaMm2: r3(di.f1.section?.areaMm2), section: di.f1.section,
      } : null,
      f8BaseMm2: di?.f8Base != null ? r3(di.f8Base) : null,
      f8RecommendedAreaMm2: di?.f8Section?.areaMm2 != null ? r3(di.f8Section.areaMm2) : null,
    });
  }

  // Ingate：P/M 用现有正式面积；D 用每条 Runner 的统一 F9。
  const ingateByRunner = new Map(runners.map((r) => [r.id, []]));
  for (const g of gates) ingateByRunner.get(g.runnerId)?.push(g);

  for (const r of runners) {
    const gs = ingateByRunner.get(r.id) || [];
    const di = decInfo.get(r.id);
    const branchByRunner = new Map(branchesOut.filter((b) => b.runnerId === r.id).map((b) => [b.id, b]));
    let uniform = null;
    if (system === 'decompressed') {
      const bad = gs.some((g) => {
        const st = resultGateStatusToRecommend(g);
        return !pos(g.weightKg) || !pos(g.H)
          || st === RECOMMEND_STATUS.BLOCKED || st === RECOMMEND_STATUS.MISSING_INPUT;
      });
      if (di?.f1 && !bad && pos(t) && pos(sBase) && pos(mat.rhoKgMm3)) {
        const lower = di.f8Base; // 同一 F1 关系
        const targetMax = targetMs != null
          ? Math.max(...gs.map((g) => Number(g.weightKg) / (mat.rhoKgMm3 * t * targetMs * 1000)))
          : null;
        const req = Math.max(lower, targetMax ?? lower);
        const sec = ingateSection(req, sBase);
        if (sec) {
          uniform = {
            requiredAreaMm2: req,
            section: sec,
            targetDriven: targetMax != null && targetMax > lower + EPS,
            status: targetMax != null && targetMax > lower + EPS ? RECOMMEND_STATUS.REFERENCE : RECOMMEND_STATUS.FORMAL,
          };
          if (di.f8Section && req > di.f8Section.areaMm2 + EPS) {
            // 面积关系仅进入开发者诊断，不判定实际限流，不进入普通警告。
            const rb = branchesOut.filter((b) => b.runnerId === r.id && b.recommendedAreaMm2 != null);
            const targets = rb.length ? rb.map((b) => ({ id: b.id, area: b.recommendedAreaMm2 }))
              : [{ id: r.id, area: di.f8Section.areaMm2 }];
            for (const tb of targets) {
              if (req <= tb.area + EPS) continue;
              areaRelations.push({
                code: 'F9_GT_F8', runnerId: r.id, branchId: rb.length ? tb.id : null,
                f9AreaMm2: r3(req), f8AreaMm2: r3(tb.area),
                note: '面积关系仅用于复核，不判定实际限流；不自动修改。',
                noteEn: 'Area relation is for review only; it does not prove actual choking and is not auto-changed.',
              });
            }
          }
          if (targetMax != null && targetMax > lower + EPS) {
            limitations.push(`Runner ${r.id}: F9 由最大 Ingate 目标速度需求控制，统一尺寸会放大较轻件内浇口；目标速度为工程目标。`);
          }
        }
      }
    }

    for (const g of gs) {
      let req = null, sec = null, status, basis;
      let speedMs = null, riskMs = null;
      if (system === 'decompressed') {
        if (!uniform) {
          const gSt = resultGateStatusToRecommend(g);
          status = gSt === RECOMMEND_STATUS.BLOCKED ? RECOMMEND_STATUS.BLOCKED
            : RECOMMEND_STATUS.MISSING_INPUT;
          basis = '减压 F9 统一尺寸所需输入不完整';
        } else {
          req = uniform.requiredAreaMm2;
          sec = uniform.section;
          status = uniform.status;
          basis = uniform.targetDriven
            ? '每条 Runner 统一 F9；由最大 Ingate 目标速度需求控制'
            : '每条 Runner 统一 F9；由 F1/F8 下界控制';
          speedMs = flowVelocityMs(Number(g.weightKg), mat.rhoKgMm3, t, sec.areaMm2);
        }
      } else if (system === 'mixed') {
        req = safeArea(g);
        if (req != null && pos(g.sMm ?? sBase)) sec = ingateSection(req, g.sMm ?? sBase);
        const gSt = resultGateStatusToRecommend(g);
        status = req == null
          ? (gSt === RECOMMEND_STATUS.BLOCKED ? RECOMMEND_STATUS.BLOCKED : RECOMMEND_STATUS.MISSING_INPUT)
          : (gSt === RECOMMEND_STATUS.BLOCKED || gSt === RECOMMEND_STATUS.MISSING_INPUT
            ? gSt : RECOMMEND_STATUS.REFERENCE);
        basis = '混合式逐层 Ingate 按加压公式独立计算；不应用减压 F9 统一规则';
        riskMs = finite(g.vRiskMs) ? Number(g.vRiskMs) : (finite(g.vMs) ? Number(g.vMs) : null);
        speedMs = finite(g.vMs) ? Number(g.vMs) : riskMs;
      } else {
        req = safeArea(g);
        if (req != null && pos(g.sMm ?? sBase)) sec = ingateSection(req, g.sMm ?? sBase);
        const gSt = resultGateStatusToRecommend(g);
        status = req == null
          ? (gSt === RECOMMEND_STATUS.BLOCKED ? RECOMMEND_STATUS.BLOCKED : RECOMMEND_STATUS.MISSING_INPUT)
          : (gSt === RECOMMEND_STATUS.BLOCKED || gSt === RECOMMEND_STATUS.MISSING_INPUT
            ? gSt : gSt);
        basis = '加压式 Ingate 沿用当前正式面积公式';
        riskMs = finite(g.vRiskMs) ? Number(g.vRiskMs) : (finite(g.vMs) ? Number(g.vMs) : null);
        speedMs = finite(g.vMs) ? Number(g.vMs) : riskMs;
      }
      const checkedSpeed = system === 'decompressed' ? speedMs : (riskMs ?? speedMs);
      const targetStat = targetStatusOf(checkedSpeed, targetMs);
      const limitStat = limitStatusOf(checkedSpeed, vLimitMs);
      if (limitStat === 'ABOVE_LIMIT') {
        warnings.push(warning('GATE_ABOVE_LIMIT', g.id,
          `Ingate ${g.id}: 速度风险 ${checkedSpeed.toFixed(3)} m/s 超过材料最大值 ${vLimitMs} m/s。`,
          `Ingate ${g.id}: risk speed ${checkedSpeed.toFixed(3)} m/s exceeds material limit ${vLimitMs} m/s.`));
      }
      if (targetStat === 'ABOVE_TARGET') {
        warnings.push(warning('GATE_ABOVE_TARGET', g.id,
          `Ingate ${g.id}: 速度 ${checkedSpeed.toFixed(3)} m/s 超过初始工程目标 ${targetMs} m/s。`,
          `Ingate ${g.id}: speed ${checkedSpeed.toFixed(3)} m/s exceeds the initial engineering target ${targetMs} m/s.`));
      }

      // 混合式 F8/F9 面积关系只保留开发者诊断，不进入普通警告。
      if (system === 'mixed' && sec && req != null) {
        const b = branchByRunner.get(g.branchId);
        if (b?.recommendedAreaMm2 != null && req > b.recommendedAreaMm2 + EPS) {
          areaRelations.push({
            code: 'MIXED_F9_GT_F8', nodeId: g.id, branchId: g.branchId,
            f9AreaMm2: r3(req), f8AreaMm2: r3(b.recommendedAreaMm2),
            note: '面积关系仅描述单口/F8 比例，不等于实际节流或限流；不自动修改。',
            noteEn: 'Area relation only; it does not prove choking or flow limitation and is not auto-changed.',
          });
        }
      }

      gateOut.push({
        id: g.id, runnerId: g.runnerId, segmentId: g.segmentId, branchId: g.branchId,
        castingId: g.castingId, layerId: g.layerId, layerIndex: g.layerIndex,
        H: g.H, weightKg: Number(g.weightKg),
        requiredAreaMm2: r3(req),
        recommendedAreaMm2: sec ? r3(sec.areaMm2) : null,
        section: sec,
        status,
        basis,
        speedMs: r3(speedMs),
        riskSpeedMs: r3(riskMs ?? (system === 'decompressed' ? speedMs : null)),
        speedLimitMs: r3(vLimitMs),
        targetSpeedMs: targetMs,
        targetStatus: targetStat,
        limitStatus: limitStat,
        uniformF9: system === 'decompressed' && uniform ? {
          runnerId: r.id, requiredAreaMm2: r3(uniform.requiredAreaMm2), section: uniform.section,
        } : null,
      });
    }
  }

  // 固定面积对照：只读，不修改输入。
  const recommendedTargets = {
    runner: new Map(runnersOut.map((x) => [x.id, x])),
    segment: new Map(segmentsOut.map((x) => [x.id, x])),
    branch: new Map(branchesOut.map((x) => [x.id, x])),
    ingate: new Map(gateOut.map((x) => [x.id, x])),
  };
  const fixedComparisons = fixedInput.map((fa) => {
    const target = recommendedTargets[fa.targetKind]?.get(fa.targetId) || null;
    const geom = pos(fa.geometryMm2) ? Number(fa.geometryMm2) : null;
    const rec = target?.recommendedAreaMm2 ?? null;
    let comparison = 'MISSING';
    let ratio = null, diff = null;
    if (geom != null && rec != null) {
      diff = round3(rec - geom);
      ratio = round3(rec / geom);
      comparison = diff > EPS ? 'ABOVE_RECOMMENDED'
        : diff < -EPS ? 'BELOW_RECOMMENDED' : 'MATCH';
    }
    return {
      id: fa.id, targetKind: fa.targetKind, targetId: fa.targetId,
      geometryMm2: geom,
      recommendedAreaMm2: r3(rec),
      differenceMm2: diff,
      ratio,
      comparison,
      targetStatus: target?.status || null,
      autoModified: false,
    };
  });

  // 固定面积中有多个 branch 时，额外提示 F8/F9 总量关系；不改数据。
  if (system === 'mixed') {
    for (const r of runners) {
      const rb = branchesOut.filter((b) => b.runnerId === r.id);
      const rg = gateOut.filter((g) => g.runnerId === r.id);
      for (const b of rb) {
        if (b.recommendedAreaMm2 == null) continue;
        const sum = rg.filter((g) => g.branchId === b.id && g.recommendedAreaMm2 != null)
          .reduce((a, g) => a + g.recommendedAreaMm2, 0);
        if (sum > b.recommendedAreaMm2 + EPS) {
          // 并联 Ingate 面积合计大于 F8 不是手册硬判据（DISA 减压例也允许）。
          // 仅保留开发者诊断，不进入普通工程警告，也不自动放大 F8。
          mixedBranchAreaInfo.push({
            branchId: b.id, gateAreaSumMm2: r3(sum), f8AreaMm2: b.recommendedAreaMm2,
            note: '信息项：并联 Ingate 面积合计/F8 只描述面积比，不是限流或工程缺陷判据。',
            noteEn: 'Information only: total parallel ingate area / F8 is an area-ratio indicator, not a choke or defect criterion.',
          });
        }
      }
    }
  }

  const allStatuses = [
    ...runnersOut.map((x) => x.status),
    ...segmentsOut.map((x) => x.status),
    ...branchesOut.map((x) => x.status),
    ...gateOut.map((x) => x.status),
  ];
  const overallStatus = allStatuses.some((x) => x === RECOMMEND_STATUS.BLOCKED)
    ? RECOMMEND_STATUS.BLOCKED
    : allStatuses.some((x) => x === RECOMMEND_STATUS.MISSING_INPUT)
      ? RECOMMEND_STATUS.MISSING_INPUT
      : allStatuses.some((x) => x === RECOMMEND_STATUS.REFERENCE)
        ? RECOMMEND_STATUS.REFERENCE
        : RECOMMEND_STATUS.FORMAL;

  return {
    ok: true,
    version: VG_RECOMMEND_VERSION,
    material: materialKey,
    system,
    t: r3(t),
    mRunner: r3(mRunner),
    sBase: r3(sBase),
    targetSpeedMs: targetMs,
    targetSpeedSource: targetMs != null ? 'USER_ENGINEERING_INITIAL (not DISA)' : null,
    vLimitMs: r3(vLimitMs),
    status: overallStatus,
    runners: runnersOut,
    segments: segmentsOut,
    branches: branchesOut,
    ingates: gateOut,
    fixedComparisons,
    warnings,
    limitations: [
      ...limitations,
      ...(system === 'pressurized' ? ['Branch/Segment 推荐为工程参考；1.15 只用于 F4。'] : []),
      ...(system === 'decompressed' ? ['F4 顶部78mm、F5/F6/F7 未计算；自由多 Branch 的 F8 不另造重量分摊。'] : []),
      ...(system === 'mixed' ? ['混合式整体平衡未验证；仅做关系提示，不自动优化。'] : []),
    ],
    diagnostics: {
      cumulativeOrder: 'layer.index descending (bottom-up)',
      targetSpeedOnlyOnIngate: true,
      f9Rule: system === 'decompressed' ? 'per-runner uniform, max of F1 lower and max gate target' : 'not applied',
      pressureMarginRule: system === 'pressurized' ? '1.15 once at Runner F4 only' : 'not applied',
      mixedBranchAreaInfo,
      areaRelations,
      fixedAreasModified: false,
      networkModified: false,
      resultModified: false,
    },
  };
}
