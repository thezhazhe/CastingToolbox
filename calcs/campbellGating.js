// ============================================================
// Campbell 浇注系统速算 · 纯计算模块（V2.3.0 新算法，任务344）
// ------------------------------------------------------------
// 主链（统一重量口径）：
//   产品本体总重 W_product = 单件重量 × 型腔数
//   → t = calc_t(mat, W_product, 主体壁厚)（始终只传产品本体重量）
//   → 总重 W_total：
//       · ratio（方式B）：产品重量占比 p = 产品重量 / (产品重量 + 冒口重量)
//         W_total = W_product / p；反算冒口重量 W_riser = W_total − W_product
//       · actual（方式A，设计中心默认）：读取已设计冒口的实际重量
//         W_riser = 单套冒口重 × 型腔数；W_total = W_product + W_riser
//     两种口径均不含直浇道/横浇道/内浇口。
//   → 质量流率 ṁ = W_total / t
//   → 总内浇口目标面积 G = K × W_total / t（K 为 mm²/(kg/s) 经验系数）
//   → 目标比例 1:1:4（S 直浇道下口 = R 横浇道 = G/4；全部内浇口合计 = G）
//   → 几何取整与顶部 1.20 面积关系（项目设计规则）
//   → 实际面积/实际比例/最终速度 v = 1000 × ṁ / (ρ × G_actual)
// 速度只做最终显示，不参与面积二次修正；无速度校验/无自动放大。
// 直浇道长条形：内部固定 4:1 工程默认、最小厚度 5mm、底部 1mm 向上取整、宽度按面积反算；
//   用户可手动指定厚度（≥5mm）；圆形保持原有 5mm 取整逻辑。
// 上述 4:1/5mm/100mm 等为软件工程默认/参考，不是 Campbell 原著统一规定。
// ============================================================
import { calc_t, MATERIALS } from './gating.js';
import {
  ceil5, ceil1, sprueCircular, resolveShapeLink, buildSprueGeometry, buildRunnerGeometry,
  buildIngateGeometry, ingateThicknessAuto, TOP_BOTTOM_RATIO,
  SLOT_ASPECT_INTERNAL, SPRUE_MIN_THICKNESS, SPRUE_MAX_THICKNESS,
  INGATE_MIN_THICKNESS, INGATE_MAX_THICKNESS,
} from './campbellGeometry.js';

export {
  ceil5, ceil1, sprueCircular, TOP_BOTTOM_RATIO, SLOT_ASPECT_INTERNAL, SLOT_ASPECT_DEFAULT,
  SPRUE_MIN_THICKNESS, SPRUE_MAX_THICKNESS, INGATE_MIN_THICKNESS,
} from './campbellGeometry.js';

/** 液态密度（企业 Excel 口径，g/cm³ = kg/dm³；与 gating 同源） */
export const RHO_LIQUID = MATERIALS;

/** Campbell 500/1000 经验规则材料映射（V1 主方法系数）；未知材料 fallback 500 */
export const CAMPBELL_RULE_MM2_PER_KGS = {
  '灰铁(HT)': 500, '球铁(QT)': 500, '铸钢(ZG)': 500, '铜合金(Cu)': 500, '铝合金(Al)': 1000,
};
export const RULE_GROUP = { '灰铁(HT)': '重合金', '球铁(QT)': '重合金', '铸钢(ZG)': '重合金', '铜合金(Cu)': '重合金', '铝合金(Al)': '轻合金' };

/** 产品重量占比默认值（0~1）：产品重量 / (产品重量 + 冒口重量)；不含浇道 */
export const CAMPBELL_PRODUCT_RATIO_DEFAULT = {
  '灰铁(HT)': 0.80, '球铁(QT)': 0.70, '铝合金(Al)': 0.70, '铜合金(Cu)': 0.67, '铸钢(ZG)': 0.63,
};

/** 总内浇口数量上限（单件口数 × 一模件数）；超限视为输入非法 */
export const MAX_TOTAL_GATES = 256;

/** 固定面积比例（直浇道下口 : 横浇道 : 全部内浇口总面积） */
export const BASE_RATIO = { sprue: 1, runner: 1, gate: 4 };

const EPS = 1e-9;
const numTxt = (v, d = 3) => parseFloat(Number(v).toFixed(d)).toString();

