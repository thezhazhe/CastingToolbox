// ============================================================
// 垂直造型线自由结构 · 产品重量 / Branch 数量数据层测试
// 只验证纯数据模块与现有引擎的衔接；不改 JSON schema、不重算旧链。
// ============================================================
import {
  createDefaultVerticalNetwork, validateVerticalNetwork, runVerticalNetwork,
  adaptLegacyVerticalNetwork,
} from '../calcs/verticalGatingNetwork.js';
import {
  WEIGHT_MODE, inspectWeightMode, nextNetworkId, branchCastings, branchQuantity,
  setBranchQuantity, applyUniformProductWeight, unifyCastingWeights,
} from '../js/model/verticalGatingNetworkQuantity.js';
import {
  serializeVerticalNetworkDocument, parseVerticalNetworkDocument,
} from '../js/model/verticalGatingNetworkStore.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, eps = 1e-12, msg = '') => assert(Math.abs(a - b) <= eps, `${msg} |${a}-${b}|>${eps}`);
const clone = (x) => JSON.parse(JSON.stringify(x));

const LEGACY = {
  mat: '灰铸铁', system: 'pressurized', Gc: 0.7, wallMm: 20, moldSpeed: 480,
  H: [135, 260, 385], n: [2, 2, 2], t: 4, sIngate: 3,
  mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7,
};

/** B1/B3 同层共 10 件，B2 在第二层 2 件：12 件 / 8.4 kg。 */
function threeBranchNetwork() {
  const net = createDefaultVerticalNetwork();
  net.branches.push({ id: 'B3', segmentId: 'R1-S1' });
  assert(setBranchQuantity(net, 'R1-S1-B1', 4, { weightKg: 0.7 }).ok, 'B1 to 4');
  assert(setBranchQuantity(net, 'R1-S2-B1', 2, { weightKg: 0.7 }).ok, 'B2 to 2');
  assert(setBranchQuantity(net, 'B3', 6, { weightKg: 0.7 }).ok, 'B3 to 6');
  return net;
}

const ingateForCasting = (net, castingId) => net.ingates.find((ig) => ig.castingId === castingId);

