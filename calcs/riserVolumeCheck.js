// ============================================================
// 冒口体积补缩校核 · 纯计算模块（V2.3.0 R 阶段 · 任务344 多热节扩展）
// ------------------------------------------------------------
// 独立于现有模数法（不改 calcs/riser.js，不改 D/H/推荐尺寸/modOk）：
//   η·Vr ≥ ε·(Vc + Vr)      ⇔      Vc ≤ (η−ε)/ε · Vr     （要求 η > ε）
//   · Vr = 现有冒口几何体积（mm³，取 runRiser / 发热保温换算后的 Vr）
//   · η  = 项目确定值（按冒口类型，见 RISER_VOLUME_EFF_PCT）
//   · ε  = 项目现有材料体积收缩率（读 riser.RISER_MATERIALS[mat].shrink，不替换）
//   · Vc = 用户填写的「该冒口负责补缩区域的铸件毛坯体积」（mm³），不填不校核
// 任务344 多热节（G5）：
//   · 每个选中热节独立 Vc_i（按 hsId 关联）与独立 Vr_i 逐项校核，绝不只校核主冒口；
//   · 多热节时旧单值 riserVolumeMm3 不复制/不平摊给所有热节；仅当仅有一个结果项时可回退旧单值；
//   · 不使用 regionVolumeCm3 当 Vc；无几何边界时不做重叠自动合并/去重；
//   · 每项 volumeCheck 带 status：pass / fail / not_provided / invalid；
//   · 多热节顶层不再放仅主冒口的 volumeCheck（改 volumeCheckSummary + items[i].volumeCheck）。
// 注意（工程口径）：
//   · η、ε 是项目采用的经验参数，不是普遍适用行业标准/原著统一规定；
//     67% 是项目针对发热保温冒口采用的经验效率，实际产品与工艺可能存在差异。
//   · 公式未计型壁移动/湿型胀大（V_e = 0）；通过只表示输入体积下的容量校核通过，
//     不代表铸件致密、无缩松或已完成凝固验证；不通过只警告，不修改冒口尺寸。
//   · 本模块不含 UI/i18n，不改任何现有计算链；仅在 Vc 被填写/多热节时附加 volumeCheck 字段。
// ============================================================
import { RISER_MATERIALS } from './riser.js';

/** 冒口类型 → 体积校核效率 η（%）。键与 RISER_SHAPES 的 shapeKey 对齐，外加 insulated（发热/保温）。 */
export const RISER_VOLUME_EFF_PCT = Object.freeze({
  cyl: 15,          // 圆柱形
  sphere_head: 15,  // 球顶圆柱
  sphere: 20,       // 球形
  square: 15,       // 正方柱
  insulated: 67,    // 发热保温冒口（项目经验效率）
});

/** 单一合理输入上限（mm³）：1e12 mm³ = 1000 m³，远超实际铸件；超过按非法输入拦截。 */
export const RISER_VOLUME_VC_MAX_MM3 = 1e12;

/** 仅吸收浮点表示误差的相对容差（与 riser.js 的 FLOAT_REL_EPS 同量级，不是工程容差）。 */
export const RISER_VOLUME_REL_EPS = 1e-12;

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** 解析/校验用户输入的 Vc（mm³）：未填/0 → provided:false；非法/负数/超上限 → ok:false。
 *  NaN/±Infinity/非数字字符串 归入 vc_invalid；> 上限 归入 vc_too_large。 */
export function parseRiserVolumeInput(raw) {
  if (raw === undefined || raw === null) return { ok: true, provided: false, value: 0 };
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (s === '') return { ok: true, provided: false, value: 0 };
    const n = Number(s);
    if (!Number.isFinite(n)) return { ok: false, provided: true, value: null, reason: 'vc_invalid' };
    return classifyVc(n);
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return { ok: false, provided: true, value: null, reason: 'vc_invalid' };
  return classifyVc(raw);
}
function classifyVc(n) {
  if (n === 0) return { ok: true, provided: false, value: 0 };
  if (n < 0) return { ok: false, provided: true, value: n, reason: 'vc_invalid' };
  if (n > RISER_VOLUME_VC_MAX_MM3) return { ok: false, provided: true, value: n, reason: 'vc_too_large' };
  return { ok: true, provided: true, value: n };
}

/** 按冒口类型取体积校核效率 η（%）；未知类型返回 null（不猜默认值）。 */
export function riserVolumeEtaPct({ shapeKey, designType, riserShape } = {}) {
  if (designType === 'insulated' || riserShape === 'insulated') return RISER_VOLUME_EFF_PCT.insulated;
  const k = shapeKey || riserShape;
  return k && own(RISER_VOLUME_EFF_PCT, k) && k !== 'insulated' ? RISER_VOLUME_EFF_PCT[k] : null;
}

