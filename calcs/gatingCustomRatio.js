// ============================================================
// 浇注系统「自定义比例」共享常量与校验（V2.3.0 · 330.txt 功能 B）
// ------------------------------------------------------------
// 目的：
//   · 设计中心（js/views/designCenter.js）与 manifest 计算入口（calcs/calcManifest.js）
//     共用同一套校验与显示格式，避免两处口径漂移；
//   · 本模块只做「输入合法性 + 格式」，不复制任何比例分配公式——
//     真正的比例归一化/面积分配仍由 calcs/gating.js 的 runGating（custom 分支）完成，一字未改。
// ============================================================

/** process.ratioKey 的自定义哨兵值（不占用 RATIO_PRESETS 的预设键） */
export const RATIO_CUSTOM_KEY = '__custom';

/** 自定义比例默认建议值（与独立计算器 gatingView 的默认 1:2:2 一致） */
export const CUSTOM_RATIO_DEFAULTS = Object.freeze({ s: 1, r: 2, g: 2 });

/** 单项上限与最大/最小比值上限：防止极端输入把面积/尺寸推到不合理的量级（仅设计中心接入校验，不改 runGating） */
export const CUSTOM_RATIO_MAX = 1000;
export const CUSTOM_RATIO_MAX_SPREAD = 100;

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * 校验三个自定义比例值（S直 / S横 / S内）。
 * 规则：三项均须为有限正数（typeof number，排除字符串/NaN/Infinity/空/undefined），且 ≤ CUSTOM_RATIO_MAX；
 *       三项齐全后，最大/最小之比 ≤ CUSTOM_RATIO_MAX_SPREAD。
 * @returns {{ok:boolean, errors:{s?:string,r?:string,g?:string}, spread:boolean, values:{s:*,r:*,g:*}}}
 *   errors[*] ∈ 'notFinite' | 'notPositive' | 'tooLarge'
 */
export function validateCustomRatio(s, r, g) {
  const raw = { s, r, g };
  const errors = {};
  for (const k of ['s', 'r', 'g']) {
    const v = raw[k];
    if (!isFiniteNumber(v)) errors[k] = 'notFinite';
    else if (!(v > 0)) errors[k] = 'notPositive';
    else if (v > CUSTOM_RATIO_MAX) errors[k] = 'tooLarge';
  }
  let spread = false;
  if (!Object.keys(errors).length) {
    const vals = [s, r, g];
    const mn = Math.min(...vals), mx = Math.max(...vals);
    if (mx / mn > CUSTOM_RATIO_MAX_SPREAD + 1e-12) spread = true;
  }
  return { ok: !Object.keys(errors).length && !spread, errors, spread, values: raw };
}

/** 显示用数字：最多 4 位小数、去尾零（避免 1.00 : 2.00 : 2.00 的冗长显示） */
export function formatRatioNumber(v) {
  if (!isFiniteNumber(v)) return '—';
  return String(Math.round(v * 10000) / 10000);
}

/** 由 runGating 结果取实际采用的 S直:S横:S内 数值文本（如 "1 : 2 : 2"）；字段不合法返回 '' */
export function ratioTripleText(g) {
  if (!g) return '';
  const vals = [g.s_r, g.r_r, g.g_r];
  if (!vals.every(isFiniteNumber)) return '';
  return vals.map(formatRatioNumber).join(' : ');
}
