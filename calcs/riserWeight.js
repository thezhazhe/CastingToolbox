// ============================================================
// 冒口实际重量 · 纯计算辅助模块（任务344）
// ------------------------------------------------------------
// 口径：
//   · runRiser（普通冒口）返回 Vr(mm³) 与 rhoUsed(g/cm³)，无 weightKg；
//     重量 = Vr × rho / 1_000_000 (kg)。
//   · 发热/保温冒口经 applyInsulatedRiserResult 换算后，Vr=Vactual、weightKg 同式；
//     若 weightKg 存在，辅助函数会交叉核对一致性。
//   · 多热节：r.items 非空时为权威明细，只逐项求和，绝不叠加顶层 primary 镜像。
//   · 单件（每腔一套冒口）perSetKg；整模 perMoldKg = perSetKg × 型腔数。
//   · 任何一个必要项缺失/无效 → fail-closed（ok:false），绝不当 0 少算。
// 本模块不改 calcs/riser.js 算法/目标，也不改经典浇注系统。
// ============================================================

const fail = (reason, extra = {}) => ({ ok: false, reason, perSetKg: null, perMoldKg: null, cavity: null, items: [], count: 0, ...extra });

/**
 * 从当前冒口设计结果读取实际重量。
 * @param {object} r runRiser / applyInsulatedRiserResult 结果（可含 items）
 * @param {{cavity?:number}} opts cavity = 型腔数（正整数 1..64；默认 1）
 * @returns {{ok:boolean, reason:string|null, perSetKg:number|null, perMoldKg:number|null, cavity:number|null, items:Array, count:number}}
 */
export function riserWeightFromResult(r, { cavity = 1 } = {}) {
  const cav = Number(cavity);
  if (!Number.isInteger(cav) || cav < 1 || cav > 64) return fail('cavity_invalid');
  if (!r || r.blocked) return fail('riser_unavailable', { cavity: cav });
  const items = (Array.isArray(r.items) && r.items.length) ? r.items : [r];
  let sum = 0;
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || it.blocked || it.insulatedError) {
      return fail(it && it.insulatedError ? 'item_insulated_invalid' : 'item_invalid', { cavity: cav, index: i, hsId: it?.hsId ?? null, items: out });
    }
    const Vr = Number(it.Vr);
    const rhoRaw = (it.rhoUsed !== undefined && it.rhoUsed !== null && it.rhoUsed !== '') ? it.rhoUsed : it.md?.rho;
    const rho = Number(rhoRaw);
    if (!Number.isFinite(Vr) || !(Vr > 0)) {
      return fail('item_volume_invalid', { cavity: cav, index: i, hsId: it?.hsId ?? null, items: out });
    }
    if (!Number.isFinite(rho) || !(rho > 0)) {
      return fail('item_density_invalid', { cavity: cav, index: i, hsId: it?.hsId ?? null, items: out });
    }
    const kg = Vr * rho / 1_000_000;
    if (!Number.isFinite(kg) || !(kg > 0)) {
      return fail('item_weight_invalid', { cavity: cav, index: i, hsId: it?.hsId ?? null, items: out });
    }
    // 若有 weightKg 字段（发热/保温转换后），核对与统一公式是否一致；不一致 fail-closed。
    const hasField = it.weightKg !== undefined && it.weightKg !== null && it.weightKg !== '';
    const fieldKg = hasField ? Number(it.weightKg) : null;
    if (hasField && (!Number.isFinite(fieldKg) || !(fieldKg > 0) || Math.abs(fieldKg - kg) > Math.max(1e-9, 1e-6 * kg))) {
      return fail('item_weight_inconsistent', { cavity: cav, index: i, hsId: it?.hsId ?? null, items: out });
    }
    sum += kg;
    out.push({
      hsId: it.hsId ?? null,
      Mc: it.Mc ?? it.effectiveMc ?? null,
      Vr,
      rho,
      weightKg: kg,
      weightKgField: hasField ? fieldKg : null,
    });
  }
  if (!Number.isFinite(sum) || !(sum > 0)) return fail('zero_weight', { cavity: cav, items: out });
  return { ok: true, reason: null, perSetKg: sum, perMoldKg: sum * cav, cavity: cav, items: out, count: out.length };
}
