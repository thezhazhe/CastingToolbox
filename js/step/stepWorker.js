// ============================================================
// STEP/STP → STL Worker
//
// 这个 Worker 只在 STEP/STP 导入时创建。它不参与普通 STL 导入。
// occt-wasm 的 tessellate/exportStl 是同步 WASM 调用，因此全部放在 Worker，
// 主线程只接收阶段事件和最终 STL，避免卡住界面。
// ============================================================
import { OcctKernel } from '../../vendor/occt-wasm/index.js';

let kernel = null;
let busy = false;
let currentStage = null;

function sendStage(stage) {
  currentStage = stage;
  self.postMessage({ type: 'stage', stage, t: performance.now() });
}
function fail(err) {
  self.postMessage({
    type: 'error',
    code: err?.code || err?.name || 'CONVERT_ERROR',
    message: err?.message || String(err),
    stage: currentStage,
  });
}

async function getKernel() {
  if (kernel) return kernel;
  sendStage('engine');
  kernel = await OcctKernel.init({
    wasm: new URL('../../vendor/occt-wasm/occt-wasm.wasm', import.meta.url).href,
  });
  return kernel;
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type !== 'convert') return;
  if (busy) { fail(new Error('A conversion is already running')); return; }
  busy = true;
  let shape = null;
  try {
    if (!(msg.buffer instanceof ArrayBuffer)) throw new Error('No STEP ArrayBuffer supplied');
    const params = msg.params || {};
    if (!(params.linearDeflection > 0) || !(params.angularDeflection > 0)) {
      throw new Error('Invalid tessellation parameters');
    }

    const k = await getKernel();
    sendStage('import');
    shape = k.importStep(msg.buffer);

    sendStage('validate');
    const solids = k.getSubShapes(shape, 'solid');
    if (!solids || solids.length === 0) {
      const err = new Error('STEP contains no valid solid geometry'); err.code = 'NO_SOLID'; throw err;
    }
    const bbox = k.getBoundingBox(shape);
    if (!Number.isFinite(bbox.xmin) || !Number.isFinite(bbox.xmax)) {
      const err = new Error('STEP geometry has no finite bounding box'); err.code = 'EMPTY_GEOMETRY'; throw err;
    }

    sendStage('tessellate');
    const mesh = k.tessellate(shape, {
      linearDeflection: params.linearDeflection,
      angularDeflection: params.angularDeflection,
    });
    if (!mesh || !(mesh.triangleCount > 0)) {
      const err = new Error('STEP tessellation produced no triangles'); err.code = 'NO_TRIANGLES'; throw err;
    }

    sendStage('export');
    // IMPORTANT: exportStl receives only a linear deflection; the preceding
    // tessellate() is what makes the requested angular deflection effective.
    const stl = k.exportStl(shape, params.linearDeflection);
    if (!(stl instanceof Uint8Array) || stl.byteLength < 84) {
      const err = new Error('STL export produced no data'); err.code = 'EMPTY_STL'; throw err;
    }

    self.postMessage({
      type: 'done',
      stl: stl.buffer,
      stlBytes: stl.byteLength,
      triangleCount: mesh.triangleCount,
      solidCount: solids.length,
      bbox,
    }, [stl.buffer]);
  } catch (err) {
    fail(err);
  } finally {
    try { if (shape && kernel) kernel.release(shape); } catch (e) {}
    busy = false;
  }
};
