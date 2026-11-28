// ============================================================
// 垂直造型线自由结构 · 第一阶段静态回归
// 覆盖：结构 ID/父子引用、统一 t、逐铸件 gate、下游重量/流量守恒、
//       固定面积容量与设计限制、旧默认模板适配逐值对照、状态诚实性。
// ============================================================
import {
  createDefaultVerticalNetwork, validateVerticalNetwork, runVerticalNetwork,
  adaptLegacyVerticalNetwork, VG_NET_STATUS, VG_NET_SYSTEMS,
} from '../calcs/verticalGatingNetwork.js';
import { runVerticalGating, secArea, VG_MATERIALS, G_MM_S2, recommendIngateSFree } from '../calcs/verticalGating.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, eps = 1e-9, msg = '') => assert(Math.abs(a - b) <= eps, `${msg} |${a} - ${b}| > ${eps}`);

const LEGACY = {
  mat: '灰铸铁', system: 'pressurized', Gc: 0.7, wallMm: 20, moldSpeed: 480,
  H: [135, 260, 385], n: [2, 2, 2], t: 4, sIngate: 3,
  mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7,
};


/** 独立容量探针：只建立一个 branch 固定截面，方便多种材料/面积/H/m/t 对照。 */
const capacityProbe = ({ material, area, H, mRunner, t }) => {
  const n = createDefaultVerticalNetwork();
  n.settings = {
    ...n.settings, material, position: 'top', t, mRunner,
    wallMm: 20, moldSpeed: 480, yieldRate: 0.7, sIngate: 3, mIngate: 0.5,
  };
  n.layers = [{ id: 'L1', index: 1, aMm: H }];
  n.runners = [{ id: 'R1' }];
  n.segments = [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }];
  n.branches = [{ id: 'B1', segmentId: 'S1' }];
  n.castings = [{ id: 'C1', branchId: 'B1', weightKg: 1 }];
  n.ingates = [{ id: 'I1', branchId: 'B1', castingId: 'C1' }];
  n.fixedAreas = [{ id: 'FA1', targetKind: 'branch', targetId: 'B1', geometryMm2: area }];
  return n;
};

const customNetwork = () => {
  const n = createDefaultVerticalNetwork();
  n.settings.t = 4;
  n.settings.sIngate = 3;
  n.settings.mIngate = 0.5;
  // R1: 两层；L1 两个 branch，分别 1/2 件；L2 一个 branch 1 件
  n.runners = [{ id: 'R1', label: 'R1' }, { id: 'R2', label: 'R2' }];
  n.segments = [
    { id: 'R1-S1', runnerId: 'R1', layerId: 'L1' },
    { id: 'R1-S2', runnerId: 'R1', layerId: 'L2' },
    { id: 'R2-S1', runnerId: 'R2', layerId: 'L1' },
  ];
  n.branches = [
    { id: 'R1-S1-B1', segmentId: 'R1-S1' },
    { id: 'R1-S1-B2', segmentId: 'R1-S1' },
    { id: 'R1-S2-B1', segmentId: 'R1-S2' },
    { id: 'R2-S1-B1', segmentId: 'R2-S1' },
  ];
  n.castings = [
    { id: 'C1', branchId: 'R1-S1-B1', weightKg: 1.0 },
    { id: 'C2', branchId: 'R1-S1-B2', weightKg: 0.5 },
    { id: 'C3', branchId: 'R1-S1-B2', weightKg: 0.7 },
    { id: 'C4', branchId: 'R1-S2-B1', weightKg: 2.0 },
    { id: 'C5', branchId: 'R2-S1-B1', weightKg: 0.3 },
  ];
  n.ingates = n.castings.map((c) => ({ id: 'I-' + c.id, branchId: c.branchId, castingId: c.id }));
  n.fixedAreas = [];
  return n;
};

/** 三层底入网络：用于 Runner 固定面积的 H 完整性回归。 */
const fixedHNetwork = ({
  cb = 600,
  runnerLayers = { R1: [1, 2, 3] },
  branchLayers = runnerLayers,
  fixedAreas = [],
} = {}) => {
  const net = {
    version: 1,
    settings: {
      material: '灰铸铁', system: 'pressurized', position: 'bottom',
      wallMm: 20, t: 4, moldSpeed: 480, yieldRate: 0.7,
      sIngate: 3, mIngate: 0.5, mRunner: 0.7, cbMm: cb,
    },
    layers: [
      { id: 'L1', index: 1, aMm: 135 },
      { id: 'L2', index: 2, aMm: 260 },
      { id: 'L3', index: 3, aMm: 385 },
    ],
    runners: [], segments: [], branches: [], castings: [], ingates: [],
    fixedAreas,
  };
  for (const [rid, layerIndexes] of Object.entries(runnerLayers)) {
    net.runners.push({ id: rid, label: rid });
    for (const idx of layerIndexes) {
      const sid = `${rid}-S${idx}`;
      net.segments.push({ id: sid, runnerId: rid, layerId: `L${idx}` });
      if (!(branchLayers[rid] || []).includes(idx)) continue;
      const bid = `${rid}-B${idx}`;
      net.branches.push({ id: bid, segmentId: sid });
      for (let k = 1; k <= 2; k++) {
        const cid = `${bid}-C${k}`;
        net.castings.push({ id: cid, branchId: bid, weightKg: 0.7 });
        net.ingates.push({ id: `${bid}-I${k}`, branchId: bid, castingId: cid });
      }
    }
  }
  return net;
};

