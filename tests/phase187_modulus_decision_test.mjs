// ============================================================
// PHASE187 · C+floor / NO_HOTSPOT 语义回归
// 只验证本次正式改动：已接受热点设计 Mc、UNIFORM 状态、adapter 映射。
// ============================================================
import { generate } from './tools/hotspotGeometryGenerator.mjs';
import { buildMesh } from '../js/engine/mesh3d.js';
import { analyzeHotspotsV3, cFloorDesign } from '../js/engine/v3/hotspotV3.js';
import { toViewResult } from '../js/engine/v3/v3ViewAdapter.js';
import { HS_STATUS, HS_REASON } from '../js/engine/hotspot.js';

const assert = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t, m) => assert(Math.abs(a - b) <= t, `${m}（实际 ${a}，期望 ${b}±${t}）`);

function run(kind, params = {}) {
  const { mesh } = generate(kind, params);
  const geometry = buildMesh(mesh).geometry;
  const v3 = analyzeHotspotsV3(mesh, geometry);
  return { mesh, geometry, v3 };
}

export const tests = [
  {
    name: '187-C1 C+floor 边界：raw<d/3、=、区间、=d、>d',
    fn() {
      near(cFloorDesign(0.5, 3), 1, 1e-12, 'raw<d/3 取下限');
      near(cFloorDesign(1, 3), 1, 1e-12, 'raw=d/3 取 d/3');
      near(cFloorDesign(3, 6), 3, 1e-12, 'd/3<raw<d 取 raw');
      near(cFloorDesign(6, 6), 6, 1e-12, 'raw=d 取 d');
      near(cFloorDesign(9, 6), 6, 1e-12, 'raw>d 取 d');
    },
  },
  {
    name: '187-C2 C+floor 边界：d=0 / d<0 / raw 缺失 / NaN / Infinity 回落 fallback',
    fn() {
      near(cFloorDesign(4, 0, 7), 7, 1e-12, 'd=0');
      near(cFloorDesign(4, -1, 7), 7, 1e-12, 'd<0');
      near(cFloorDesign(null, 6, 7), 7, 1e-12, 'raw null');
      near(cFloorDesign(NaN, 6, 7), 7, 1e-12, 'raw NaN');
      near(cFloorDesign(Infinity, 6, 7), 7, 1e-12, 'raw Infinity');
      near(cFloorDesign(4, null, 7), 7, 1e-12, 'd null');
    },
  },
  {
    name: '187-C3 已接受热点：raw/d/design 同峰、C+floor 生效、adapter mc=design',
    fn() {
      const { v3 } = run('bossOnPlate', { pl: [300, 200, 10], bs: [100, 100, 60] });
      assert(v3.status === HS_STATUS.OK, `应有热点，实际 ${v3.status}`);
      const h = v3.hotspots[0];
      assert(Number.isFinite(h.rawPeakModulus), 'rawPeakModulus 应为有限数');
      assert(Number.isFinite(h.peakDistance) && h.peakDistance > 0, 'peakDistance 应 >0');
      near(h.designModulus, cFloorDesign(h.rawPeakModulus, h.peakDistance), 1e-12, 'design = C+floor(raw,d)');
      assert(h.designModulus >= h.peakModulus - 1e-12, '设计 Mc 不应低于原检测值');
      assert(h.designModulus <= h.peakDistance + 1e-12, '设计 Mc 不应超过 d');
      const view = toViewResult(v3, {});
      near(view.hotspots[0].mc, h.designModulus, 1e-12, 'adapter mc 应为 designModulus');
    },
  },
  {
    name: '187-B1 真均匀：UNIFORM 状态可达，reason 不再是 no_candidate',
    fn() {
      for (const kind of ['uniformCube', 'uniformCylinder', 'uniformPlate']) {
        const { v3 } = run(kind);
        assert(v3.status === HS_STATUS.NO_HOTSPOT, `${kind} 应 NO_HOTSPOT，实际 ${v3.status}`);
        assert(v3.reason === HS_REASON.UNIFORM, `${kind} reason 应为 uniform，实际 ${v3.reason}`);
        assert(v3.debug?.coarse?.uniform === true, `${kind} debug.coarse.uniform 应为 true`);
        assert(v3.debug?.coarse?.noCandidates === false, `${kind} 不应被标成 noCandidates`);
      }
    },
  },
  {
    name: '187-B3 NO_CANDIDATE / REJECTED 状态可被 adapter 保留，不与 UNIFORM 合并',
    fn() {
      for (const reason of [HS_REASON.NO_CANDIDATE, 'rejected']) {
        const view = toViewResult({ status: HS_STATUS.NO_HOTSPOT, reason, hotspots: [], audit: [], metrics: {}, debug: { coarse: {} } }, {});
        assert(view.status === HS_STATUS.NO_HOTSPOT, 'NO_HOTSPOT 状态应保留');
        assert(view.reason === reason, `reason 应保留 ${reason}，实际 ${view.reason}`);
        assert(view.reason !== HS_REASON.UNIFORM, '不得被合并成 UNIFORM');
      }
    },
  },
  {
    name: '187-B2 均匀状态透传 adapter；正常热点路径不受影响',
    fn() {
      const { v3: cube } = run('uniformCube');
      const view = toViewResult(cube, {});
      assert(view.status === HS_STATUS.NO_HOTSPOT, 'adapter 应保留 NO_HOTSPOT');
      assert(view.reason === HS_REASON.UNIFORM, 'adapter 应保留 uniform reason');
      const { v3: boss } = run('bossOnPlate', { pl: [300, 200, 10], bs: [100, 100, 60] });
      assert(boss.status === HS_STATUS.OK, '正常热点应仍 ok');
      assert(boss.hotspots.length === 1, '正常热点数量应保持');
    },
  },
];
