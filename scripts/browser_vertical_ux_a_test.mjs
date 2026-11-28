// ============================================================
// PHASE UX-A（A1–A7）浏览器验收：垂直造型线小件浇注系统
// 覆盖：SVG bbox / 顶部流道 F5 / 混合式提示 / F4-F5-F8 区分 /
//       示例数据状态 / 能力与金属液术语 / 输入错误可见性 / 1366+360
// 用法: node scripts/browser_vertical_ux_a_test.mjs
// 截图: D:/CDXProject/_disa_tmp/shots_uxa
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9243;
const URL = 'http://localhost:8090/';
const SHOT = 'D:/CDXProject/_disa_tmp/shots_uxa';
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
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); console.log('(serve.js 已启动)'); }
await waitForServer();

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run', '--disable-extensions', `--user-data-dir=${ROOT}/_edge_profile_vg_uxa`, 'about:blank'], { stdio: 'ignore' });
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
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') exceptions.push(m.params.entry.text);
};
await send('Runtime.enable'); await send('Log.enable');

const evalJS = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('page-exc: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text).slice(0, 300));
  return r.result.value;
};
let shotN = 0;
const shot = async (name) => {
  shotN++;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${SHOT}/${String(shotN).padStart(2, '0')}_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 ${String(shotN).padStart(2, '0')}_${name}.png`);
};
const nav = async (hash) => { await send('Page.navigate', { url: URL + '#' + hash }); await wait(700); };
const waitFor = async (expr, ms = 6000, label = expr) => {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 180); }
    await wait(180);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 2).join(' / ') || '无'}`);
};
const T = (id) => evalJS("Array.from((document.getElementById('" + id + "').textContent || '')).filter(function (c) { return c.trim() !== ''; }).join('')");
const RAW = (id) => evalJS(`document.getElementById('${id}') ? document.getElementById('${id}').textContent : ''`);
const setInput = (id, val) => evalJS(`(() => { const el = document.getElementById('${id}'); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const setSelect = (id, val) => evalJS(`(() => { const el = document.getElementById('${id}'); Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); return el.value; })()`);
const setLayerA = (idx, val) => evalJS(`(() => { const el = document.querySelectorAll('#vg_layers [data-la]')[${idx}]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

const layerCount = () => evalJS(`document.querySelectorAll('#vg_layers [data-la]').length`);
const setLayerCount = async (n) => {
  let cur = await layerCount();
  while (cur > n) {
    await evalJS(`Array.from(document.querySelectorAll('#vg_layers [data-del]')).pop().click()`);
    await waitFor(`document.querySelectorAll('#vg_layers [data-la]').length === ${cur - 1}`, 3000, 'remove layer');
    cur--;
  }
  while (cur < n) {
    await evalJS(`document.getElementById('vg_layerAdd').click()`);
    await waitFor(`document.querySelectorAll('#vg_layers [data-la]').length === ${cur + 1}`, 3000, 'add layer');
    cur++;
  }
};
const setLayerValues = async (vals) => {
  for (let i = 0; i < vals.length; i++) await setLayerA(i, vals[i]);
  await wait(350);
};
const bboxCheck = async (label, selector = '#vg_diagram svg') => {
  const r = await evalJS(`(() => {
    const s = document.querySelector(${JSON.stringify(selector)});
    if (!s) return { error: 'no svg' };
    const vb = s.viewBox.baseVal;
    const bad = [];
    for (const t of s.querySelectorAll('text')) {
      const b = t.getBBox();
      if (b.x < vb.x - 1 || b.y < vb.y - 1 || b.x + b.width > vb.x + vb.width + 1 || b.y + b.height > vb.y + vb.height + 1) {
        bad.push({ text: t.textContent, x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) });
      }
    }
    return { viewBox: { x: +vb.x.toFixed(1), y: +vb.y.toFixed(1), w: +vb.width.toFixed(1), h: +vb.height.toFixed(1) }, bad };
  })()`);
  if (r.error) throw new Error(`${label}: ${r.error}`);
  return r;
};

try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await nav('calculators/vertical_gating/legacy');
  await waitFor(`document.getElementById('vg_head') && document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'vertical page');

  // ── A4：示例数据提示与状态变化 ──
  const notice0 = await T('vg_sampleNotice');
  check('A4 初始醒目示例提示', notice0.includes('当前为示例数据') && notice0.includes('不是你的实际生产参数'), notice0.slice(0, 70));
  check('A4 隐藏 C/B 示例状态有说明', notice0.includes('未启用') && notice0.includes('C/B'), notice0.slice(-90));
  await setInput('vg_gc', '1.2');
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('示例数据已修改')`, 4000, 'sample edited');
  const notice1 = await T('vg_sampleNotice');
  check('A4 修改后不再显示“未修改示例”', notice1.includes('示例数据已修改') && !notice1.includes('当前为示例数据') && notice1.includes('仍有'), notice1.slice(0, 100));
  await setInput('vg_gc', '0.7');
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('当前为示例数据')`, 4000, 'sample reverted');
  check('A4 改回原值恢复示例状态', true, '');
  await setLayerCount(4);
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('示例数据已修改')`, 4000, 'add layer sample state');
  check('A4 增加分层进入示例已修改状态', true, '');
  await setLayerCount(3);
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('当前为示例数据')`, 4000, 'delete layer sample state');
  check('A4 删除新增层恢复示例状态', true, '');
  await setSelect('vg_tmode', 'product');
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('造型速度')`, 4000, 'hidden speed note');
  const hiddenSpeed = await T('vg_sampleNotice');
  check('A4 隐藏造型速度仍提示示例值', hiddenSpeed.includes('未启用') && hiddenSpeed.includes('造型速度') && hiddenSpeed.includes('C/B'), hiddenSpeed.slice(-110));
  await setSelect('vg_tmode', 'device');
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('当前为示例数据')`, 4000, 'speed reverted');
  // 替换全部启用项，同时让造型速度保持隐藏示例值，验证“当前启用项已替换”不会冒充“全部确认”
  await setSelect('vg_sys', 'mixed');
  await setSelect('vg_mat', '铝合金');
  await setInput('vg_gc', '1');
  await setInput('vg_wall', '10');
  await setSelect('vg_tmode', 'product');
  await setSelect('vg_pos', 'side');
  await setInput('vg_cb', '120');
  await setLayerValues([100, 200, 300]);
  await setInput('vg_yield', '60');
  await setInput('vg_mr', '0.6');
  await setInput('vg_mi', '0.5');
  await setInput('vg_s', '2');
  await setInput('vg_t', '5');
  await evalJS(`document.querySelector('#vg_sPerWrap summary').click()`);
  await waitFor(`document.querySelectorAll('#vg_sPer [data-ps]').length === 3`, 4000, 'sPer visible');
  await evalJS(`(() => { const el = document.querySelectorAll('#vg_sPer [data-ps]')[0]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '3.5'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(`document.getElementById('vg_sampleNotice').textContent.includes('当前启用的输入项已替换')`, 5000, 'all active sample replaced');
  const doneNotice = await T('vg_sampleNotice');
  check('A4 启用项全替换时限定说明', doneNotice.includes('当前启用的输入项已替换') && !doneNotice.includes('已替换示例数据'), doneNotice.slice(0, 110));
  check('A4 全替换后仍提示隐藏造型速度', doneNotice.includes('未启用') && doneNotice.includes('造型速度'), doneNotice.slice(-100));
  await nav('calculators/vertical_gating/legacy');
  await waitFor(`document.getElementById('vg_head') && document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload after A4');

  // ── A5/A6：能力描述与金属液术语 ──
  const desc = await evalJS(`document.querySelector('.page-sub').textContent`);
  check('A5 页面能力描述为三种系统', desc.includes('加压/减压/混合三种系统') && !desc.includes('四种系统'), desc);
  const pageText = await evalJS(`document.body.innerText`);
  check('A6 页面不使用“铁水”', !pageText.includes('铁水'), '');
  const cupText = await T('vg_cup');
  check('A6 浇口杯区使用“金属液总重”', cupText.includes('金属液总重') && cupText.includes('铸件总重'), cupText.slice(0, 70));

  // ── A7：输入错误、结果阻断、warning 可见性 ──
  await setInput('vg_gc', '');
  await waitFor(`!document.getElementById('vg_formError').hidden && document.getElementById('vg_formError').textContent.includes('单件')`, 4000, 'form error');
  const errState = await evalJS(`({ text: document.getElementById('vg_formError').textContent, cls: document.getElementById('vg_gc').className, aria: document.getElementById('vg_gc').getAttribute('aria-invalid'), alert: document.getElementById('vg_resultAlert').textContent, alertHidden: document.getElementById('vg_resultAlert').hidden })`);
  check('A7 输入错误在输入区可见', errState.text.includes('单件') && errState.cls.includes('vg-invalid') && errState.aria === 'true', errState.text);
  check('A7 阻断结果有顶部警示', !errState.alertHidden && errState.alert.includes('⛔'), errState.alert);
  const errScope = await evalJS(`({
    head: document.getElementById('vg_head').textContent,
    form: document.getElementById('vg_formError').textContent,
    alert: document.getElementById('vg_resultAlert').textContent,
    runHidden: document.getElementById('vg_runTitle').hidden,
    topTitleHidden: document.getElementById('vg_topTitle').hidden,
    horizTitleHidden: document.getElementById('vg_horizTitle').hidden,
    topBoxHidden: document.getElementById('vg_topRunner').hidden,
    horizBoxHidden: document.getElementById('vg_horiz').hidden
  })`);
  check('A7 阻断错误不重复三次', errScope.head === '' && errScope.form.includes('单件') && errScope.alert.includes('单件'), JSON.stringify(errScope).slice(0, 140));
  check('A7 阻断图标统一', errScope.form.includes('⛔') && errScope.alert.includes('⛔'), '');
  check('A7 无空的 F5/F8 结果区块', errScope.runHidden && errScope.topTitleHidden && errScope.horizTitleHidden && errScope.topBoxHidden && errScope.horizBoxHidden, '');
  await setInput('vg_gc', '0.7');
  await waitFor(`document.getElementById('vg_formError').hidden`, 4000, 'form error cleared');
  // 新 M 规则下默认 s=3/M=0.25 可能无 warning；显式 m=0.5 保留 A7 的 warning 回归场景
  await setInput('vg_mi', '0.5');
  await waitFor(`!document.getElementById('vg_resultAlert').hidden`, 4000, 'warning visible');
  const warnState = await evalJS(`({ alert: document.getElementById('vg_resultAlert').textContent, hidden: document.getElementById('vg_resultAlert').hidden, topHidden: document.getElementById('vg_topTitle').hidden, horizHidden: document.getElementById('vg_horizTitle').hidden })`);
  check('A7 工程 warning 不被隐藏', !warnState.hidden && warnState.alert.includes('工程提示'), warnState.alert.slice(0, 80));
  check('A7 正常结果恢复 F5/F8 区块', !warnState.topHidden && !warnState.horizHidden, '');

  const defaultBoxes = await evalJS(`(() => {
    const s = document.querySelector('#vg_diagram svg');
    const vb = s.viewBox.baseVal;
    const items = Array.from(s.querySelectorAll('text')).filter((t) => /梯形|≥需/.test(t.textContent)).map((t) => {
      const b = t.getBBox();
      return { text: t.textContent, x: +b.x.toFixed(1), right: +(b.x + b.width).toFixed(1) };
    });
    return { vbX: vb.x, vbRight: vb.x + vb.width, items };
  })()`);
  console.log('      A1 默认图左侧标注 bbox:', JSON.stringify(defaultBoxes));

  // ── A2/A3：F4 / F5 / F8 区分（三种系统）──
  const topP = await RAW('vg_topRunner');
  check('A2/A3 加压 F5 明确为工程参考', topP.includes('工程参考') && topP.includes('F5') && topP.includes('a≈1.25×F4'), topP.slice(0, 100));
  check('A3 垂直流道标注 F4', (await RAW('vg_runners')).includes('F4 垂直流道'), '');
  check('A3 加压不混淆 F8', (await RAW('vg_horiz')).includes('不计算独立的层横浇道 F8'), '');
  await setSelect('vg_sys', 'decompressed');
  await waitFor(`document.getElementById('vg_topRunner').textContent.includes('顶部连接段')`, 5000, 'decomp top');
  const topD = await RAW('vg_topRunner');
  check('A2/A3 减压 F5 显示 U7 未计算', topD.includes('未计算') && topD.includes('U7') && topD.includes('顶部连接段'), topD.slice(0, 100));
  check('A3 减压显示层横浇道 F8', (await RAW('vg_horiz')).includes('层横浇道 F8'), '');
  await setSelect('vg_sys', 'mixed');
  await waitFor(`document.getElementById('vg_topRunner').textContent.includes('顶部连接段') && document.getElementById('vg_topRunner').textContent.includes('布置相关')`, 5000, 'mixed top');
  const topM = await RAW('vg_topRunner');
  const runnersM = await RAW('vg_runners');
  check('A2 混合 F5 提示不为空', topM.length > 0 && topM.includes('U7') && topM.includes('顶部连接段'), topM.slice(0, 100));
  check('A2 混合管道为 F1/F2/F3，且不冒充 F4/F5', ['F1','F2','F3'].every((id) => runnersM.includes(id)) && !runnersM.includes('顶部连接段'), '');
  check('A3 F4/F5/F8 图例同时出现', (topM.includes('F4 = 顶部78mm段') && topM.includes('F5/F6/F7') && topM.includes('F8 = 层横浇道')), '');
  let guideBad = 0;
  for (const pos of ['top', 'side', 'bottom']) {
    await setSelect('vg_pos', pos);
    await wait(250);
    const b = await bboxCheck(`guide/${pos}`, '#vg_guide svg');
    if (b.bad.length) { guideBad += b.bad.length; console.log(`      ✗ guide ${pos}: ${JSON.stringify(b.bad)}`); }
  }
  check('A1 输入区三种位置图文字不越界', guideBad === 0, `bad=${guideBad}`);
  await evalJS(`window.scrollTo(0, document.querySelector('#vg_topTitle').getBoundingClientRect().top + window.scrollY - 100)`);
  await shot('result_mixed_top_runner');

  // ── A1：SVG bbox 覆盖矩阵（1366，大尺寸）──
  const systems = ['pressurized', 'decompressed', 'mixed'];
  const positions = ['top', 'side', 'bottom'];
  const sizesL = {
    1: [1000],
    3: [800, 900, 1000],
    8: [800, 900, 1000, 1100, 1200, 1300, 1400, 1500],
  };
  let bboxBad = 0; let bboxRuns = 0;
  for (const sys of systems) {
    await setSelect('vg_sys', sys);
    for (const pos of positions) {
      await setSelect('vg_pos', pos);
      for (const n of [1, 3, 8]) {
        await setLayerCount(n);
        await setLayerValues(sizesL[n]);
        await waitFor(`document.getElementById('vg_summary').textContent.includes('单腔充型时间')`, 5000, `result ${sys}/${pos}/${n}`);
        const b = await bboxCheck(`${sys}/${pos}/${n}`);
        bboxRuns++;
        if (b.bad.length) { bboxBad += b.bad.length; console.log(`      ✗ bbox ${sys}/${pos}/${n}: ${JSON.stringify(b.bad)}`); }
      }
    }
  }
  check('A1 桌面大尺寸 27 组 SVG 文字/标注不越界', bboxRuns === 27 && bboxBad === 0, `runs=${bboxRuns}, bad=${bboxBad}`);

  // 大尺寸取一组截图；回到一个正常组合以便手机复核
  await setSelect('vg_sys', 'pressurized');
  await setSelect('vg_pos', 'bottom');
  await setLayerCount(3);
  await setLayerValues([800, 900, 1000]);
  await wait(400);
  await evalJS(`window.scrollTo(0, document.querySelector('#vg_diagram').getBoundingClientRect().top + window.scrollY - 90)`);
  await shot('diagram_pressurized_large');

  // ── A1：360px 小尺寸矩阵 ──
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await wait(400);
  const sizesS = { 3: [60, 80, 100] };
  let mobileBad = 0; let mobileRuns = 0; let mobileGuideBad = 0;
  for (const sys of systems) {
    await setSelect('vg_sys', sys);
    for (const pos of positions) {
      await setSelect('vg_pos', pos);
      await setLayerCount(3);
      await setLayerValues(sizesS[3]);
      await wait(350);
      const b = await bboxCheck(`${sys}/${pos}/360`);
      const gb = await bboxCheck(`guide/${sys}/${pos}/360`, '#vg_guide svg');
      mobileRuns++;
      if (b.bad.length) { mobileBad += b.bad.length; console.log(`      ✗ bbox ${sys}/${pos}/360: ${JSON.stringify(b.bad)}`); }
      if (gb.bad.length) { mobileGuideBad += gb.bad.length; console.log(`      ✗ guide ${sys}/${pos}/360: ${JSON.stringify(gb.bad)}`); }
    }
  }
  check('A1 手机 360 小尺寸 9 组 SVG 文字/标注不越界', mobileRuns === 9 && mobileBad === 0, `runs=${mobileRuns}, bad=${mobileBad}`);
  check('A1 手机 360 位置图文字不越界', mobileGuideBad === 0, `bad=${mobileGuideBad}`);
  const overflowEls = await evalJS(`(() => {
    const w = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll('body *')).map((el) => {
      const r = el.getBoundingClientRect();
      return { tag: el.tagName, id: el.id, parent: el.parentElement && el.parentElement.id, cls: String(el.className || '').slice(0, 70), right: +r.right.toFixed(1), width: +r.width.toFixed(1), text: (el.textContent || '').trim().slice(0, 90) };
    }).filter((x) => x.right > w + 2).slice(0, 12);
  })()`);
  if (overflowEls.length) console.log('      360 横向溢出元素（含全局 topbar）:', JSON.stringify(overflowEls));
  const contentOverflow = await evalJS(`(() => {
    const el = document.querySelector('.calc-single');
    const dg = document.getElementById('vg_diagram');
    return { sw: el.scrollWidth, cw: el.clientWidth, dgSw: dg.scrollWidth, dgCw: dg.clientWidth };
  })()`);
  check('A1 360 垂直工具内容无横向溢出', contentOverflow.sw <= contentOverflow.cw + 2 && contentOverflow.dgSw <= contentOverflow.dgCw + 2, JSON.stringify(contentOverflow));
  const pageOverflow = await evalJS(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 2`);
  if (pageOverflow) console.log(`      ℹ 360 页面级仍有 ${await evalJS('document.documentElement.scrollWidth')} vs ${await evalJS('document.documentElement.clientWidth')}：上述全局 topbar/sidebar，非本工具内容；本轮不修改全局共享布局。`);
  await evalJS(`window.scrollTo(0, document.querySelector('#vg_diagram').getBoundingClientRect().top + window.scrollY - 80)`);
  await shot('mobile_360_diagram');

  // 截图记录：桌面示例提示、结果区、深色主题
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await evalJS(`window.scrollTo(0, 0)`);
  await wait(300);
  await shot('desktop_sample_notice');
  await evalJS(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await wait(300);
  await shot('dark_theme_vertical');
  await evalJS(`document.documentElement.setAttribute('data-theme', 'light')`);

  console.log(`\n══ UX-A 浏览器验收：${pass} 通过 / ${fail} 失败 ══`);
  console.log(`JS 异常/console.error：${exceptions.length}`);
  if (exceptions.length) console.log(exceptions.slice(0, 5).join('\n'));
  process.exitCode = fail > 0 || exceptions.length > 0 ? 1 : 0;
} finally {
  ws.close(); edge.kill(); if (server) server.kill();
}
