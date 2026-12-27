// ============================================================
// Campbell 浇注系统 · 几何设计纯模块（V2.3.0 新几何，任务344）
// ------------------------------------------------------------
// 口径：
//   · 直浇道：默认长条形（内部枚举 'slot' 保留，可改圆形）；顶部面积 = 底部实际面积 × 1.20
//     （项目设计规则，非 Campbell 原著普遍定律）。
//   · 长条形自动设计：内部固定 4:1 工程默认宽厚比、最小厚度 5 mm（项目工程规则/参考，
//     非 Campbell 原著统一规定）；底部厚度/宽度按 1 mm 向上取整（ceil1），宽度按目标面积
//     反算（W = max(T, ceil(S/T))，W×T ≥ S）。用户可在结果区手动指定厚度（≥5mm），
//     宽度仍按目标面积重算；手动厚度允许小数，宽度取整且不小于厚度。
//   · 顶部由底部最终实际尺寸按 √1.20 派生（0.01mm 精度），实际面积比 ≥1.20。
//   · 宽度 >100mm 返回非阻断工程提示（软件参考值，非标准限值）。
//   · 圆形直浇道保持原有 5mm 取整逻辑，不受长条形宽厚比/手动厚度/残留参数影响。
//   · 横浇道扁梯形复用 gatingReference.js::calcTrapezoidRunner；圆形复用 sprueCircular。
//   · 内浇口 T 形：厚度自动 = max(3, 局部壁厚×0.5)（项目规则，最小 3mm）；
//     长度 = max(5, ceil5(单口目标面积/厚度))，实际面积 ≥ 目标。
// ============================================================
import { calcTrapezoidRunner } from '../js/views/gatingReference.js';

export const TOP_BOTTOM_RATIO = 1.20;
export const SLOT_ASPECT_INTERNAL = 4.0;      // 长条形自动设计内部工程默认（不开放用户输入）
export const SLOT_ASPECT_DEFAULT = SLOT_ASPECT_INTERNAL; // 兼容旧导出
export const SLOT_ASPECT_MIN = 1.0;          // 兼容旧导出（不再用于校验）
export const SLOT_ASPECT_MAX = 10.0;         // 兼容旧导出（不再用于校验）
export const SPRUE_MIN_THICKNESS = 5;         // 长条形最小厚度 mm（工程默认）
export const SPRUE_ROUND_MM = 1;              // 长条形底部取整网格 mm
export const SPRUE_WIDTH_WARN_MM = 100;       // 宽度提示阈值 mm（工程参考，不是标准限值）
export const SPRUE_MAX_THICKNESS = 500;       // 手动厚度合理上限 mm（输入校验）
export const INGATE_MIN_THICKNESS = 3;
export const INGATE_MAX_THICKNESS = 200;

/** 5mm 网格向上取整（圆形/内浇口长度等既有规则） */
export const ceil5 = (x) => Math.ceil(x / 5) * 5;
/** 1mm 向上取整（长条形底部尺寸；减极小量防浮点误跳） */
export const ceil1 = (x) => Math.ceil(x - 1e-12);
/** 0.01mm 向上取整（仅用于顶部 1.20 派生尺寸；复用扁梯形已有精度约定） */
export const ceil2 = (x) => Math.ceil(x * 100 - 1e-9) / 100;

/** Sprue（直浇道底部）圆形：由目标面积给直径（≥ 所需面积，5mm 网格），现有逻辑原样复用 */
export function sprueCircular(area) {
  const d = Math.max(5, ceil5(Math.sqrt(4 * area / Math.PI)));
  return { d, area: Math.PI * d * d / 4 };
}

/** 直浇道—横浇道形状联动（纯函数） */
export function resolveShapeLink(sprueShape, runnerShapeSelection) {
  const sp = sprueShape === 'circle' ? 'circle' : 'slot';
  const sel = runnerShapeSelection === 'flat' || runnerShapeSelection === 'circle' ? runnerShapeSelection : '';
  const auto = sp === 'circle' ? 'circle' : 'flat';
  const effective = sel || auto;
  return {
    sprueShape: sp,
    runnerShapeSelection: sel,
    runnerShape: effective,
    runnerFollowActive: sel === '',
    runnerShapeSource: sel === '' ? 'auto-follow' : 'user',
    runnerFollowBroken: sel !== '' && sel !== auto,
    mismatch: (sp === 'slot' && effective !== 'flat') || (sp === 'circle' && effective !== 'circle'),
  };
}