export const tests = [
  {
    name: 'Q01 模式推导：默认统一 0.7；空结构为空；严格数值不同即混合',
    fn: () => {
      const d = createDefaultVerticalNetwork();
      const u = inspectWeightMode(d);
      assert(u.mode === WEIGHT_MODE.UNIFORM && u.productWeightKg === 0.7 && u.castingCount === 2, 'default uniform');

      const empty = createDefaultVerticalNetwork();
      empty.castings = []; empty.ingates = []; empty.branches = [];
      const e = inspectWeightMode(empty);
      assert(e.mode === WEIGHT_MODE.EMPTY && e.productWeightKg == null && e.castingCount === 0, 'empty mode');

      const mixed = createDefaultVerticalNetwork();
      mixed.castings[0].weightKg = 0.7000000001;
      const m = inspectWeightMode(mixed);
      assert(m.mode === WEIGHT_MODE.MIXED && m.productWeightKg == null, 'no approximate comparison');
      assert(m.distinctWeights === 2 && m.minWeightKg === 0.7, 'mixed range');
    },
  },
  {
    name: 'Q02 单 Branch 多件：4 件 × 0.7 = 2.8 kg，Casting/Ingate 一一对应',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      const r = setBranchQuantity(net, 'R1-S1-B1', 4, { weightKg: 0.7 });
      assert(r.ok && r.changed && r.count === 4, 'quantity result');
      const cs = branchCastings(net, 'R1-S1-B1');
      assert(cs.length === 4 && cs.every((c) => c.weightKg === 0.7), 'four castings at 0.7');
      assert(cs.reduce((a, c) => a + c.weightKg, 0) === 2.8, 'branch weight');
      for (const c of cs) {
        const igs = net.ingates.filter((ig) => ig.castingId === c.id);
        assert(igs.length === 1 && igs[0].branchId === c.branchId, `one ingate for ${c.id}`);
      }
      assert(validateVerticalNetwork(net).ok, 'structure valid');
      const out = runVerticalNetwork(net);
      assert(out.ok && out.totals.castingCount === 5, 'engine total includes other branch');
      near(out.totals.weightKg, 3.5, 1e-12, 'engine total weight');
      const b = out.branches.find((x) => x.id === 'R1-S1-B1');
      near(b.weightKg, 2.8, 1e-12, 'engine branch weight');
    },
  },
  {
    name: 'Q03 多 Branch 不同数量：4/2/6，总重 8.4 kg，各分支独立 2.8/1.4/4.2',
    fn: () => {
      const net = threeBranchNetwork();
      assert(validateVerticalNetwork(net).ok, 'valid');
      const out = runVerticalNetwork(net);
      assert(out.ok && out.totals.castingCount === 12, '12 castings');
      near(out.totals.weightKg, 8.4, 1e-12, '8.4 kg');
      near(out.source.weightKg, 8.4, 1e-12, 'source G');
      near(out.source.demandFlowKgS, 8.4 / out.t, 1e-12, 'Q');
      const b1 = out.branches.find((x) => x.id === 'R1-S1-B1');
      const b2 = out.branches.find((x) => x.id === 'R1-S2-B1');
      const b3 = out.branches.find((x) => x.id === 'B3');
      near(b1.weightKg, 2.8, 1e-12, 'B1');
      near(b2.weightKg, 1.4, 1e-12, 'B2');
      near(b3.weightKg, 4.2, 1e-12, 'B3');
      const s1 = out.segments.find((x) => x.id === 'R1-S1');
      near(s1.weightKg, 7.0, 1e-12, 'segment L1');
      assert(out.gates.length === 12, '12 gates');
      assert(out.gates.every((g) => g.weightKg === 0.7), 'all gate weights 0.7');
      const l1 = out.gates.filter((g) => g.layerIndex === 1);
      const l2 = out.gates.filter((g) => g.layerIndex === 2);
      assert(l1.length === 10 && l2.length === 2, 'gate counts per layer');
      assert(new Set(l1.map((g) => g.Fsingle)).size === 1 && new Set(l2.map((g) => g.Fsingle)).size === 1, 'same weight/H gives same gate area');
    },
  },
  {
    name: 'Q04 增加数量：保留原 Casting/Ingate ID，只新增缺少记录',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      setBranchQuantity(net, 'R1-S1-B1', 4, { weightKg: 0.7 });
      const beforeC = branchCastings(net, 'R1-S1-B1').map((c) => c.id);
      const beforeI = branchCastings(net, 'R1-S1-B1').map((c) => ingateForCasting(net, c.id).id);
      const otherC = net.castings.filter((c) => c.branchId !== 'R1-S1-B1').map((c) => c.id);
      const r = setBranchQuantity(net, 'R1-S1-B1', 6, { weightKg: 0.7 });
      assert(r.ok && r.addedCastingIds.length === 2 && r.addedIngateIds.length === 2, 'two added');
      const after = branchCastings(net, 'R1-S1-B1');
      assert(after.slice(0, 4).map((c) => c.id).join(',') === beforeC.join(','), 'existing casting IDs retained');
      assert(after.slice(0, 4).map((c) => ingateForCasting(net, c.id).id).join(',') === beforeI.join(','), 'existing ingate IDs retained');
      assert(after.slice(4).map((c) => c.id).join(',') === r.addedCastingIds.join(','), 'new IDs reported');
      assert(net.castings.filter((c) => c.branchId !== 'R1-S1-B1').map((c) => c.id).join(',') === otherC.join(','), 'other branch untouched');
      assert(new Set(net.castings.map((c) => c.id)).size === net.castings.length, 'unique casting IDs');
      assert(new Set(net.ingates.map((ig) => ig.id)).size === net.ingates.length, 'unique ingate IDs');
      assert(validateVerticalNetwork(net).ok, 'valid after add');
    },
  },
  {
    name: 'Q05 减少数量：只删目标 Branch 末尾，保留剩余 ID，不影响其他 Branch',
    fn: () => {
      const net = threeBranchNetwork();
      const b1Before = branchCastings(net, 'R1-S1-B1').map((c) => c.id);
      const b3Before = branchCastings(net, 'B3').map((c) => c.id);
      const allBefore = clone(net);
      const r = setBranchQuantity(net, 'R1-S1-B1', 2, { weightKg: 0.7 });
      assert(r.ok && r.removedCastingIds.length === 2 && r.removedIngateIds.length === 2, 'two removed');
      assert(branchCastings(net, 'R1-S1-B1').map((c) => c.id).join(',') === b1Before.slice(0, 2).join(','), 'remaining IDs stable');
      assert(branchCastings(net, 'B3').map((c) => c.id).join(',') === b3Before.join(','), 'other branch untouched');
      for (const cid of r.removedCastingIds) {
        assert(!net.castings.some((c) => c.id === cid), 'removed casting absent');
        assert(!net.ingates.some((ig) => ig.castingId === cid), 'removed ingate absent');
      }
      assert(net.branches.length === allBefore.branches.length, 'branches retained');
      assert(validateVerticalNetwork(net).ok, 'valid after remove');
      const out = runVerticalNetwork(net);
      near(out.totals.weightKg, 8.4 - 2 * 0.7, 1e-12, 'total weight drops exactly 1.4 kg');
    },
  },
  {
    name: 'Q06 数量 0：不生成 Casting/Ingate，Branch 保留，引擎按缺失输入处理',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      net.branches.push({ id: 'B0', segmentId: 'R1-S1' });
      setBranchQuantity(net, 'B0', 3, { weightKg: 0.7 });
      assert(branchCastings(net, 'B0').length === 3, 'seed 3');
      const r = setBranchQuantity(net, 'B0', 0, { weightKg: 0.7 });
      assert(r.ok && branchCastings(net, 'B0').length === 0, 'zero');
      assert(!net.ingates.some((ig) => ig.branchId === 'B0'), 'no ingate');
      assert(net.branches.some((b) => b.id === 'B0'), 'branch retained');
      assert(validateVerticalNetwork(net).ok, 'valid structure');
      const out = runVerticalNetwork(net);
      assert(out.ok && out.overallStatus === 'MISSING_INPUT', 'empty branch remains missing input');
    },
  },
  {
    name: 'Q07 固定面积引用待删除 Ingate：整次数量减少被拒绝，数据和约束不变',
    fn: () => {
      const net = threeBranchNetwork();
      const cs = branchCastings(net, 'R1-S1-B1');
      const lastC = cs[cs.length - 1];
      const ig = ingateForCasting(net, lastC.id);
      net.fixedAreas.push({ id: 'FA-KEEP', targetKind: 'ingate', targetId: ig.id, geometryMm2: 100 });
      const before = clone(net);
      const r = setBranchQuantity(net, 'R1-S1-B1', 2, { weightKg: 0.7 });
      assert(r.ok === false && r.code === 'FIXED_AREA_REFERENCE', 'blocked');
      assert(r.blockedFixedAreas.length === 1 && r.blockedFixedAreas[0].id === 'FA-KEEP', 'constraint disclosed');
      assert(JSON.stringify(net) === JSON.stringify(before), 'no data mutation at all');
      assert(net.fixedAreas.some((fa) => fa.id === 'FA-KEEP'), 'fixed constraint retained');
    },
  },
  {
    name: 'Q08 固定面积未引用待删除 Ingate：数量减少正常执行且约束保留',
    fn: () => {
      const net = threeBranchNetwork();
      const firstC = branchCastings(net, 'R1-S1-B1')[0];
      const ig = ingateForCasting(net, firstC.id);
      net.fixedAreas.push({ id: 'FA-SAFE', targetKind: 'ingate', targetId: ig.id, geometryMm2: 100 });
      const r = setBranchQuantity(net, 'R1-S1-B1', 2, { weightKg: 0.7 });
      assert(r.ok, 'reduce allowed');
      assert(net.fixedAreas.some((fa) => fa.id === 'FA-SAFE'), 'unrelated fixed constraint retained');
      assert(net.ingates.some((x) => x.id === ig.id), 'referenced ingate retained');
      assert(validateVerticalNetwork(net).ok, 'valid');
    },
  },
  {
    name: 'Q09 修改统一产品重量：批量更新全部 Casting，总重/Q/单口面积一致，不重复计入',
    fn: () => {
      const net = threeBranchNetwork();
      const r = applyUniformProductWeight(net, 0.8);
      assert(r.ok && r.count === 12, '12 updated');
      assert(net.castings.every((c) => c.weightKg === 0.8), 'all 0.8');
      const out = runVerticalNetwork(net);
      assert(out.ok && out.totals.castingCount === 12, 'count unchanged');
      near(out.totals.weightKg, 9.6, 1e-12, '12 × 0.8');
      near(out.source.weightKg, 9.6, 1e-12, 'source');
      near(out.branches.find((x) => x.id === 'B3').weightKg, 4.8, 1e-12, 'B3');
      near(out.source.demandFlowKgS, 9.6 / out.t, 1e-12, 'Q from total once');
      assert(out.gates.every((g) => g.weightKg === 0.8), 'gate weight updated');
      assert(inspectWeightMode(net).mode === WEIGHT_MODE.UNIFORM && inspectWeightMode(net).productWeightKg === 0.8, 'still uniform');
    },
  },
  {
    name: 'Q10 混合重量保护：统一输入拒绝覆盖；显式统一后全部更新',
    fn: () => {
      const net = threeBranchNetwork();
      net.castings[0].weightKg = 0.75;
      const before = clone(net);
      const r = applyUniformProductWeight(net, 0.9);
      assert(r.ok === false && r.code === 'MIXED_MODE', 'uniform rejected');
      assert(JSON.stringify(net) === JSON.stringify(before), 'mixed weights untouched');
      const u = unifyCastingWeights(net, 0.9);
      assert(u.ok && u.count === 12 && u.weightKg === 0.9, 'explicit unify');
      assert(net.castings.every((c) => c.weightKg === 0.9), 'all 0.9');
      assert(inspectWeightMode(net).mode === WEIGHT_MODE.UNIFORM, 'mode becomes uniform');
      const out = runVerticalNetwork(net);
      near(out.totals.weightKg, 10.8, 1e-12, '12 × 0.9');
    },
  },
  {
    name: 'Q11 非法输入：重量 0/负数、数量非整数/负数均拒绝且不改数据',
    fn: () => {
      const net = threeBranchNetwork();
      const before = clone(net);
      for (const bad of [0, -1, 'x', null]) {
        const r = applyUniformProductWeight(net, bad);
        assert(r.ok === false, `weight ${bad} rejected`);
      }
      for (const bad of [-1, 1.5, 'x', null]) {
        const r = setBranchQuantity(net, 'R1-S1-B1', bad, { weightKg: 0.7 });
        assert(r.ok === false, `quantity ${bad} rejected`);
      }
      const rr = setBranchQuantity(net, 'B3', 7, { weightKg: 0 });
      assert(rr.ok === false && rr.code === 'WEIGHT_REQUIRED', 'positive weight required when adding');
      assert(JSON.stringify(net) === JSON.stringify(before), 'all invalid attempts no-op');
    },
  },
  {
    name: 'Q12 ID 生成与现有规则一致且全局唯一：多次插入/删除后仍无碰撞',
    fn: () => {
      const net = createDefaultVerticalNetwork();
      const ids = new Set([...net.castings.map((x) => x.id), ...net.ingates.map((x) => x.id)]);
      const nextC = nextNetworkId(net, 'C');
      const nextI = nextNetworkId(net, 'I');
      assert(!ids.has(nextC) && !ids.has(nextI), 'new IDs are unique');
      for (let i = 0; i < 5; i++) {
        setBranchQuantity(net, 'R1-S1-B1', 2 + i, { weightKg: 0.7 });
        setBranchQuantity(net, 'R1-S1-B1', 1, { weightKg: 0.7 });
      }
      assert(new Set(net.castings.map((c) => c.id)).size === net.castings.length, 'casting IDs unique');
      assert(new Set(net.ingates.map((ig) => ig.id)).size === net.ingates.length, 'ingate IDs unique');
      assert(validateVerticalNetwork(net).ok, 'valid after repeated churn');
    },
  },
  {
    name: 'Q13 旧模板载入：统一 Gc 自然识别为统一模式，各 Branch 数量正确',
    fn: () => {
      const ad = adaptLegacyVerticalNetwork(LEGACY);
      assert(ad.ok, ad.error);
      const info = inspectWeightMode(ad.network);
      assert(info.mode === WEIGHT_MODE.UNIFORM && info.productWeightKg === 0.7, 'legacy uniform 0.7');
      assert(ad.network.branches.every((b) => branchQuantity(ad.network, b.id) === 2), 'legacy n=2 per branch');
      const r = runVerticalNetwork(ad.network);
      assert(r.totals.castingCount === 12, '12 pieces');
      near(r.totals.weightKg, 8.4, 1e-12, '8.4 kg');
    },
  },
  {
    name: 'Q14 JSON 往返：统一模式不新增字段，12 件/8.4 kg 与模式恢复',
    fn: () => {
      const net = threeBranchNetwork();
      const text = serializeVerticalNetworkDocument(net, { savedAt: '2026-01-01T00:00:00.000Z' });
      const doc = JSON.parse(text);
      assert(!('productWeightKg' in doc.data) && !('weightMode' in doc.data), 'no schema augmentation');
      assert(doc.data.castings.length === 12, 'individual castings retained');
      const parsed = parseVerticalNetworkDocument(text, { mode: 'exchange' });
      assert(parsed.ok, parsed.error);
      const info = inspectWeightMode(parsed.network);
      assert(info.mode === WEIGHT_MODE.UNIFORM && info.productWeightKg === 0.7, 'uniform restored');
      const out = runVerticalNetwork(parsed.network);
      assert(out.ok && out.totals.castingCount === 12, 'count restored');
      near(out.totals.weightKg, 8.4, 1e-12, 'weight restored');
    },
  },
  {
    name: 'Q15 混合重量 JSON 往返：保留每个 Casting 原始重量，不自动统一',
    fn: () => {
      const net = threeBranchNetwork();
      const weights = net.castings.map((c, i) => 0.5 + i * 0.01);
      net.castings.forEach((c, i) => { c.weightKg = weights[i]; });
      const before = inspectWeightMode(net);
      const text = serializeVerticalNetworkDocument(net);
      const parsed = parseVerticalNetworkDocument(text, { mode: 'exchange' });
      assert(parsed.ok, parsed.error);
      const after = inspectWeightMode(parsed.network);
      assert(after.mode === WEIGHT_MODE.MIXED && after.productWeightKg == null, 'mixed preserved');
      assert(parsed.network.castings.map((c) => c.weightKg).join(',') === weights.join(','), 'weights retained');
      assert(after.distinctWeights === before.distinctWeights, 'distinct count retained');
    },
  },
  {
    name: 'Q16 计算结果前后对照：12 件/8.4 kg/t=4s，单口面积与固定面积校核不变',
    fn: () => {
      const net = threeBranchNetwork();
      net.settings.t = 4;
      net.settings.sIngate = 3;
      net.settings.mIngate = 0.5;
      const r = runVerticalNetwork(net);
      assert(r.ok && r.t === 4, 't');
      assert(r.totals.castingCount === 12, 'count');
      near(r.totals.weightKg, 8.4, 1e-12, 'G');
      near(r.source.demandFlowKgS, 2.1, 1e-12, 'Q');
      const ref = createDefaultVerticalNetwork();
      ref.settings.t = 4;
      ref.settings.sIngate = 3;
      ref.settings.mIngate = 0.5;
      const refR = runVerticalNetwork(ref);
      const refL1 = refR.gates.find((g) => g.layerIndex === 1).Fsingle;
      const refL2 = refR.gates.find((g) => g.layerIndex === 2).Fsingle;
      const g1 = r.gates.find((g) => g.layerIndex === 1);
      const g2 = r.gates.find((g) => g.layerIndex === 2);
      near(g1.Fsingle, refL1, 1e-12, 'L1 gate area matches same casting/t/H reference');
      near(g2.Fsingle, refL2, 1e-12, 'L2 gate area matches same casting/t/H reference');
      assert(r.gates.filter((g) => g.layerIndex === 1).every((g) => g.Fsingle === g1.Fsingle), 'same layer/gate basis unchanged');
      const fixedNet = threeBranchNetwork();
      fixedNet.settings.t = 4; fixedNet.settings.sIngate = 3; fixedNet.settings.mIngate = 0.5;
      fixedNet.fixedAreas = [{ id: 'FA-R1', targetKind: 'runner', targetId: 'R1', geometryMm2: 1000 }];
      const f = runVerticalNetwork(fixedNet).fixedAreas.find((x) => x.id === 'FA-R1');
      assert(f && f.weightKg === 8.4 && f.capacityStatus === 'REFERENCE', 'fixed capacity uses 8.4 kg downstream, unchanged');
      assert(validateVerticalNetwork(fixedNet).ok, 'valid fixed structure');
    },
  },
  {
    name: 'Q17 数量增加沿用明确重量：不产生孤儿 Ingate，不影响固定面积目标',
    fn: () => {
      const net = threeBranchNetwork();
      const anchor = net.ingates[0].id;
      net.fixedAreas = [{ id: 'FA-IG', targetKind: 'ingate', targetId: anchor, geometryMm2: 100 }];
      const beforeFixed = clone(net.fixedAreas);
      assert(setBranchQuantity(net, 'B3', 8, { weightKg: 0.7 }).ok, 'increase');
      assert(JSON.stringify(net.fixedAreas) === JSON.stringify(beforeFixed), 'fixed constraints untouched');
      assert(net.ingates.every((ig) => net.castings.some((c) => c.id === ig.castingId)), 'no orphan ingates');
      assert(net.castings.every((c) => net.ingates.filter((ig) => ig.castingId === c.id).length === 1), 'exactly one ingate per casting');
      assert(validateVerticalNetwork(net).ok, 'valid');
    },
  },
];
