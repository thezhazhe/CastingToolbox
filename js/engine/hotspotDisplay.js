// ============================================================
// Hotspot 显示几何（PHASE 22 · 纯显示层，不碰计算坐标）
// 职责：热结 marker 的「显示半径」与「显示中心」——两者都只允许做
// 有几何依据的视觉修正，绝不覆盖引擎输出的计算坐标（hotspot.x/y/z）。
//
// 显示半径（问题B 修订，仅显示层）：以模型包围盒对角线为尺度基准
//   r = clamp(k × r_eq, minRatio × diag, maxRatio × diag)
//   - characteristicSize = 热结区域等效球半径 r_eq = (3V/4π)^(1/3)
//     （区域体积 V 是 V2/V3 都有的真实空间尺度数据；mc/modulus 是
//     V/A 类长度量，对显示太小——r_eq 反映热结实际占多大空间）
//   - minR / maxR 与包围盒对角线 diag 成正比（不再使用绝对 mm 地板或最小边 minSize：
//     绝对地板会让小模型球体超过零件厚度，minSize 会让大薄件显示过小）
//   - 返回的世界半径仍由 ModelView3D 在相机/视口变化时做屏幕像素夹紧（见下）
//
// 屏幕像素夹紧（问题B 组合方案 A，仅显示层）：
//   世界半径固定时，模型放大/缩小会让屏幕尺寸线性膨胀/缩小。ModelView3D 在既有
//   controls.change / resize / setHotspots 时机，把核心球屏幕半径夹在
//   [coreMinPx, coreMaxPx]（默认 6~20px），光晕与标签按同一投影比例同步；
//   只改显示对象 transform/scale，不修改任何热节计算字段（position/Mc/regionVolume…）。
//
// 显示中心（命令文件 30.txt 五：三级规则）：
//   一级：引擎位置本身 = 热结区域内部采样点几何质心（V2 0.95 连通域 /
//         V3 region centroid——引擎已实现，此处不重算）
//   三级：沿局部壁厚方向（BVH 最近表面 → 局部法线）将 marker 调整到
//         有效厚度区间的中部——修正体素网格相位造成的"偏左/偏右"漂移
//   （均匀壁厚件中，region 质心 = 网格约束均值，偏差 ≤ vs/2 且随网格
//   相位左右摆；中面修正用真实几何把 marker 拉回局部壁厚中心）
//   四级：无法可靠计算（无远侧表面/修正超限）→ 保持引擎位置，
//         displayCenterReliable = false（供后续诊断，不强行修正）
// 纯引擎模块，Node 可测。
// ============================================================
import * as THREE from 'three';

export const DISPLAY_DEFAULTS = {
  radiusK: 0.7,               // 视觉比例系数：显示半径 = k × 区域等效半径
  minRadiusDiagRatio: 0.004,  // 最小显示半径 = 模型包围盒对角线 × 0.004
  maxRadiusDiagRatio: 0.022,  // 最大显示半径 = 模型包围盒对角线 × 0.022
                              //   （报告候选 0.004/0.02；实测校准：k=0.7、上限 0.022
                              //   使四类模型适配视图核心半径约 15~17px；r_eq 仍在
                              //   上限以内的热结继续按 r_eq 区分尺度，见任务 348 报告）
  coreMinPx: 6,               // 核心球屏幕半径下限（px；缩放拉远/小视口仍可见）
  coreMaxPx: 20,              // 核心球屏幕半径上限（px；放大/大视口不遮产品）
  haloScale: 1.4,             // 光晕世界半径 = 核心球世界半径 × 此值（相对原 1.6 收紧）
  haloOpacity: 0.22,          // 光晕透明度（原 0.28；低透明避免喧宾夺主）
  labelWidthRatio: 2.6,       // 标签宽 px 基础 = 核心球屏幕半径 px × 此值
  labelMinWidthPx: 34,        // 标签最小屏幕宽度（px，远距/大薄件可读）
  labelMaxWidthPx: 46,        // 标签最大屏幕宽度（px，避免遮挡产品）
  labelAspect: 0.5,           // 标签高/宽（canvas 96×48）
  labelGapPx: 2,              // 标签底边与核心球顶部的屏幕间隙（px）
  midplaneCapRatio: 0.5,      // 中面修正上限 = 此值 × 区域等效半径
                              //   （网格相位偏差 ≤ vs/2 ≤ 壁厚/4 ≈ r_eq/2；
                              //   超限 = 局部几何非壁型（T 交叉/长段），保持原位置）
  sameSurfaceEpsRatio: 0.02,  // 射线命中跳过同一表面（距离 < d×此比例）
};