function buildThicknessState(t, source, localWall) {
  const half = localWall / 2;
  const thinWall = localWall <= 4 + EPS;
  const warnings = [];
  let status, halfRuleSatisfied;
  if (Math.abs(t - half) <= EPS) { status = 'AT_HALF_LIMIT'; halfRuleSatisfied = true; }
  else if (t < half - EPS) { status = 'HALF_OK'; halfRuleSatisfied = true; }
  else if (source === 'user') {
    status = 'MANUAL_EXCEEDS_HALF'; halfRuleSatisfied = false;
    warnings.push(`内浇口厚度 ${numTxt(t)} mm 超过局部壁厚一半（${numTxt(half)} mm），可能形成内浇口下热节；建议 ≤ 半壁厚或复核。`);
  } else {
    status = 'MIN3_EXCEEDS_HALF'; halfRuleSatisfied = false;
    warnings.push(`受3mm最小尺寸限制，未满足通常小于半壁厚的条件（当前内浇口厚度 ${numTxt(t)} mm，大于局部壁厚一半 ${numTxt(half)} mm）。`);
  }
  let thinCode = 'THIN_WALL_NONE';
  if (thinWall) {
    if (t < localWall - EPS) {
      thinCode = 'INGATE_THIN_WALL_BELOW_WALL';
      warnings.push(`局部壁厚 ≤4mm：原著薄壁例外建议内浇口不宜薄于局部壁厚；当前厚度 ${numTxt(t)} mm 小于局部壁厚 ${numTxt(localWall)} mm，请复核（可手动加大厚度或确认工艺）。`);
    } else if (Math.abs(t - localWall) <= EPS) {
      thinCode = 'INGATE_THIN_WALL_EQUAL_WALL';
      warnings.push(`局部壁厚 ≤4mm：当前内浇口厚度等于局部壁厚 ${numTxt(localWall)} mm（原著允许薄壁内浇口等于壁厚），请确认补缩/充型条件。`);
    } else {
      thinCode = 'INGATE_THIN_WALL_EXCEEDS_WALL';
      warnings.push(`局部壁厚过小（≤4mm）：当前厚度 ${numTxt(t)} mm 已达到/超过局部壁厚 ${numTxt(localWall)} mm；请按原著薄壁例外复核浇口形式，不宜继续机械缩小。`);
    }
  }
  return { status, halfRuleSatisfied, thinWall, thinCode, warnings };
}

/**
 * 主计算（纯函数）。
 * @param {object} input
 *   mat 材料；weightKg 单件产品重量 kg；wallMm 主体（代表性）壁厚 mm（仅用于 calc_t）；
 *   cavity 一模件数；gateCount 单件物理内浇口数；productRatio 产品重量占比 0~1（缺省=材料默认；仅 ratio 模式）；
 *   weightMode 'ratio'（方式B，默认保持独立工具/旧调用）|'actual'（方式A，实际冒口重量）；
 *   riserWeightPerSetKg actual 模式必填：单套（每腔）冒口实际重量合计 kg；
 *   gateThickness 内浇口手动厚度 mm（缺省/空=自动 max(3, 局部壁厚/2)）；
 *   localWallMm 内浇口连接处局部壁厚 mm（必填）；
 *   sprueShape 'slot'|'circle'（默认 slot）；runnerShapeSelection ''（跟随）|'flat'|'circle'；
 *   sprueThickness 长条形手动厚度 mm（缺省/空=自动内部4:1；≥5 且 ≤上限；圆形忽略）；
 *   rho 可选液态密度覆盖。
 *   注：sprueAspectRatio 旧入参已删除（多余键自动忽略，不再校验/传参）。
 */
