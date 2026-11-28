// ============================================================
// 横浇道截面（矩形 / 标准梯形 / 扁梯形 / 高梯形）· 共享计算
//
// 164.txt 五：梯形从“参考卡”升级为正式截面选项；矩形保留。
//   · 现有 runGating 的 A_run 是**全部横浇道的目标总面积**：
//     runGating 内 `L_r = ceil(A_run / (rc × rt) / 5) × 5`，`Fr_act = rt × L_r × rc`
//     ⇒ A_run 除以条数后才是单条目标面积。本模块对梯形做同一件事：
//       A_each = A_run / n；不重复除、不把 A_run 当单条面积。
//   · 264：高梯形 上底0.8A / 下底A / 高2A / 目标面积1.8A²；
//          扁梯形 上底1.8A / 下底2A / 高A / 目标面积1.9A²。
//          A 只是比例基准，界面只显示取整后的实际尺寸。
//   · 标准梯形保留历史兼容：上底 a / 下底 2a / 高 2a / 面积 3a²。
//   · 几何/数量/面积校核是正式主结果；阻流位置/面积比按最终实际总截面积重算
//     （P51 同一面积判定）。本模块不建立梯形流动仿真，不把矩形流校核当作等价验证。
// ============================================================
import { t as tr } from '../i18n/index.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const TRAPEZOID_TYPES = {
  /* 标准梯形：保留旧几何（164 历史兼容），不强行映射成高/扁梯形。 */
  standard: { key: 'standard', label: '标准梯形', topFactor: 1, bottomFactor: 2, hFactor: 2, areaFactor: 3 },
  /* 264 目标几何：A 仅为比例基准。 */
  flat: { key: 'flat', label: '扁梯形', topFactor: 1.8, bottomFactor: 2, hFactor: 1, areaFactor: 1.9 },
  tall: { key: 'tall', label: '高梯形', topFactor: 0.8, bottomFactor: 1, hFactor: 2, areaFactor: 1.8 },
};

export const RUNNER_SECTIONS = {
  rect: { key: 'rect', label: '矩形', isTrapezoid: false },
  ...TRAPEZOID_TYPES,
};

/** 由浇注系统真实类型给默认梯形（rd.type: 开放/封闭/自定义） */
export function defaultTrapezoidKind(rdType) {
  if (rdType === '开放') return 'flat';
  if (rdType === '封闭') return 'tall';
  return 'standard';
}

/** 当前生效截面：未保存（''）时按真实浇注系统类型自动匹配 */
export function effectiveRunnerSection(gatingResult, savedSection) {
  if (RUNNER_SECTIONS[savedSection]) return savedSection;
  return defaultTrapezoidKind(gatingResult?.rd?.type);
}

export function normalizeRunnerCount(value, fallback = 1) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

/** 由**单条**目标面积反算梯形尺寸；area 参数是“全部横浇道目标总面积”。
 *
 *  264 几何口径：先用目标面积求比例基准 A，再把显示尺寸取整到 0.01 mm，
 *  用同一组显示尺寸回算面积；若因取整导致实际面积小于目标面积，逐 0.01 mm
 *  抬高 A 直到满足。这样“公式、显示尺寸、回算面积”三者一致，且实际面积不小于目标。
 *  `a` 保留为内部/历史兼容的比例基准，不再作为 UI 文案。 */
export function calcTrapezoidRunner({ area, kind = 'standard', count = 1 } = {}) {
  const A = num(Number(area));
  const spec = TRAPEZOID_TYPES[kind] || TRAPEZOID_TYPES.standard;
  const rawCount = count === undefined || count === null || count === '' ? 1 : Number(count);
  if (!Number.isInteger(rawCount) || rawCount < 1) {
    return { ok: false, reason: 'bad_count', kind: spec.key, spec, count: null };
  }
  if (A == null || A <= 0) return { ok: false, reason: 'no_area', kind: spec.key, spec, count: rawCount };
  const areaEachTarget = A / rawCount;
  const aRaw = Math.sqrt(areaEachTarget / spec.areaFactor);
  if (!Number.isFinite(aRaw) || aRaw <= 0) {
    return { ok: false, reason: 'bad_geometry', kind: spec.key, spec, count: rawCount };
  }
  const round2 = (v) => Math.round(v * 100) / 100;
  const dimsOf = (base) => {
    const top = round2(spec.topFactor * base);
    const bottom = round2(spec.bottomFactor * base);
    const height = round2(spec.hFactor * base);
    const checkArea = top > 0 && bottom > 0 && height > 0 ? ((top + bottom) * height) / 2 : 0;
    return { top, bottom, height, checkArea };
  };
  let a = Math.ceil(aRaw * 100 - 1e-9) / 100;
  let dims = dimsOf(a);
  /* 正常只进 0~2 次；上限是防御性保护，避免异常输入死循环。 */
  for (let i = 0; i < 10000 && dims.checkArea < areaEachTarget - 1e-9; i++) {
    a = round2(a + 0.01);
    dims = dimsOf(a);
  }
  const { top, bottom, height, checkArea } = dims;
  if (!(checkArea > 0) || checkArea < areaEachTarget - 1e-9) {
    return { ok: false, reason: 'bad_geometry', kind: spec.key, spec, count: rawCount };
  }
  const actualTotal = checkArea * rawCount;
  return {
    ok: true, kind: spec.key, spec, count: rawCount,
    area: A, targetTotal: A, areaEachTarget,
    a, top, bottom, height,
    actualEach: checkArea, checkArea,
    actualTotal, areaDelta: actualTotal - A,
  };
}

