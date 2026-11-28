// ============================================================
// 旧默认垂直造型线模板 → 自由结构载入桥
// ------------------------------------------------------------
// 旧视图在成功计算后发布“当前有效输入”快照；自由结构只读取该快照，
// 再交给 adaptLegacyVerticalNetwork() 转换。
// 这里只保存在当前标签页的 sessionStorage，不发布计算结果，不写 localStorage，
// 不改变旧模板计算链，也不把旧模板数据当作自由结构主键。
// ============================================================

const KEY = 'castingToolbox.verticalGating.legacyInput';
const SOURCE_KEY = 'castingToolbox.verticalGating.legacySource';

function storage() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch (e) { return null; }
}

export function publishLegacyVerticalInput(input) {
  const st = storage();
  if (!st) return false;
  if (!input || typeof input !== 'object') return false;
  try {
    st.setItem(KEY, JSON.stringify(input));
    return true;
  } catch (e) {
    return false;
  }
}

export function readLegacyVerticalInput() {
  const st = storage();
  if (!st) return null;
  try {
    const raw = st.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

export function setLegacySourceLabel(label) {
  const st = storage();
  if (!st || !label) return false;
  try { st.setItem(SOURCE_KEY, String(label)); return true; } catch (e) { return false; }
}

export function readLegacySourceLabel() {
  const st = storage();
  if (!st) return '';
  try { return st.getItem(SOURCE_KEY) || ''; } catch (e) { return ''; }
}

export function clearLegacySourceLabel() {
  const st = storage();
  if (!st) return;
  try { st.removeItem(SOURCE_KEY); } catch (e) { /* ignore */ }
}

export function clearLegacyVerticalInput() {
  const st = storage();
  if (!st) return;
  try { st.removeItem(KEY); } catch (e) { /* ignore */ }
}
