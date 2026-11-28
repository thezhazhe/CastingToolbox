// ============================================================
// 272：独立浇注 / 冒口报告真实浏览器验收
// 覆盖：报告预览、下载 HTML 独立结构、打印共用同一文档、统一文件名。
// 用法：node scripts/browser_report272_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9285;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(os.tmpdir(), 'casting-toolbox-report272-' + process.pid);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { /* ignore */ }

let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('x'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
for (let i = 0; i < 40; i++) { try { const r = await fetch(URL); if (r.ok) break; } catch (e) {} await wait(250); }

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--disable-extensions', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    if (r.ok) {
      const p = (await r.json()).find(t => t.type === 'page');
      if (p) { wsUrl = p.webSocketDebuggerUrl; break; }
    }
  } catch (e) { /* retry */ }
  await wait(200);
}
if (!wsUrl) { console.error('CDP 不可用'); process.exit(1); }

let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
};

let ws = null;
try {
  ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      exceptions.push(d.exception?.description || d.text || 'exception');
    }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  await send('Page.enable');
  await send('Runtime.enable');

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const poll = async (expr, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = await ev(expr);
      if (v) return v;
      await wait(100);
    }
    return '';
  };

  const goto = async (hash) => { await ev(`location.hash = ${JSON.stringify(hash)}`); await wait(700); };
  const installCapture = () => ev(`(() => {
    window.__dl = { name: '', text: '' };
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = (b) => { try { b.text().then(t => { window.__dl.text = t; }); } catch (e) {} return origCreate(b); };
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { window.__dl.name = this.download || ''; return origClick.call(this); };
    window.__print = {};
    window.open = () => ({ document: { open(){}, write(h){ window.__print.html = h; }, close(){} }, focus(){}, print(){ window.__print.called = true; } });
    return true;
  })()`);

  /* ---------------- 浇注系统 ---------------- */
  await send('Page.navigate', { url: URL });
  await wait(500);
  await ev(`localStorage.clear()`);
  await send('Page.reload', {});
  await wait(900);
  await goto('#/calculators/gating');
  await wait(600);
  await installCapture();
  await ev(`document.querySelector('#g_reportBtn')?.click()`);
  await wait(300);
  const gating = JSON.parse(await ev(`JSON.stringify({
    text: document.querySelector('#g_reportBody')?.innerText || '',
    style: !!document.querySelector('#g_reportBody style'),
    printBtn: !!document.querySelector('#g_reportPrint')
  })`));
  check('浇注报告预览含四个章节与打印入口',
    gating.text.includes('1. 浇注条件与基本输入') && gating.text.includes('2. 核心计算结果')
    && gating.text.includes('3. 综合判定与重要警告') && gating.text.includes('4. 计算依据（次级）')
    && gating.printBtn && gating.style, gating.text.slice(0, 80));
  check('浇注报告无 undefined / NaN，并保留关键校核', !/undefined|NaN/.test(gating.text)
    && /内浇口平均流速|目标流速|排气面积比/.test(gating.text), gating.text.slice(-160));

  await ev(`document.querySelector('#g_reportDl')?.click()`);
  const gName = await poll(`window.__dl.name`, 5000);
  const gHtml = await poll(`window.__dl.text`, 5000);
  check('浇注报告下载名 = 材质_浇注系统计算报告_时间', /^[^\\/]+_浇注系统计算报告_\d{8}_\d{6}(_\d+)?\.html$/.test(gName), gName);
  check('浇注下载 HTML 独立完整（无外部 CSS/图片，含打印样式）',
    /^<!DOCTYPE html>/.test(gHtml) && gHtml.includes('@media print') && gHtml.includes('rpt-footer')
    && !/<link\b/i.test(gHtml) && !/src=["']https?:/i.test(gHtml), `len=${gHtml.length}`);

  await ev(`document.querySelector('#g_reportPrint')?.click()`);
  await poll(`window.__print.called === true`, 3000);
  const gPrint = await ev(`JSON.stringify({ called: !!window.__print.called, html: window.__print.html || '' })`);
  const gp = JSON.parse(gPrint);
  check('浇注打印与下载共用同一完整文档', gp.called && gp.html.includes('@media print') && gp.html.includes('浇注系统设计计算记录'), `len=${gp.html.length}`);

  /* ---------------- 冒口普通 ---------------- */
  await send('Page.navigate', { url: URL + '#/calculators/riser' });
  await wait(900);
  await installCapture();
  await ev(`document.querySelector('#r_reportBtn')?.click()`);
  await wait(300);
  const riser = JSON.parse(await ev(`JSON.stringify({
    text: document.querySelector('#r_reportBody')?.innerText || '',
    style: !!document.querySelector('#r_reportBody style')
  })`));
  check('冒口报告含 Mc 来源 / 目标模数 / 实际模数 / 体积 / 颈 / 限制', riser.style
    && riser.text.includes('Mc 来源') && riser.text.includes('目标冒口模数 Mr_target')
    && riser.text.includes('实际冒口模数 Mr_actual') && riser.text.includes('冒口颈参考 M_N')
    && riser.text.includes('未发现额外的未收敛警告') && riser.text.includes('本报告不等于真实生产验证'),
  riser.text.slice(0, 90));
  await ev(`document.querySelector('#r_reportDl')?.click()`);
  const rName = await poll(`window.__dl.name`, 5000);
  const rHtml = await poll(`window.__dl.text`, 5000);
  check('冒口报告下载名 = 材质_冒口设计报告_时间', /^[^\\/]+_冒口设计报告_\d{8}_\d{6}(_\d+)?\.html$/.test(rName), rName);
  check('冒口下载 HTML 独立完整（含表格/打印样式）', /^<!DOCTYPE html>/.test(rHtml)
    && rHtml.includes('@media print') && rHtml.includes('rpt-footer') && rHtml.includes('Mr_actual'),
  `len=${rHtml.length}`);

  /* ---------------- 冒口无重量 ---------------- */
  await ev(`(() => { const el = document.querySelector('#r_cast_wt'); el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await wait(700);
  await ev(`document.querySelector('#r_reportBtn')?.click()`);
  await wait(300);
  const noWt = await ev(`document.querySelector('#r_reportBody')?.innerText || ''`);
  check('冒口无重量：不显示出品率行、不伪造结果、无 undefined/NaN',
    !noWt.includes('单件（铸件+冒口）出品率') && noWt.includes('目标冒口模数 Mr_target')
    && !/undefined|NaN/.test(noWt), noWt.slice(0, 90));

  /* ---------------- 冒口发热/保温 ---------------- */
  await ev(`(() => { const s = document.querySelector('#r_shape'); s.value = 'insulated'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait(800);
  await ev(`document.querySelector('#r_reportBtn')?.click()`);
  await wait(300);
  const ins = await ev(`document.querySelector('#r_reportBody')?.innerText || ''`);
  check('发热/保温报告只显示经验换算，不冒充普通 Mr_target',
    ins.includes('发热/保温冒口') && ins.includes('目标体积 V1 = 0.4 × V0')
    && ins.includes('实际几何体积') && !ins.includes('目标冒口模数 Mr_target')
    && !/undefined|NaN/.test(ins), ins.slice(0, 100));
  check('发热/保温报告的限制说明为中文，不夹英文外部词条',
    ins.includes('40% 为本产品经验系数') && ins.includes('不重复应用补缩效率') && ins.includes('工艺试验或铸造模拟验证'),
  ins.slice(-180));

  await ev(`document.querySelector('#r_reportPrint')?.click()`);
  await poll(`window.__print.called === true`, 3000);
  const rPrint = JSON.parse(await ev(`JSON.stringify({ called: !!window.__print.called, html: window.__print.html || '' })`));
  check('冒口打印与下载共用同一完整文档', rPrint.called && rPrint.html.includes('@media print') && rPrint.html.includes('铸造冒口设计计算记录'), `len=${rPrint.html.length}`);

  check('运行时无异常', exceptions.length === 0, exceptions.join(' | ').slice(0, 200));
} finally {
  try { ws?.close(); } catch (e) { /* ignore */ }
  try { edge.kill(); } catch (e) { /* ignore */ }
  try { server?.kill(); } catch (e) { /* ignore */ }
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}

console.log(`\n272 独立报告浏览器验收：${failures ? '失败 ' + failures + ' 项' : '全部通过 ✅'}`);
process.exit(failures ? 1 : 0);
