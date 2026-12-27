// ============================================================
// PHASE 350 回归测试：G1 均匀壁厚平台过滤（任务350）
// 覆盖：
//   A. filterUniformWallPlateau 纯函数边界（阈值严格 <、薄体占比边界、样本不足/缺失保守跳过、audit 字段）
//   B. 均匀几何伪热点专项（torusUniform、uniformTube y45、uniformPlate gs96、torusLugBig）
//   C. 真实热点保护（hollowThickRing、t04 两等值凸台、t15 弱峰坡）
//   D. sync == sliced（含 G1 audit / debug.uniformWallFilter 一致）
// 用法: node tests/runner.mjs 或 node tests/phase350_test.mjs
// ============================================================
import path from 'node:path';
import { generate } from './tools/hotspotGeometryGenerator.mjs';
import { BOX, union, tetMC } from './helpers/stlGen.js';
import { rotateMesh } from './tools/hotspotGeometryGenerator.mjs';
import { buildMesh } from '../js/engine/mesh3d.js';
import { parseSTL } from '../js/engine/stl.js';
import fs from 'node:fs';
import { analyzeHotspotsV3, analyzeHotspotsV3Sliced } from '../js/engine/v3/hotspotV3.js';
import { filterUniformWallPlateau } from '../js/engine/v3/peakRegion.js';
import { V3_DEFAULTS } from '../js/engine/v3/configV3.js';
import { HS_STATUS } from '../js/engine/hotspot.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const tick = () => new Promise(r => setImmediate(r));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/* 与任务349一致的合成圆环 / 圆环+凸耳（外部研究定义，测试独立重建） */
const torusSdf = (R, r) => (p) => Math.hypot(Math.hypot(p[0], p[2]) - R, p[1]) - r;
function torusMesh(R = 60, r = 12, res = 80) {
  const v = tetMC(torusSdf(R, r), [[-R - r - 2, -r - 2, -R - r - 2], [R + r + 2, r + 2, R + r + 2]], res);
  return { vertices: v, triCount: v.length / 9 };
}
function torusLugMesh(R = 60, r = 12, res = 80, half = 28, xmax = 120) {
  const v = tetMC(union(torusSdf(R, r), BOX([R - 4, -half, -half], [xmax, half, half])), [[-R - r - 2, -r - 2, -R - r - 2], [xmax + 2, half + 2, R + r + 2]], res);
  return { vertices: v, triCount: v.length / 9 };
}
const engMesh = (id) => {
  const p = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'engineering-generated', 'models', id, 'model.stl');
  const buf = fs.readFileSync(p);
  return parseSTL(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const runV3 = (mesh, opts = {}) => {
  const { geometry } = buildMesh(mesh);
  return analyzeHotspotsV3(mesh, geometry, opts);
};

/* 构造 filterUniformWallPlateau 单元测试用的假峰（只依赖 pt/ref.pts/refField.R） */
const fakePeak = (R, M = 10, pos = [1, 2, 3]) => ({ M, prominence: 0.5, pt: 0, ref: { pts: [pos] }, refField: { R: Float64Array.from([R]) } });

export const tests = [
  /* ================= A. 纯函数边界 ================= */
  {
    name: 'A1 G1 配置常量与严格小于边界（R=1.10×p50 保留，1.095×p50 过滤；audit 字段完整）',
    fn: () => {
      assert(V3_DEFAULTS.uniformWallThinLineRatio === 0.67, 'thinLineRatio 默认应为 0.67');
      assert(V3_DEFAULTS.uniformWallThinFracMax === 0.01, 'thinFracMax 默认应为 0.01');
      assert(V3_DEFAULTS.uniformWallPeakRatioMax === 1.10, 'peakRatioMax 默认应为 1.10');
      assert(V3_DEFAULTS.uniformWallMinSamples === 50, 'minSamples 默认应为 50');
      const coarse = { thin: { tArr: Array(100).fill(20) } };
      const pLow = fakePeak(21.9, 9.5, [1.234, 2, 3]);
      const pEq = fakePeak(22.0, 8.5, [2, 2, 2]);
      const pBad = { M: 7.5, prominence: 0.4, pt: 0, ref: { pts: [[0, 0, 0]] }, refField: { R: [] } }; // R 无效 → 保留
      const r = filterUniformWallPlateau([pLow, pEq, pBad], coarse, {});
      assert(r.stats.active && r.stats.p50 === 20 && r.stats.fracThin === 0, `stats 异常 ${JSON.stringify(r.stats)}`);
      assert(r.kept.length === 2 && r.kept[0] === pEq && r.kept[1] === pBad, `kept 应为 [pEq, pBad]，实际 ${r.kept.length}`);
      assert(r.suppressed.length === 1, `suppressed 应 1，实际 ${r.suppressed.length}`);
      const s = r.suppressed[0];
      assert(s.reason === 'uniform_wall_plateau', `reason 错误 ${s.reason}`);
      assert(s.M === 9.5 && s.R === 21.9 && s.p50 === 20 && s.ratio === 1.095, `判据字段异常 ${JSON.stringify(s)}`);
      assert(s.fracThin === 0 && s.samples === 100 && s.pos[0] === 1.23 && s.pos[1] === 2 && s.pos[2] === 3, `trace 字段异常 ${JSON.stringify(s)}`);
      assert(s.prominence === 0.5, 'prominence 应保留');
    },
  },
  {
    name: 'A2 薄体占比边界：fracThin=0.01 不满足严格 <0.01 → 不启用过滤',
    fn: () => {
      const vals = Array(99).fill(20);
      vals.push(10); // tArr 未排序也应正确排序；10 < 0.67×20=13.4
      const r = filterUniformWallPlateau([fakePeak(1, 10)], { thin: { tArr: vals } }, {});
      assert(r.stats.active && r.stats.p50 === 20 && r.stats.fracThin === 0.01, `stats 异常 ${JSON.stringify(r.stats)}`);
      assert(r.kept.length === 1 && r.suppressed.length === 0, 'fracThin 恰好 0.01 不应过滤');
      // 0 个薄体 + R 低于上限 → 过滤
      const r2 = filterUniformWallPlateau([fakePeak(1, 10)], { thin: { tArr: Array(100).fill(20) } }, {});
      assert(r2.suppressed.length === 1, 'fracThin=0 且 R<p50*1.10 应过滤');
    },
  },
  {
    name: 'A3 缺失 thin.tArr / 有效样本 < 50 / 非有限值不计入 → 保守跳过保持原结果',
    fn: () => {
      const p = fakePeak(1, 10);
      const rMiss = filterUniformWallPlateau([p], { thin: {} }, {});
      assert(rMiss.kept.length === 1 && rMiss.suppressed.length === 0 && !rMiss.stats.active, '缺失 tArr 应保守跳过');
      const rNull = filterUniformWallPlateau([p], {}, {});
      assert(rNull.kept.length === 1 && !rNull.stats.active, '缺失 thin 对象应保守跳过');
      const arr = [...Array(48).fill(20), null, null, NaN, undefined]; // 有效 48 < 50
      const rFew = filterUniformWallPlateau([p], { thin: { tArr: arr } }, {});
      assert(rFew.kept.length === 1 && rFew.suppressed.length === 0 && !rFew.stats.active && rFew.stats.samples === 48, `样本不足应跳过 ${JSON.stringify(rFew.stats)}`);
      // 忽略 <=0.05 的无效厚度值
      const arr2 = [...Array(50).fill(20), 0.01, 0, -3];
      const rOk = filterUniformWallPlateau([p], { thin: { tArr: arr2 } }, {});
      assert(rOk.stats.samples === 50 && rOk.suppressed.length === 1, `有效样本过滤异常 ${JSON.stringify(rOk.stats)}`);
    },
  },

  /* ================= B. 均匀几何伪热点（任务349异常场景） ================= */
  {
    name: 'B1 torusUniform → NO_HOTSPOT，被过滤峰写入 audit uniform_wall_plateau',
    fn: () => {
      const r = runV3(torusMesh());
      assert(r.status === HS_STATUS.NO_HOTSPOT && r.hotspots.length === 0, `torusUniform 应 NO_HOTSPOT，实际 ${r.status}/${r.hotspots.length}`);
      assert(r.audit.length > 0 && r.audit.every(a => a.reason === 'uniform_wall_plateau'), `audit 应全为 uniform_wall_plateau: ${JSON.stringify(r.audit.map(a => a.reason))}`);
      const a = r.audit[0];
      assert(a.reason === 'uniform_wall_plateau' && a.pos && a.pos.length === 3 && a.p50 > 0 && a.R > 0 && a.ratio < 1.10 && a.fracThin < 0.01 && a.samples >= 50, `audit 判据字段不完整 ${JSON.stringify(a)}`);
      assert(r.debug.uniformWallFilter && r.debug.uniformWallFilter.active && r.debug.uniformWallFilter.suppressed === r.audit.length && r.debug.uniformWallFilter.kept === 0, `debug.uniformWallFilter 异常 ${JSON.stringify(r.debug.uniformWallFilter)}`);
    },
  },
  {
    name: 'B2 uniformTube 绕 y 45°（历史异常）→ NO_HOTSPOT',
    fn: () => {
      const mesh = rotateMesh(generate('uniformTube').mesh, 'y', 45);
      const r = runV3(mesh);
      assert(r.status === HS_STATUS.NO_HOTSPOT && r.hotspots.length === 0, `uniformTube y45 应 NO_HOTSPOT，实际 ${r.status}/${r.hotspots.length}`);
      assert(r.audit.length > 0 && r.audit.every(a => a.reason === 'uniform_wall_plateau'), `audit 应全为 uniform_wall_plateau: ${JSON.stringify(r.audit.map(a => a.reason))}`);
    },
  },
  {
    name: 'B3 uniformPlate gs96（历史异常分辨率）→ NO_HOTSPOT',
    fn: () => {
      const r = runV3(generate('uniformPlate').mesh, { experimentalGs: 96 });
      assert(r.status === HS_STATUS.NO_HOTSPOT && r.hotspots.length === 0, `uniformPlate gs96 应 NO_HOTSPOT，实际 ${r.status}/${r.hotspots.length}`);
      assert(r.audit.length > 0 && r.audit.every(a => a.reason === 'uniform_wall_plateau'), `audit 应全为 uniform_wall_plateau: ${JSON.stringify(r.audit.map(a => a.reason))}`);
    },
  },
  {
    name: 'B4 torusLugBig y0/y45 → 仅 1 个凸耳热点，背景环峰被 G1 过滤',
    fn: () => {
      const base = torusLugMesh();
      const r0 = runV3(base);
      assert(r0.status === HS_STATUS.OK && r0.hotspots.length === 1, `torusLugBig y0 应 1 热点，实际 ${r0.status}/${r0.hotspots.length}`);
      assert(dist(r0.hotspots[0].position, [85.94, 3.95, 0.2]) < 15, `y0 凸耳位置异常 ${JSON.stringify(r0.hotspots[0].position)}`);
      assert(r0.audit.length >= 1 && r0.audit.every(a => a.reason === 'uniform_wall_plateau'), `y0 应过滤背景环峰 ${JSON.stringify(r0.audit.map(a => a.reason))}`);
      const r45 = runV3(rotateMesh(base, 'y', 45));
      assert(r45.status === HS_STATUS.OK && r45.hotspots.length === 1, `torusLugBig y45 应 1 热点，实际 ${r45.status}/${r45.hotspots.length}`);
      const exp = [85.94 * Math.cos(Math.PI / 4), 3.95, -85.94 * Math.sin(Math.PI / 4)];
      assert(dist(r45.hotspots[0].position, exp) < 15, `y45 凸耳位置异常 ${JSON.stringify(r45.hotspots[0].position)} vs ${JSON.stringify(exp)}`);
    },
  },

  /* ================= C. 真实热点保护 ================= */
  {
    name: 'C1 hollowThickRing 不被误判均匀：仍 OK@环带，无 uniform_wall_plateau 过滤',
    fn: () => {
      const r = runV3(generate('hollowThickRing').mesh);
      assert(r.status === HS_STATUS.OK && r.hotspots.length >= 1, `hollowThickRing 应 OK，实际 ${r.status}/${r.hotspots.length}`);
      assert(!r.audit.some(a => a.reason === 'uniform_wall_plateau'), `hollowThickRing 不应触发 G1: ${JSON.stringify(r.audit.map(a => a.reason))}`);
      assert(r.debug.uniformWallFilter.active && r.debug.uniformWallFilter.suppressed === 0, `G1 应启用但不过滤 ${JSON.stringify(r.debug.uniformWallFilter)}`);
      const onRing = r.hotspots.some(h => { const rad = Math.hypot(h.position[0], h.position[2]); return rad >= 40 && rad <= 85; });
      assert(onRing, `热结应在环带内 ${JSON.stringify(r.hotspots.map(h => h.position))}`);
    },
  },
  {
    name: 'C2 t04 两等值凸台保留 2 个热点；t15 弱峰坡 5→4（非GT角峰被 G1 过滤）',
    fn: () => {
      const r04 = runV3(engMesh('t04_twoSame_60_60'));
      assert(r04.status === HS_STATUS.OK && r04.hotspots.length === 2, `t04 应 2 热点，实际 ${r04.status}/${r04.hotspots.length}`);
      assert(Math.abs(r04.hotspots[0].peakModulus - r04.hotspots[1].peakModulus) < 1e-9, 't04 两凸台峰模数应相等');
      const r15 = runV3(engMesh('t15_weakRamp'));
      assert(r15.status === HS_STATUS.OK && r15.hotspots.length === 4, `t15 应 4 热点，实际 ${r15.status}/${r15.hotspots.length}`);
      const g1 = r15.audit.filter(a => a.reason === 'uniform_wall_plateau');
      assert(g1.length === 2, `t15 应过滤 2 个均匀平台候选，实际 ${g1.length}`);
      assert(g1.every(a => a.pos && a.R > 0 && a.p50 > 0 && a.ratio < 1.10), `t15 G1 audit 字段异常 ${JSON.stringify(g1)}`);
    },
  },

  /* ================= D. sync == sliced ================= */
  {
    name: 'D1 sync == sliced（torusUniform + t15；含 G1 audit 与 debug.uniformWallFilter）',
    fn: async () => {
      for (const [name, mesh] of [['torusUniform', torusMesh()], ['t15_weakRamp', engMesh('t15_weakRamp')]]) {
        const { geometry } = buildMesh(mesh);
        const sync = analyzeHotspotsV3(mesh, geometry, { debugMerged: true });
        const sliced = await analyzeHotspotsV3Sliced(mesh, geometry, { debugMerged: true }, tick, () => {});
        const n = (r) => ({ status: r.status, reason: r.reason, hotspots: r.hotspots, audit: r.audit, wf: r.debug?.uniformWallFilter, merged: r.debug?.merged });
        assert(JSON.stringify(n(sync)) === JSON.stringify(n(sliced)), `${name}: sync/sliced 不一致`);
      }
    },
  },
];

// 独立运行
const isMain = !!process.argv[1] && import.meta.url === new URL('file:///' + path.resolve(process.argv[1]).replace(/\\/g, '/')).href;
if (isMain) {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`  ✓ ${t.name}`); pass++; }
    catch (e) { console.log(`  ✗ ${t.name}\n    ${e.message}`); fail++; }
  }
  console.log(`\nPHASE 350 G1 测试：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
