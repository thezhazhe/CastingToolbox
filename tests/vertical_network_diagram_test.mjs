// ============================================================
// 自由结构 · 二维浇道示意图纯函数回归
// 覆盖 Branch 独立 T 接、底入/顶入/中入方向、多 Casting、多 Layer、
// 多 Segment、多 Runner、固定标记和现有 data-node 交互锚点。
// 不启动浏览器；像素级重叠/移动端由浏览器验收覆盖。
// ============================================================
import { verticalNetworkDiagramSvg } from '../js/views/verticalNetworkDiagram.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const count = (svg, re) => (svg.match(re) || []).length;

const base = (over = {}) => ({
  version: 1,
  settings: {
    material: '灰铸铁', system: 'pressurized', position: 'top', wallMm: 20,
    t: 4, moldSpeed: 480, yieldRate: 0.7, sIngate: 3, mIngate: 0.5,
    mRunner: 0.7, cbMm: null, ...(over.settings || {}),
  },
  layers: over.layers || [{ id: 'L1', index: 1, aMm: 260 }],
  runners: over.runners || [{ id: 'R1', label: 'R1' }],
  segments: over.segments || [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: over.branches || [{ id: 'B1', segmentId: 'S1' }],
  castings: over.castings || [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }],
  ingates: over.ingates || [{ id: 'I1', branchId: 'B1', castingId: 'C1' }],
  fixedAreas: over.fixedAreas || [],
});

const branchBoxes = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="48" height="20" rx="4" class="vgn-branch-box"\/>/g)]
  .map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
const directions = (svg) => [...svg.matchAll(/data-flow-dir="(up|down|right)"/g)].map((m) => m[1]);

const threeBranches = () => {
  const ids = ['B1', 'B2', 'B3'];
  return base({
    branches: ids.map((id) => ({ id, segmentId: 'S1' })),
    castings: ids.map((id, i) => ({ id: `C${i + 1}`, branchId: id, weightKg: 0.7 })),
    ingates: ids.map((id, i) => ({ id: `I${i + 1}`, branchId: id, castingId: `C${i + 1}` })),
  });
};

const twoLayers = () => base({
  layers: [{ id: 'L1', index: 1, aMm: 135 }, { id: 'L2', index: 2, aMm: 260 }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }, { id: 'S2', runnerId: 'R1', layerId: 'L2' }],
  branches: [{ id: 'B1', segmentId: 'S1' }, { id: 'B2', segmentId: 'S2' }],
  castings: [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }, { id: 'C2', branchId: 'B2', weightKg: 0.7 }],
  ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }, { id: 'I2', branchId: 'B2', castingId: 'C2' }],
});

