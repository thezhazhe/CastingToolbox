// ============================================================
// V2.3.0（330.txt）· 浏览器验收：设计中心经典浇注系统 过滤网 + 比例自定义
//   A 默认：过滤网=不使用；结果页显示 未使用过滤网 / fv 基准值；比例默认自动推荐
//   B 过滤网：始终展开直接可见（非折叠）；切换「使用」→ 保存（未保存前项目不变）→ 分析
//     → 结果页显示使用 + fv 0.7（0.8 − 0.1）+ 下游数值变化；切换浇注方向后 fv 随方向重算
//   C 自定义比例：选「自定义」→ 三个输入显示（默认 1/2/2）；非法 0/负/空/超大/极端比值
//     → 行内提示 + 保存按钮禁用 + 项目不写入；合法保存 → 结果页显示「自定义比例 1 : 2 : 2」
//     （不再显示 —）+ R7 1.5 / 标准梯形说明；等比 [2,4,4] 结果数值不变
//   D 非等比例 [1,1,4] 与既有行为差异（vLimit 1.5 / 自动标准梯形）；关闭过滤网后独立生效
//   E 英文界面：新字段/提示/结果芯片为英文，无中文残留
//   F 移动端 390×844：页面/面板无横向溢出，单选/输入可操作（触摸高度 ≥ 28px）
//   G 切回预设：自定义输入隐藏、结果恢复预设显示；全程无运行期异常/控制台 error
// 用法: node scripts/browser_v230_gating_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { rmSync, readFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9268;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(os.tmpdir(), 'ct_edge_profile_v230_gating');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('x'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
let serverReady = false;
for (let i = 0; i < 60; i++) { try { const r = await fetch(URL); if (r.ok) { serverReady = true; break; } } catch (e) {} await wait(250); }

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--window-size=1440,900', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    if (r.ok) { const l = await r.json(); const p = l.find(t => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } }
  } catch (e) {}
  await wait(200);
}
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };
const ws = new WebSocket(wsUrl);
let id = 0; const pending = new Map(); const exceptions = []; const consoleErrors = [];
const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })); });
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
  }
};
await new Promise(r => (ws.onopen = r));
await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const poll = async (expr, timeout = 60000, step = 500) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const v = await evalJs(expr); if (v) return v; await wait(step); }
  return null;
};
const projEval = (expr) => evalJs(`(async () => { const p = await import('/js/model/CastingProject.js'); ${expr} })()`);

/* ---------- 工具 ---------- */
const importStl = async (name) => {
  const p = path.join(ROOT, 'tests', 'golden', name);
  const b64 = readFileSync(p).toString('base64');
  await evalJs(`(async () => { const r = await fetch('data:application/octet-stream;base64,${b64}');
    const b = await r.blob(); const f = new File([b], '${name}', { type: 'application/octet-stream' });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('#dc_file'); inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true })); })()`);
};
const visibleField = (path) => `[...document.querySelectorAll('[data-pf="${path}"]')].some(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length))`;
const openParams = async (path) => {
  // 结果视图下任务面板被 CSS 隐藏：先经「返回三维工作台」回到模型视图（真实 UI 路径）
  if (await evalJs(`document.querySelector('#dc_ws')?.dataset.wsview === 'results'`)) {
    await evalJs(`document.querySelector('#dc_again')?.click()`); await wait(550);
  }
  await evalJs(`document.querySelector('#dc_paramsBtn')?.click()`); await wait(430);
  if (!path) return;
  if (await evalJs(visibleField(path))) return;
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'param')?.click()`);
  await wait(380);
  if (await evalJs(visibleField(path))) return;
  for (const tab of ['riser', 'gating']) {
    await evalJs(`document.querySelector('[data-ptab="${tab}"]')?.click()`); await wait(300);
    if (await evalJs(visibleField(path))) return;
  }
};
const setField = async (path, val) => {
  const ok = await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="${path}"]')].find(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length)) || document.querySelector('[data-pf="${path}"]');
    if (!el) return false;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(val))});
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    return true; })()`);
  if (!ok) throw new Error('参数界面上找不到字段: ' + path);
  await wait(260);
};
const setRadio = async (path, value) => {
  const ok = await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="${path}"]')].find(e => e.value === ${JSON.stringify(String(value))});
    if (!el) return false;
    if (!el.checked) el.click();
    return el.checked; })()`);
  if (!ok) throw new Error('无法选择单选: ' + path + '=' + value);
  await wait(300);
};
const saveOnly = async (ms = 500) => { await evalJs(`document.querySelector('#dc_pfSave')?.click()`); await wait(ms); };
const runFlow = async (ms = 1800) => {
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'run')?.click()`);
  await wait(ms);
};
const saveAnalyze = async (ms = 1800) => { await saveOnly(); await runFlow(ms); };
const showGating = async () => {
  const has = await evalJs(`!!document.querySelector('#dc_resultNav [data-nav="gating"]')`);
  if (has) { await evalJs(`document.querySelector('#dc_resultNav [data-nav="gating"]')?.click()`); await wait(500); }
};
const resText = () => evalJs(`document.querySelector('#dc_results')?.textContent || ''`);
const resHtml = () => evalJs(`document.querySelector('#dc_results')?.innerHTML || ''`);
const chip = (sel) => evalJs(`document.querySelector('#dc_results ${sel}')?.textContent.trim() || ''`);

