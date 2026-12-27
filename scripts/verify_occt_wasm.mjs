#!/usr/bin/env node
// ============================================================
// OCCT WASM 最小验证（任务 360 · 替换自建 WASM 后的自检）
//
// 用法：
//   node scripts/verify_occt_wasm.mjs [wasm 路径] [--step 文件.step|.stp] [--json]
// 默认 wasm：vendor/occt-wasm/occt-wasm.wasm
//
// 做什么：在 Node 中用产品同款包装 vendor/occt-wasm/index.js 加载指定 WASM，
//   1) 打印 SHA-256 / 字节数；
//   2) 造一个 10×20×30 长方体 → 校验 1 个实体、12 个三角形、684 字节二进制 STL、包围盒；
//   3) 如给 --step：读取 STEP/STP → importStep → solid 数 / bbox / tessellate / exportStl。
// 退出码 0 = 通过；1 = 失败。只读，不写任何文件；不访问网络。
// 说明：本脚本验证“WASM 能被产品包装加载并完成几何操作”，不替代浏览器端
//       STEP 端到端测试（scripts/browser_step310_test.mjs）。
// ============================================================
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const jsonOut = argv.includes('--json');
const stepIdx = argv.indexOf('--step');
const stepFile = stepIdx >= 0 ? argv[stepIdx + 1] : null;
const positional = argv.filter((a, i) => !a.startsWith('--') && !(stepIdx >= 0 && i === stepIdx + 1));
const wasmPath = path.resolve(positional[0] || path.join(ROOT, 'vendor/occt-wasm/occt-wasm.wasm'));

const out = { wasm: wasmPath, checks: [], ok: false };
const check = (name, ok, detail = '') => {
  out.checks.push({ name, ok: !!ok, detail: String(detail) });
  if (!jsonOut) console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
};

try {
  const bytes = readFileSync(wasmPath);
  out.bytes = bytes.length;
  out.sha256 = createHash('sha256').update(bytes).digest('hex');
  if (!jsonOut) console.log(`wasm: ${wasmPath}\nsize: ${out.bytes} B  sha256: ${out.sha256}`);

  const { OcctKernel } = await import(pathToFileURL(path.join(ROOT, 'vendor/occt-wasm/index.js')).href);
  const kernel = await OcctKernel.init({ wasm: bytes });
  check('加载指定 WASM（OcctKernel.init）', true, `${(out.bytes / 1048576).toFixed(1)} MB`);

  const box = kernel.makeBox(10, 20, 30);
  const solids = kernel.getSubShapes(box, 'solid');
  const bbox = kernel.getBoundingBox(box);
  const mesh = kernel.tessellate(box, { linearDeflection: 0.3, angularDeflection: 0.5 });
  const stl = kernel.exportStl(box, 0.3);
  check('几何：makeBox 实体数 = 1', solids && solids.length === 1, `solids=${solids && solids.length}`);
  check('几何：三角化三角形数 = 12', mesh && mesh.triangleCount === 12, `triangles=${mesh && mesh.triangleCount}`);
  check('几何：二进制 STL = 684 B', stl instanceof Uint8Array && stl.byteLength === 684, `bytes=${stl && stl.byteLength}`);
  check('几何：包围盒 10×20×30', bbox && bbox.xmin === 0 && bbox.ymin === 0 && bbox.zmin === 0 && bbox.xmax === 10 && bbox.ymax === 20 && bbox.zmax === 30, JSON.stringify(bbox));
  kernel.release(box);

  if (stepFile) {
    const stepAbs = path.resolve(stepFile);
    const raw = readFileSync(stepAbs);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const shape = kernel.importStep(ab);
    const ss = kernel.getSubShapes(shape, 'solid');
    const sb = kernel.getBoundingBox(shape);
    const sm = kernel.tessellate(shape, { linearDeflection: 0.3, angularDeflection: 0.5 });
    const sstl = kernel.exportStl(shape, 0.3);
    out.step = { file: stepAbs, solids: ss && ss.length, triangles: sm && sm.triangleCount, stlBytes: sstl && sstl.byteLength, bbox: sb };
    check('STEP：importStep 得到至少 1 个实体', ss && ss.length >= 1, `solids=${ss && ss.length}`);
    check('STEP：tessellate 得到三角形', sm && sm.triangleCount > 0, `triangles=${sm && sm.triangleCount} (normal 0.3/0.5)`);
    check('STEP：exportStl 得到有效二进制 STL', sstl instanceof Uint8Array && sstl.byteLength > 84, `bytes=${sstl && sstl.byteLength}`);
    kernel.release(shape);
  }
  if (typeof kernel[Symbol.dispose] === 'function') kernel[Symbol.dispose]();
  out.ok = out.checks.every(c => c.ok);
} catch (e) {
  out.error = String(e && e.stack || e);
  check('加载/执行无异常', false, out.error.split('\n')[0]);
  out.ok = false;
}
if (jsonOut) console.log(JSON.stringify(out, null, 2));
else console.log(out.ok ? '\nOCCT WASM 验证通过 ✅' : '\nOCCT WASM 验证失败 ❌');
process.exitCode = out.ok ? 0 : 1;