/** 热结区域等效球半径（mm³ → mm）；无体积数据返回 null */
export function regionEqRadius(volumeMm3) {
  if (!volumeMm3 || volumeMm3 <= 0 || !Number.isFinite(volumeMm3)) return null;
  return Math.cbrt(3 * volumeMm3 / (4 * Math.PI));
}

/** 取热结区域体积（mm³）：regionVolumeMm3 → regionVolumeCm3×1000 → 0 */
function regionVolumeOf(hs) {
  if (hs.regionVolumeMm3 != null) return hs.regionVolumeMm3;
  if (hs.regionVolumeCm3 != null) return hs.regionVolumeCm3 * 1000;
  if (hs.regionVolume != null) return hs.regionVolume;   // V3 原生形态（mm³）
  return 0;
}

/** 取热结 ENGINE 坐标：[x,y,z] 或 V3 原生 position:[x,y,z] */
function hsPositionOf(hs) {
  if (hs.x != null) return [hs.x, hs.y, hs.z];
  return hs.position ? [hs.position[0], hs.position[1], hs.position[2]] : null;
}

/** 取模型包围盒对角线（mm）：接收 bounds 对象 / size 数组 / 数值；无效返回 0 */
export function modelDiagonalOf(modelScale) {
  if (typeof modelScale === 'number' && Number.isFinite(modelScale) && modelScale > 0) return modelScale;
  if (modelScale && typeof modelScale === 'object') {
    if (Number.isFinite(modelScale.diagonal) && modelScale.diagonal > 0) return modelScale.diagonal;
    if (Array.isArray(modelScale.size) && modelScale.size.length === 3) {
      const d = Math.hypot(modelScale.size[0], modelScale.size[1], modelScale.size[2]);
      if (Number.isFinite(d) && d > 0) return d;
    }
  }
  if (Array.isArray(modelScale) && modelScale.length === 3) {
    const d = Math.hypot(modelScale[0], modelScale[1], modelScale[2]);
    if (Number.isFinite(d) && d > 0) return d;
  }
  return 0;
}

/**
 * 显示半径（显示层专用；hs.x/y/z/mc 等计算数据一律不修改）
 * @param {object} hs          {mc, regionVolumeCm3 或 regionVolumeMm3}
 * @param {object|number|number[]} modelScale 模型包围盒（含 diagonal）或对角线长度 mm
 * @param {object} [opts]
 * @returns {{radius, characteristic, minR, maxR, diagonal}}
 */
export function displayRadiusFor(hs, modelScale, opts = {}) {
  const o = { ...DISPLAY_DEFAULTS, ...opts };
  const diagSafe = modelDiagonalOf(modelScale) || 1;   // 无模型尺度的兜底：1mm（正常调用总有 bounds）
  let char = regionEqRadius(regionVolumeOf(hs));
  if (char === null) char = hs.mc > 0 ? hs.mc : 5;   // 无体积 → mc 兜底（Fake/旧数据）
  const minR = diagSafe * o.minRadiusDiagRatio;
  const maxR = diagSafe * o.maxRadiusDiagRatio;
  return {
    radius: Math.min(Math.max(o.radiusK * char, minR), maxR),
    characteristic: char, minR, maxR, diagonal: diagSafe,
  };
}

/**
 * 核心球屏幕半径夹紧（显示层专用）。
 * baseRadiusPx 为 B 方案世界半径在当前相机/视口下的投影像素半径；
 * 返回夹紧后的像素半径及对应世界尺度比例（ModelView3D 用它缩放 marker 子对象）。
 * @param {number} baseRadiusPx
 * @returns {{radiusPx:number, scale:number, clamped:boolean, basePx:number}}
 */
export function clampCorePixelRadius(baseRadiusPx, opts = {}) {
  const o = { ...DISPLAY_DEFAULTS, ...opts };
  const basePx = Number.isFinite(baseRadiusPx) && baseRadiusPx > 0 ? baseRadiusPx : 0;
  if (!(basePx > 0)) return { radiusPx: 0, scale: 1, clamped: false, basePx: 0 };
  const radiusPx = Math.min(Math.max(basePx, o.coreMinPx), o.coreMaxPx);
  return { radiusPx, scale: radiusPx / basePx, clamped: radiusPx !== basePx, basePx };
}

/**
 * 标签屏幕像素尺寸（显示层专用；不再按模型物理尺寸直接缩放）。
 * 宽度 = clamp(coreRadiusPx × labelWidthRatio, minWidth, maxWidth)，高/宽 = 0.5。
 * @param {number} coreRadiusPx 夹紧后的核心球屏幕半径 px
 * @returns {{widthPx:number, heightPx:number, gapPx:number}}
 */