/**
 * 解析局部壁厚输入（纯函数；设计中心 manifest 与 UI 共用）。
 * 语义：
 *   · 空值（undefined/null/''）→ 自动采用主体壁厚（model-auto）；不把空当 0。
 *   · 持久化的数值 0 仅在非用户来源时表示 Auto 哨兵；用户显式 0/负数/非有限/非数字串 → 非法。
 *   · 正数（含数字字符串）→ 用户输入。
 * @param {{raw:*, src?:string|null, wallAuto:number}} o
 * @returns {{ok:boolean, auto?:boolean, value?:number, source?:'model-auto'|'user', reason?:string}}
 */
export function resolveCampbellLocalWall({ raw, src = null, wallAuto } = {}) {
  const wall = Number(wallAuto);
  const wallOk = Number.isFinite(wall) && wall > 0;
  const isUserSrc = src === 'USER_INPUT' || src === 'USER_OVERRIDE';
  const autoRes = () => wallOk
    ? { ok: true, auto: true, value: wall, source: 'model-auto' }
    : { ok: false, reason: 'wall_auto_invalid' };
  if (raw === undefined || raw === null || raw === '') return autoRes();
  if (raw === 0) {
    if (isUserSrc) return { ok: false, reason: 'local_wall_invalid' };
    return autoRes();
  }
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw > 0) return { ok: true, auto: false, value: raw, source: 'user' };
    return { ok: false, reason: 'local_wall_invalid' };
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s === '') return autoRes();
    const n = Number(s);
    if (Number.isFinite(n) && n > 0) return { ok: true, auto: false, value: n, source: 'user' };
    return { ok: false, reason: 'local_wall_invalid' };
  }
  return { ok: false, reason: 'local_wall_invalid' };
}

/**
 * 直浇道几何：
 *  · 长条形（slot）：自动内部4:1 + min5 + ceil1；或用户指定厚度（≥5，≤上限）后按面积重算宽度；
 *    顶部按底部最终实际尺寸 ×√1.20 派生（0.01mm）。
 *  · 圆形：保持原有 sprueCircular 5mm 逻辑；忽略 thickness/aspectRatio。
 * @param {{targetArea:number, shape?:'slot'|'circle', thickness?:number, aspectRatio?:number}} o
 *   aspectRatio 仅为兼容旧调用而保留但完全忽略。
 */
export function buildSprueGeometry({ targetArea, shape = 'slot', thickness, aspectRatio } = {}) {
  const T = Number(targetArea);
  if (!Number.isFinite(T) || !(T > 0)) return null;
  if (shape !== 'slot' && shape !== 'circle') return null;
  if (shape === 'slot') {
    const thicknessAuto = Math.max(SPRUE_MIN_THICKNESS, ceil1(Math.sqrt(T / SLOT_ASPECT_INTERNAL)));
    let Tb = thicknessAuto;
    let thicknessSource = 'auto';
    if (thickness !== undefined && thickness !== null && thickness !== '') {
      const n = Number(thickness);
      if (!Number.isFinite(n) || n < SPRUE_MIN_THICKNESS - 1e-9 || n > SPRUE_MAX_THICKNESS + 1e-9) return null;
      Tb = n;
      thicknessSource = 'user';
    }
    // 宽度 1mm 向上取整、不小于厚度（手动厚度允许小数时，宽度向上取整到 ≥ 厚度的整数）
    const Wb = Math.max(ceil1(Tb), ceil1(T / Tb));
    const Bact = Wb * Tb;
    if (!(Bact >= T - 1e-9)) return null;
    const k = Math.sqrt(TOP_BOTTOM_RATIO);
    const Wt = ceil2(Wb * k);
    const Tt = ceil2(Tb * k);
    const Tact = Wt * Tt;
    if (!(Tact >= TOP_BOTTOM_RATIO * Bact - 1e-9)) return null;
    return {
      shape: 'slot', aspectRatio: SLOT_ASPECT_INTERNAL, aspectTarget: SLOT_ASPECT_INTERNAL,
      thicknessSource, thicknessAuto,
      widthWarning: Wb > SPRUE_WIDTH_WARN_MM ? 'sprue_wide' : null,
      widthLimitMm: SPRUE_WIDTH_WARN_MM,
      bottom: { areaTarget: T, areaActual: Bact, width: Wb, thickness: Tb, diameter: null, aspectActual: Wb / Tb },
      top: { areaTarget: TOP_BOTTOM_RATIO * Bact, areaActual: Tact, width: Wt, thickness: Tt, diameter: null, aspectActual: Wt / Tt },
      areaRatioActual: Tact / Bact,
      area: Bact,
    };
  }
  // 圆形：完全保持既有逻辑；不读取 thickness / aspectRatio
  const b = sprueCircular(T);
  const db = b.d;
  const Bact = b.area;
  const dt = Math.max(db, ceil2(db * Math.sqrt(TOP_BOTTOM_RATIO)));
  const Tact = Math.PI * dt * dt / 4;
  if (!(Tact >= TOP_BOTTOM_RATIO * Bact - 1e-9)) return null;
  return {
    shape: 'circle', aspectRatio: null, aspectTarget: null,
    thicknessSource: null, thicknessAuto: null,
    widthWarning: null, widthLimitMm: SPRUE_WIDTH_WARN_MM,
    bottom: { areaTarget: T, areaActual: Bact, width: null, thickness: null, diameter: db, aspectActual: null },
    top: { areaTarget: TOP_BOTTOM_RATIO * Bact, areaActual: Tact, width: null, thickness: null, diameter: dt, aspectActual: null },
    areaRatioActual: Tact / Bact,
    area: Bact,
  };
}