export const tests = [
  {
    name: 'D01 单Branch单Casting：保留节点、无串联总线、顶入向下',
    fn: () => {
      const svg = verticalNetworkDiagramSvg({ network: base() });
      assert(count(svg, /class="vgn-node vgn-branch-node"/g) === 1, 'branch node');
      assert(count(svg, /class="vgn-node vgn-casting-node"/g) === 1, 'casting node');
      assert(count(svg, /class="vgn-node vgn-ingate-node"/g) === 1, 'ingate node');
      assert(count(svg, /data-branch-feed="B1"/g) === 1, 'branch feed');
      assert(count(svg, /data-distribution="S1"/g) === 1, 'distribution');
      assert(!svg.includes('vgn-branch-line'), 'no old shared serial bus');
      assert(directions(svg).join(',') === 'down', 'top flow down');
    },
  },
  {
    name: 'D02 同Segment三个Branch：各自T接、标签不被一条总线穿过',
    fn: () => {
      const svg = verticalNetworkDiagramSvg({ network: threeBranches() });
      assert(count(svg, /class="vgn-node vgn-branch-node"/g) === 3, 'three branches');
      const boxes = branchBoxes(svg);
      assert(boxes.length === 3, 'three branch boxes');
      assert(new Set(boxes.map((b) => b.y)).size === 1, 'same layer label row');
      assert(new Set(boxes.map((b) => b.x)).size === 3, 'independent branch cells');
      for (const id of ['B1', 'B2', 'B3']) {
        assert(svg.includes(`data-branch-feed="${id}"`), `feed ${id}`);
        assert(svg.includes(`data-branch-rail="${id}"`), `rail ${id}`);
      }
      assert(!svg.includes('vgn-branch-line'), 'no old serial line');
    },
  },
  {
    name: 'D03 不等Casting数量：Branch单元宽度不同但不重叠标签',
    fn: () => {
      const net = base({
        branches: [{ id: 'B1', segmentId: 'S1' }, { id: 'B2', segmentId: 'S1' }],
        castings: [
          { id: 'C1', branchId: 'B1', weightKg: 0.7 },
          { id: 'C2', branchId: 'B2', weightKg: 0.7 },
          { id: 'C3', branchId: 'B2', weightKg: 0.7 },
          { id: 'C4', branchId: 'B2', weightKg: 0.7 },
        ],
        ingates: [
          { id: 'I1', branchId: 'B1', castingId: 'C1' },
          { id: 'I2', branchId: 'B2', castingId: 'C2' },
          { id: 'I3', branchId: 'B2', castingId: 'C3' },
          { id: 'I4', branchId: 'B2', castingId: 'C4' },
        ],
      });
      const svg = verticalNetworkDiagramSvg({ network: net });
      const boxes = branchBoxes(svg);
      assert(boxes.length === 2 && boxes[1].x > boxes[0].x, 'independent widths');
      assert(count(svg, /class="vgn-node vgn-casting-node"/g) === 4, 'all castings');
      assert(count(svg, /class="vgn-node vgn-ingate-node"/g) === 4, 'all ingates');
    },
  },
  {
    name: 'D04 一个Branch多个Casting：每个Casting独立Ingate',
    fn: () => {
      const net = base({
        castings: [1, 2, 3].map((i) => ({ id: `C${i}`, branchId: 'B1', weightKg: 0.7 })),
        ingates: [1, 2, 3].map((i) => ({ id: `I${i}`, branchId: 'B1', castingId: `C${i}` })),
      });
      const svg = verticalNetworkDiagramSvg({ network: net });
      assert(count(svg, /class="vgn-node vgn-casting-node"/g) === 3, 'three castings');
      assert(count(svg, /class="vgn-node vgn-ingate-node"/g) === 3, 'three ingates');
      assert(count(svg, /data-flow-dir="down"/g) === 3, 'three top-entry arrows');
    },
  },
  {
    name: 'D05 多Layer：Branch仍按层纵向分开',
    fn: () => {
      const svg = verticalNetworkDiagramSvg({ network: twoLayers() });
      const boxes = branchBoxes(svg);
      assert(boxes.length === 2 && boxes[1].y > boxes[0].y + 40, 'layers vertical');
      assert(count(svg, /class="vgn-node vgn-seg-node"/g) === 2, 'two segments');
    },
  },
  {
    name: 'D06 多Segment、多Runner：每Runner独立分配段',
    fn: () => {
      const net = base({
        runners: [{ id: 'R1', label: 'R1' }, { id: 'R2', label: 'R2' }],
        segments: [
          { id: 'R1-S1', runnerId: 'R1', layerId: 'L1' },
          { id: 'R2-S1', runnerId: 'R2', layerId: 'L1' },
        ],
        branches: [{ id: 'B1', segmentId: 'R1-S1' }, { id: 'B2', segmentId: 'R2-S1' }],
        castings: [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }, { id: 'C2', branchId: 'B2', weightKg: 0.7 }],
        ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }, { id: 'I2', branchId: 'B2', castingId: 'C2' }],
      });
      const svg = verticalNetworkDiagramSvg({ network: net });
      assert(count(svg, /class="vgn-node vgn-runner-node"/g) === 2, 'two runners');
      assert(count(svg, /data-distribution=/g) === 2, 'two distribution rails');
      assert(count(svg, /class="vgn-node vgn-branch-node"/g) === 2, 'two branches');
    },
  },
  {
    name: 'D07 底入减压/混合：所有Ingate方向向上，且不画成串联',
    fn: () => {
      for (const system of ['decompressed', 'mixed']) {
        const svg = verticalNetworkDiagramSvg({
          network: { ...threeBranches(), settings: { ...threeBranches().settings, system, position: 'bottom', cbMm: 300 } },
        });
        assert(directions(svg).length === 3 && directions(svg).every((x) => x === 'up'), `${system} up arrows`);
        assert(boxesAreIndependent(svg), `${system} independent branches`);
      }
    },
  },
  {
    name: 'D08 顶入与中入：方向分别是向下和向右',
    fn: () => {
      const top = verticalNetworkDiagramSvg({ network: base({ settings: { position: 'top' } }) });
      assert(directions(top).join(',') === 'down', 'top down');
      const side = verticalNetworkDiagramSvg({ network: base({ settings: { position: 'side', cbMm: 180 } }) });
      assert(directions(side).join(',') === 'right', 'side right');
    },
  },
  {
    name: 'D09 固定标记与 data-node 交互锚点保留',
    fn: () => {
      const net = base({
        fixedAreas: [{ id: 'FA-B', targetKind: 'branch', targetId: 'B1', geometryMm2: 75 }],
      });
      const svg = verticalNetworkDiagramSvg({ network: net });
      assert(svg.includes('data-node="B1"') && svg.includes('data-node="C1"') && svg.includes('data-node="I1"'), 'data nodes');
      assert(svg.includes('固定') || svg.includes('FIXED'), 'fixed marker');
      assert(svg.includes('data-branch-rail="B1"'), 'branch rail');
    },
  },
];

function boxesAreIndependent(svg) {
  const boxes = branchBoxes(svg);
  return boxes.length === 3
    && new Set(boxes.map((b) => b.y)).size === 1
    && new Set(boxes.map((b) => b.x)).size === 3
    && ['B1', 'B2', 'B3'].every((id) => svg.includes(`data-branch-feed="${id}"`));
}