try {
  if (!serverReady) throw new Error('本地服务未启动');
  await send('Page.navigate', { url: URL });
  await wait(1400);
  await evalJs(`location.hash = '#/designCenter'`); await wait(900);
  await importStl('cube50.stl');
  await poll(`document.querySelector('#dc_hsBadge') && !document.querySelector('#dc_hsBadge').hidden ? 1 : 0`, 90000, 800);
  await wait(600);
  // 必填：材料大类（灰铁）→ 保存 → 分析（默认参数）
  await openParams('material.family');
  await setField('material.family', '灰铁');
  await saveAnalyze(1800); await showGating();

  /* ============ A 默认状态 ============ */
  await openParams('process.filterUsed');
  const aUi = JSON.parse(await evalJs(`(() => {
    const radios = [...document.querySelectorAll('[data-pf="process.filterUsed"]')];
    const fld = radios[0]?.closest('.dc-dlg-fld');
    return JSON.stringify({
      n: radios.length, vals: radios.map(r => r.value), checked: radios.filter(r => r.checked).map(r => r.value),
      labels: radios.map(r => r.closest('label')?.textContent.trim()),
      visible: !!fld && !fld.hidden && !!(fld.offsetWidth || fld.offsetHeight),
      inDetails: !!fld?.closest('details'),
      hint: fld?.querySelector('.dc-dlg-note')?.textContent || '',
      customHidden: [...document.querySelectorAll('[data-ratio-custom-field]')].every(el => el.hidden),
      projectUsed: null,
    }); })()`));
  const aProj = await projEval(`return { used: p.getV('process.filterUsed'), rk: p.getV('process.ratioKey'), s: p.getV('process.ratioCustomS'), r: p.getV('process.ratioCustomR'), g: p.getV('process.ratioCustomG') };`);
  check('A1 过滤网单选始终直接可见（不在 <details> 内），默认「不使用」', aUi.n === 2 && aUi.visible && aUi.inDetails === false && aUi.checked.join() === 'false' && aProj.used === false,
    JSON.stringify({ visible: aUi.visible, inDetails: aUi.inDetails, checked: aUi.checked, used: aProj.used }));
  check('A2 两个选项文案为 不使用 / 使用', aUi.labels.join('|') === '不使用|使用', aUi.labels.join('|'));
  check('A3 常驻提示含企业规则与 V3.2.2、非国家/行业标准', /V3\.2\.2/.test(aUi.hint) && /企业工艺参数/.test(aUi.hint) && /不是国家\/行业统一标准/.test(aUi.hint), aUi.hint.slice(0, 70));
  check('A4 默认比例=自动推荐（空串），自定义三输入隐藏；自定义默认值 1/2/2', aProj.rk === '' && aUi.customHidden && aProj.s === 1 && aProj.r === 2 && aProj.g === 2,
    JSON.stringify(aProj));
  const defText = await resText();
  check('A5 默认结果页显示「过滤网：不使用」与 fv 基准值 0.8', defText.includes('过滤网：不使用') && defText.includes('未使用过滤网：流速系数 fv = 0.8（保持基准值）。'),
    (defText.match(/过滤网：不使用|未使用过滤网[^。]*。/) || []).join(' | ').slice(0, 80));
  const defCore = await evalJs(`JSON.stringify([...document.querySelectorAll('#dc_results .dc-core-card')].map(e => e.textContent.trim()))`);

  /* ============ B 过滤网使用（顶注/底注） ============ */
  await openParams('process.filterUsed');
  await setRadio('process.filterUsed', 'true');
  const draftProj = await projEval(`return p.getV('process.filterUsed')`);
  const footDirty = await evalJs(`document.querySelector('#dc_taskHint')?.textContent || ''`);
  check('B1 切换「使用」只进草稿：保存前项目仍为 false，页脚提示有未保存修改', draftProj === false && /尚未保存/.test(footDirty), `proj=${draftProj} hint=${footDirty.slice(0, 40)}`);
  await saveOnly();
  const savedUsed = await projEval(`return p.getV('process.filterUsed')`);
  check('B2 点「保存」后写入项目 filterUsed=true（不自动分析）', savedUsed === true, String(savedUsed));
  await runFlow(1800); await showGating();
  const f1Text = await resText(); const f1Html = await resHtml();
  check('B3 结果页明确显示已用过滤网与 fv 影响（可视化行，非仅折叠明细）',
    f1Html.includes('data-gating-filter-used="1"') && (await chip('[data-gating-filter-chip]')) === '过滤网：使用'
    && f1Text.includes('已使用过滤网：流速系数 fv = 0.7（基准 0.8 − 0.1，企业规则）'),
    ((await chip('[data-gating-filter-chip]')) + ' | ' + (f1Text.match(/已使用过滤网[^。]*。/) || [''])[0]).slice(0, 110));
  check('B4 明细行显示已用过滤网 −0.1，且 fv = 0.7（0.8 − 0.1）', f1Text.includes('流速系数 fv（已用过滤网 −0.1）') && f1Html.includes('0.7（0.8 − 0.1）'), '');
  const usedCore = await evalJs(`JSON.stringify([...document.querySelectorAll('#dc_results .dc-core-card')].map(e => e.textContent.trim()))`);
  check('B5 使用过滤网后结果数值发生变化（与默认结果核心卡不同）', usedCore !== defCore, 'core cards differ');
  // 切换浇注方向 底注 → fv 0.35（基准 0.45 − 0.1）
  await openParams('process.pourPos');
  await setField('process.pourPos', '底注');
  await saveAnalyze(1800); await showGating();
  const bText = await resText();
  check('B6 切换浇注方向为底注并要求重算：fv 随方向变为 0.35（0.45 − 0.1）',
    bText.includes('已使用过滤网：流速系数 fv = 0.35（基准 0.45 − 0.1，企业规则）') && bText.includes('0.35（0.45 − 0.1）'),
    (bText.match(/已使用过滤网[^。]*。/) || [''])[0].slice(0, 90));
  // 回到顶注
  await openParams('process.pourPos');
  await setField('process.pourPos', '顶注');
  await saveAnalyze(1800);

  /* ============ C 自定义比例：显隐 / 非法校验 / 保存 / 结果 ============ */
  await openParams('process.ratioKey');
  // 选自定义前：ratioCustom 隐藏
  check('C1 选「自定义」前三输入隐藏', await evalJs(`[...document.querySelectorAll('[data-ratio-custom-field]')].every(el => el.hidden)`));
  await setField('process.ratioKey', '__custom');
  const cUi = JSON.parse(await evalJs(`(() => {
    const q = (path) => [...document.querySelectorAll('[data-pf="' + path + '"]')][0];
    const info = (path) => { const el = q(path); const fld = el?.closest('.dc-dlg-fld'); const r = el?.getBoundingClientRect();
      return { visible: !!fld && !fld.hidden && !!r && r.width > 0, value: el?.value, label: fld?.querySelector('label')?.textContent || '' }; };
    return JSON.stringify({ s: info('process.ratioCustomS'), r: info('process.ratioCustomR'), g: info('process.ratioCustomG'),
      hint: q('process.ratioCustomS')?.closest('.dc-dlg-fld')?.querySelector('.dc-dlg-note')?.textContent || '',
      saveDisabled: document.querySelector('#dc_pfSave')?.disabled });
  })()`));
  check('C2 选「自定义」后显示三个输入框（直/横/内），默认 1 / 2 / 2，保存可用',
    cUi.s.visible && cUi.r.visible && cUi.g.visible && cUi.s.value === '1' && cUi.r.value === '2' && cUi.g.value === '2' && cUi.saveDisabled === false,
    JSON.stringify({ s: cUi.s.value, r: cUi.r.value, g: cUi.g.value, labels: [cUi.s.label, cUi.r.label, cUi.g.label] }));
  check('C2 提示说明截面积相对比例、等比缩放等价、R7 1.5 与标准梯形', /截面积相对比例/.test(cUi.hint) && /等比缩放等价/.test(cUi.hint) && /R7 审核上限按 1\.5 m\/s/.test(cUi.hint) && /标准梯形/.test(cUi.hint), cUi.hint.slice(0, 80));

  const invalidCase = async (s, r, g, expectText) => {
    await setField('process.ratioCustomS', s); await setField('process.ratioCustomR', r); await setField('process.ratioCustomG', g);
    await wait(250);
    return JSON.parse(await evalJs(`(() => {
      const warn = document.querySelector('[data-custom-warn="process.ratioCustomS"]');
      const inp = document.querySelector('[data-pf="process.ratioCustomS"]');
      return JSON.stringify({ warnHidden: warn?.hidden, warnText: warn?.textContent || '', saveDisabled: document.querySelector('#dc_pfSave')?.disabled, bad: inp?.classList.contains('bad') });
    })()`));
  };
  const inv0 = await invalidCase('0', '2', '2');
  check('C3 非法 0：行内提示 + 输入标红 + 保存按钮禁用', inv0.warnHidden === false && /直浇道比例 S直 必须为大于 0 且不超过 1000 的有限数字/.test(inv0.warnText) && inv0.saveDisabled === true && inv0.bad === true, JSON.stringify(inv0).slice(0, 130));
  const invNeg = await invalidCase('-2', '2', '2');
  check('C4 非法负数 -2：同样拦截', invNeg.warnHidden === false && invNeg.saveDisabled === true, invNeg.warnText);
  const invEmpty = await invalidCase('', '2', '2');
  check('C5 空值：同样拦截（不得当作 0 或默认值放行）', invEmpty.warnHidden === false && invEmpty.saveDisabled === true, invEmpty.warnText);
  const invHuge = await invalidCase('1e12', '2', '2');
  check('C6 超大值 1e12：同样拦截（≤1000）', invHuge.warnHidden === false && /不超过 1000/.test(invHuge.warnText) && invHuge.saveDisabled === true, invHuge.warnText);
  const invSpread = await invalidCase('1', '2', '1000');
  check('C7 极端比值 1:2:1000（最大/最小>100）：同样拦截', invSpread.warnHidden === false && /最大 \/ 最小比值不得超过 100/.test(invSpread.warnText) && invSpread.saveDisabled === true, invSpread.warnText);
  // 保存按钮被禁用 + 直接点保存也不得落盘非法值
  const projWhileInvalid = await projEval(`return { rk: p.getV('process.ratioKey'), s: p.getV('process.ratioCustomS') }`);
  check('C8 非法草稿未写入项目（ratioKey 仍为已保存的自动 / S 仍为默认 1）', projWhileInvalid.rk === '' && projWhileInvalid.s === 1, JSON.stringify(projWhileInvalid));
  // 恢复合法 1/2/2 → 提示消失、保存可用
  await setField('process.ratioCustomS', '1'); await setField('process.ratioCustomR', '2'); await setField('process.ratioCustomG', '2');
  const restored = JSON.parse(await evalJs(`(() => { const warn = document.querySelector('[data-custom-warn="process.ratioCustomS"]');
    return JSON.stringify({ hidden: warn?.hidden, saveDisabled: document.querySelector('#dc_pfSave')?.disabled }); })()`));
  check('C9 恢复合法 1/2/2：提示隐藏、保存按钮恢复可用', restored.hidden === true && restored.saveDisabled === false, JSON.stringify(restored));
  await saveAnalyze(1800); await showGating();
  const cProj = await projEval(`return { rk: p.getV('process.ratioKey'), s: p.getV('process.ratioCustomS'), r: p.getV('process.ratioCustomR'), g: p.getV('process.ratioCustomG') }`);
  const c1Chip = await chip('[data-gating-ratio-chip]');
  const c1Text = await resText(); const c1Html = await resHtml();
  check('C10 保存后项目 ratioKey=__custom、三值 1/2/2', cProj.rk === '__custom' && cProj.s === 1 && cProj.r === 2 && cProj.g === 2, JSON.stringify(cProj));
  check('C11 结果页显示「自定义比例 1 : 2 : 2」（不再显示 —）', c1Chip === '自定义比例 1 : 2 : 2' && !/^-$/.test(c1Chip), c1Chip);
  check('C12 结果页说明 R7 1.5 与自动标准梯形；横浇道 chip = 标准梯形；明细显示 自定义式 R7 ≤1.5',
    c1Html.includes('data-gating-ratio-custom') && c1Text.includes('企业 R7 审核上限按 1.5 m/s 显示') && c1Text.includes('未手动选择截面时自动采用标准梯形')
    && c1Text.includes('横浇道：标准梯形') && c1Text.includes('自定义式 R7 ≤1.5'), (c1Text.match(/自定义比例 1 : 2 : 2[^。]*。/) || [''])[0].slice(0, 100));
  const c1Core = await evalJs(`JSON.stringify([...document.querySelectorAll('#dc_results .dc-core-card')].map(e => e.textContent.trim()))`);
  check('C13 自定义 1:2:2 + 过滤网同时启用：过滤网显示仍为使用、fv=0.7', c1Text.includes('过滤网：使用') && c1Text.includes('已使用过滤网：流速系数 fv = 0.7（基准 0.8 − 0.1，企业规则）'), '');

  /* 等比 2:4:4 → 结果核心卡与 1:2:2 完全一致，仅显示比例不同 */
  await openParams('process.ratioCustomS');
  await setField('process.ratioCustomS', '2'); await setField('process.ratioCustomR', '4'); await setField('process.ratioCustomG', '4');
  await saveAnalyze(1800); await showGating();
  const c2Chip = await chip('[data-gating-ratio-chip]');
  const c2Core = await evalJs(`JSON.stringify([...document.querySelectorAll('#dc_results .dc-core-card')].map(e => e.textContent.trim()))`);
  check('C14 等比 2:4:4：显示「自定义比例 2 : 4 : 4」，结果核心数值与 1:2:2 完全一致', c2Chip === '自定义比例 2 : 4 : 4' && c2Core === c1Core, `${c2Chip} | equal=${c2Core === c1Core}`);

  /* 非等比例 1:1:4 */
  await openParams('process.ratioCustomS');
  await setField('process.ratioCustomS', '1'); await setField('process.ratioCustomR', '1'); await setField('process.ratioCustomG', '4');
  await saveAnalyze(1800); await showGating();
  const c3Chip = await chip('[data-gating-ratio-chip]');
  const c3Core = await evalJs(`JSON.stringify([...document.querySelectorAll('#dc_results .dc-core-card')].map(e => e.textContent.trim()))`);
  const c3Text = await resText();
  check('C15 非等比例 1:1:4：显示正确、明细实际面积比 1 : 1 : 4（实），仍显示 自定义式 R7 ≤1.5',
    c3Chip === '自定义比例 1 : 1 : 4' && c3Text.includes('1 : 1 : 4（实') && c3Text.includes('自定义式 R7 ≤1.5') && c3Text !== c1Text,
    `${c3Chip} | ratioRow=${c3Text.includes('1 : 1 : 4（实')} | r7=${c3Text.includes('自定义式 R7 ≤1.5')}`);

  /* 关闭过滤网（自定义保持）→ 过滤网与自定义独立 */
  await openParams('process.filterUsed');
  await setRadio('process.filterUsed', 'false');
  await saveAnalyze(1800); await showGating();
  const dText = await resText(); const dHtml = await resHtml();
  check('D1 自定义比例保持 1:1:4 时关闭过滤网：过滤网显示未使用、fv=0.8，自定义比例仍显示',
    (await chip('[data-gating-filter-chip]')) === '过滤网：不使用' && dHtml.includes('data-gating-filter-used="0"')
    && dText.includes('未使用过滤网：流速系数 fv = 0.8（保持基准值）。') && (await chip('[data-gating-ratio-chip]')) === '自定义比例 1 : 1 : 4'
    && dText.includes('自定义式 R7 ≤1.5'), '');

  /* ============ E 英文界面 ============ */
  await evalJs(`document.querySelector('.lang-btn[data-lang="en-US"]')?.click()`); await wait(1000);
  await showGating();
  await openParams('process.ratioKey');
  const enUi = JSON.parse(await evalJs(`(() => {
    const fld = [...document.querySelectorAll('[data-pf="process.filterUsed"]')][0]?.closest('.dc-dlg-fld');
    const labels = [...document.querySelectorAll('[data-pf="process.filterUsed"]')].map(r => r.closest('label')?.textContent.trim());
    const cl = (path) => [...document.querySelectorAll('[data-pf="' + path + '"]')][0]?.closest('.dc-dlg-fld')?.querySelector('label')?.textContent.trim() || '';
    return JSON.stringify({
      labels, filterHint: fld?.querySelector('.dc-dlg-note')?.textContent || '',
      filterLabel: fld?.querySelector('label')?.textContent.trim() || '',
      cS: cl('process.ratioCustomS'), cR: cl('process.ratioCustomR'), cG: cl('process.ratioCustomG'),
      cHint: [...document.querySelectorAll('[data-pf="process.ratioCustomS"]')][0]?.closest('.dc-dlg-fld')?.querySelector('.dc-dlg-note')?.textContent || '',
      ratioSelLabel: [...document.querySelectorAll('[data-pf="process.ratioKey"]')][0]?.selectedOptions?.[0]?.textContent.trim() || '',
    }); })()`));
  check('E1 英文参数面板：Filter / Not used / Used 与英文提示（无中文）',
    /Filter/.test(enUi.filterLabel) && enUi.labels.join('|') === 'Not used|Used' && /With a filter, the flow factor fv is reduced by 0\.1/.test(enUi.filterHint) && !/[\u4e00-\u9fff]/.test(enUi.filterHint),
    `${enUi.filterLabel} | ${enUi.labels.join('|')}`);
  check('E2 英文自定义三输入标签与提示（无中文）',
    enUi.cS.startsWith('Sprue ratio S sprue') && enUi.cR.startsWith('Runner ratio S runner') && enUi.cG.startsWith('Ingate ratio S ingate') && /A custom ratio is a relative cross-sectional area ratio/.test(enUi.cHint) && !/[\u4e00-\u9fff]/.test(enUi.cHint),
    `${enUi.cS} / ${enUi.cR} / ${enUi.cG}`);
  const enRes = JSON.parse(await evalJs(`(() => {
    const t = (sel) => document.querySelector('#dc_results ' + sel)?.textContent.trim() || '';
    const res = document.querySelector('#dc_results');
    return JSON.stringify({
      filterChip: t('[data-gating-filter-chip]'), ratioChip: t('[data-gating-ratio-chip]'),
      filterLine: res?.querySelector('.dc-gating-filter')?.textContent.trim() || '',
      customLine: res?.querySelector('[data-gating-ratio-custom]')?.textContent.trim() || '',
    }); })()`));
  check('E3 英文结果页：Filter: Not used / Custom ratio 1 : 1 : 4 与英文说明（无中文残留）',
    enRes.filterChip === 'Filter: Not used' && enRes.ratioChip === 'Custom ratio 1 : 1 : 4'
    && /No filter: flow factor fv = 0\.8/.test(enRes.filterLine) && /Custom ratio 1 : 1 : 4:/.test(enRes.customLine)
    && !/[\u4e00-\u9fff]/.test(enRes.filterLine) && !/[\u4e00-\u9fff]/.test(enRes.customLine),
    JSON.stringify(enRes).slice(0, 160));
  // 回到中文
  await evalJs(`document.querySelector('.lang-btn[data-lang="zh-CN"]')?.click()`); await wait(1000);

  /* ============ F 移动端 390×844 ============ */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(600);
  await openParams('process.ratioKey');
  await wait(400);
  const mLayout = JSON.parse(await evalJs(`(() => {
    const doc = document.documentElement;
    const panel = document.querySelector('#dc_taskPanel');
    const body = document.querySelector('#dc_taskBody') || document.querySelector('#dc_paramBody');
    const radios = [...document.querySelectorAll('[data-pf="process.filterUsed"]')];
    const radLabelH = radios.map(r => Math.round(r.closest('label')?.getBoundingClientRect().height || 0));
    const inputs = ['process.ratioCustomS', 'process.ratioCustomR', 'process.ratioCustomG'].map(path => {
      const el = document.querySelector('[data-pf="' + path + '"]'); const b = el?.getBoundingClientRect();
      return { w: Math.round(b?.width || 0), visible: !!b && b.width > 0 && b.height > 0 };
    });
    const over = (el) => el ? Math.round(el.scrollWidth - el.clientWidth) : null;
    return JSON.stringify({
      docOver: Math.round(doc.scrollWidth - doc.clientWidth),
      panelOver: over(panel), bodyOver: over(body), bodyW: Math.round(body?.getBoundingClientRect().width || 0),
      radLabelH, inputs, saveDisabled: document.querySelector('#dc_pfSave')?.disabled,
    }); })()`));
  check('F1 移动端 390×844：页面/参数面板/内容区无横向溢出', mLayout.docOver <= 1 && (mLayout.panelOver ?? 0) <= 1 && (mLayout.bodyOver ?? 0) <= 1, JSON.stringify(mLayout).slice(0, 150));
  check('F2 移动端：过滤网单选触摸高度 ≥28px；自定义三输入可见且宽度 >0', mLayout.radLabelH.every(h => h >= 28) && mLayout.inputs.every(i => i.visible && i.w > 0), JSON.stringify({ h: mLayout.radLabelH, inputs: mLayout.inputs }));
  await evalJs(`document.querySelector('#dc_pfCancel')?.click()`); await wait(350);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(600);

  /* ============ G 切回预设 ============ */
  await openParams('process.ratioKey');
  await setField('process.ratioKey', '开放式 标准型');
  const hiddenAfterPreset = await evalJs(`[...document.querySelectorAll('[data-ratio-custom-field]')].every(el => el.hidden)`);
  check('G1 选回预设后自定义三输入立即隐藏', hiddenAfterPreset === true);
  await saveAnalyze(1800); await showGating();
  const gProj = await projEval(`return { rk: p.getV('process.ratioKey'), s: p.getV('process.ratioCustomS'), r: p.getV('process.ratioCustomR'), g: p.getV('process.ratioCustomG'), used: p.getV('process.filterUsed') }`);
  const gChip = await chip('[data-gating-ratio-chip]');
  const gText = await resText();
  check('G2 切回预设：项目 ratioKey=开放式 标准型；自定义三值保留；结果恢复预设显示（扁梯形，无自定义说明）',
    gProj.rk === '开放式 标准型' && gProj.s === 1 && gProj.r === 1 && gProj.g === 4 && gChip === '开放式 标准型'
    && gText.includes('横浇道：扁梯形') && !gText.includes('自定义比例'),
    `${gChip} | ${JSON.stringify(gProj)}`);
  check('G3 结果页恢复预设口径（开放式 R7 ≤1）且自定义说明消失', gText.includes('开放式 R7 ≤1') && !gText.includes('data-gating-ratio-custom'), (gText.match(/R7 ≤[0-9.]+/g) || []).join(','));

  /* ============ 运行期异常 / 控制台 ============ */
  check('H1 全程无未捕获运行期异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | ').slice(0, 240));
  check('H2 全程浏览器控制台无 error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ').slice(0, 240));

  console.log(`\n结果：${failures === 0 ? '✅ 全部通过' : `❌ ${failures} 项失败`}\n`);
} catch (e) {
  failures++;
  console.error('\n脚本异常：', e.stack || e.message);
} finally {
  try { ws.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  if (server) try { server.kill(); } catch (e) {}
  await wait(700);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  process.exit(failures === 0 ? 0 : 1);
}
