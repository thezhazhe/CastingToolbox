// ============================================================
// STEP/STP → binary STL · browser-side orchestration
//
// 设计约束（310）：
//   · 仅在用户选择 STEP/STP 时创建 Worker；STL 路径完全不 import 本模块的转换引擎
//   · Worker 内运行 occt-wasm；主线程只做文件读取、阶段状态和结果验收
//   · 不使用主线程同步 importStep/tessellate；Worker 可 terminate 取消
//   · 转换结果必须先验收（solid/triangle/byte 长度），再交给现有 importFile
// ============================================================

export const STEP_QUALITY = Object.freeze({
  normal: Object.freeze({ linearDeflection: 0.3, angularDeflection: 0.5 }),
  fine: Object.freeze({ linearDeflection: 0.1, angularDeflection: 0.3 }),
});

export const STEP_STAGES = Object.freeze({
  read: 'read',
  engine: 'engine',
  import: 'import',
  validate: 'validate',
  tessellate: 'tessellate',
  export: 'export',
  done: 'done',
});

export const STEP_STAGE_ORDER = Object.freeze([
  STEP_STAGES.read,
  STEP_STAGES.engine,
  STEP_STAGES.import,
  STEP_STAGES.validate,
  STEP_STAGES.tessellate,
  STEP_STAGES.export,
]);

export const isStlFile = (name) => /\.stl$/i.test(String(name || ''));
export const isStepFile = (name) => /\.(step|stp)$/i.test(String(name || ''));
export function modelFileKind(name) {
  if (isStlFile(name)) return 'stl';
  if (isStepFile(name)) return 'step';
  return null;
}

export function stepQualityOf(name) {
  return STEP_QUALITY[name] ? name : 'normal';
}

export class StepImportError extends Error {
  constructor(code, message, stage = null) {
    super(message || code);
    this.name = 'StepImportError';
    this.code = code;
    this.stage = stage;
  }
}

/** Basic feature probe; detailed WASM feature failures are mapped from the Worker error. */
export function canUseStepConversion() {
  return typeof Worker === 'function' && typeof WebAssembly === 'object' && typeof File === 'function';
}

function abortError() {
  // DOMException is available in browsers; Node tests do not invoke the Worker path.
  try { return new DOMException('STEP conversion canceled', 'AbortError'); }
  catch (e) { const err = new Error('STEP conversion canceled'); err.name = 'AbortError'; return err; }
}

/**
 * Convert one STEP/STP File to a binary STL File.
 *
 * @param {File} file
 * @param {'normal'|'fine'} quality
 * @param {{onStage?: (stage:string, detail?:object)=>void, signal?:AbortSignal}} [opts]
 * @returns {Promise<{file: File, stlBytes: number, triangleCount: number, solidCount: number, bbox: object, stages: string[]}>}
 */
export function convertStepToStl(file, quality = 'normal', opts = {}) {
  const { onStage = () => {}, signal } = opts;
  const qName = stepQualityOf(quality);
  const params = STEP_QUALITY[qName];
  const stages = [];

  return new Promise((resolve, reject) => {
    if (!file || typeof file.arrayBuffer !== 'function') {
      reject(new StepImportError('INVALID_FILE', 'No readable file supplied'));
      return;
    }
    if (!canUseStepConversion()) {
      reject(new StepImportError('UNSUPPORTED_BROWSER', 'This browser does not provide Worker/WebAssembly/File support'));
      return;
    }
    if (!(file.size > 0)) {
      reject(new StepImportError('EMPTY_FILE', 'The STEP file is empty'));
      return;
    }

    let worker = null;
    let settled = false;
    let lastStage = null;
    const cleanup = () => {
      if (signal) signal.removeEventListener?.('abort', onAbort);
      if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const fail = (err) => finish(reject, err);
    const onAbort = () => fail(abortError());

    const mark = (stage) => {
      lastStage = stage;
      if (!stages.includes(stage)) stages.push(stage);
      try { onStage(stage); } catch (e) { /* UI progress must never break conversion */ }
    };

    if (signal) {
      if (signal.aborted) { fail(abortError()); return; }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    (async () => {
      try {
        mark(STEP_STAGES.read);
        const buffer = await file.arrayBuffer();
        if (settled) return;
        if (!buffer || buffer.byteLength === 0) throw new StepImportError('EMPTY_FILE', 'The STEP file is empty');

        worker = new Worker(new URL('./stepWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (event) => {
          const msg = event.data || {};
          if (settled) return;
          if (msg.type === 'stage') {
            mark(msg.stage);
            return;
          }
          if (msg.type === 'error') {
            fail(new StepImportError(msg.code || 'CONVERT_ERROR', msg.message || 'STEP conversion failed', msg.stage || lastStage));
            return;
          }
          if (msg.type === 'done') {
            const stl = msg.stl;
            if (!(stl instanceof ArrayBuffer) || stl.byteLength < 84) {
              fail(new StepImportError('EMPTY_STL', 'Converter returned no binary STL'));
              return;
            }
            if (!(msg.triangleCount > 0) || !(msg.solidCount > 0)) {
              fail(new StepImportError('EMPTY_GEOMETRY', 'Converter found no valid solid geometry'));
              return;
            }
            const stlBytes = new Uint8Array(stl);
            // Binary STL: 80-byte header + uint32 count + 50-byte triangles.
            const declared = new DataView(stl).getUint32(80, true);
            if (declared <= 0 || stl.byteLength !== 84 + declared * 50) {
              fail(new StepImportError('INVALID_STL', 'Converter returned an invalid binary STL'));
              return;
            }
            const out = new File([stlBytes], file.name, { type: 'application/octet-stream' });
            mark(STEP_STAGES.done);
            finish(resolve, {
              file: out,
              stlBytes: stl.byteLength,
              triangleCount: msg.triangleCount,
              solidCount: msg.solidCount,
              bbox: msg.bbox || null,
              stages,
            });
          }
        };
        worker.onerror = (event) => {
          fail(new StepImportError('WORKER_ERROR', event?.message || 'STEP Worker failed to start', lastStage));
        };
        worker.postMessage({ type: 'convert', buffer, params }, [buffer]);
      } catch (e) {
        fail(e instanceof StepImportError ? e : new StepImportError('CONVERT_ERROR', e?.message || String(e), lastStage));
      }
    })();
  });
}