/** 按材料大类取项目现有体积收缩率 ε（%）：读 riser.RISER_MATERIALS.shrink，不另造表。 */
export function riserVolumeEpsPct(mat) {
  if (!mat || !own(RISER_MATERIALS, mat)) return null;
  const s = RISER_MATERIALS[mat].shrink;
  return Number.isFinite(s) && s > 0 ? s * 100 : null;
}

/**
 * 纯公式求值。
 * @param {object} p { Vr, Vc, etaPct, epsPct, castingVolumeMm3?, shapeKey?, designType?, mat?, multiPrimary? }
 * @returns {object} { provided, applicable, pass, reason, ... }
 *   · 非法输入/η≤ε/Vr 无效 → applicable:false、pass:null（绝不产生 false 的“通过”）
 *   · 不填 Vc → provided:false（调用方应保持旧结果不变）
 */
export function evaluateRiserVolumeCheck({
  Vr, Vc, etaPct, epsPct,
  castingVolumeMm3 = null,
  shapeKey = null, designType = null, mat = null,
  multiPrimary = false,
} = {}) {
  const vcChk = parseRiserVolumeInput(Vc);
  const vrValid = Number.isFinite(Vr) && Vr > 0;
  const base = {
    provided: vcChk.provided,
    applicable: false,
    pass: null,
    reason: null,
    shapeKey: shapeKey || null,
    designType: designType || null,
    matKey: mat || null,
    multiPrimary: !!multiPrimary,
    etaPct: Number.isFinite(etaPct) ? etaPct : null,
    epsPct: Number.isFinite(epsPct) ? epsPct : null,
    VrMm3: vrValid ? Vr : null,
    /* 空值=未填写：provided:false 时 VcMm3 保持 null，不把未填当作数值 0 */
    VcMm3: (vcChk.provided && Number.isFinite(vcChk.value)) ? vcChk.value : null,
    V_effMm3: null,
    V_needMm3: null,
    VcMaxMm3: null,
    marginMm3: null,
    ratio: null,
    warnings: [],
    castingVolumeMm3: Number.isFinite(castingVolumeMm3) && castingVolumeMm3 > 0 ? castingVolumeMm3 : null,
  };
  if (!vcChk.provided) return { ...base, reason: 'not_provided' };
  if (!vcChk.ok) return { ...base, reason: vcChk.reason };
  if (!Number.isFinite(etaPct) || etaPct <= 0 || !Number.isFinite(epsPct) || epsPct <= 0) {
    return { ...base, reason: 'params_invalid' };
  }
  if (!(etaPct > epsPct)) return { ...base, reason: 'eta_le_eps' };   // η≤ε：不计算、不通过
  if (!vrValid) return { ...base, reason: 'vr_invalid' };

  const eta = etaPct / 100, eps = epsPct / 100;
  const V_eff = eta * Vr;
  const V_need = eps * (vcChk.value + Vr);
  const VcMax = ((eta - eps) / eps) * Vr;
  const margin = V_eff - V_need;
  const ratio = V_need > 0 ? V_eff / V_need : null;
  const pass = V_eff >= V_need * (1 - RISER_VOLUME_REL_EPS);
  const warnings = [];
  if (base.castingVolumeMm3 != null && vcChk.value > base.castingVolumeMm3 * (1 + 1e-9)) {
    warnings.push('exceeds_casting_volume');
  }
  return {
    ...base,
    applicable: true,
    pass,
    reason: null,
    V_effMm3: V_eff,
    V_needMm3: V_need,
    VcMaxMm3: VcMax,
    marginMm3: margin,
    ratio,
    warnings,
  };
}

/** 校核状态：pass / fail / not_provided / invalid（供结果页、报告与测试共用）。 */
export function riserVolumeCheckStatus(vc) {
  if (!vc) return null;
  if (vc.provided) {
    if (!vc.applicable) return 'invalid';
    return vc.pass ? 'pass' : 'fail';
  }
  return vc.VrMm3 == null ? 'invalid' : 'not_provided';
}

/** 多热节校核汇总（整体状态只有在全部项均通过时才是 all_pass）。 */
export function summarizeRiserVolumeChecks(checks = []) {
  const list = checks.filter(Boolean);
  const c = { total: list.length, pass: 0, fail: 0, notProvided: 0, invalid: 0 };
  for (const vc of list) {
    const st = vc.status || riserVolumeCheckStatus(vc);
    if (st === 'pass') c.pass++;
    else if (st === 'fail') c.fail++;
    else if (st === 'invalid') c.invalid++;
    else c.notProvided++;
  }
  c.allPass = c.total > 0 && c.pass === c.total;
  c.status = c.fail > 0 ? 'fail' : c.invalid > 0 ? 'invalid' : c.notProvided > 0 ? 'incomplete' : (c.allPass ? 'all_pass' : 'incomplete');
  return c;
}

