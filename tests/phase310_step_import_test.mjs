// ============================================================
// 310 · STEP/STP 导入基础逻辑（纯函数/参数）
// Worker 和真实转换由 scripts/browser_step310_test.mjs 在浏览器验收。
// ============================================================
import { STEP_QUALITY, STEP_STAGES, STEP_STAGE_ORDER, modelFileKind, isStepFile, isStlFile, canUseStepConversion, convertStepToStl } from '../js/step/stepImport.js';

const assert = (c, m) => { if (!c) throw new Error(m); };

export const tests = [
  {
    name: '310-S1 文件类型：STL / STEP / STP / 非法',
    fn: () => {
      assert(isStlFile('a.stl') && isStlFile('A.STL'), 'STL 后缀');
      assert(isStepFile('a.step') && isStepFile('A.STP'), 'STEP/STP 后缀');
      assert(modelFileKind('a.stl') === 'stl', '.stl → stl');
      assert(modelFileKind('a.step') === 'step' && modelFileKind('A.STP') === 'step', '.step/.stp → step');
      assert(modelFileKind('a.iges') === null && modelFileKind('') === null, '其他/空 → null');
    },
  },
  {
    name: '310-S2 精度参数固定为 309 报告值',
    fn: () => {
      assert(STEP_QUALITY.normal.linearDeflection === 0.3 && STEP_QUALITY.normal.angularDeflection === 0.5, 'normal 参数');
      assert(STEP_QUALITY.fine.linearDeflection === 0.1 && STEP_QUALITY.fine.angularDeflection === 0.3, 'fine 参数');
      assert(Object.isFrozen(STEP_QUALITY) && Object.isFrozen(STEP_QUALITY.normal) && Object.isFrozen(STEP_QUALITY.fine), '参数表不可变');
    },
  },
  {
    name: '310-S3 Worker 阶段顺序/名称固定',
    fn: () => {
      assert(STEP_STAGES.read === 'read' && STEP_STAGES.engine === 'engine' && STEP_STAGES.tessellate === 'tessellate', '阶段名称');
      assert(STEP_STAGE_ORDER.join(',') === 'read,engine,import,validate,tessellate,export', `顺序 ${STEP_STAGE_ORDER}`);
    },
  },
  {
    name: '310-S4 Node 环境没有 Worker 时明确返回不支持',
    fn: async () => {
      assert(canUseStepConversion() === false, 'Node 环境应无 Worker/File 转换能力');
      const fake = { name: 'x.step', size: 1, arrayBuffer: async () => new ArrayBuffer(1) };
      let err = null;
      try { await convertStepToStl(fake, 'normal'); } catch (e) { err = e; }
      assert(err && err.code === 'UNSUPPORTED_BROWSER', `应明确返回 UNSUPPORTED_BROWSER（实际 ${err?.code}）`);
    },
  },
];
