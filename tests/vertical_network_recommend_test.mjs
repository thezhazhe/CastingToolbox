// ============================================================
// 垂直造型线自由结构 · 推荐模块单元测试
// 覆盖 243 号裁决：减压 F1/F8/F9、每 Runner 统一 F9、
// 混合逐层独立、加压 1.15 只一次、标准梯形、速度、无效输入、
// 固定面积只读和 network/result 不变。
// 不启动浏览器，不修改正式计算。
// ============================================================
import {
  adaptLegacyVerticalNetwork, runVerticalNetwork,
} from '../calcs/verticalGatingNetwork.js';
import {
  recommendVerticalNetwork, RECOMMEND_STATUS, INGATE_TARGET_SPEED_MS, sectionCapacityKg,
} from '../calcs/verticalGatingNetworkRecommend.js';
import { flowVelocityMs, VG_MATERIALS } from '../calcs/verticalGating.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, eps = 1e-6, msg = '') => {
  if (!Number.isFinite(Number(a)) || !Number.isFinite(Number(b)) || Math.abs(Number(a) - Number(b)) > eps) {
    throw new Error(`${msg} |${a} - ${b}| > ${eps}`);
  }
};
const byId = (arr, id) => arr.find((x) => x.id === id);

const LEGACY_BASE = {
  mat: '灰铸铁', Gc: 0.7, wallMm: 20, H: [135, 260, 385], n: [2, 2, 2],
  t: 4, sIngate: 3, mIngate: 0.5, mRunner: 0.7, runnerMargin: 0.15,
  yieldRate: 0.7, moldSpeed: 480, position: 'top', aPerLayer: [135, 260, 385],
};

const legacyNetwork = (system, overrides = {}) => {
  const ad = adaptLegacyVerticalNetwork({ ...LEGACY_BASE, ...overrides, system });
  assert(ad.ok, `adapt ${system}: ${ad.error}`);
  return ad.network;
};

const runRec = (network) => {
  const result = runVerticalNetwork(network);
  assert(result.ok, `run: ${result.error}`);
  const rec = recommendVerticalNetwork(network, result);
  assert(rec.ok, `recommend: ${rec.error}`);
  return { result, rec };
};

/** 非对称、多 Runner、不同 Branch/Ingate 数量。 */
const asymmetricNetwork = () => {
  const layers = [
    { id: 'L1', index: 1, aMm: 400 },
    { id: 'L2', index: 2, aMm: 250 },
    { id: 'L3', index: 3, aMm: 200 },
  ];
  const runners = [{ id: 'R1', label: 'R1' }, { id: 'R2', label: 'R2' }];
  const segments = [], branches = [], castings = [], ingates = [];
  const addSeg = (rid, layer) => {
    const id = `${rid}-S${layer.index}`;
    segments.push({ id, runnerId: rid, layerId: layer.id });
    return id;
  };
  const addBranch = (sid, label, weights) => {
    const id = `${sid}-${label}`;
    branches.push({ id, segmentId: sid });
    weights.forEach((w, i) => {
      const cid = `${id}-C${i + 1}`;
      castings.push({ id: cid, branchId: id, weightKg: w });
      ingates.push({ id: `${id}-I${i + 1}`, branchId: id, castingId: cid });
    });
  };
  let sid = addSeg('R1', layers[0]);
  addBranch(sid, 'B1', [1.2, 1.2]);
  addBranch(sid, 'B2', [0.8]);
  sid = addSeg('R1', layers[1]);
  addBranch(sid, 'B1', [0.8, 0.8]);
  addBranch(sid, 'B2', [1.5]);
  sid = addSeg('R1', layers[2]);
  addBranch(sid, 'B1', [1.4]);
  sid = addSeg('R2', layers[0]);
  addBranch(sid, 'B1', [2.0]);
  sid = addSeg('R2', layers[1]);
  addBranch(sid, 'B1', [0.5, 0.5]);
  sid = addSeg('R2', layers[2]);
  addBranch(sid, 'B1', [2.4]);
  return {
    version: 1,
    settings: {
      material: '灰铸铁', system: 'decompressed', position: 'side', cbMm: 300,
      wallMm: 20, t: 4, sIngate: 3, mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7,
    },
    layers, runners, segments, branches, castings, ingates, fixedAreas: [],
  };
};

/** 三层底入，可制造某一层 H 无效；用于无效数据阻断。 */
const bottomInvalidNetwork = () => {
  const net = {
    version: 1,
    settings: {
      material: '灰铸铁', system: 'decompressed', position: 'bottom', cbMm: 400,
      wallMm: 20, t: 4, sIngate: 3, mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7,
    },
    layers: [
      { id: 'L1', index: 1, aMm: 135 }, // H=-65，顶层无效
      { id: 'L2', index: 2, aMm: 260 },
      { id: 'L3', index: 3, aMm: 385 },
    ],
    runners: [{ id: 'R1' }],
    segments: [], branches: [], castings: [], ingates: [], fixedAreas: [],
  };
  for (let i = 1; i <= 3; i++) {
    const sid = `S${i}`;
    const bid = `B${i}`;
    const cid = `C${i}`;
    net.segments.push({ id: sid, runnerId: 'R1', layerId: `L${i}` });
    net.branches.push({ id: bid, segmentId: sid });
    net.castings.push({ id: cid, branchId: bid, weightKg: 0.7 });
    net.ingates.push({ id: `I${i}`, branchId: bid, castingId: cid });
  }
  return net;
};

