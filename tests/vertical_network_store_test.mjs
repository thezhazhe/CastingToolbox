// ============================================================
// 自由结构 Network · 本地草稿 / JSON 交换 / 版本校验测试
// 只验证持久化层；计算口径由 vertical_network_test.mjs 和既有套件覆盖。
// ============================================================
import {
  VG_NETWORK_SCHEMA, VG_NETWORK_SCHEMA_VERSION, VG_NETWORK_DRAFT_KEY,
  toVerticalNetworkDocument, serializeVerticalNetworkDocument,
  parseVerticalNetworkDocument, validateVerticalNetworkDocument,
  saveVerticalNetworkDraft, loadVerticalNetworkDraft, clearVerticalNetworkDraft,
  createVerticalNetworkExport, verticalNetworkFilename,
} from '../js/model/verticalGatingNetworkStore.js';
import { createDefaultVerticalNetwork, runVerticalNetwork } from '../calcs/verticalGatingNetwork.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const throws = (fn, re) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert(err && (!re || re.test(err.message)), `expected throw ${re || ''}: ${err && err.message}`);
};
const clone = (x) => JSON.parse(JSON.stringify(x));

class MemStorage {
  constructor() { this.m = new Map(); this.failWrite = false; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { if (this.failWrite) throw new Error('quota'); this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

const richNetwork = () => {
  const n = createDefaultVerticalNetwork();
  n.settings = {
    ...n.settings, material: '铝合金', system: 'pressurized', position: 'bottom',
    wallMm: 18, t: 5.5, moldSpeed: 420, yieldRate: 0.72,
    sIngate: 2.5, mIngate: 0.4, mRunner: 0.65, cbMm: 90,
  };
  n.layers = [
    { id: 'L1', index: 1, aMm: 120 },
    { id: 'L2', index: 2, aMm: 280 },
  ];
  n.runners = [{ id: 'R1', label: '左侧' }, { id: 'R2', label: '右侧' }];
  n.segments = [
    { id: 'R1-S1', runnerId: 'R1', layerId: 'L1' },
    { id: 'R1-S2', runnerId: 'R1', layerId: 'L2' },
    { id: 'R2-S1', runnerId: 'R2', layerId: 'L1' },
  ];
  n.branches = [
    { id: 'B1', segmentId: 'R1-S1' }, { id: 'B2', segmentId: 'R1-S2' },
    { id: 'B3', segmentId: 'R2-S1' },
  ];
  n.castings = [
    { id: 'C1', branchId: 'B1', weightKg: 1.2 },
    { id: 'C2', branchId: 'B2', weightKg: 0.8 },
    { id: 'C3', branchId: 'B3', weightKg: 2.0 },
  ];
  n.ingates = [
    { id: 'I1', branchId: 'B1', castingId: 'C1' },
    { id: 'I2', branchId: 'B2', castingId: 'C2', sMm: 2.5 },
    { id: 'I3', branchId: 'B3', castingId: 'C3' },
  ];
  n.fixedAreas = [
    { id: 'FA1', targetKind: 'runner', targetId: 'R1', geometryMm2: 500, designLimit: null },
    { id: 'FA2', targetKind: 'segment', targetId: 'R2-S1', geometryMm2: 120, designLimit: { kind: 'min', areaMm2: 100 } },
  ];
  return n;
};

export const tests = [
  {
    name: 'S01 序列化：schema/version/data，只含输入，不保存派生结果；可完整回读',
    fn: () => {
      const n = richNetwork();
      const doc = toVerticalNetworkDocument(n, { savedAt: '2026-11-23T00:00:00.000Z' });
      assert(doc.schema === VG_NETWORK_SCHEMA, 'schema');
      assert(doc.schemaVersion === VG_NETWORK_SCHEMA_VERSION, 'version');
      assert(Object.keys(doc.data).sort().join(',') === 'branches,castings,fixedAreas,ingates,layers,runners,segments,settings', 'data keys');
      assert(!('result' in doc.data) && !('H' in doc.data.settings), 'no derived fields');
      const text = JSON.stringify(doc);
      const back = parseVerticalNetworkDocument(text, { mode: 'exchange' });
      assert(back.ok, back.error);
      assert(JSON.stringify(back.network.settings) === JSON.stringify({ ...n.settings }), 'settings roundtrip');
      assert(JSON.stringify(back.network.castings) === JSON.stringify(n.castings), 'castings roundtrip');
      assert(JSON.stringify(back.network.fixedAreas) === JSON.stringify(n.fixedAreas), 'fixed roundtrip');
    },
  },
  {
    name: 'S02 未知字段：Network / settings / 对象 / document 均明确拒绝，不静默丢弃',
    fn: () => {
      const n = richNetwork();
      n.settings.extra = 1;
      throws(() => toVerticalNetworkDocument(n), /未知字段/);
      const n2 = richNetwork(); n2.extra = 1;
      throws(() => toVerticalNetworkDocument(n2), /未知字段/);
      const doc = toVerticalNetworkDocument(richNetwork());
      doc.data.castings[0].extra = 1;
      assert(validateVerticalNetworkDocument(doc, { mode: 'draft' }).issues.some((x) => x.code === 'UNKNOWN_FIELD'), 'nested unknown');
      const doc2 = toVerticalNetworkDocument(richNetwork()); doc2.extra = 1;
      assert(validateVerticalNetworkDocument(doc2, { mode: 'draft' }).code === 'INVALID_DOCUMENT', 'document unknown');
    },
  },
  {
    name: 'S03 本地草稿：保存/读取；不完整输入可保存（draft），文件导入（exchange）拒绝不完整输入',
    fn: () => {
      const st = new MemStorage();
      const n = createDefaultVerticalNetwork();
      n.castings[0].weightKg = null;
      n.layers[0].aMm = null;
      const save = saveVerticalNetworkDraft(n, { storage: st, savedAt: '2026-11-23T00:00:00Z' });
      assert(save.ok, save.error);
      const load = loadVerticalNetworkDraft({ storage: st });
      assert(load.status === 'ok', load.status + ':' + load.error);
      assert(load.network.castings[0].weightKg === null && load.network.layers[0].aMm === null, 'incomplete values preserved');
      const exchange = parseVerticalNetworkDocument(st.getItem(VG_NETWORK_DRAFT_KEY), { mode: 'exchange' });
      assert(exchange.ok === false, 'exchange rejects incomplete');
      const exportBad = createVerticalNetworkExport(n);
      assert(exportBad.ok === false, 'export rejects incomplete');
    },
  },
  {
    name: 'S04 本地草稿损坏/不支持版本：返回错误、不删除原始字符串；清除才删除',
    fn: () => {
      const st = new MemStorage();
      st.setItem(VG_NETWORK_DRAFT_KEY, '{bad json');
      const bad = loadVerticalNetworkDraft({ storage: st });
      assert(bad.status === 'corrupt' && bad.raw === '{bad json', 'corrupt preserved');
      assert(st.getItem(VG_NETWORK_DRAFT_KEY) === '{bad json', 'not overwritten');
      const doc = toVerticalNetworkDocument(createDefaultVerticalNetwork());
      doc.schemaVersion = 2;
      st.setItem(VG_NETWORK_DRAFT_KEY, JSON.stringify(doc));
      const unsupported = loadVerticalNetworkDraft({ storage: st });
      assert(unsupported.status === 'unsupported', 'unsupported status');
      assert(st.getItem(VG_NETWORK_DRAFT_KEY).includes('"schemaVersion":2'), 'raw preserved');
      const cleared = clearVerticalNetworkDraft({ storage: st });
      assert(cleared.ok && st.getItem(VG_NETWORK_DRAFT_KEY) == null, 'clear');
    },
  },
  {
    name: 'S05 写入失败不破坏旧草稿；读取不可用有明确状态',
    fn: () => {
      const st = new MemStorage();
      const n = createDefaultVerticalNetwork();
      assert(saveVerticalNetworkDraft(n, { storage: st }).ok, 'initial save');
      const old = st.getItem(VG_NETWORK_DRAFT_KEY);
      st.failWrite = true;
      const changed = clone(n);
      changed.settings.t = 5;
      const fail = saveVerticalNetworkDraft(changed, { storage: st });
      assert(fail.ok === false && /保存/.test(fail.error), 'write failure');
      assert(st.getItem(VG_NETWORK_DRAFT_KEY) === old, 'old draft retained');
      const unavailable = loadVerticalNetworkDraft({ storage: null });
      assert(unavailable.status === 'unavailable', 'unavailable');
      const saveUnavailable = saveVerticalNetworkDraft(n, { storage: null });
      assert(saveUnavailable.ok === false && saveUnavailable.code === 'STORAGE_UNAVAILABLE', 'save unavailable');
    },
  },
  {
    name: 'S06 JSON 导入拒绝：错误 JSON / schema / 版本 / 重复 ID / 错误父级 / 缺字段 / 非法数值',
    fn: () => {
      const base = toVerticalNetworkDocument(richNetwork());
      const checks = [];
      checks.push(parseVerticalNetworkDocument('{bad', { mode: 'exchange' }));
      checks.push(parseVerticalNetworkDocument('', { mode: 'exchange' }));
      const wrongSchema = clone(base); wrongSchema.schema = 'other'; checks.push(parseVerticalNetworkDocument(JSON.stringify(wrongSchema)));
      const future = clone(base); future.schemaVersion = 99; checks.push(parseVerticalNetworkDocument(JSON.stringify(future)));
      const old = clone(base); old.schemaVersion = 0; checks.push(parseVerticalNetworkDocument(JSON.stringify(old)));
      const dup = clone(base); dup.data.branches.push({ ...dup.data.branches[0] }); checks.push(parseVerticalNetworkDocument(JSON.stringify(dup)));
      const parent = clone(base); parent.data.branches[0].segmentId = 'MISSING'; checks.push(parseVerticalNetworkDocument(JSON.stringify(parent)));
      const missing = clone(base); delete missing.data.castings[0].weightKg; checks.push(parseVerticalNetworkDocument(JSON.stringify(missing)));
      const badNum = clone(base); badNum.data.castings[0].weightKg = '1.2'; checks.push(parseVerticalNetworkDocument(JSON.stringify(badNum)));
      for (const c of checks) assert(c.ok === false, 'must reject');
      assert(checks[0].code === 'INVALID_JSON', 'json code');
      assert(checks[2].code === 'SCHEMA_MISMATCH', 'schema code');
      assert(checks[3].code === 'UNSUPPORTED_VERSION', 'future version');
      assert(checks.some((x) => x.issues?.some((y) => y.code === 'DUPLICATE_ID')), 'duplicate id');
      assert(checks.some((x) => x.issues?.some((y) => y.code === 'BAD_PARENT')), 'bad parent');
      assert(checks.some((x) => x.issues?.some((y) => y.code === 'MISSING_FIELD')), 'missing field');
      assert(checks.some((x) => x.issues?.some((y) => y.code === 'INVALID_NUMBER')), 'invalid number');
    },
  },
  {
    name: 'S07 导出：必须完整有效；导出 JSON 无结果字段，文件名可识别，可再导入',
    fn: () => {
      const n = richNetwork();
      const out = createVerticalNetworkExport(n, { savedAt: '2026-11-23T00:00:00Z' });
      assert(out.ok, out.error);
      assert(/垂直造型线自由结构_\d{8}_\d{4}\.json/.test(out.filename), out.filename);
      const parsed = JSON.parse(out.text);
      assert(parsed.schema === VG_NETWORK_SCHEMA && parsed.schemaVersion === 1, 'schema');
      assert(parsed.data.castings.length === 3 && !('result' in parsed), 'data only');
      const back = parseVerticalNetworkDocument(out.text, { mode: 'exchange' });
      assert(back.ok && back.network.castings.length === 3, 're-import');
      assert(verticalNetworkFilename(new Date(2026, 10, 23, 9, 5)).includes('20261123_0905'), 'filename date');
    },
  },
  {
    name: 'S09 导出/导入后重新计算结果与导出前一致（状态、单口面积、需求、固定容量）',
    fn: () => {
      const n = richNetwork();
      const before = runVerticalNetwork(n);
      const out = createVerticalNetworkExport(n, { savedAt: '2026-11-23T00:00:00Z' });
      assert(out.ok, out.error);
      const back = parseVerticalNetworkDocument(out.text, { mode: 'exchange' });
      assert(back.ok, back.error);
      const after = runVerticalNetwork(back.network);
      assert(after.ok && after.overallStatus === before.overallStatus, 'overall status');
      assert(after.gates.length === before.gates.length, 'gate count');
      for (let i = 0; i < before.gates.length; i++) {
        const a = before.gates[i], b = after.gates[i];
        assert(a.castingId === b.castingId && a.status === b.status, `gate identity ${i}`);
        assert(Math.abs(a.Fsingle - b.Fsingle) <= 1e-12, `Fsingle ${i}`);
      }
      assert(after.totals.weightKg === before.totals.weightKg, 'total weight');
      assert(after.fixedAreas.length === before.fixedAreas.length, 'fixed count');
      for (let i = 0; i < before.fixedAreas.length; i++) {
        const a = before.fixedAreas[i], b = after.fixedAreas[i];
        assert(a.id === b.id && a.capacityStatus === b.capacityStatus, `fixed status ${i}`);
        assert(Math.abs((a.capacityKg || 0) - (b.capacityKg || 0)) <= 1e-12, `fixed capacity ${i}`);
      }
    },
  },
  {
    name: 'S08 draft 结构关系仍需校验：错误父级/重复 ID 不能作为本地草稿恢复',
    fn: () => {
      const st = new MemStorage();
      const doc = toVerticalNetworkDocument(createDefaultVerticalNetwork());
      doc.data.branches[0].segmentId = 'NOPE';
      st.setItem(VG_NETWORK_DRAFT_KEY, JSON.stringify(doc));
      const load = loadVerticalNetworkDraft({ storage: st });
      assert(load.status === 'corrupt', 'bad relations rejected');
      assert(st.getItem(VG_NETWORK_DRAFT_KEY) === JSON.stringify(doc), 'raw retained');
    },
  },
  {
    name: 'S10 历史铜合金 JSON/草稿保持材料，不映射成其他材料',
    fn: () => {
      const n = richNetwork();
      n.settings.material = '铜合金';
      const doc = toVerticalNetworkDocument(n, { savedAt: '2026-11-27T00:00:00.000Z' });
      const back = parseVerticalNetworkDocument(JSON.stringify(doc), { mode: 'exchange' });
      assert(back.ok, back.error);
      assert(back.network.settings.material === '铜合金', 'copper retained');
      const st = new MemStorage();
      assert(saveVerticalNetworkDraft(n, { storage: st, savedAt: '2026-11-27T00:00:00.000Z' }).ok, 'save copper draft');
      const restored = loadVerticalNetworkDraft({ storage: st });
      assert(restored.status === 'ok' && restored.network.settings.material === '铜合金', 'restore copper draft');
    },
  },
];