function normalizeVcByHs(vcByHs) {
  const map = new Map();
  if (Array.isArray(vcByHs)) {
    for (const e of vcByHs) {
      if (!e || e.hsId === undefined || e.hsId === null) continue;
      map.set(String(e.hsId), e.vcMm3);
    }
  } else if (vcByHs && typeof vcByHs === 'object') {
    for (const [k, v] of Object.entries(vcByHs)) map.set(String(k), v);
  }
  return map;
}

function evalOne({ Vr, Vc, mat, result, item, multiPrimary = false, castingVolumeMm3 = null }) {
  const designType = (item?.designType === 'insulated' || item?.insulated === true
    || result?.designType === 'insulated' || result?.insulated === true) ? 'insulated' : null;
  const shapeKey = designType === 'insulated' ? 'insulated' : (item?.shapeKey || result?.shapeKey || 'cyl');
  const matKey = mat || item?.matKey || result?.matKey || null;
  const etaPct = riserVolumeEtaPct({ shapeKey, designType });
  const epsPct = riserVolumeEpsPct(matKey);
  const vc = evaluateRiserVolumeCheck({
    Vr, Vc, etaPct, epsPct,
    castingVolumeMm3,
    shapeKey, designType, mat: matKey, multiPrimary,
  });
  vc.status = riserVolumeCheckStatus(vc);
  return vc;
}

/**
 * 给冒口结果附加 volumeCheck。
 *  · 单热节/无 items（旧路径）：未填 Vc 原样返回（旧结果字段零变化）；填写后按原样附加顶层 volumeCheck。
 *  · 多热节/items 路径：逐项按 hsId 查找 vcByHs 独立校核；每项均带 volumeCheck（含未填写/无效状态），
 *    顶层不再输出仅主冒口 volumeCheck，输出 volumeCheckSummary；单项结果保留顶层 = 该项 volumeCheck。
 * 只读结果对象，不改 D/H/Vr/eff/modOk/volOk 等任何既有字段。
 * @param {object} result runRiser 结果（可含 items 多热结）或发热/保温换算后的结果
 * @param {{mat?:string, vcMm3?:*, vcByHs?:Array|Object, castingVolumeMm3?:number|null}} opts
 */
export function withRiserVolumeCheck(result, { mat, vcMm3, vcByHs, castingVolumeMm3 = null } = {}) {
  if (!result || result.blocked) return result;
  const hasItems = Array.isArray(result.items) && result.items.length > 0;

  // 旧单热节/无 items：保持既有字段行为（未填 Vc 不附加任何字段）
  if (!hasItems) {
    const chk = parseRiserVolumeInput(vcMm3);
    if (!chk.provided) return result;
    const vc = evalOne({ Vr: result.Vr, Vc: vcMm3, mat, result, item: null, castingVolumeMm3, multiPrimary: false });
    return { ...result, volumeCheck: vc };
  }

  // 多热节 / 有 items：逐项独立校核
  const multiItem = result.items.length > 1;
  const map = normalizeVcByHs(vcByHs);
  const outItems = [];
  const checks = [];
  for (const it of result.items) {
    const key = it && it.hsId !== undefined && it.hsId !== null ? String(it.hsId) : null;
    const hasEntry = key != null && map.has(key);
    let vcVal;
    let vcSource = null;
    if (hasEntry) {
      vcVal = map.get(key);
      vcSource = parseRiserVolumeInput(vcVal).provided ? 'per-heat' : null;
    } else if (!multiItem) {
      // 仅单项结果可兼容旧单值 riserVolumeMm3；多热节绝不复用旧单值
      vcVal = vcMm3;
      if (parseRiserVolumeInput(vcVal).provided) vcSource = 'legacy-single';
    } else {
      vcVal = undefined;
    }
    const vc = evalOne({ Vr: it?.Vr, Vc: vcVal, mat, result, item: it, castingVolumeMm3, multiPrimary: false });
    vc.multiItem = multiItem;
    vc.multiPrimary = false;
    vc.hsId = it?.hsId ?? null;
    vc.vcSource = vcSource;
    checks.push(vc);
    outItems.push({ ...it, volumeCheck: vc, userVc: vc.provided ? vc.VcMm3 : null, vcSource });
  }
  const summary = summarizeRiserVolumeChecks(checks);
  const out = { ...result, items: outItems, volumeCheckSummary: summary };
  if (!multiItem) out.volumeCheck = outItems[0].volumeCheck;
  else delete out.volumeCheck;
  return out;
}