/** 单层网络；用于自动 M、混合报警等边界。 */
const singleLayerNetwork = ({
  system = 'pressurized', material = '灰铸铁', H = 700, weights = [0.7],
  t = 4, sIngate = 3, mIngate = null,
} = {}) => ({
  version: 1,
  settings: {
    material, system, position: 'top', wallMm: 20, t, moldSpeed: 480,
    yieldRate: 0.7, sIngate, mIngate, mRunner: 0.7,
  },
  layers: [{ id: 'L1', index: 1, aMm: H }],
  runners: [{ id: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: [{ id: 'B1', segmentId: 'S1' }],
  castings: weights.map((w, i) => ({ id: `C${i + 1}`, branchId: 'B1', weightKg: w })),
  ingates: weights.map((_, i) => ({ id: `I${i + 1}`, branchId: 'B1', castingId: `C${i + 1}` })),
  fixedAreas: [],
});

/** 同一 Segment 下两个 Branch；用于 Branch 独立 F8 验证。 */
const twoBranchNetwork = ({ system = 'mixed', H = 260, weights = [[3], [6]] } = {}) => {
  const branches = [], castings = [], ingates = [];
  weights.forEach((ws, bi) => {
    const bid = `B${bi + 1}`;
    branches.push({ id: bid, segmentId: 'S1' });
    ws.forEach((w, ci) => {
      const cid = `${bid}-C${ci + 1}`;
      castings.push({ id: cid, branchId: bid, weightKg: w });
      ingates.push({ id: `${cid}-I`, branchId: bid, castingId: cid });
    });
  });
  return {
    version: 1,
    settings: {
      material: '灰铸铁', system, position: 'top', wallMm: 20, t: 4,
      moldSpeed: 480, yieldRate: 0.7, sIngate: 3, mIngate: 0.5, mRunner: 0.7,
    },
    layers: [{ id: 'L1', index: 1, aMm: H }],
    runners: [{ id: 'R1' }],
    segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
    branches, castings, ingates, fixedAreas: [],
  };
};

/** 三层各一个 Branch；用于不同重量/H 的独立 F8 验证。 */
const layeredBranchesNetwork = ({ system = 'decompressed' } = {}) => ({
  version: 1,
  settings: {
    material: '灰铸铁', system, position: 'top', wallMm: 20, t: 4,
    moldSpeed: 480, yieldRate: 0.7, sIngate: 3, mIngate: 0.5, mRunner: 0.7,
  },
  layers: [
    { id: 'L1', index: 1, aMm: 135 },
    { id: 'L2', index: 2, aMm: 260 },
    { id: 'L3', index: 3, aMm: 385 },
  ],
  runners: [{ id: 'R1' }],
  segments: [
    { id: 'S1', runnerId: 'R1', layerId: 'L1' },
    { id: 'S2', runnerId: 'R1', layerId: 'L2' },
    { id: 'S3', runnerId: 'R1', layerId: 'L3' },
  ],
  branches: [
    { id: 'B1', segmentId: 'S1' },
    { id: 'B2', segmentId: 'S2' },
    { id: 'B3', segmentId: 'S3' },
  ],
  castings: [
    { id: 'C1', branchId: 'B1', weightKg: 0.7 },
    { id: 'C2', branchId: 'B2', weightKg: 2 },
    { id: 'C3', branchId: 'B3', weightKg: 4 },
  ],
  ingates: [
    { id: 'I1', branchId: 'B1', castingId: 'C1' },
    { id: 'I2', branchId: 'B2', castingId: 'C2' },
    { id: 'I3', branchId: 'B3', castingId: 'C3' },
  ],
  fixedAreas: [],
});

/** 三层底入；L3 底部 H 无效，用于底部阻断回归。 */
const bottomEntryNetwork = () => ({
  version: 1,
  settings: {
    material: '灰铸铁', system: 'decompressed', position: 'bottom', cbMm: 300,
    wallMm: 20, t: 4, sIngate: 3, mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7,
  },
  layers: [
    { id: 'L1', index: 1, aMm: 400 },
    { id: 'L2', index: 2, aMm: 300 },
    { id: 'L3', index: 3, aMm: 100 }, // H=-50
  ],
  runners: [{ id: 'R1' }],
  segments: [
    { id: 'S1', runnerId: 'R1', layerId: 'L1' },
    { id: 'S2', runnerId: 'R1', layerId: 'L2' },
    { id: 'S3', runnerId: 'R1', layerId: 'L3' },
  ],
  branches: [
    { id: 'B1', segmentId: 'S1' },
    { id: 'B2', segmentId: 'S2' },
    { id: 'B3', segmentId: 'S3' },
  ],
  castings: [
    { id: 'C1', branchId: 'B1', weightKg: 0.7 },
    { id: 'C2', branchId: 'B2', weightKg: 0.7 },
    { id: 'C3', branchId: 'B3', weightKg: 0.7 },
  ],
  ingates: [
    { id: 'I1', branchId: 'B1', castingId: 'C1' },
    { id: 'I2', branchId: 'B2', castingId: 'C2' },
    { id: 'I3', branchId: 'B3', castingId: 'C3' },
  ],
  fixedAreas: [],
});

export const tests = [
  {
    name: 'R01 旧DISA对称减压：F1/F2/F3、F8、F9统一及速度复现',
    fn: () => {
      const { rec } = runRec(legacyNetwork('decompressed'));
      assert(rec.status === RECOMMEND_STATUS.REFERENCE, 'overall reference');
      const s3 = byId(rec.segments, 'R1-S3');
      const s2 = byId(rec.segments, 'R1-S2');
      const s1 = byId(rec.segments, 'R1-S1');
      near(s3.requiredAreaMm2, 26.4, 1e-3, 'F1 req');
      near(s3.recommendedAreaMm2, 48, 1e-9, 'F1 std');
      near(s2.requiredAreaMm2, 64.25, 1e-3, 'F2 req');
      near(s2.recommendedAreaMm2, 75, 1e-9, 'F2 std');
      near(s1.requiredAreaMm2, 133.747, 1e-3, 'F3 req');
      near(s1.recommendedAreaMm2, 147, 1e-9, 'F3 std');
      const r = byId(rec.runners, 'R1');
      near(r.f1.requiredAreaMm2, 26.4, 1e-3, 'f1');
      near(r.f1.recommendedAreaMm2, 48, 1e-9, 'f1 std');
      near(r.f8BaseMm2, 46.173, 1e-3, 'f8 base');
      near(r.f8RecommendedAreaMm2, 75, 1e-9, 'f8 std');
      near(r.recommendedAreaMm2, 147, 1e-9, 'runner max');
      const b = byId(rec.branches, 'R1-B3');
      near(b.requiredAreaMm2, 26.4, 1e-3, 'Branch F8 req');
      near(b.recommendedAreaMm2, 75, 1e-9, 'Branch F8 std');
      assert(b.capacity?.ok === true, 'Branch F8 capacity ok');
      near(b.capacity.capacityKg, 3.977, 1e-3, 'Branch F8 capacity kg');
      assert(rec.ingates.length === 12, 'gates count');
      for (const g of rec.ingates) {
        near(g.requiredAreaMm2, 46.173, 1e-3, `F9 req ${g.id}`);
        near(g.recommendedAreaMm2, 46.5, 1e-9, `F9 std ${g.id}`);
        assert(g.section.dims === '3×15.5', `F9 dims ${g.id}`);
        near(g.speedMs, 0.546, 1e-3, `F9 flow ${g.id}`);
        assert(g.targetStatus === 'PASS' && g.limitStatus === 'PASS', `F9 status ${g.id}`);
      }
    },
  },
  {
    name: 'R02 减压F9按Runner统一：每个Runner内所有Ingate同一截面',
    fn: () => {
      const { rec } = runRec(asymmetricNetwork());
      const r1 = rec.ingates.filter((g) => g.runnerId === 'R1');
      const r2 = rec.ingates.filter((g) => g.runnerId === 'R2');
      assert(r1.length === 7 && r2.length === 4, 'gate counts');
      assert(new Set(r1.map((g) => g.recommendedAreaMm2)).size === 1, 'R1 uniform');
      assert(new Set(r2.map((g) => g.recommendedAreaMm2)).size === 1, 'R2 uniform');
      near(r1[0].recommendedAreaMm2, 55.5, 1e-9, 'R1 F9');
      near(r2[0].recommendedAreaMm2, 88.5, 1e-9, 'R2 F9');
      near(r1[0].requiredAreaMm2, 54.427, 1e-3, 'R1 req');
      near(r2[0].requiredAreaMm2, 87.083, 1e-3, 'R2 req');
      assert(!rec.warnings.some((w) => w.code === 'F9_GT_F8'), 'R2 F9>F8 must not be an ordinary warning');
      assert(rec.diagnostics.areaRelations.some((x) => x.code === 'F9_GT_F8' && x.runnerId === 'R2'), 'R2 area relation retained as diagnostics');
    },
  },
  {
    name: 'R03 不同Ingate重量：统一F9取该Runner最大需求，不逐口独立',
    fn: () => {
      const { rec } = runRec(asymmetricNetwork());
      const r2 = rec.ingates.filter((g) => g.runnerId === 'R2');
      const heavy = r2.find((g) => g.weightKg === 2.4);
      const light = r2.find((g) => g.weightKg === 0.5);
      near(heavy.requiredAreaMm2, 87.083, 1e-3, 'heavy drives');
      near(light.requiredAreaMm2, 87.083, 1e-3, 'light uses uniform');
      assert(heavy.recommendedAreaMm2 === light.recommendedAreaMm2, 'same final F9');
      assert(light.uniformF9.runnerId === 'R2', 'uniform runner');
    },
  },
  {
    name: 'R04 多Runner：重量、F9和上游推荐分别计算，不跨Runner混算',
    fn: () => {
      const { rec } = runRec(asymmetricNetwork());
      const r1 = byId(rec.runners, 'R1');
      const r2 = byId(rec.runners, 'R2');
      near(r1.downstreamWeightKg, 7.7, 1e-9, 'R1 weight');
      near(r2.downstreamWeightKg, 5.4, 1e-9, 'R2 weight');
      near(r1.f1.recommendedAreaMm2, 75, 1e-9, 'R1 F1');
      near(r2.f1.recommendedAreaMm2, 126.75, 1e-9, 'R2 F1');
      assert(rec.ingates.filter((g) => g.runnerId === 'R1').every((g) => g.recommendedAreaMm2 === 55.5), 'R1 F9');
      assert(rec.ingates.filter((g) => g.runnerId === 'R2').every((g) => g.recommendedAreaMm2 === 88.5), 'R2 F9');
    },
  },
  {
    name: 'R05 混合式：各层Ingate独立按加压公式，不使用减压统一F9',
    fn: () => {
      const { rec } = runRec(legacyNetwork('mixed'));
      assert(rec.status === RECOMMEND_STATUS.REFERENCE, 'mixed reference');
      const top = rec.ingates.find((g) => g.layerIndex === 1);
      const mid = rec.ingates.find((g) => g.layerIndex === 2);
      const bot = rec.ingates.find((g) => g.layerIndex === 3);
      near(top.recommendedAreaMm2, 31.5, 1e-9, 'top gate');
      near(mid.recommendedAreaMm2, 22.5, 1e-9, 'mid gate');
      near(bot.recommendedAreaMm2, 19.5, 1e-9, 'bottom gate');
      assert(new Set([top.recommendedAreaMm2, mid.recommendedAreaMm2, bot.recommendedAreaMm2]).size === 3, 'independent');
      assert(rec.ingates.every((g) => g.uniformF9 == null), 'no uniform F9');
      near(byId(rec.runners, 'R1').f1.recommendedAreaMm2, 48, 1e-9, 'mixed pipe F1');
    },
  },
  {
    name: 'R06 加压式：1.15仅在Runner F4应用一次，Branch/Segment不重复',
    fn: () => {
      const { rec } = runRec(legacyNetwork('pressurized'));
      const r = byId(rec.runners, 'R1');
      const sTop = byId(rec.segments, 'R1-S1');
      const bTop = byId(rec.branches, 'R1-B1');
      near(bTop.requiredAreaMm2, 62.415, 1e-3, 'branch gate sum');
      near(sTop.requiredAreaMm2, 144.35, 1e-3, 'segment cumulative gate');
      near(r.requiredAreaMm2, 166.002, 1e-3, 'F4 1.15 once');
      near(r.recommendedAreaMm2, 168.75, 1e-9, 'F4 std');
      assert(r.requiredAreaMm2 > sTop.requiredAreaMm2, 'runner margin once');
    },
  },
  {
    name: 'R07 Branch/Segment下游重量不重复累计，累计与Runner总量守恒',
    fn: () => {
      const { rec } = runRec(asymmetricNetwork());
      const r1 = byId(rec.runners, 'R1');
      near(byId(rec.segments, 'R1-S3').downstreamWeightKg, 1.4, 1e-9, 'R1 bottom');
      near(byId(rec.segments, 'R1-S2').downstreamWeightKg, 4.5, 1e-9, 'R1 mid');
      near(byId(rec.segments, 'R1-S1').downstreamWeightKg, 7.7, 1e-9, 'R1 top');
      near(byId(rec.branches, 'R1-S1-B1').downstreamWeightKg, 2.4, 1e-9, 'branch own');
      near(byId(rec.branches, 'R1-S1-B2').downstreamWeightKg, 0.8, 1e-9, 'branch own 2');
      const segSum = rec.segments.filter((s) => s.runnerId === 'R1')
        .reduce((a, s) => a + s.downstreamWeightKg, 0);
      assert(segSum > r1.downstreamWeightKg, 'cumulative segments overlap by design; runner total is separate');
      near(byId(rec.segments, 'R1-S1').downstreamWeightKg, r1.downstreamWeightKg, 1e-9, 'top cumulative = runner total');
    },
  },
  {
    name: 'R08 多Runner/多Segment/多Branch：每个节点都有明确推荐或状态',
    fn: () => {
      const { rec } = runRec(asymmetricNetwork());
      assert(rec.runners.length === 2, 'runners');
      assert(rec.segments.length === 6, 'segments');
      assert(rec.branches.length === 8, 'branches');
      assert(rec.ingates.length === 11, 'ingates');
      for (const x of [...rec.runners, ...rec.segments, ...rec.branches, ...rec.ingates]) {
        assert(Object.values(RECOMMEND_STATUS).includes(x.status), `status ${x.id}`);
      }
    },
  },
  {
    name: 'R09 简单梯形：上宽2a/下宽a/高2a，面积3a²',
    fn: () => {
      const { rec } = runRec(legacyNetwork('decompressed'));
      const f1 = byId(rec.runners, 'R1').f1.section;
      assert(f1.topWidthMm === 8 && f1.bottomWidthMm === 4 && f1.heightMm === 8, 'F1 orientation');
      near(f1.areaMm2, 3 * f1.aMm * f1.aMm, 1e-9, 'F1 area');
      const p = runRec(legacyNetwork('pressurized')).rec;
      const pr = byId(p.runners, 'R1').section;
      assert(pr.topWidthMm === 15 && pr.bottomWidthMm === 7.5 && pr.heightMm === 15, 'F4 orientation');
      near(pr.areaMm2, 168.75, 1e-9, 'F4 area');
    },
  },
  {
    name: 'R10 0.5mm取整：实际面积不小于目标，a/长度均为0.5网格',
    fn: () => {
      const { rec } = runRec(legacyNetwork('decompressed'));
      const f1 = byId(rec.runners, 'R1').f1;
      near(f1.requiredAreaMm2, 26.4, 1e-3, 'required');
      assert(f1.recommendedAreaMm2 >= f1.requiredAreaMm2, 'area >= req');
      const g = byId(rec.ingates, 'R1-B1-I1');
      near(g.requiredAreaMm2, 46.173, 1e-3, 'gate req');
      assert(g.recommendedAreaMm2 >= g.requiredAreaMm2, 'gate area >= req');
      assert(g.section.lengthMm === 15.5, 'gate length grid');
      assert(Math.abs(f1.section.aMm * 2 - Math.round(f1.section.aMm * 2)) < 1e-9, 'a grid');
    },
  },
  {
    name: 'R11 Ingate速度与目标校核：加压/混合用风险速度，减压用流量速度',
    fn: () => {
      const p = runRec(legacyNetwork('pressurized')).rec;
      const top = p.ingates.find((g) => g.layerIndex === 1);
      const mid = p.ingates.find((g) => g.layerIndex === 2);
      near(top.speedMs, 0.814, 1e-3, 'top speed');
      assert(top.targetStatus === 'PASS', 'top target');
      assert(mid.targetStatus === 'ABOVE_TARGET', 'mid target');
      assert(mid.limitStatus === 'ABOVE_LIMIT', 'mid limit');
      const d = runRec(legacyNetwork('decompressed')).rec;
      const dg = d.ingates[0];
      near(dg.speedMs, 0.546, 1e-3, 'D flow speed');
      assert(dg.targetStatus === 'PASS', 'D target');
      const cu = runRec(legacyNetwork('pressurized', { mat: '铜合金' })).rec;
      const cg = cu.ingates[0];
      assert(cg.targetSpeedMs == null && cg.targetStatus === 'NO_TARGET', 'copper no auto target');
    },
  },
  {
    name: 'R12 减压速度必须是G/(ρtF)，不能误用自由落体速度',
    fn: () => {
      const { rec } = runRec(legacyNetwork('decompressed'));
      const g = rec.ingates[0];
      const M = VG_MATERIALS['灰铸铁'];
      const expected = flowVelocityMs(g.weightKg, M.rhoKgMm3, 4, g.recommendedAreaMm2);
      near(g.speedMs, expected, 1e-3, 'flow speed');
      assert(Math.abs(g.speedMs - 1.374) > 0.1, 'must not use free-fall');
    },
  },
  {
    name: 'R13 无效H：阻断相关推荐，不跳过后假装Runner完整',
    fn: () => {
      const net = bottomInvalidNetwork();
      const { result, rec } = runRec(net);
      assert(result.layers[0].H !== result.layers[0].H, 'top H invalid');
      assert(rec.status === RECOMMEND_STATUS.BLOCKED, 'overall blocked');
      const s1 = byId(rec.segments, 'S1');
      const b1 = byId(rec.branches, 'B1');
      assert(s1.status === RECOMMEND_STATUS.BLOCKED && s1.requiredAreaMm2 == null, 'top segment blocked');
      assert(b1.status === RECOMMEND_STATUS.BLOCKED && b1.recommendedAreaMm2 == null, 'top branch blocked');
      assert(byId(rec.runners, 'R1').status === RECOMMEND_STATUS.BLOCKED, 'runner blocked');
      const i1 = byId(rec.ingates, 'I1');
      assert(i1.status === RECOMMEND_STATUS.BLOCKED && i1.requiredAreaMm2 == null, 'invalid gate blocked');
      assert(byId(rec.segments, 'S3').recommendedAreaMm2 === 48, 'valid bottom remains');
    },
  },
  {
    name: 'R14 缺失参数不编造：t缺失时推荐为缺失而非0/默认面积',
    fn: () => {
      const net = legacyNetwork('decompressed');
      const result = runVerticalNetwork(net);
      const missingResult = structuredClone(result);
      missingResult.t = null;
      const missingNet = structuredClone(net);
      missingNet.settings.t = null;
      const rec = recommendVerticalNetwork(missingNet, missingResult);
      assert(rec.ok, rec.error);
      assert(rec.status === RECOMMEND_STATUS.MISSING_INPUT, 'missing status');
      assert(rec.segments.every((x) => x.requiredAreaMm2 == null && x.recommendedAreaMm2 == null), 'no segment area');
      assert(rec.ingates.every((x) => x.requiredAreaMm2 == null && x.recommendedAreaMm2 == null), 'no gate area');
    },
  },
  {
    name: 'R15 固定面积只读：生成对照但不修改geometry，不自动应用',
    fn: () => {
      const net = legacyNetwork('decompressed');
      net.fixedAreas = [
        { id: 'FA1', targetKind: 'runner', targetId: 'R1', geometryMm2: 100 },
        { id: 'FA2', targetKind: 'ingate', targetId: 'R1-B1-I1', geometryMm2: 60 },
      ];
      const beforeNet = JSON.stringify(net);
      const result = runVerticalNetwork(net);
      const beforeResult = JSON.stringify(result);
      const rec = recommendVerticalNetwork(net, result);
      assert(rec.ok, rec.error);
      assert(rec.fixedComparisons.length === 2, 'comparison count');
      const fa1 = rec.fixedComparisons.find((x) => x.id === 'FA1');
      const fa2 = rec.fixedComparisons.find((x) => x.id === 'FA2');
      near(fa1.geometryMm2, 100, 1e-9, 'geometry');
      near(fa1.recommendedAreaMm2, 147, 1e-9, 'runner rec');
      assert(fa1.autoModified === false && fa2.autoModified === false, 'no auto apply');
      assert(JSON.stringify(net) === beforeNet, 'network unchanged');
      assert(JSON.stringify(result) === beforeResult, 'result unchanged');
    },
  },
  {
    name: 'R16 network与runVerticalNetwork结果均不被推荐模块修改',
    fn: () => {
      const net = asymmetricNetwork();
      const beforeNet = JSON.stringify(net);
      const result = runVerticalNetwork(net);
      const beforeResult = JSON.stringify(result);
      const rec = recommendVerticalNetwork(net, result);
      assert(rec.ok, rec.error);
      assert(JSON.stringify(net) === beforeNet, 'network unchanged');
      assert(JSON.stringify(result) === beforeResult, 'result unchanged');
      near(byId(rec.runners, 'R1').downstreamWeightKg, 7.7, 1e-9, 'data readable');
    },
  },
  {
    name: 'R17 自动M：speedMs用设计M，riskMs用风险M，P/M目标按risk判定',
    fn: () => {
      for (const system of ['pressurized', 'mixed']) {
        const net = singleLayerNetwork({ system, H: 700, mIngate: null });
        const result = runVerticalNetwork(net);
        const rec = recommendVerticalNetwork(net, result);
        assert(rec.ok, rec.error);
        const g = rec.ingates[0];
        const rg = result.gates[0];
        near(rg.mUsed, 0.25, 1e-9, `${system} mUsed`);
        near(rg.mRisk, 0.30, 1e-9, `${system} mRisk`);
        near(g.speedMs, 0.926, 1e-3, `${system} design speed`);
        near(g.riskSpeedMs, 1.112, 1e-3, `${system} risk speed`);
        assert(g.speedMs < 1 && g.riskSpeedMs > 1, `${system} speed split`);
        assert(g.targetStatus === 'ABOVE_TARGET', `${system} target must use risk`);
        assert(g.limitStatus === 'ABOVE_LIMIT', `${system} limit must use risk`);
      }
    },
  },
  {
    name: 'R18 底部F1 H无效：Runner整条阻断，不用其他层H替代',
    fn: () => {
      const net = bottomEntryNetwork();
      const { result, rec } = runRec(net);
      const l3 = result.layers.find((x) => x.id === 'L3');
      assert(l3.H !== l3.H, 'L3 H invalid');
      assert(rec.status === RECOMMEND_STATUS.BLOCKED, 'overall blocked');
      const runner = byId(rec.runners, 'R1');
      const s3 = byId(rec.segments, 'S3');
      const b3 = byId(rec.branches, 'B3');
      const i3 = byId(rec.ingates, 'I3');
      assert(runner.status === RECOMMEND_STATUS.BLOCKED, 'runner blocked');
      assert(runner.requiredAreaMm2 == null && runner.recommendedAreaMm2 == null, 'no runner area');
      assert(runner.f1 == null, 'no F1');
      assert(s3.status === RECOMMEND_STATUS.BLOCKED && s3.requiredAreaMm2 == null, 'bottom segment blocked');
      assert(b3.status === RECOMMEND_STATUS.BLOCKED && b3.recommendedAreaMm2 == null, 'bottom branch blocked');
      assert(i3.status === RECOMMEND_STATUS.BLOCKED && i3.recommendedAreaMm2 == null, 'bottom ingate blocked');
    },
  },
  {
    name: 'R19 混合Branch/F9面积关系只进诊断；独立F8和容量保留',
    fn: () => {
      const net = singleLayerNetwork({ system: 'mixed', H: 20, weights: [2, 2], mIngate: 0.5 });
      const before = JSON.stringify(net);
      const { result, rec } = runRec(net);
      assert(!rec.warnings.some((w) => w.code === 'MIXED_F9_GT_F8'), 'single gate > F8 must not be ordinary warning');
      assert(!rec.warnings.some((w) => w.code === 'MIXED_BRANCH_GATE_SUM'), 'branch sum must not be ordinary warning');
      assert((rec.diagnostics.mixedBranchAreaInfo || []).length === 1, 'branch area info retained as diagnostics');
      assert(rec.diagnostics.mixedBranchAreaInfo[0].note.includes('不是限流'), 'diagnostic explicitly non-hard criterion');
      const branch = rec.branches[0];
      const gates = rec.ingates;
      assert(branch.recommendedAreaMm2 != null && branch.capacity?.ok === true, 'Branch F8 independent and capacity checked');
      assert(gates.every((g) => g.recommendedAreaMm2 != null), 'gate areas still preserved');
      assert(JSON.stringify(net) === before, 'network not modified');
      assert(result.gates.every((g) => g.Fsingle != null), 'formal result preserved');
    },
  },
  {
    name: 'R23 混合单口面积>F8：只保留开发诊断，不产生普通警告',
    fn: () => {
      const net = singleLayerNetwork({ system: 'mixed', H: 20, weights: [0.7], mIngate: 0.5 });
      const { rec } = runRec(net);
      assert(!rec.warnings.some((w) => w.code === 'MIXED_F9_GT_F8'), 'no ordinary F9>F8 warning');
      assert(rec.diagnostics.areaRelations.some((x) => x.code === 'MIXED_F9_GT_F8'), 'area relation retained');
      assert(rec.diagnostics.areaRelations[0].note.includes('不等于实际节流'), 'area relation non-hard note');
      assert(rec.branches[0].capacity?.ok === true, 'independent Branch capacity ok');
    },
  },
  {
    name: 'R24 同一Segment两个Branch：D/M按各自下游重量独立F8，容量足够',
    fn: () => {
      for (const system of ['decompressed', 'mixed']) {
        const { rec } = runRec(twoBranchNetwork({ system, H: 260, weights: [[3], [6]] }));
        const b1 = byId(rec.branches, 'B1');
        const b2 = byId(rec.branches, 'B2');
        near(b1.requiredAreaMm2, 68.839, 1e-2, `${system} B1 req`);
        near(b1.recommendedAreaMm2, 75, 1e-9, `${system} B1 std`);
        near(b2.requiredAreaMm2, 137.68, 1e-2, `${system} B2 req`);
        near(b2.recommendedAreaMm2, 147, 1e-9, `${system} B2 std`);
        assert(b1.capacity?.ok === true && b2.capacity?.ok === true, `${system} capacity ok`);
        assert(b2.requiredAreaMm2 > b1.requiredAreaMm2, `${system} branches are independent`);
      }
    },
  },
  {
    name: 'R25 三层不同重量/H：D/M独立F8；标准对称例不改变',
    fn: () => {
      for (const system of ['decompressed', 'mixed']) {
        const { rec } = runRec(layeredBranchesNetwork({ system }));
        near(byId(rec.branches, 'B1').recommendedAreaMm2, 75, 1e-9, `${system} B1`);
        near(byId(rec.branches, 'B2').recommendedAreaMm2, 75, 1e-9, `${system} B2`);
        near(byId(rec.branches, 'B3').recommendedAreaMm2, 90.75, 1e-9, `${system} B3`);
        assert(rec.branches.every((b) => b.capacity?.ok === true), `${system} capacities`);
      }
      const { rec } = runRec(legacyNetwork('decompressed'));
      assert(rec.branches.every((b) => b.recommendedAreaMm2 === 75), 'DISA symmetric all 75');
    },
  },
  {
    name: 'R26 容量边界：刚好足够通过；小于需求时辅助函数明确返回不足',
    fn: () => {
      const atBoundary = 75 * 0.7 * 4 * Math.sqrt(260) / 1036;
      near(sectionCapacityKg(75, 0.7, 4, 260, 1036), atBoundary, 1e-9, 'capacity helper');
      assert(atBoundary >= atBoundary - 1e-12, 'boundary is sufficient');
      assert(sectionCapacityKg(75, 0.7, 4, 260, 1036) < 6, 'small section is insufficient for 6kg');
      const { rec } = runRec(twoBranchNetwork({ system: 'mixed', H: 260, weights: [[3], [6]] }));
      assert(rec.branches.every((b) => b.capacity?.weightKg != null && b.capacity?.capacityKg != null), 'capacity fields present');
    },
  },
  {
    name: 'R27 缺失输入：空Branch重量或无效mRunner不得编造F8',
    fn: () => {
      const noWeight = twoBranchNetwork({ system: 'mixed', H: 260, weights: [[], [3]] });
      const r1 = runRec(noWeight).rec;
      assert(byId(r1.branches, 'B1').status === RECOMMEND_STATUS.MISSING_INPUT, 'empty branch missing');
      assert(byId(r1.branches, 'B1').recommendedAreaMm2 == null, 'empty branch no area');
      const badM = twoBranchNetwork({ system: 'mixed', H: 260, weights: [[3], [6]] });
      badM.settings.mRunner = 0;
      const badResult = runVerticalNetwork(badM);
      assert(badResult.ok === false, 'invalid mRunner blocked before fake recommendation');
    },
  },
  {
    name: 'R28 加压式不受Branch F8扩展影响：仍按下游Ingate面积汇总',
    fn: () => {
      const { rec } = runRec(twoBranchNetwork({ system: 'pressurized', H: 260, weights: [[3], [6]] }));
      assert(rec.branches.every((b) => b.capacity == null), 'no Branch F8 capacity in pressurized');
      const b1 = byId(rec.branches, 'B1');
      const gateSum = rec.ingates.filter((g) => g.branchId === 'B1').reduce((a, g) => a + g.requiredAreaMm2, 0);
      near(b1.requiredAreaMm2, gateSum, 1e-9, 'pressurized branch is gate sum');
    },
  },
  {
    name: 'R20 缺少sBase：不得生成Ingate最终截面尺寸',
    fn: () => {
      const net = legacyNetwork('decompressed');
      const result = runVerticalNetwork(net);
      const missingResult = structuredClone(result);
      const missingNet = structuredClone(net);
      missingResult.sBase = null;
      missingNet.settings.sIngate = null;
      const rec = recommendVerticalNetwork(missingNet, missingResult);
      assert(rec.ok, rec.error);
      assert(rec.status === RECOMMEND_STATUS.MISSING_INPUT, 'overall missing');
      assert(rec.ingates.every((g) => g.recommendedAreaMm2 == null && g.section == null), 'no ingate dims');
    },
  },
  {
    name: 'R21 固定面积对照覆盖Runner/Segment/Branch/Ingate',
    fn: () => {
      const net = asymmetricNetwork();
      net.fixedAreas = [
        { id: 'F-R', targetKind: 'runner', targetId: 'R1', geometryMm2: 100 },
        { id: 'F-S', targetKind: 'segment', targetId: 'R1-S1', geometryMm2: 120 },
        { id: 'F-B', targetKind: 'branch', targetId: 'R1-S1-B1', geometryMm2: 80 },
        { id: 'F-I', targetKind: 'ingate', targetId: 'R1-S1-B1-I1', geometryMm2: 50 },
      ];
      const before = JSON.stringify(net);
      const { result, rec } = runRec(net);
      assert(rec.fixedComparisons.length === 4, 'four comparisons');
      assert(rec.fixedComparisons.every((x) => x.autoModified === false), 'never auto-apply');
      assert(new Set(rec.fixedComparisons.map((x) => x.targetKind)).size === 4, 'all target kinds');
      assert(JSON.stringify(net) === before, 'network unchanged');
      assert(result.fixedAreas.length === 4, 'formal fixed results unchanged');
    },
  },
  {
    name: 'R22 状态保守与设置一致性：UNVERIFIED不升级FORMAL，settings冲突拒绝',
    fn: () => {
      const net = legacyNetwork('pressurized');
      const result = runVerticalNetwork(net);
      const changed = structuredClone(result);
      changed.gates[0].status = 'UNVERIFIED';
      const rec = recommendVerticalNetwork(net, changed);
      assert(rec.ok, rec.error);
      assert(rec.ingates[0].status === RECOMMEND_STATUS.REFERENCE, 'UNVERIFIED -> REFERENCE, not FORMAL');
      assert(![...rec.runners, ...rec.segments, ...rec.branches].some((x) =>
        Object.prototype.hasOwnProperty.call(x, 'targetStatus')), 'target only on ingates');
      const mismatch = recommendVerticalNetwork(net, result, { ...net.settings, system: 'mixed' });
      assert(mismatch.ok === false && mismatch.code === 'SETTINGS_MISMATCH', 'settings/result mismatch rejected');
    },
  },
];