const fixedRunner = (id = 'FA-R', targetId = 'R1', extra = {}) => ({
  id, targetKind: 'runner', targetId, geometryMm2: 1000, ...extra,
});

export const tests = [
  {
    name: 'N01 默认自由结构：校验通过、统一 t、两个 gate 分别 59.44/42.83、重量与流量守恒',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      const chk = validateVerticalNetwork(net);
      assert(chk.ok, chk.issues.map((x) => x.message).join('; '));
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      near(r.t, 4.2, 1e-12, 't');
      near(r.totals.weightKg, 1.4, 1e-12, 'G');
      near(r.source.weightKg, 1.4, 1e-12, 'source G');
      near(r.source.demandFlowKgS, 1.4 / 4.2, 1e-12, 'Q');
      near(r.gates[0].Fsingle, 59.44312217290197, 1e-9, 'gate L1');
      near(r.gates[1].Fsingle, 42.83332834480665, 1e-9, 'gate L2');
      assert(r.gates.every((g) => g.status === VG_NET_STATUS.CALCULATED), 'p gates calculated');
      assert(r.overallStatus === VG_NET_STATUS.UNVERIFIED, 'overall must not claim whole-system verified');
    },
  },
  {
    name: 'N02 多 Runner/多 Branch/独立重量：下游 G 逐级汇总且同一 Casting 不重复计入',
    fn: () => {
      const net = customNetwork();
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      near(r.source.weightKg, 4.5, 1e-12, 'source');
      near(r.runners.find((x) => x.id === 'R1').weightKg, 4.2, 1e-12, 'R1');
      near(r.runners.find((x) => x.id === 'R2').weightKg, 0.3, 1e-12, 'R2');
      const b = r.branches.find((x) => x.id === 'R1-S1-B2');
      near(b.weightKg, 1.2, 1e-12, 'branch');
      assert(b.castingIds.join(',') === 'C2,C3', 'casting ids');
      const sg = r.segments.find((x) => x.id === 'R1-S1');
      near(sg.weightKg, 2.2, 1e-12, 'segment');
      assert(sg.castingCount === 3, 'segment count');
      assert(new Set(r.gates.map((g) => g.castingId)).size === 5, 'gate castings unique');
      const sum = r.runners.reduce((a, x) => a + x.weightKg, 0);
      near(sum, r.source.weightKg, 1e-12, 'runner sum');
    },
  },
  {
    name: 'N03 不同 H 的 gate 面积不冒充上游面积；上游需求使用自己的 H/m 重新计算',
    fn: () => {
      const r = runVerticalNetwork(customNetwork());
      assert(r.ok, r.error);
      const b1 = r.branches.find((x) => x.id === 'R1-S1-B1'); // H=135, 1.0kg
      const b2 = r.branches.find((x) => x.id === 'R1-S2-B1'); // H=260, 2.0kg
      const M = VG_MATERIALS['灰铸铁'];
      near(b1.referenceUpstreamAreaMm2, secArea(M.k, 1.0, 0.7, 4, 135), 1e-12, 'ref 1');
      near(b2.referenceUpstreamAreaMm2, secArea(M.k, 2.0, 0.7, 4, 260), 1e-12, 'ref 2');
      const sumGate = r.gates.filter((g) => b1.castingIds.includes(g.castingId)).reduce((a, g) => a + g.Fsingle, 0);
      assert(Math.abs(b1.referenceUpstreamAreaMm2 - sumGate) > 1e-6, 'must not treat sum of gate areas as upstream area');
      assert(b1.sizingStatus === VG_NET_STATUS.UNVERIFIED, 'upstream sizing unverified');
      assert(r.branches.every((b) => b.demandStatus === VG_NET_STATUS.CALCULATED), 'demand status calculated');
    },
  },
  {
    name: 'N04 固定面积：理论容量/需求/设计上下限分别校核，不自动改几何，不宣称实际分流',
    fn: () => {
      const net = customNetwork();
      net.fixedAreas = [
        { id: 'FA1', targetKind: 'branch', targetId: 'R1-S1-B1', geometryMm2: 100, designLimit: { kind: 'min', areaMm2: 80 } },
        { id: 'FA2', targetKind: 'ingate', targetId: 'I-C4', geometryMm2: 20, designLimit: { kind: 'max', areaMm2: 10 } },
      ];
      const before = JSON.stringify(net);
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      assert(JSON.stringify(net) === before, 'input must not be mutated');
      const fa1 = r.fixedAreas.find((x) => x.id === 'FA1');
      const fa2 = r.fixedAreas.find((x) => x.id === 'FA2');
      assert(fa1.capacityKg > fa1.weightKg, 'FA1 sufficient');
      assert(fa1.capacityStatus === VG_NET_STATUS.REFERENCE, 'capacity reference');
      assert(fa1.flowSplitStatus === VG_NET_STATUS.UNVERIFIED, 'split unverified');
      assert(fa1.designLimitOk === true, 'min limit');
      assert(fa2.designLimitOk === false, 'max limit violation');
      const gateC4 = r.gates.find((x) => x.castingId === 'C4');
      assert(fa2.H === gateC4.H && fa2.mUsed === gateC4.mUsed && fa2.weightKg === gateC4.weightKg, 'ingate target H/m/G association');
      assert(fa2.capacityStatus === VG_NET_STATUS.BLOCKED, 'design-limit node blocked');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'design-limit network blocked');
      assert(r.blockedNodeIds.includes('R1-S2-B1'), 'blocked path included');
      assert(r.warnings.some((w) => w.code === 'FIXED_DESIGN_LIMIT'), 'limit warning');
      assert(r.warnings.every((w) => w.code !== 'FIXED_CAPACITY' || w.nodeId !== 'FA1'), 'no false capacity warning');
    },
  },
  {
    name: 'N05 固定面积不足：容量报警但不自动修改 geometry',
    fn: () => {
      const net = customNetwork();
      net.fixedAreas = [{ id: 'FA1', targetKind: 'branch', targetId: 'R1-S2-B1', geometryMm2: 1 }];
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.short === true, 'short');
      assert(r.warnings.some((w) => w.code === 'FIXED_CAPACITY' && w.nodeId === 'FA1'), 'capacity warning');
      assert(fa.geometryMm2 === 1, 'geometry retained');
      assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, 'capacity-short node blocked');
      assert(fa.flowSplitStatus === VG_NET_STATUS.UNVERIFIED, 'no flow proof');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'network blocked');
      assert(r.branches.find((x) => x.id === 'R1-S2-B1').status === VG_NET_STATUS.BLOCKED, 'branch blocked');
      assert(r.runners.find((x) => x.id === 'R1').status === VG_NET_STATUS.BLOCKED, 'runner blocked');
      assert(r.source.status === VG_NET_STATUS.BLOCKED, 'source blocked');
      assert(r.gates.every((g) => g.status === VG_NET_STATUS.CALCULATED), 'local gates remain calculated, not promoted');
    },
  },
  {
    name: 'N05a 固定容量独立物理对照：不同材料/面积/H/m/t 与 Q=Am√(2gH)、G=ρQt 一致',
    fn: () => {
      const cases = [
        { material: '灰铸铁', area: 100, H: 135, mRunner: 0.7, t: 4 },
        { material: '灰铸铁', area: 250, H: 260, mRunner: 0.4, t: 6 },
        { material: '铝合金', area: 100, H: 135, mRunner: 0.7, t: 4 },
        { material: '铝合金', area: 250, H: 260, mRunner: 0.5, t: 6 },
        { material: '铜合金', area: 150, H: 200, mRunner: 0.6, t: 5 },
      ];
      for (const tc of cases) {
        const M = VG_MATERIALS[tc.material];
        const kExact = 1 / (M.rhoKgMm3 * Math.sqrt(2 * G_MM_S2));
        // 手册 k 取整误差 + 独立的浮点/计算残差上限；1e-7 = 0.00001%。
        const allowedRel = Math.abs(kExact / M.k - 1) + 1e-7;
        const net = capacityProbe(tc);
        const r = runVerticalNetwork(net);
        assert(r.ok, r.error);
        const fa = r.fixedAreas[0];
        const expectedKg = M.rhoKgMm3 * tc.area * tc.mRunner * Math.sqrt(2 * G_MM_S2 * tc.H) * tc.t;
        const rel = Math.abs(fa.capacityKg - expectedKg) / expectedKg;
        assert(rel <= allowedRel + 1e-12, `${tc.material}/A${tc.area}/H${tc.H}/m${tc.mRunner}/t${tc.t}: rel ${rel} > ${allowedRel}`);
        assert(fa.H === tc.H && fa.mUsed === tc.mRunner && fa.t === tc.t, 'target H/m/t association');
        assert(fa.capacityStatus === VG_NET_STATUS.REFERENCE, 'sufficient theoretical capacity reference');
        assert(fa.flowSplitStatus === VG_NET_STATUS.UNVERIFIED, 'split unverified');
      }
    },
  },
  {
    name: 'N05b Segment 固定截面使用自身 H；Runner 等截面使用最小 H + 总下游 G',
    fn: () => {
      const net = customNetwork();
      net.fixedAreas = [
        { id: 'FA-S1', targetKind: 'segment', targetId: 'R1-S1', geometryMm2: 1000 },
        { id: 'FA-S2', targetKind: 'segment', targetId: 'R1-S2', geometryMm2: 1000 },
        { id: 'FA-R', targetKind: 'runner', targetId: 'R1', geometryMm2: 1000 },
      ];
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const s1 = r.fixedAreas.find((x) => x.id === 'FA-S1');
      const s2 = r.fixedAreas.find((x) => x.id === 'FA-S2');
      const rr = r.fixedAreas.find((x) => x.id === 'FA-R');
      assert(s1.H === 135 && s2.H === 260, 'segment own H');
      assert(rr.H === 135 && rr.weightKg === 4.2, 'runner min H + total G');
      assert(s1.capacityKg !== s2.capacityKg, 'different H gives different capacity');
      assert(s1.capacityBasis.includes('自身 H') && rr.capacityBasis.includes('最小 H'), 'basis exposed');
      assert(r.overallStatus === VG_NET_STATUS.UNVERIFIED, 'no false global block');
    },
  },
  {
    name: 'N05c 同一 Runner 多个不同高度 Segment 固定截面可表达且分别校核',
    fn: () => {
      const net = customNetwork();
      net.fixedAreas = [
        { id: 'FA-TOP', targetKind: 'segment', targetId: 'R1-S1', geometryMm2: 1 },
        { id: 'FA-LOW', targetKind: 'segment', targetId: 'R1-S2', geometryMm2: 1000 },
      ];
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      assert(r.fixedAreas.length === 2, 'two fixed sections');
      assert(r.fixedAreas.find((x) => x.id === 'FA-TOP').capacityStatus === VG_NET_STATUS.BLOCKED, 'top short blocked');
      assert(r.fixedAreas.find((x) => x.id === 'FA-LOW').capacityStatus === VG_NET_STATUS.REFERENCE, 'lower sufficient');
      assert(r.blockedNodeIds.includes('R1-S1') && r.blockedNodeIds.includes('R1'), 'blocked path');
      assert(r.branches.find((x) => x.id === 'R1-S1-B1').status === VG_NET_STATUS.BLOCKED, 'affected branch blocked');
      assert(r.runners.find((x) => x.id === 'R1').status === VG_NET_STATUS.BLOCKED, 'runner blocked');
    },
  },
  {
    name: 'N05d 固定截面缺输入 → MISSING_INPUT；不会生成容量数值',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      net.branches.push({ id: 'EMPTY-B', segmentId: 'R1-S1' });
      net.fixedAreas = [{ id: 'FA-EMPTY', targetKind: 'branch', targetId: 'EMPTY-B', geometryMm2: 100 }];
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.MISSING_INPUT, 'missing status');
      assert(fa.capacityKg == null, 'no fake capacity');
      assert(r.overallStatus === VG_NET_STATUS.MISSING_INPUT, 'network missing');
      assert(r.branches.find((x) => x.id === 'EMPTY-B').status === VG_NET_STATUS.MISSING_INPUT, 'empty branch missing');
      assert(r.runners.find((x) => x.id === 'R1').status === VG_NET_STATUS.MISSING_INPUT, 'empty branch propagates to runner');
    },
  },
  {
    name: 'N05e 固定容量边界：0/负面积被拒绝，合法微小面积容量有限且无 NaN',
    fn: () => {
      for (const area of [0, -1]) {
        const net = capacityProbe({ material: '灰铸铁', area, H: 135, mRunner: 0.7, t: 4 });
        assert(validateVerticalNetwork(net).ok === false, `area ${area} rejected`);
      }
      const net = capacityProbe({ material: '灰铸铁', area: 1e-9, H: 135, mRunner: 0.7, t: 4 });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      assert(Number.isFinite(r.fixedAreas[0].capacityKg) && r.fixedAreas[0].capacityKg >= 0, 'finite capacity');
    },
  },
  {
    name: 'N06 结构校验：重复 ID、错误父级、孤立 Ingate、缺 Ingate、多 Ingate 全部拒绝',
    fn: () => {
      const checks = [];
      const dup = createDefaultVerticalNetwork(); dup.runners.push({ id: 'R1', label: 'dup' });
      checks.push(validateVerticalNetwork(dup));
      const parent = createDefaultVerticalNetwork(); parent.branches[0].segmentId = 'NOPE';
      checks.push(validateVerticalNetwork(parent));
      const orphan = createDefaultVerticalNetwork(); orphan.ingates[0].castingId = 'NOPE';
      checks.push(validateVerticalNetwork(orphan));
      const missing = createDefaultVerticalNetwork(); missing.ingates.pop();
      checks.push(validateVerticalNetwork(missing));
      const multi = createDefaultVerticalNetwork(); multi.ingates.push({ ...multi.ingates[0], id: 'X2' });
      checks.push(validateVerticalNetwork(multi));
      for (const c of checks) assert(c.ok === false && c.issues.length > 0, 'must reject invalid structure');
      assert(checks[0].issues.some((x) => x.code === 'DUP_ID'), 'duplicate ID code');
      assert(checks[1].issues.some((x) => x.code === 'BRANCH_SEGMENT'), 'parent code');
      assert(checks[2].issues.some((x) => x.code === 'ING_CAST'), 'orphan code');
      assert(checks[3].issues.some((x) => x.code === 'ING_MISSING'), 'missing ingate');
      assert(checks[4].issues.some((x) => x.code === 'ING_MULTI'), 'multiple ingate');
    },
  },
  {
    name: 'N07 旧默认加压适配：总件数/总重/t/逐层单口面积与旧引擎逐值一致',
    fn: () => {
      const old = runVerticalGating(LEGACY);
      const ad = adaptLegacyVerticalNetwork(LEGACY);
      assert(ad.ok, ad.error);
      const r = runVerticalNetwork(ad.network);
      assert(r.ok, r.error);
      assert(r.totals.castingCount === old.cup.nTotalMold, 'nTotalMold');
      near(r.totals.weightKg, old.cup.GcastMold, 1e-12, 'GcastMold');
      near(r.t, old.t, 1e-12, 't');
      // 新模型按 Runner 排列；按层取旧单口面积逐值对照。
      for (let i = 0; i < old.L; i++) {
        const g = r.gates.find((x) => x.layerIndex === i + 1);
        near(g.Fsingle, old.gates[i].Fsingle, 1e-12, `Fsingle L${i + 1}`);
        near(g.H, old.gates[i].H, 1e-12, `H L${i + 1}`);
      }
      near(r.source.weightKg, old.cup.GcastMold, 1e-12, 'source weight');
    },
  },
  {
    name: 'N07a 旧模板真实 A/B/C 几何：派生 H 与旧 H 校验、A 不被 H 回放替换、meta 标记真实几何',
    fn: () => {
      const input = { ...LEGACY, n: [1, 2, 3], position: 'top', cbMm: null, aPerLayer: [135, 260, 385] };
      const old = runVerticalGating(input);
      const ad = adaptLegacyVerticalNetwork(input);
      assert(ad.ok, ad.error);
      assert(ad.meta.geometrySource === 'legacy-geometry', 'geometry source');
      assert(ad.network.layers.map((l) => l.aMm).join(',') === '135,260,385', 'real A retained');
      assert(ad.network.settings.position === 'top' && ad.network.settings.cbMm == null, 'top geometry');
      const r = runVerticalNetwork(ad.network);
      assert(r.ok, r.error);
      assert(r.totals.castingCount === old.cup.nTotalMold, 'count');
      near(r.totals.weightKg, old.cup.GcastMold, 1e-12, 'totals');
      for (let i = 0; i < old.L; i++) {
        const g = r.gates.find((x) => x.layerIndex === i + 1);
        near(g.H, old.gates[i].H, 1e-12, `H L${i + 1}`);
        near(g.Fsingle, old.gates[i].Fsingle, 1e-12, `F L${i + 1}`);
      }
      assert(r.fixedAreas.length === 0, 'legacy has no invented fixed areas');
    },
  },
  {
    name: 'N07b 旧模板底入真实 A/B/C：A 与共同 C 派生 H，并与旧 H 对照',
    fn: () => {
      const input = { ...LEGACY, position: 'bottom', cbMm: 400, aPerLayer: [335, 460, 585] };
      const old = runVerticalGating(input);
      const ad = adaptLegacyVerticalNetwork(input);
      assert(ad.ok, ad.error);
      const r = runVerticalNetwork(ad.network);
      assert(r.ok, r.error);
      assert(ad.meta.geometrySource === 'legacy-geometry');
      assert(ad.network.layers.map((l) => l.aMm).join(',') === '335,460,585', 'A retained');
      assert(ad.network.settings.position === 'bottom' && ad.network.settings.cbMm === 400, 'C retained');
      for (let i = 0; i < old.L; i++) {
        const g = r.gates.find((x) => x.layerIndex === i + 1);
        near(g.H, old.gates[i].H, 1e-12, `H L${i + 1}`);
      }
    },
  },
  {
    name: 'N07c 旧模板几何与 H 矛盾 / 缺 n：拒绝转换，不用默认值或假几何',
    fn: () => {
      const mismatch = { ...LEGACY, aPerLayer: [135, 260, 385], position: 'top' };
      mismatch.H = [135, 260, 999];
      const a = adaptLegacyVerticalNetwork(mismatch);
      assert(a.ok === false && /H 不一致/.test(a.error), 'H mismatch rejected');
      const noN = { ...LEGACY };
      delete noN.n;
      const b = adaptLegacyVerticalNetwork(noN);
      assert(b.ok === false && /每层 n/.test(b.error), 'missing n rejected');
      const badA = { ...LEGACY, aPerLayer: [135, 260], position: 'top' };
      assert(adaptLegacyVerticalNetwork(badA).ok === false, 'A length mismatch rejected');
    },
  },
  {
    name: 'N07d H-only 旧输入：允许兼容转换但明确标记历史 H 快照',
    fn: () => {
      const ad = adaptLegacyVerticalNetwork(LEGACY);
      assert(ad.ok, ad.error);
      assert(ad.meta.geometrySource === 'historical-h-snapshot', 'snapshot meta');
      assert(ad.network.settings.position === 'top', 'snapshot top');
    },
  },
  {
    name: 'N08 旧默认减压/混合适配：t/总重/件数一致；减压 gate 仅参考，混合 gate 按加压式，二者均不生成 F8/F9',
    fn: () => {
      for (const system of ['decompressed', 'mixed']) {
        const input = { ...LEGACY, system };
        const old = runVerticalGating(input);
        const ad = adaptLegacyVerticalNetwork(input);
        assert(ad.ok, ad.error);
        const r = runVerticalNetwork(ad.network);
        assert(r.ok, r.error);
        assert(r.totals.castingCount === old.cup.nTotalMold, system + ' count');
        near(r.totals.weightKg, old.cup.GcastMold, 1e-12, system + ' G');
        near(r.t, old.t, 1e-12, system + ' t');
        const want = system === 'decompressed' ? VG_NET_STATUS.UNVERIFIED : VG_NET_STATUS.CALCULATED;
        assert(r.gates.every((g) => g.status === want), system + ' gate status');
        assert(!('horiz' in r) && !('F8' in r) && !('F9' in r), system + ' must not invent F8/F9');
        assert(r.overallStatus === VG_NET_STATUS.UNVERIFIED, system + ' overall');
      }
    },
  },
  {
    name: 'N07e 旧模板不均匀 n / 减压 / 混合：层数、件数、重量、t 与旧引擎一致；不生成旧 F8/F9',
    fn: () => {
      for (const system of ['pressurized', 'decompressed', 'mixed']) {
        const input = { ...LEGACY, system, n: [1, 2, 3], aPerLayer: [135, 260, 385], position: 'top' };
        const old = runVerticalGating(input);
        const ad = adaptLegacyVerticalNetwork(input);
        assert(ad.ok, ad.error);
        const r = runVerticalNetwork(ad.network);
        assert(r.ok, r.error);
        assert(r.totals.castingCount === old.cup.nTotalMold, system + ' count');
        near(r.totals.weightKg, old.cup.GcastMold, 1e-12, system + ' G');
        near(r.t, old.t, 1e-12, system + ' t');
        assert(r.runners.length === 2, system + ' two faces');
        assert(r.gates.filter((g) => g.layerIndex === 1).length === 2, system + ' L1 gates');
        assert(r.gates.filter((g) => g.layerIndex === 2).length === 4, system + ' L2 gates');
        assert(r.gates.filter((g) => g.layerIndex === 3).length === 6, system + ' L3 gates');
        if (system === 'decompressed') assert(r.gates.every((g) => g.status === 'UNVERIFIED'), 'decomp gates unverified');
        if (system === 'mixed') {
          assert(r.gates.every((g) => g.status === 'CALCULATED'), 'mixed gates calculated');
          for (let i = 0; i < old.L; i++) {
            const g = r.gates.find((x) => x.layerIndex === i + 1);
            near(g.Fsingle, old.gates[i].Fsingle, 1e-12, `mixed gate L${i + 1}`);
          }
        }
        assert(!('F8' in r) && !('F9' in r) && !r.fixedAreas.length, system + ' no invented F8/F9/fixed');
      }
    },
  },
  {
    name: 'N07f 旧模板不同材料/浇注时间：单口面积与旧引擎逐层一致',
    fn: () => {
      const input = {
        ...LEGACY, mat: '铝合金', H: [120, 240, 360], n: [2, 2, 2],
        aPerLayer: [120, 240, 360], t: 5, sIngate: 2.5, mIngate: 0.5,
      };
      const old = runVerticalGating(input);
      const ad = adaptLegacyVerticalNetwork(input);
      assert(ad.ok, ad.error);
      const r = runVerticalNetwork(ad.network);
      assert(r.ok, r.error);
      for (let i = 0; i < old.L; i++) {
        const g = r.gates.find((x) => x.layerIndex === i + 1);
        near(g.Fsingle, old.gates[i].Fsingle, 1e-12, `aluminum F L${i + 1}`);
      }
    },
  },
  {
    name: 'N09 不会把不同 Runners/Branches 平均或合并：两个 Runner 下游重量保持独立',
    fn: () => {
      const r = runVerticalNetwork(customNetwork());
      assert(r.ok, r.error);
      const R1 = r.runners.find((x) => x.id === 'R1');
      const R2 = r.runners.find((x) => x.id === 'R2');
      near(R1.weightKg, 4.2, 1e-12);
      near(R2.weightKg, 0.3, 1e-12);
      assert(R1.weightKg !== R2.weightKg, 'not averaged');
      assert(R1.castingIds.join(',') !== R2.castingIds.join(','), 'distinct casting sets');
    },
  },
  {
    name: 'N10 缺少 t 且无法推荐/没有铸件 → MISSING_INPUT，不伪造面积',
    fn: () => {
      const empty = createDefaultVerticalNetwork();
      empty.castings = []; empty.ingates = []; empty.branches = [];
      const r = runVerticalNetwork(empty);
      assert(r.ok, r.error);
      assert(r.overallStatus === VG_NET_STATUS.MISSING_INPUT, 'empty status');
      assert(r.gates.length === 0, 'no gates');
      const noTime = customNetwork();
      noTime.settings.wallMm = 0;
      const chk = validateVerticalNetwork(noTime);
      assert(!chk.ok, 'invalid wall rejected');
    },
  },
  {
    name: 'N11a 几何不成立（A≤C/2）时 gate 与整体 BLOCKED，面积为空而不是假正式结果',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      net.settings.position = 'bottom'; net.settings.cbMm = 600; // A 135/260 → H<0
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'overall blocked');
      assert(r.gates.every((g) => g.status === VG_NET_STATUS.BLOCKED), 'gates blocked');
      assert(r.gates.every((g) => g.Fsingle == null), 'no fake area');
      assert(r.limits.some((x) => x.id === 'N-GATE-BLOCKED'), 'invalid-H blocked limitation');
    },
  },
  {
    name: 'N11 中入/底入 H 由 A 与 B/C 派生；不同层使用各自 H',
    fn: () => {
      const net = customNetwork();
      net.settings.position = 'bottom'; net.settings.cbMm = 100;
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      near(r.gates.find((g) => g.castingId === 'C1').H, 135 - 50, 1e-12, 'C1 H');
      near(r.gates.find((g) => g.castingId === 'C4').H, 260 - 50, 1e-12, 'C4 H');
      assert(r.layers.find((l) => l.id === 'L1').H === 85, 'layer H');
    },
  },
  {
    name: 'N11b 下游重量与需求流量逐级守恒：ΣRunner=Source，ΣQ=Q_source',
    fn: () => {
      const r = runVerticalNetwork(customNetwork());
      assert(r.ok, r.error);
      const sumG = r.runners.reduce((a, x) => a + x.weightKg, 0);
      const sumQ = r.runners.reduce((a, x) => a + x.demandFlowKgS, 0);
      near(sumG, r.source.weightKg, 1e-12, 'G conservation');
      near(sumQ, r.source.demandFlowKgS, 1e-12, 'Q conservation');
      const segG = r.segments.filter((x) => x.runnerId === 'R1').reduce((a, x) => a + x.weightKg, 0);
      near(segG, r.runners.find((x) => x.id === 'R1').weightKg, 1e-12, 'segment sum');
    },
  },
  {
    name: 'N12 自由结构只支持 p/d/m；不加压适配明确拒绝',
    fn: () => {
      assert(VG_NET_SYSTEMS.join(',') === 'pressurized,decompressed,mixed', 'systems');
      const ad = adaptLegacyVerticalNetwork({ ...LEGACY, system: 'nonpressurized' });
      assert(ad.ok === false, 'nonpressurized rejected');
      const net = createDefaultVerticalNetwork();
      net.settings.system = 'nonpressurized';
      assert(validateVerticalNetwork(net).ok === false, 'validation');
    },
  },
  {
    name: 'N13 状态计数与限制清单：整体不被包装为正式合格；固定面积/上游/F5-F7 均披露',
    fn: () => {
      const r = runVerticalNetwork(customNetwork());
      assert(r.ok, r.error);
      assert(r.statusCounts[VG_NET_STATUS.UNVERIFIED] >= 1, 'unverified counted');
      assert(r.limits.some((x) => x.id === 'FREE-UPSTREAM'), 'upstream limitation');
      assert(r.limits.some((x) => x.id === 'FIXED-SPLIT'), 'split limitation');
      assert(r.limits.some((x) => x.id === 'F567'), 'F5/F6/F7 limitation');
      assert(r.limits.some((x) => x.id === 'COMMON-GEOMETRY'), 'common geometry limitation');
      assert(r.limits.some((x) => x.id === 'P-UPSTREAM'), 'pressurized limitation');
      assert(r.gates.every((g) => g.status === VG_NET_STATUS.CALCULATED), 'gates only formal part');
    },
  },
  {
    name: 'N14 旧默认引擎公开函数与结果未被本模块改写（基线 F4/ gate 逐值）',
    fn: () => {
      const r = runVerticalGating(LEGACY);
      near(r.gates[0].Fsingle, 31.20763914077354, 1e-12, 'legacy gate 1');
      near(r.runnerSegs[0].Fstd, 168.75, 1e-12, 'legacy F4');
      near(r.cup.nTotalMold, 12, 1e-12, 'legacy pieces');
    },
  },
  {
    name: 'N15 Runner 固定面积：两层 H 无效、一层有效时必须阻断，不得给 REFERENCE',
    fn: () => {
      const net = fixedHNetwork({ cb: 600, fixedAreas: [fixedRunner()] });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      assert(r.layers.map((x) => Number.isFinite(x.H)).join(',') === 'false,false,true', 'H pattern');
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, 'partial invalid H must block runner');
      assert(fa.blocked === true && fa.capacityKg === null, 'no capacity / blocked');
      assert(fa.H === null, 'no partial min H');
      assert(fa.short === false && fa.missing === false, 'geometry failure, not short/missing');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'overall blocked');
    },
  },
  {
    name: 'N15a Runner 固定面积：仅一层 H 无效也必须阻断',
    fn: () => {
      const net = fixedHNetwork({ cb: 300, fixedAreas: [fixedRunner()] });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, 'one invalid H blocks runner');
      assert(fa.capacityKg === null && fa.H === null && fa.blocked, 'no capacity');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'overall blocked');
    },
  },
  {
    name: 'N15b Runner 固定面积：全部 H 有效时仍取全部 H 的最小值，容量数值不变',
    fn: () => {
      const net = fixedHNetwork({ cb: 100, fixedAreas: [fixedRunner()] });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.REFERENCE, 'all valid remains reference');
      assert(fa.blocked === false && fa.short === false && fa.missing === false, 'not blocked');
      assert(fa.H === 85, 'minimum valid H');
      near(fa.capacityKg, 24.91768772241321, 1e-12, 'capacity unchanged');
      near(fa.weightKg, 4.2, 1e-12, 'downstream G unchanged');
      assert(r.overallStatus === VG_NET_STATUS.UNVERIFIED, 'overall unverified');
    },
  },
  {
    name: 'N15c Runner 固定面积：所有 H 无效时保持 BLOCKED/空容量',
    fn: () => {
      const net = fixedHNetwork({ cb: 800, fixedAreas: [fixedRunner()] });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, 'all invalid blocked');
      assert(fa.capacityKg === null && fa.blocked && fa.H === null, 'no capacity');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'overall blocked');
    },
  },
  {
    name: 'N15d 不同 Runner 的 Segment 集合不同：无效集合阻断，有效集合仍可参考',
    fn: () => {
      const net = fixedHNetwork({
        cb: 600,
        runnerLayers: { R1: [1, 2, 3], R2: [3] },
        branchLayers: { R1: [1, 2, 3], R2: [3] },
        fixedAreas: [fixedRunner('FA-R1', 'R1'), fixedRunner('FA-R2', 'R2')],
      });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const r1 = r.fixedAreas.find((x) => x.id === 'FA-R1');
      const r2 = r.fixedAreas.find((x) => x.id === 'FA-R2');
      assert(r1.capacityStatus === VG_NET_STATUS.BLOCKED && r1.capacityKg === null, 'R1 invalid blocked');
      assert(r2.capacityStatus === VG_NET_STATUS.REFERENCE, 'R2 valid reference');
      near(r2.capacityKg, 24.91768772241321, 1e-12, 'R2 capacity unchanged');
      assert(r2.H === 85 && r2.weightKg === 1.4, 'R2 uses own valid segment/G');
    },
  },
  {
    name: 'N15e Segment/Branch/Ingate 固定面积原有 H 行为不变',
    fn: () => {
      const net = fixedHNetwork({
        cb: 600,
        fixedAreas: [
          { id: 'FA-S', targetKind: 'segment', targetId: 'R1-S1', geometryMm2: 1000 },
          { id: 'FA-B', targetKind: 'branch', targetId: 'R1-B1', geometryMm2: 1000 },
          { id: 'FA-I', targetKind: 'ingate', targetId: 'R1-B1-I1', geometryMm2: 1000 },
        ],
      });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      for (const id of ['FA-S', 'FA-B', 'FA-I']) {
        const fa = r.fixedAreas.find((x) => x.id === id);
        assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, `${id} blocked`);
        assert(fa.capacityKg === null && fa.blocked === true, `${id} no capacity`);
      }
    },
  },
  {
    name: 'N15f 无效 H 的空层不能被 Runner 固定面积自动排除',
    fn: () => {
      const net = fixedHNetwork({
        cb: 600,
        branchLayers: { R1: [3] },
        fixedAreas: [fixedRunner()],
      });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const fa = r.fixedAreas[0];
      assert(fa.capacityStatus === VG_NET_STATUS.BLOCKED, 'empty invalid layers must block runner');
      assert(fa.capacityKg === null && fa.H === null && fa.blocked === true, 'no filtered H');
      assert(r.overallStatus === VG_NET_STATUS.BLOCKED, 'overall blocked by runner target');
    },
  },
  {
    name: 'N15g 全部 H 有效时容量不足/设计上下限判定保持原样',
    fn: () => {
      const net = fixedHNetwork({
        cb: 100,
        fixedAreas: [
          fixedRunner('FA-SHORT', 'R1', { geometryMm2: 1 }),
          fixedRunner('FA-LIMIT', 'R1', { designLimit: { kind: 'max', areaMm2: 100 } }),
        ],
      });
      const r = runVerticalNetwork(net);
      assert(r.ok, r.error);
      const short = r.fixedAreas.find((x) => x.id === 'FA-SHORT');
      const limit = r.fixedAreas.find((x) => x.id === 'FA-LIMIT');
      near(short.capacityKg, 0.02491768772241321, 1e-12, 'short capacity unchanged');
      assert(short.short === true && short.blocked === true && short.capacityStatus === VG_NET_STATUS.BLOCKED, 'short remains blocked');
      near(limit.capacityKg, 24.91768772241321, 1e-12, 'limit capacity unchanged');
      assert(limit.designLimitOk === false && limit.blocked === true && limit.capacityStatus === VG_NET_STATUS.BLOCKED, 'design limit remains blocked');
      assert(limit.short === false, 'limit is not capacity-short');
    },
  },
  {
    name: 'N16 自由结构自动s下限2mm；手动1mm和逐Ingate保留',
    fn: () => {
      assert(recommendIngateSFree(5) === 2 && recommendIngateSFree(10) === 2, 'free auto floor');
      assert(recommendIngateSFree(0) === null, 'invalid wall no fake recommendation');
      const auto = createDefaultVerticalNetwork();
      auto.settings = { ...auto.settings, wallMm: 10, sIngate: null, t: 4, mIngate: 0.5 };
      const ar = runVerticalNetwork(auto);
      assert(ar.ok, ar.error);
      assert(ar.sBase === 2, `auto sBase=${ar.sBase}`);
      assert(ar.gates.every((g) => g.sMm === 2), 'auto gate s=2');
      const manual = createDefaultVerticalNetwork();
      manual.settings = { ...manual.settings, wallMm: 10, sIngate: 1, t: 4, mIngate: 0.5 };
      const mr = runVerticalNetwork(manual);
      assert(mr.ok, mr.error);
      assert(mr.sBase === 1 && mr.gates.every((g) => g.sMm === 1), 'manual 1mm preserved');
      const per = createDefaultVerticalNetwork();
      per.settings = { ...per.settings, wallMm: 10, sIngate: null, t: 4, mIngate: 0.5 };
      per.ingates[0].sMm = 1;
      const pr = runVerticalNetwork(per);
      assert(pr.ok, pr.error);
      assert(pr.gates[0].sMm === 1 && pr.gates[1].sMm === 2, 'per-ingate override preserved');
    },
  },
];