export function labelPixelsFor(coreRadiusPx, opts = {}) {
  const o = { ...DISPLAY_DEFAULTS, ...opts };
  const rpx = Number.isFinite(coreRadiusPx) && coreRadiusPx > 0 ? coreRadiusPx : 0;
  const widthPx = Math.min(Math.max(rpx * o.labelWidthRatio, o.labelMinWidthPx), o.labelMaxWidthPx);
  return { widthPx, heightPx: widthPx * o.labelAspect, gapPx: o.labelGapPx };
}

/**
 * 中面修正：沿局部壁厚方向把点调整到「有效厚度区间中部」。
 * 原理：C = 当前点；S = BVH 最近表面点（距离 d）；n̂ = (C−S)/d（指向材料内部）。
 * 从 C 沿 n̂ 射线，第一个越过 S 的命中 = 远侧表面（距离 d2）。
 * 中面 = (S + S2)/2 = C + n̂×(d2−d)/2。C 恰在中面时 d2=d → 零修正；
 * 体素相位偏 δ 时修正 δ 拉回中面。修正量超上限 → 几何非壁型，不强行。
 * @param {THREE.BufferGeometry} geometry buildMesh 结果（含 BVH）
 * @param {number[]} p ENGINE 坐标
 * @param {number} cap 修正上限（mm）
 * @returns {{position:number[], reliable:boolean, d:number|null, d2:number|null, delta:number|null, reason:string}}
 */
export function wallMidplaneCorrection(geometry, p, cap, opts = {}) {
  const o = { ...DISPLAY_DEFAULTS, ...opts };
  const bvh = geometry?.boundsTree;
  if (!bvh) return { position: p, reliable: false, d: null, d2: null, delta: null, reason: 'no-geometry' };

  const vec = new THREE.Vector3(p[0], p[1], p[2]);
  const target = new THREE.Vector3();
  const r = bvh.closestPointToPoint(vec, target, 0, Infinity);
  if (r === null) return { position: p, reliable: false, d: null, d2: null, delta: null, reason: 'no-closest-point' };
  const d = r.distance !== undefined ? r.distance : Math.sqrt(r.distanceSq);
  if (!(d > 1e-6)) return { position: p, reliable: false, d, d2: null, delta: null, reason: 'on-surface' };
  // 注意（mesh-bvh 0.9.13 API）：最近点写在返回对象的 .point 字段（Vector3），
  // 不是传入的 target——mesh3d.distanceLoop 只读 distance 所以未暴露该差异。
  const S = r.point;
  if (!S) return { position: p, reliable: false, d, d2: null, delta: null, reason: 'no-closest-point' };

  // 局部法线：表面 → 点（指向材料内部）
  const n = new THREE.Vector3(p[0] - S.x, p[1] - S.y, p[2] - S.z).normalize();
  // 射线求远侧表面（DoubleSide 必须：从内部发射会先穿过最近表面三角）
  const raycaster = new THREE.Raycaster();
  const tmpMesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  raycaster.set(vec, n);
  const hits = raycaster.intersectObject(tmpMesh, false);
  tmpMesh.material.dispose();
  let d2 = null;
  const eps = d * o.sameSurfaceEpsRatio;
  for (const h of hits) { if (h.distance > d + eps) { d2 = h.distance; break; } }
  if (d2 === null) return { position: p, reliable: false, d, d2: null, delta: null, reason: 'no-far-surface' };

  const delta = (d2 - d) / 2;
  if (Math.abs(delta) > cap) {
    return { position: p, reliable: false, d, d2, delta, reason: 'over-cap' };
  }
  return {
    position: [p[0] + n.x * delta, p[1] + n.y * delta, p[2] + n.z * delta],
    reliable: true, d, d2, delta,
    reason: 'midplane',
  };
}

/**
 * 热结显示中心（显示层专用）：引擎位置 + 有界中面修正。
 * @param {THREE.BufferGeometry} geometry
 * @param {object} hs {x,y,z,mc,regionVolumeCm3|regionVolumeMm3}
 * @returns {{displayPosition:[x,y,z], displayCenterReliable:boolean, correction:object}}
 */
export function displayCenterFor(geometry, hs, opts = {}) {
  const o = { ...DISPLAY_DEFAULTS, ...opts };
  const p = hsPositionOf(hs);
  if (!p) return { displayPosition: [0, 0, 0], displayCenterReliable: false, correction: { reason: 'no-position' } };
  const char = regionEqRadius(regionVolumeOf(hs)) ?? (hs.mc > 0 ? hs.mc : 5);
  const cap = char * o.midplaneCapRatio;
  const c = wallMidplaneCorrection(geometry, p, cap, o);
  return {
    displayPosition: c.position,
    displayCenterReliable: c.reliable,
    correction: { d: c.d, d2: c.d2, delta: c.delta, reason: c.reason },
  };
}