/**
 * 横浇道几何：flat 复用 calcTrapezoidRunner（扁梯形）；circle 复用 sprueCircular。
 * @param {{targetArea:number, shape?:'flat'|'circle'}} o
 */
export function buildRunnerGeometry({ targetArea, shape = 'flat' } = {}) {
  const T = Number(targetArea);
  if (!Number.isFinite(T) || !(T > 0)) return null;
  if (shape === 'flat') {
    const res = calcTrapezoidRunner({ area: T, kind: 'flat', count: 1 });
    if (!res || !res.ok) return null;
    return {
      shape: 'flat', target: T, area: res.actualEach,
      areaDelta: res.actualEach - T,
      top: res.top, bottom: res.bottom, height: res.height,
      diameter: null, count: res.count,
    };
  }
  if (shape === 'circle') {
    const c = sprueCircular(T);
    if (!(c.area >= T - 1e-9)) return null;
    return {
      shape: 'circle', target: T, area: c.area,
      areaDelta: c.area - T,
      top: null, bottom: null, height: null, diameter: c.d, count: 1,
    };
  }
  return null;
}

/**
 * 内浇口几何：T 形缝隙；长度沿用 max(5, ceil5(目标/厚度))，并保证实际面积 ≥ 目标。
 * @param {{totalTargetArea:number, nTotal:number, thickness:number, localWallMm:number}} o
 */
export function buildIngateGeometry({ totalTargetArea, nTotal, thickness, localWallMm } = {}) {
  const Gt = Number(totalTargetArea);
  const n = Number(nTotal);
  const t = Number(thickness);
  const w = Number(localWallMm);
  if (!Number.isFinite(Gt) || !(Gt > 0) || !Number.isInteger(n) || !(n > 0)) return null;
  if (!Number.isFinite(t) || !(t > 0) || !Number.isFinite(w) || !(w > 0)) return null;
  const singleTarget = Gt / n;
  let L = Math.max(5, ceil5(singleTarget / t));
  let guard = 0;
  while (t * L < singleTarget - 1e-9 && guard < 1000) { L += 5; guard++; }
  if (t * L < singleTarget - 1e-9) return null;
  const singleActual = t * L;
  const totalActual = singleActual * n;
  if (!(totalActual >= Gt - 1e-9)) return null;
  return { singleTarget, thickness: t, length: L, singleActual, totalActual, minThicknessMm: INGATE_MIN_THICKNESS, lengthGuardAdjusted: guard > 0 };
}

/** 内浇口厚度自动值：max(3, 局部壁厚×0.5)（项目规则） */
export const ingateThicknessAuto = (localWallMm) => Math.max(INGATE_MIN_THICKNESS, Number(localWallMm) * 0.5);
