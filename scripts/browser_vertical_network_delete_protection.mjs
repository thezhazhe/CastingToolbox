// ============================================================
// 垂直造型线自由结构 · Layer / Branch 删除固定面积约束保护
// 覆盖：Layer（有/无 Branch）、Branch（branch/ingate 目标）、
//       删除约束后正常删除、无约束正常删除、Runner 原有行为、
//       数据实际保留/删除（不只检查文案）、无未捕获异常。
// 用法: node scripts/browser_vertical_network_delete_protection.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9253;
const URL = 'http://localhost:8090/';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_delete_protection';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(URL); if (r.ok) return; } catch (e) { /* noop */ }
    await wait(300);
  }
  throw new Error('server not reachable');
}
async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      if (r.ok) { const list = await r.json(); const p = list.find((t) => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; }
    } catch (e) { /* noop */ }
    await wait(300);
  }
  throw new Error('CDP not reachable');
}
let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('no'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
await waitForServer();

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--disable-extensions', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const exceptions = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pending.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    exceptions.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text);
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    exceptions.push(m.params.entry.text);
  }
};
await send('Runtime.enable'); await send('Log.enable');
const evalJS = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page-exc: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text).slice(0, 300));
  return r.result.value;
};
const run = evalJS;
const nav = async (hash) => { await send('Page.navigate', { url: URL + '#' + hash }); await wait(700); };
const waitFor = async (expr, ms = 7000, label = expr) => {
  const t0 = Date.now(); let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 220); }
    await wait(150);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 3).join(' / ') || '无'}`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const p = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const clickLast = (sel) => evalJS(`(() => { const a = document.querySelectorAll(${JSON.stringify(sel)}); const el = a[a.length - 1]; if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); el.click(); return true; })()`);
const fixedSnapshot = () => evalJS(`(() => {
  const row = document.querySelector('[data-fixed-row]');
  const target = row?.querySelector('[data-fa-target]');
  return {
    rows: document.querySelectorAll('[data-fixed-row]').length,
    id: row?.dataset.fixedRow || null,
    target: target?.value || null,
    targetText: target?.selectedOptions?.[0]?.textContent || '',
  };
})()`);
const structureSnapshot = () => evalJS(`(() => ({
  layers: document.querySelectorAll('.vgn-layer-chip').length,
  branches: document.querySelectorAll('.vgn-branch').length,
  castings: document.querySelectorAll('[data-casting-weight]').length,
  gates: document.querySelectorAll('#vgn_gates tbody tr').length,
  fixedRows: document.querySelectorAll('[data-fixed-row]').length,
  confirms: (window.__confirms || []).length,
}))()`);
const enterFree = async () => {
  const already = await evalJS(`!!document.getElementById('vgn_sys')`);
  if (!already) {
    await waitFor(`document.querySelector('[data-open-network]')`, 6000, 'default entry');
    await click('[data-open-network]');
  }
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_fixedResults')`, 7000, 'free view');
};
const fresh = async () => {
  await nav('calculators/vertical_gating');
  await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`);
  await send('Page.reload');
  await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); window.__confirms = []; window.confirm = (m) => { window.__confirms.push(m); return true; }; true`);
  await wait(300);
  await enterFree();
};
const setFaTargetByText = async (needle) => {
  const value = await run(`(() => {
    const sel = document.querySelector('[data-fa-target]');
    const opt = Array.from(sel.options).find((o) => o.textContent.includes(${JSON.stringify(needle)}));
    return opt ? opt.value : null;
  })()`);
  if (!value) throw new Error('no fixed target matching ' + needle);
  await setInput('[data-fa-target]', value);
  return value;
};
const addFixed = async (kind, targetNeedle = null) => {
  await click('#vgn_addFixed');
  if (kind !== 'runner') await setInput('[data-fa-kind]', kind);
  if (targetNeedle) await setFaTargetByText(targetNeedle);
  await waitFor(`document.querySelector('[data-fixed-row]')`, 4000, 'fixed row');
  return fixedSnapshot();
};
const removeFixed = async () => {
  await click('[data-del-fa]');
  await waitFor(`document.querySelectorAll('[data-fixed-row]').length === 0`, 4000, 'fixed removed');
};

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');

  // 1. 有 Branch 的 Layer：Segment 固定面积阻止删除
  await fresh();
  const segFixed = await addFixed('segment', 'R1·L1');
  const segBefore = await structureSnapshot();
  await click('[data-del-layer]');
  await wait(350);
  const segAfter = await structureSnapshot();
  const segError = await text('#vgn_formError');
  check('D1 有 Branch 的 Layer：Segment 固定面积阻止删除且数据保留',
    segAfter.layers === segBefore.layers
    && segAfter.branches === segBefore.branches
    && segAfter.castings === segBefore.castings
    && segAfter.gates === segBefore.gates
    && segAfter.fixedRows === 1
    && segError.includes(segFixed.id)
    && segError.includes('R1·L1')
    && segAfter.confirms === segBefore.confirms);
  await removeFixed();
  await click('[data-del-layer]');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 1`, 4000, 'layer delete after fixed removed');
  check('D2 主动删除 Segment 固定面积后，Layer 可正常删除', (await structureSnapshot()).layers === 1);

  // 2. 无 Branch 的 Layer：Segment 固定面积阻止删除
  await fresh();
  await click('#vgn_addLayer');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 3`, 4000, 'third layer');
  const emptyLayerFixed = await addFixed('segment', 'R1·L3');
  const emptyLayerBefore = await structureSnapshot();
  await clickLast('[data-del-layer]');
  await wait(350);
  const emptyLayerAfter = await structureSnapshot();
  const emptyLayerError = await text('#vgn_formError');
  check('D3 无 Branch 的 Layer：Segment 固定面积阻止删除，不再静默删除约束',
    emptyLayerAfter.layers === emptyLayerBefore.layers
    && emptyLayerAfter.fixedRows === 1
    && emptyLayerError.includes(emptyLayerFixed.id)
    && emptyLayerError.includes('R1·L3')
    && emptyLayerAfter.confirms === emptyLayerBefore.confirms);
  await removeFixed();
  await clickLast('[data-del-layer]');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 2`, 4000, 'empty layer delete after fixed removed');
  check('D4 主动删除约束后，无 Branch 的 Layer 可正常删除', (await structureSnapshot()).layers === 2);

  // 3. Branch 上有固定面积约束
  await fresh();
  const branchFixed = await addFixed('branch');
  const branchBefore = await structureSnapshot();
  await click('[data-del-branch]');
  await wait(350);
  const branchAfter = await structureSnapshot();
  const branchError = await text('#vgn_formError');
  check('D5 Branch 固定面积阻止删除，Branch/Casting/Ingate 保留',
    branchAfter.branches === branchBefore.branches
    && branchAfter.castings === branchBefore.castings
    && branchAfter.gates === branchBefore.gates
    && branchAfter.fixedRows === 1
    && branchError.includes(branchFixed.id)
    && branchAfter.confirms === branchBefore.confirms);
  await removeFixed();
  await click('[data-del-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 1`, 4000, 'branch delete after branch fixed removed');
  check('D6 主动删除 Branch 固定面积后，Branch 可正常删除', (await structureSnapshot()).branches === 1);

  // 4. Branch 对应 Ingate 上有固定面积约束
  await fresh();
  const ingateFixed = await addFixed('ingate');
  const ingateBefore = await structureSnapshot();
  await click('[data-del-branch]');
  await wait(350);
  const ingateAfter = await structureSnapshot();
  const ingateError = await text('#vgn_formError');
  check('D7 Branch 对应 Ingate 固定面积阻止删除，数据保留',
    ingateAfter.branches === ingateBefore.branches
    && ingateAfter.castings === ingateBefore.castings
    && ingateAfter.gates === ingateBefore.gates
    && ingateAfter.fixedRows === 1
    && ingateError.includes(ingateFixed.id)
    && ingateError.includes('R1·L1·B1·C1')
    && ingateAfter.confirms === ingateBefore.confirms);
  await removeFixed();
  await click('[data-del-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 1`, 4000, 'branch delete after ingate fixed removed');
  check('D8 主动删除 Ingate 固定面积后，Branch 可正常删除', (await structureSnapshot()).branches === 1);

  // 5. 没有相关约束：Branch / Layer 原有删除功能
  await fresh();
  await click('[data-del-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 1`, 4000, 'normal branch delete');
  check('D9 无固定面积约束时 Branch 原有删除正常', (await structureSnapshot()).branches === 1
    && (await structureSnapshot()).fixedRows === 0);
  await click('[data-del-layer]'); // L1 now has no branch
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 1`, 4000, 'normal empty layer delete');
  check('D10 无固定面积约束时 Layer 原有删除正常', (await structureSnapshot()).layers === 1);

  // 6. Runner 原有删除确认和约束行为不变
  await fresh();
  const runnerFixed = await addFixed('runner');
  const runnerBefore = await structureSnapshot();
  await click('[data-del-runner]');
  await waitFor(`document.querySelectorAll('.vgn-runner-card').length === 0`, 4000, 'runner delete existing behavior');
  const runnerAfter = await structureSnapshot();
  check('D11 Runner 原有删除确认与约束清理行为保持不变',
    runnerAfter.confirms === runnerBefore.confirms + 1
    && runnerAfter.fixedRows === 0
    && runnerFixed.rows === 1);

  check('D12 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