export function runCampbellGating({
  mat = '灰铁(HT)', weightKg, wallMm, cavity = 1, gateCount = 4,
  productRatio, weightMode = 'ratio', riserWeightPerSetKg, gateThickness, localWallMm,
  sprueShape = 'slot', runnerShape, runnerShapeSelection, sprueThickness, rho,
} = {}) {
  const ruleMM2 = CAMPBELL_RULE_MM2_PER_KGS[mat] ?? 500;
  const W1 = Number(weightKg);
  const wall = Number(wallMm);
  const cav = Number(cavity);
  const nPer = Number(gateCount);
  if (!Number.isFinite(W1) || !Number.isFinite(wall) || !Number.isFinite(cav) || !Number.isFinite(nPer)) return null;
  if (!(W1 > 0) || !(wall > 0)) return null;
  if (!Number.isInteger(cav) || cav < 1 || cav > 64) return null;
  if (!Number.isInteger(nPer) || nPer < 1 || nPer > 64) return null;
  const nTotal = cav * nPer;
  if (nTotal > MAX_TOTAL_GATES) return null;

  const modeIn = weightMode === undefined || weightMode === null || weightMode === '' ? 'ratio' : weightMode;
  if (modeIn !== 'ratio' && modeIn !== 'actual') return null;

  // ── 重量口径：W_product 始终为整模产品本体总重 ──
  const defaultRatio = CAMPBELL_PRODUCT_RATIO_DEFAULT[mat] ?? CAMPBELL_PRODUCT_RATIO_DEFAULT['灰铁(HT)'];
  const Wproduct = W1 * cav;                       // 一模产品本体总重（kg）
  let Wtotal, Wriser, ratioUsed, productRatioIsDefault, productRatioEquivalent = false;
  let riserWeightPerSetUsed, riserWeightMoldUsed;
  if (modeIn === 'actual') {
    // 方式A：读取当前冒口设计结果的实际重量（单套 × 型腔数；不含浇道）
    const perSet = (riserWeightPerSetKg === undefined || riserWeightPerSetKg === null || riserWeightPerSetKg === '')
      ? NaN : Number(riserWeightPerSetKg);
    if (!Number.isFinite(perSet) || perSet < 0) return null;
    riserWeightPerSetUsed = perSet;
    riserWeightMoldUsed = perSet * cav;
    Wtotal = Wproduct + riserWeightMoldUsed;
    if (!(Wtotal > 0)) return null;
    Wriser = riserWeightMoldUsed;
    ratioUsed = Wproduct / Wtotal;                 // 等效占比（仅信息字段，不参与 W_total 估算）
    productRatioIsDefault = false;
    productRatioEquivalent = true;
  } else {
    const ratio = (productRatio === undefined || productRatio === null || productRatio === '')
      ? defaultRatio : Number(productRatio);
    if (!Number.isFinite(ratio) || !(ratio > 0) || ratio > 1 + EPS) return null;
    ratioUsed = Math.min(1, ratio);
    Wtotal = Wproduct / ratioUsed;                 // 产品 + 冒口总重（kg，不含浇道）
    Wriser = Wtotal - Wproduct;                    // 反算冒口重量（kg）
    riserWeightMoldUsed = Wriser;
    riserWeightPerSetUsed = Wriser / cav;
    productRatioIsDefault = productRatio === undefined || productRatio === null || productRatio === '';
  }

  // ── 浇注时间：始终按产品本体重量计算 ──
  const pourTime = calc_t(mat, Wproduct, wall);
  if (!(pourTime > 0)) return null;

  // ── 面积：G = K × W_total / t ──
  const mdot = Wtotal / pourTime;                  // kg/s
  const G_theory = ruleMM2 * mdot;                 // mm²
  if (!(G_theory > 0)) return null;

  // ── 密度（当前生效液态密度）──
  const hasRhoOverride = rho !== undefined && rho !== null && rho !== '';
  const rhoNum = Number(rho);
  if (hasRhoOverride && (!Number.isFinite(rhoNum) || !(rhoNum > 0))) return null;
  const rhoUsed = hasRhoOverride ? rhoNum : (MATERIALS[mat] || MATERIALS['灰铁(HT)']).rho;

  // ── 局部壁厚 / 内浇口厚度 ──
  const localWall = Number(localWallMm);
  if (!Number.isFinite(localWall) || !(localWall > 0)) return null;
  const thicknessAuto = ingateThicknessAuto(localWall);
  let thicknessUsed = thicknessAuto;
  let thicknessSource = 'auto';
  if (gateThickness !== undefined && gateThickness !== null && gateThickness !== '') {
    const gt = Number(gateThickness);
    if (!Number.isFinite(gt) || gt < INGATE_MIN_THICKNESS - EPS || gt > INGATE_MAX_THICKNESS + EPS) return null;
    thicknessUsed = gt;
    thicknessSource = 'user';
  }
  const thkState = buildThicknessState(thicknessUsed, thicknessSource, localWall);

  // ── 形状联动 ──
  const shapeInput = sprueShape === undefined || sprueShape === null || sprueShape === '' ? 'slot' : sprueShape;
  if (shapeInput !== 'slot' && shapeInput !== 'circle') return null;
  const selInput = runnerShapeSelection !== undefined ? runnerShapeSelection : (runnerShape === undefined || runnerShape === null ? '' : runnerShape);
  if (selInput !== '' && selInput !== 'flat' && selInput !== 'circle') return null;
  const link = resolveShapeLink(shapeInput, selInput);

  // ── 1:1:4 目标与几何 ──
  const A_sprue_target = G_theory / BASE_RATIO.gate;      // 直浇道下口目标 S=G/4
  const A_runner_base_target = A_sprue_target * BASE_RATIO.runner; // 横浇道目标 R=S=G/4
  let sprue;
  try {
    // 长条形手动厚度（仅 slot 消费；圆形保持原有 5mm 逻辑，忽略手动厚度/残留宽度比）
    let spThk;
    if (link.sprueShape === 'slot' && sprueThickness !== undefined && sprueThickness !== null && sprueThickness !== '') {
      const n = Number(sprueThickness);
      if (!Number.isFinite(n) || n < SPRUE_MIN_THICKNESS - EPS || n > SPRUE_MAX_THICKNESS + EPS) return null;
      spThk = n;
    }
    sprue = buildSprueGeometry({ targetArea: A_sprue_target, shape: link.sprueShape, thickness: spThk });
  } catch (e) { sprue = null; }
  if (!sprue) return null;
  const S_act = sprue.bottom.areaActual;
  // 横浇道以直浇道下口实际面积为基准（保证实际 R ≥ S；目标仍为 1:1）
  const runner = buildRunnerGeometry({ targetArea: S_act, shape: link.runnerShape });
  if (!runner) return null;
  const R_act = runner.area;
  // 内浇口目标总面积 = 4 × S_act（≥ 4×G/4 = G，结构性保证实际 G ≥ 理论需求且 N≥4）
  const gateTotalTarget = S_act * BASE_RATIO.gate;
  const ing = buildIngateGeometry({ totalTargetArea: gateTotalTarget, nTotal, thickness: thicknessUsed, localWallMm: localWall });
  if (!ing) return null;
  const G_actual = ing.totalActual;
  if (!(G_actual >= G_theory - EPS) || !(S_act >= A_sprue_target - EPS) || !(R_act >= A_runner_base_target - EPS)) return null;

  const ratioActual = `1 : ${(R_act / S_act).toFixed(2)} : ${(G_actual / S_act).toFixed(2)}`;

  // ── 最终速度：使用最终实际内浇口总面积 G_actual（不参与面积修正）──
  const vFinal = 1000 * mdot / (rhoUsed * G_actual);

  const sprueDisp = sprue.shape === 'slot'
    ? `底部 ${numTxt(sprue.bottom.width)}×${numTxt(sprue.bottom.thickness)} mm，顶部 ${numTxt(sprue.top.width)}×${numTxt(sprue.top.thickness)} mm`
    : `底部 ⌀${numTxt(sprue.bottom.diameter)} mm，顶部 ⌀${numTxt(sprue.top.diameter)} mm`;
  const runnerDisp = runner.shape === 'flat'
    ? `上底 ${runner.top} mm / 下底 ${runner.bottom} mm / 高 ${runner.height} mm`
    : `⌀${runner.diameter} mm`;

  const weightSteps = modeIn === 'actual'
    ? [
        { step: `产品本体总重 W_product = 单件 ${W1} kg × ${cav} 件`, value: Wproduct, unit: 'kg' },
        { step: `冒口实际重量 W_riser（单套 ${numTxt(riserWeightPerSetUsed, 4)} kg × ${cav} 件，取当前冒口设计结果）`, value: Wriser, unit: 'kg' },
        { step: '产品+冒口总重 W_total = W_product + W_riser（实际冒口重量口径，不含浇道）', value: Wtotal, unit: 'kg' },
      ]
    : [
        { step: `产品本体总重 W_product = 单件 ${W1} kg × ${cav} 件`, value: Wproduct, unit: 'kg' },
        { step: `产品重量占比 p = ${numTxt(ratioUsed * 100, 2)}%（产品 / (产品+冒口)）`, value: ratioUsed * 100, unit: '%' },
        { step: '产品+冒口总重 W_total = W_product ÷ p', value: Wtotal, unit: 'kg' },
        { step: '反算冒口重量 W_riser = W_total − W_product', value: Wriser, unit: 'kg' },
      ];

  const process = [
    ...weightSteps,
    { step: '浇注时间 t = calc_t(mat, W_product, 主体壁厚)', value: pourTime, unit: 's' },
    { step: '质量流率 ṁ = W_total ÷ t', value: mdot, unit: 'kg/s' },
    { step: `Campbell 经验规则 G = ${ruleMM2} × ṁ（${RULE_GROUP[mat] || '重合金'}）`, value: G_theory, unit: 'mm²（目标）' },
    { step: `目标比例 1:1:4：S=G/4=${numTxt(A_sprue_target, 1)} mm²，R=S`, value: A_sprue_target, unit: 'mm²' },
    { step: `直浇道实际（${sprue.shape === 'slot' ? '长条形' : '圆形'}，顶部=底部×1.20）：${sprueDisp}`, value: S_act, unit: 'mm²（实际）' },
    { step: `横浇道实际（${runner.shape === 'flat' ? '扁梯形' : '圆形'}）：${runnerDisp}`, value: R_act, unit: 'mm²（实际）' },
    { step: `内浇口实际：${nTotal} 口 × 厚 ${numTxt(ing.thickness)} × 长 ${ing.length} mm`, value: G_actual, unit: 'mm²（实际）' },
    { step: `最终速度 v = 1000 × ṁ ÷ (ρ × G_actual)，ρ=${numTxt(rhoUsed, 3)} g/cm³`, value: vFinal, unit: 'm/s' },
  ];

  return {
    mat,
    // 重量口径
    weightKg: W1, cavity: cav, gateCount: nPer, nTotal,
    weightMode: modeIn,
    riserWeightSource: modeIn === 'actual' ? 'riser-result' : 'product-ratio',
    riserWeightPerSetKg: riserWeightPerSetUsed,
    riserWeightMoldKg: riserWeightMoldUsed,
    productRatio: ratioUsed, productRatioPct: ratioUsed * 100,
    productRatioDefault: defaultRatio, productRatioIsDefault,
    productRatioEquivalent,
    Wproduct, Wtotal, Wriser,
    pourTime,
    mdot,
    ruleMM2, ruleGroup: RULE_GROUP[mat] || '重合金',
    // 面积
    G_theory_mm2: G_theory, G_actual_mm2: G_actual,
    A0_mm2: G_theory, A_mm2: G_theory,          // 兼容旧字段名：G 理论目标（无速度放大）
    A_sprue_target, A_runner_base_target, A_runner_geom_target: S_act,
    A_gate_single_target: ing.singleTarget, Ai: ing.singleTarget,
    gateTotalTarget,
    ratio: '1:1:4', ratioActual,
    // 几何
    sprue, runner,
    slot: {
      thickness: ing.thickness, thicknessAuto, thicknessSource,
      localWallMm: localWall,
      l: ing.length, length: ing.length, area: ing.singleActual,
      overThin: thkState.halfRuleSatisfied === false,
      minT: INGATE_MIN_THICKNESS,
      status: thkState.status, halfRuleSatisfied: thkState.halfRuleSatisfied,
      halfWallLimit: localWall / 2,
      thinWall: { applicable: thkState.thinWall, code: thkState.thinCode },
      warnings: thkState.warnings,
    },
    gateActualTotal: G_actual,
    // 形状联动
    sprueShape: link.sprueShape,
    runnerShapeSelection: link.runnerShapeSelection,
    runnerShape: link.runnerShape,
    runnerFollowActive: link.runnerFollowActive,
    runnerShapeSource: link.runnerShapeSource,
    runnerFollowBroken: link.runnerFollowBroken,
    shapeMismatch: link.mismatch,
    // 速度（仅显示，不做校验/放大）
    rhoUsed,
    v: vFinal,
    // 兼容/展示辅助（不再有速度校验字段）
    wall: wall,
    process,
  };
}
