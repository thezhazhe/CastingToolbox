// ============================================================
// 旧默认垂直造型线 → 自由结构载入 浏览器验收
// 覆盖：真实 A/B/C 几何、不均匀 n、确认/取消、来源提示、持久化、
//       JSON 往返、底入几何、H-only 快照警告、无旧输入保护。
// 用法: node scripts/browser_vertical_legacy_load.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9250;
const URL = 'http://localhost:8090/';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_legacy';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const LEGACY_KEY = 'castingToolbox.verticalGating.legacyInput';
mkdirSync('D:/CDXProject/_disa_tmp/shots', { recursive: true });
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
const nav = async (hash) => { await send('Page.navigate', { url: URL + '#' + hash }); await wait(700); };
const reload = async () => { await send('Page.reload'); await wait(800); };
const waitFor = async (expr, ms = 7000, label = expr) => {
  const t0 = Date.now(); let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 200); }
    await wait(150);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 3).join(' / ') || '无'}`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const setSelect = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const enterFree = async () => {
  const already = await evalJS(`!!document.getElementById('vgn_sys')`);
  if (!already) {
    await waitFor(`document.querySelector('[data-open-network]')`, 5000, 'default entry');
    await click('[data-open-network]');
  }
  await waitFor(`document.getElementById('vgn_sys')`, 6000, 'free view');
};
const importFile = (name, body) => evalJS(`(() => { const input = document.getElementById('vgn_importFile'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: 'application/json' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const layerValues = () => evalJS(`Array.from(document.querySelectorAll('[data-layer-a]')).map((x) => x.value).join(',')`);
const layerHText = () => evalJS(`Array.from(document.querySelectorAll('.vgn-layer-h')).map((x) => x.textContent).join('|')`);
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await nav('calculators/vertical_gating/legacy');
  await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); sessionStorage.removeItem(${JSON.stringify(LEGACY_KEY)}); window.confirm = () => true; true`);
  await waitFor(`document.querySelector('[data-open-network]') && document.getElementById('vg_summary')`, 6000, 'legacy default');

  // 旧模板：不均匀 n + 明确 t；保持默认 A=135/260/385 真实几何
  await setInput('#vg_t', '4');
  await evalJS(`(() => { const els = document.querySelectorAll('#vg_layers [data-ln]'); [1,2,3].forEach((v,i) => { const el = els[i]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }); return true; })()`);
  await waitFor(`(() => { const x = JSON.parse(sessionStorage.getItem(${JSON.stringify(LEGACY_KEY)}) || 'null'); return x && x.t === 4 && Array.isArray(x.n) && x.n.join(',') === '1,2,3'; })()`, 5000, 'legacy bridge published');
  await enterFree();
  check('L1 自由结构有旧模板载入按钮', await evalJS(`!!document.getElementById('vgn_loadLegacy')`));
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 7000, 'legacy loaded');
  check('L2 不均匀 n 完整转换：2 Runner、6 Branch、12 Gate', (await evalJS(`document.querySelectorAll('.vgn-runner-card').length`)) === 2
    && (await evalJS(`document.querySelectorAll('.vgn-branch').length`)) === 6
    && (await evalJS(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 12);
  check('L3 真实 A 与旧 H 保留（top）', (await layerValues()) === '135,260,385' && (await layerHText()).includes('H=135'));
  check('L4 t/材料/总重正确', (await evalJS(`document.querySelector('#vgn_t').value`)) === '4'
    && (await evalJS(`document.querySelector('#vgn_mat').value`)) === '灰铸铁'
    && (await text('.vgn-kpis')).includes('8.4'));
  check('L5 来源提示明确为旧模板/真实几何', !(await text('#vgn_sourceNote')).includes('历史H快照')
    && (await text('#vgn_sourceNote')).includes('旧默认'));
  const saved = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))`);
  check('L6 旧模板载入后自动写入完整自由结构草稿', saved && saved.data.castings.length === 12
    && saved.data.layers.map((x) => x.aMm).join(',') === '135,260,385'
    && saved.data.settings.t === 4);

  // 取消载入不改变当前方案
  const firstWeight = '[data-casting-weight]';
  await setInput(firstWeight, '1.3');
  await evalJS(`window.confirm = () => false; true`);
  await click('#vgn_loadLegacy');
  await wait(400);
  check('L7 取消载入不替换当前自由结构', (await evalJS(`document.querySelector('[data-casting-weight]').value`)) === '1.3');
  await evalJS(`window.confirm = () => true; true`);
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelector('[data-casting-weight]').value === '0.7'`, 5000, 'reload legacy confirmation');
  check('L8 确认后替换回旧模板方案', (await text('.vgn-kpis')).includes('8.4'));

  // 刷新恢复 + JSON 导出/导入
  await reload();
  await enterFree();
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 6000, 'restored legacy 12 gates');
  check('L9 刷新后恢复旧模板自由结构及来源提示', (await evalJS(`document.querySelectorAll('.vgn-runner-card').length`)) === 2
    && (await evalJS(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 12
    && (await text('#vgn_sourceNote')).includes('旧默认'));
  await evalJS(`(() => {
    window.__vgnDownloads = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        const name = this.download;
        fetch(this.href).then((r) => r.text()).then((t) => window.__vgnDownloads.push({ name, text: t })).catch(() => {});
      }
      return orig.call(this);
    };
    return true;
  })()`);
  await click('#vgn_export');
  await waitFor(`window.__vgnDownloads && window.__vgnDownloads.length === 1`, 5000, 'legacy export');
  const dl = await evalJS(`window.__vgnDownloads[0]`);
  const doc = JSON.parse(dl.text);
  check('L10 旧模板结构可导出 JSON（无结果字段）', doc.schema === 'casting-toolbox.vertical-network'
    && doc.data.castings.length === 12 && !('Fsingle' in doc.data));
  await importFile('legacy_roundtrip.json', dl.text);
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('已导入')`, 5000, 'legacy JSON import');
  check('L11 旧模板 JSON 可重新导入并保持 12 件', (await evalJS(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 12);

  // 底入真实 A/C：H 由 A 与共同 C 派生，而不是回放 H
  await nav('calculators/vertical_gating/legacy');
  await evalJS(`window.confirm = () => true; true`);
  await setSelect('#vg_pos', 'bottom');
  await wait(200);
  await setInput('#vg_cb', '400');
  await evalJS(`(() => { const els = document.querySelectorAll('[data-la]'); [335,460,585].forEach((v,i) => { const el = els[i]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }); return true; })()`);
  await setInput('#vg_t', '4');
  await waitFor(`(() => { const x = JSON.parse(sessionStorage.getItem(${JSON.stringify(LEGACY_KEY)}) || 'null'); return x && x.position === 'bottom' && Array.isArray(x.aPerLayer) && x.aPerLayer[0] === 335 && x.cbMm === 400; })()`, 5000, 'bottom bridge');
  await enterFree();
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 7000, 'bottom loaded');
  check('L12 底入 A/C 几何保留并派生旧 H', (await layerValues()) === '335,460,585'
    && (await layerHText()).includes('H=135') && (await layerHText()).includes('H=260')
    && (await layerHText()).includes('H=385'));
  check('L13 底入来源仍标记真实几何', (await text('#vgn_sourceNote')).includes('旧默认'));

  // H-only 旧快照必须被诚实标记
  const snap = { mat: '灰铸铁', system: 'pressurized', Gc: 0.7, wallMm: 20, H: [135, 260, 385], n: [2, 2, 2], t: 4, sIngate: 3, mIngate: 0.5, mRunner: 0.7, yieldRate: 0.7, sourceLabel: 'H-only snapshot' };
  await evalJS(`sessionStorage.setItem(${JSON.stringify(LEGACY_KEY)}, ${JSON.stringify(JSON.stringify(snap))}); true`);
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelector('#vgn_sourceNote').textContent.includes('快照')`, 5000, 'snapshot warning');
  check('L14 H-only 快照明确标记，不伪装真实 A/B/C', (await text('#vgn_sourceNote')).includes('H快照')
    && (await layerValues()) === '135,260,385', `layer=${await layerValues()} | source=${await text('#vgn_sourceNote')}`);

  // 转换失败：不替换当前方案
  const mismatch = { ...snap, aPerLayer: [135, 260, 999], position: 'top' };
  await evalJS(`sessionStorage.setItem(${JSON.stringify(LEGACY_KEY)}, ${JSON.stringify(JSON.stringify(mismatch))}); true`);
  const beforeMismatch = await evalJS(`document.querySelector('[data-casting-weight]').value`);
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('转换失败')`, 4000, 'legacy conversion failure');
  check('L15a 旧模板转换失败时提示且当前方案不变', (await evalJS(`document.querySelector('[data-casting-weight]').value`)) === beforeMismatch
    && (await text('#vgn_storageNotice')).includes('当前方案未改变'));

  // 无旧输入：不替换当前方案
  await evalJS(`sessionStorage.removeItem(${JSON.stringify(LEGACY_KEY)}); true`);
  const beforeNoLegacy = await evalJS(`document.querySelector('[data-casting-weight]').value`);
  await click('#vgn_loadLegacy');
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('没有可用')`, 4000, 'no legacy input');
  check('L15 无旧模板输入时提示且当前方案不变', (await evalJS(`document.querySelector('[data-casting-weight]').value`)) === beforeNoLegacy
    && (await text('#vgn_storageNotice')).includes('没有可用'));
  check('L16 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); sessionStorage.removeItem(${JSON.stringify(LEGACY_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
