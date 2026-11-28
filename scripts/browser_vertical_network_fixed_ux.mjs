// ============================================================
// 垂直造型线自由结构 · 固定面积校核 UX 验收
// 覆盖：理论通过/容量不足/设计限制/缺少输入/几何无效，
//       桌面、390px、暗色主题，编辑/改绑/删除，以及固定面积表达与计算数值分离。
// 用法: node scripts/browser_vertical_network_fixed_ux.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9252;
const URL = 'http://localhost:8090/';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_fixed_ux';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
mkdirSync(SHOT, { recursive: true });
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
let shotN = 0;
const shot = async (name) => {
  shotN++;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${SHOT}/fixedux_${String(shotN).padStart(2, '0')}_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 ${name}.png`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const p = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const enterFree = async () => {
  const already = await evalJS(`!!document.getElementById('vgn_sys')`);
  if (!already) {
    await waitFor(`document.querySelector('[data-open-network]')`, 6000, 'default entry');
    await click('[data-open-network]');
  }
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_fixedResults')`, 7000, 'free view');
};
const branchSnapshot = () => evalJS(`Array.from(document.querySelectorAll('.vgn-branch')).map((b) => ({
  label: b.querySelector('.vgn-branch-head b').textContent.trim(),
  qty: b.querySelector('[data-branch-qty]').value,
}))`);
const setQtyByLabel = (label, value) => evalJS(`(() => {
  const b = Array.from(document.querySelectorAll('.vgn-branch')).find((x) => x.querySelector('.vgn-branch-head b').textContent.trim() === ${JSON.stringify(label)});
  if (!b) throw new Error('no branch ' + ${JSON.stringify(label)});
  const el = b.querySelector('[data-branch-qty]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(value))});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
const scrollToFixed = () => evalJS(`(() => { const e = document.querySelector('#vgn_fixedResults'); if (e) e.scrollIntoView({ block: 'center' }); return true; })()`);
const setFaTargetByLabel = (label) => evalJS(`(() => {
  const sel = document.querySelector('[data-fa-target]');
  const opt = Array.from(sel.options).find((o) => o.textContent.trim().startsWith(${JSON.stringify(label)}));
  if (!opt) throw new Error('no fixed target ' + ${JSON.stringify(label)});
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, opt.value);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await nav('calculators/vertical_gating');
  await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`);
  await send('Page.reload');
  await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await wait(300);
  await enterFree();
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(300);

  // 理论通过
  await click('#vgn_addFixed');
  await waitFor(`document.querySelectorAll('#vgn_fixedResults tbody tr').length === 1 && document.querySelector('#vgn_fixedResults').textContent.includes('理论通过能力足够')`, 6000, 'reference fixed area');
  const referenceText = await text('#vgn_fixedResults');
  check('F1 通过状态：普通用户能读到“理论通过能力足够”与后续限制',
    referenceText.includes('固定面积')
    && referenceText.includes('理论可通过重量')
    && referenceText.includes('实际分流')
    && referenceText.includes('未验证')
    && referenceText.includes('校核结论与下一步')
    && referenceText.includes('需要确认实际流量分配')
    && referenceText.includes('查看计算依据')
    && (await run(`document.querySelectorAll('#vgn_fixedResults .vgn-status-reference').length`)) >= 1);
  check('F2 保留必要参数/单位：H、m、t、mm²、kg',
    referenceText.includes('H=')
    && referenceText.includes('m=')
    && referenceText.includes('t=')
    && referenceText.includes('mm²')
    && referenceText.includes('kg'));
  await scrollToFixed();
  await shot('reference');

  // 容量不足
  await setInput('[data-fa-geometry]', '1');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('理论可通过重量不足')`, 5000, 'short capacity');
  const shortText = await text('#vgn_fixedResults');
  check('F3 容量不足：区分结论、所需面积和下一步，不笼统写“错误”',
    shortText.includes('已阻断')
    && shortText.includes('理论可通过重量不足')
    && shortText.includes('所需面积')
    && shortText.includes('增大固定面积')
    && shortText.includes('不会自动修改')
    && !shortText.includes('错误'));
  const warnText = await text('#vgn_summary .vgn-result-warnings');
  check('F4 顶部提示改为普通用户可读的固定面积汇总',
    warnText.includes('固定面积校核')
    && warnText.includes('1个未通过')
    && !warnText.includes('FIXED_CAPACITY')
    && !warnText.includes('theoretical capacity'));
  await scrollToFixed();
  await shot('short');

  // 设计限制
  await setInput('[data-fa-geometry]', '1000');
  await waitFor(`!document.querySelector('#vgn_fixedResults').textContent.includes('理论可通过重量不足')`, 5000, 'geometry restored');
  await setInput('[data-fa-limit-kind]', 'max');
  await waitFor(`document.querySelector('[data-fa-limit-area]') && !document.querySelector('[data-fa-limit-area]').disabled`, 3000, 'limit enabled');
  await setInput('[data-fa-limit-area]', '100');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('不满足设计上下限')`, 5000, 'design limit blocked');
  const limitText = await text('#vgn_fixedResults');
  check('F5 设计限制不满足：显示上下限数值、✗ 和调整建议',
    limitText.includes('设计上限')
    && limitText.includes('100mm²')
    && limitText.includes('✗')
    && limitText.includes('不满足设计上下限')
    && limitText.includes('调整固定面积或设计上下限'));
  await scrollToFixed();
  await shot('design_limit');

  // 缺少输入：空分支
  await setInput('[data-fa-limit-kind]', 'none');
  await click('[data-add-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 3`, 4000, 'empty branch candidate');
  const emptyBranch = (await branchSnapshot()).find((b) => b.label === 'R1·L1·B2');
  await setQtyByLabel(emptyBranch.label, 0);
  await waitFor(`Array.from(document.querySelectorAll('.vgn-branch')).find((b) => b.querySelector('.vgn-branch-head b').textContent.trim() === 'R1·L1·B2')?.querySelectorAll('[data-casting-weight]').length === 0`, 5000, 'empty branch');
  await setInput('[data-fa-kind]', 'branch');
  await setFaTargetByLabel('R1·L1·B2');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('暂时无法校核')`, 5000, 'missing fixed input');
  const missingText = await text('#vgn_fixedResults');
  check('F6 缺少输入：说明缺什么、不会猜值，不伪装成容量不足',
    missingText.includes('暂时无法校核')
    && missingText.includes('缺少')
    && missingText.includes('下游重量')
    && missingText.includes('不会猜测')
    && (await run(`document.querySelectorAll('#vgn_fixedResults .vgn-status-missing_input').length`)) >= 1);
  const missingWarn = await text('#vgn_summary .vgn-result-warnings');
  check('F7 顶部区分“未通过”和“缺少输入”', missingWarn.includes('缺少输入') && !missingWarn.includes('未通过'));
  await scrollToFixed();
  await shot('missing_input');

  // 几何无效
  await setQtyByLabel('R1·L1·B2', 1);
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('理论通过能力足够')`, 5000, 'branch casting restored');
  await setInput('#vgn_pos', 'bottom');
  await setInput('#vgn_cb', '600');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('有效压头')`, 6000, 'geometry invalid fixed');
  const geometryText = await text('#vgn_fixedResults');
  check('F8 几何压头无效：单独说明 H 前提，不误报容量不足',
    geometryText.includes('有效压头H不成立')
    && geometryText.includes('检查层高A')
    && geometryText.includes('已阻断'));
  await scrollToFixed();
  await shot('geometry_invalid');

  // 恢复有效状态，再增加一层，构造 Runner 目标“部分 H 无效”的回归。
  await setInput('#vgn_pos', 'top');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('理论通过能力足够')`, 6000, 'restore reference');
  await click('#vgn_addLayer');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 3`, 4000, 'third layer for runner H case');
  await setInput('[data-fa-kind]', 'runner');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('整条垂直流道')`, 5000, 'runner target selected');
  await setInput('#vgn_pos', 'bottom');
  await setInput('#vgn_cb', '600');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('已阻断') && !document.querySelector('#vgn_fixedResults').textContent.includes('理论通过能力足够') && document.querySelector('#vgn_fixedResults').textContent.includes('H=—')`, 7000, 'runner fixed H incomplete blocked');
  check('F8a Runner 固定面积：部分 Segment H 无效时不显示理论通过能力足够',
    (await text('#vgn_fixedResults')).includes('已阻断')
    && !(await text('#vgn_fixedResults')).includes('理论通过能力足够')
    && (await run(`document.querySelectorAll('#vgn_fixedResults .vgn-status-blocked').length`)) >= 1,
    await text('#vgn_fixedResults'));
  await scrollToFixed();
  await shot('runner_h_blocked');

  // 检查移动端和暗色
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(400);
  const overflow = await evalJS(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const tableScroll = await evalJS(`(() => { const w = document.querySelector('#vgn_fixedResults .vgn-table-wrap'); return w ? { sw: w.scrollWidth, cw: w.clientWidth } : null; })()`);
  check('F9 390px 页面不横向撑破，固定面积表在容器内滚动',
    overflow <= 2 && tableScroll && tableScroll.sw > tableScroll.cw,
    `overflow=${overflow} table=${JSON.stringify(tableScroll)}`);
  await scrollToFixed();
  await shot('mobile_390');
  await send('Emulation.clearDeviceMetricsOverride');
  await wait(200);
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(300);
  await evalJS(`document.documentElement.setAttribute('data-theme', 'dark'); true`);
  await wait(300);
  const dark = await evalJS(`(() => {
    const cell = document.querySelector('#vgn_fixedResults .vgn-fa-conclusion');
    const intro = document.querySelector('.vgn-fa-intro');
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      cellColor: cell ? getComputedStyle(cell).color : '',
      introColor: intro ? getComputedStyle(intro).color : '',
      tableBg: cell ? getComputedStyle(cell).backgroundColor : '',
    };
  })()`);
  check('F10 暗色主题下固定面积新文案可读且无白底冲突',
    dark.theme === 'dark' && dark.cellColor && dark.introColor && dark.tableBg !== 'rgb(255, 255, 255)',
    JSON.stringify(dark));
  await scrollToFixed();
  await shot('dark');
  await evalJS(`document.documentElement.setAttribute('data-theme', 'auto'); true`);

  // 编辑/改绑/删除
  await setInput('[data-fa-kind]', 'runner');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('整条垂直流道')`, 5000, 'retarget runner');
  await click('[data-del-fa]');
  await waitFor(`document.querySelectorAll('#vgn_fixedResults tbody tr').length === 0 && document.querySelector('#vgn_fixedResults').textContent.includes('未设置固定面积')`, 4000, 'delete fixed');
  check('F11 固定面积新增/改绑/删除仍正常', true);
  check('F12 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