/** P51 面积判定：只比较最终实际截面积，不引入新的流动模型。 */
function classifyChoke(Fs, Fr, Fg) {
  const parts = [];
  if (Fs > 0) parts.push(['sprue', Fs]);
  if (Fr > 0) parts.push(['runner', Fr]);
  if (Fg > 0) parts.push(['ingate', Fg]);
  if (parts.length !== 3) {
    return { chokeArea: Fs > 0 ? Fs : 0, chokePosition: 'unset', systemType: null, ingateChoke: false, boundaryChoke: false };
  }
  const area = Math.min(parts[0][1], parts[1][1], parts[2][1]);
  const mins = parts.filter((p) => Math.abs(p[1] - area) / area <= 0.01).map((p) => p[0]);
  const pos = mins.length > 1 ? 'boundary' : mins[0];
  const systemType = pos === 'ingate' ? '封闭式/加压式特征：内浇口为阻流截面'
    : pos === 'sprue' ? '开放式/非加压式特征：直浇道为阻流截面'
      : pos === 'runner' ? '横浇道阻流：上游截面控制流量' : '阻流位置临界：建议人工复核';
  return {
    chokeArea: area, chokePosition: pos, systemType,
    ingateChoke: pos === 'ingate', boundaryChoke: pos === 'boundary',
  };
}

/** 把 runGating 结果转换为当前选择截面的主结果。
 *  矩形：完全保留核心结果；梯形：只替换横浇道几何及由实际截面积可确定的字段。
 *  核心的浇注时间、浇注重量、内浇口/直浇道尺寸、内浇口流速、排气判定均不变。 */
export function applyRunnerSection(gatingResult, { section, count } = {}) {
  const g = gatingResult;
  if (!g || g.blocked) return g;
  const kind = RUNNER_SECTIONS[section] ? section : effectiveRunnerSection(g, section);
  if (kind === 'rect') {
    return {
      ...g,
      runnerSection: {
        ok: true, kind: 'rect', label: RUNNER_SECTIONS.rect.label, isTrapezoid: false,
        count: g.rc > 0 ? g.rc : null, thickness: g.rt > 0 ? g.rt : null,
        length: g.L_r > 0 ? g.L_r : null,
        targetTotal: g.A_run, actualTotal: g.Fr_act,
        targetEach: g.rc > 0 ? g.A_run / g.rc : null,
      },
    };
  }
  const n = normalizeRunnerCount(count, 1);
  const res = calcTrapezoidRunner({ area: g.A_run, kind, count: n });
  if (!res.ok) {
    return {
      ...g,
      runnerSection: { ok: false, reason: res.reason, kind, label: RUNNER_SECTIONS[kind]?.label || kind, isTrapezoid: true, count: n },
    };
  }
  const choke = classifyChoke(g.Fs_act, res.actualTotal, g.Fg);
  const rrv = g.Fs_act > 0 ? res.actualTotal / g.Fs_act : 0;
  const rgv = g.Fs_act > 0 ? g.Fg / g.Fs_act : 0;
  const sugs = (g.sugs || []).filter((s) => !String(s).includes('横浇道不足'));
  if (!sugs.length) sugs.push('✅ 参数合理，无需优化');
  return {
    ...g,
    rc: n, rt: null, L_r: null, Fr_act: res.actualTotal,
    rrv, rgv,
    ...choke,
    optChokeMigrated: g.optimized ? (g.Fg > 0 && g.Fg <= g.Fs_act && g.Fg <= res.actualTotal) : null,
    sugs,
    runnerSection: {
      ok: true, kind, label: RUNNER_SECTIONS[kind].label, isTrapezoid: true,
      count: n, targetTotal: res.targetTotal, targetEach: res.areaEachTarget,
      a: res.a, top: res.top, bottom: res.bottom, height: res.height,
      actualEach: res.actualEach, actualTotal: res.actualTotal,
      areaDelta: res.areaDelta, areaCheck: true,
    },
  };
}

export const runnerSectionNote = () => tr('梯形横浇道：目标总面积按条数均分得到单条目标面积；尺寸按梯形面积关系反算并回算校核。阻流位置/实际面积比按最终实际总截面积重算（与现有 P51 面积判定同一规则）；本工具未建立梯形流动仿真，不能把矩形流动校核直接视为梯形的等价验证。');
export const runnerSectionFormula = (kind) => {
  const spec = TRAPEZOID_TYPES[kind] || TRAPEZOID_TYPES.standard;
  return `${tr(spec.label)}：按目标单条面积反算截面尺寸，显示尺寸取整后重新回算；实际截面积不小于目标面积。`;
};
