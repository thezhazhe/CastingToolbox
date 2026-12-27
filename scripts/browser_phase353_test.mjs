// ============================================================
// PHASE 353 browser acceptance（Edge headless + CDP）
// 覆盖：独立 Campbell 工具 + 工艺设计中心 Campbell 结果区的两张工程参考图
//   fig7 坎贝尔浇注系统整体参考（2 张原始 SVG：立体图 + 截面图）
//   fig8 坎贝尔推荐的偏置式浇口杯结构（1 张原始 SVG：(a)(b)(c) 三视图）
// 验证：默认折叠/展开前无 SVG、展开后完整清晰不变形、点图开共享单例弹窗、
//       放大/还原/关闭/下载（Blob 文件名与内容）、重算与切换总重方式后仍正常、
//       切经典模式不显示、中英文、桌面/移动端无横向溢出、全程无运行期异常；
//       设计中心经典模式四张教学图仍保留（任务266/346 不回归）。
// 用法: node scripts/browser_phase353_test.mjs
// 输出：控制台 check 结果 + 任务目录 screenshots/*.png + logs/browser_phase353_metrics.json
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TASK_OUT = 'D:/CDXProject/CastingResearch/StepToV2_3_0_Campbell_Reference_Diagrams_353';
const SHOT_DIR = path.join(TASK_OUT, 'screenshots');
try { mkdirSync(SHOT_DIR, { recursive: true }); try { mkdirSync(path.join(TASK_OUT, 'logs'), { recursive: true }); } catch (e) {} } catch (e) {}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9303;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(TASK_OUT, 'logs', '_edge_profile_p353');
const BOUNDARY = '以下为坎贝尔方法的工程结构参考，用于辅助理解浇注系统布局，不代表当前计算结果的实际结构尺寸或完整设计验证。';
const EN_BOUNDARY = 'does not represent the actual structural dimensions or a complete design verification of the current calculation results';
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}

let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('x'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
for (let i = 0; i < 60; i++) { try { const r = await fetch(URL); if (r.ok) break; } catch (e) {} await wait(250); }

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--disable-extensions', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 80; i++) {
  try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`); if (r.ok) { const p = (await r.json()).find(t => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } } } catch (e) {}
  await wait(200);
}

let failures = 0, checks = 0;
const results = [];
const check = (name, ok, extra = '') => { checks++; results.push({ name, ok: !!ok, extra: String(extra || '').slice(0, 400) }); console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };
let ws = null;
try {
  ws = new WebSocket(wsUrl);
  let id = 0; const pending = new Map();
  const exceptions = [], consoleErrors = [], logErrors = [];
  const externalRequests = [], failedRequests = [];
  let phase = 'init';
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') exceptions.push({ phase, text: m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception' });
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push({ phase, text: (m.params.args || []).map(a => a.value || a.description || '').join(' ') });
    else if (m.method === 'Log.entryAdded' && m.params.entry?.level === 'error') logErrors.push({ phase, text: m.params.entry.text, url: m.params.entry.url || '' });
    else if (m.method === 'Network.requestWillBeSent') {
      const u = m.params.request?.url || '';
      if (u && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('http://localhost:8090') && !u.startsWith('http://127.0.0.1:8090')) externalRequests.push({ phase, url: u });
    } else if (m.method === 'Network.loadingFailed') failedRequests.push({ phase, errorText: m.params.errorText, type: m.params.type });
  };
  await new Promise(r => (ws.onopen = r));
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('Network.enable'); await send('Log.enable');

  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const poll = async (expr, ms = 12000, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64')); };
  const viewport = async (w, h, mobile = false) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await wait(450); };
  const clearViewport = async () => { await send('Emulation.clearDeviceMetricsOverride'); await wait(400); };
  const scrollTo = async (sel) => { await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.scrollIntoView({ block: 'start', inline: 'nearest' }); window.scrollBy(0, -70); return true; })()`); await wait(220); };
  const clickIn = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const setInput = async (id, val) => {
    const ok = await evalJs(`(() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    if (!ok) throw new Error('找不到输入 #' + id);
  };
  const switchLang = async (loc) => { await clickIn(`.lang-btn[data-lang="${loc}"]`); await wait(900); };

  /* ---------- 通用探针 ---------- */
  const foldInfo = (scopeExpr, key) => evalJs(`(() => {
    const scope = ${scopeExpr};
    const f = scope ? scope.querySelector('[data-fig-fold="${key}"]') : null;
    if (!f) return JSON.stringify({ exists: false });
    const pv = f.querySelector('[data-fig-preview]');
    const svgs = pv ? [...pv.querySelectorAll('svg')] : [];
    const pr = pv ? pv.getBoundingClientRect() : { width: 0 };
    const noteEl = f.querySelector('.ct-fig-fold-note');
    const noteVisible = !!(noteEl && (noteEl.checkVisibility ? noteEl.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: true }) : noteEl.getBoundingClientRect().height > 0));
    return JSON.stringify({ exists: true, open: !!f.open, hydrated: pv?.dataset.hydrated || '', svgCount: svgs.length,
      previewW: Math.round(pr.width), noteVisible,
      note: f.querySelector('.ct-fig-fold-note')?.textContent || '',
      title: f.querySelector('.ct-fig-fold-title')?.textContent || '', sub: f.querySelector('.ct-fig-fold-sub')?.textContent || '',
      svgs: svgs.map(s => { const b = s.getBoundingClientRect(); const vb = s.viewBox.baseVal; return { w: Math.round(b.width), h: Math.round(b.height), ratioOk: b.height > 0 && Math.abs(b.width / b.height - vb.width / vb.height) < 0.03 }; }),
      scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth });
  })()`);
  const overlayInfo = () => evalJs(`(() => {
    const o = document.querySelector('#ct-fig-overlay');
    if (!o) return JSON.stringify({ exists: false });
    const svgs = [...o.querySelectorAll('.ct-fig-svg svg')];
    const box = o.querySelector('.ct-fig-svg'); const br = box ? box.getBoundingClientRect() : { width: 0 };
    return JSON.stringify({ exists: true, hidden: o.hidden, title: o.querySelector('#ct-fig-title')?.textContent || '', sub: o.querySelector('#ct-fig-sub')?.textContent || '',
      disclaimer: o.querySelector('#ct-fig-disclaimer')?.textContent || '', notes: o.querySelector('#ct-fig-notes')?.textContent || '',
      svgCount: svgs.length, boxW: Math.round(br.width),
      svgs: svgs.map(s => { const b = s.getBoundingClientRect(); const vb = s.viewBox.baseVal; return { w: Math.round(b.width), h: Math.round(b.height), ratioOk: b.height > 0 && Math.abs(b.width / b.height - vb.width / vb.height) < 0.03 }; }),
      zoomBtn: o.querySelector('[data-fig-zoom]')?.textContent || '', dlBtn: o.querySelector('[data-fig-download]')?.textContent || '',
      isZoomed: o.classList.contains('is-zoomed'), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth });
  })()`);
  const closeOverlay = async () => { await clickIn('#ct-fig-overlay [data-fig-close]'); await wait(180); };

  /* ---------- 独立 Campbell 工具 ---------- */
  phase = 'standalone';
  await send('Page.navigate', { url: URL }); await wait(1600);
  await evalJs(`localStorage.clear()`);
  await send('Page.reload', {}); await wait(1600);
  await viewport(1366, 900, false);
  const gotoStandalone = async (local = '20') => { await evalJs(`location.hash = '#/calculators/campbell_gating'`); await wait(900); await setInput('cg_localWall', local); await wait(500); };
  await gotoStandalone('20');

  const sCol = JSON.parse(await evalJs(`(() => {
    const card = document.querySelector('[data-cg-result-card]');
    const f7 = card?.querySelector('[data-fig-fold="fig7"]'), f8 = card?.querySelector('[data-fig-fold="fig8"]');
    const head = card?.querySelector('#cg_head'); const sprue = f8?.closest('[data-cg-group="sprue"]'); const help = sprue?.querySelector('[data-cg-sprue-help]');
    const folds = [...(card?.querySelectorAll('[data-fig-fold]') || [])].map(f => ({ key: f.dataset.figFold, open: f.open, svg: f.querySelectorAll('svg').length, title: f.querySelector('.ct-fig-fold-title')?.textContent || '', note: f.querySelector('.ct-fig-fold-note')?.textContent || '' }));
    return JSON.stringify({ folds, svgInCard: card?.querySelectorAll('svg').length || 0,
      f7InSummary: !!f7 && !!f7.closest('[data-cg-group="summary"]'), f7AfterHead: !!(f7 && head && (head.compareDocumentPosition(f7) & Node.DOCUMENT_POSITION_FOLLOWING)),
      f8InSprue: !!f8 && !!sprue, f8AfterHelp: !!(f8 && help && (help.compareDocumentPosition(f8) & Node.DOCUMENT_POSITION_FOLLOWING)),
      overviewText: head?.textContent || '' });
  })()`));
  check('S1 独立工具结果卡：fig7 在总体结果卡内 #cg_head 之后、fig8 在直浇道卡内直浇道说明之后；仅此两处折叠',
    sCol.folds.length === 2 && sCol.folds[0].key === 'fig7' && sCol.folds[1].key === 'fig8' && sCol.f7InSummary && sCol.f7AfterHead && sCol.f8InSprue && sCol.f8AfterHelp, JSON.stringify({ folds: sCol.folds.map(f => f.key), f7InSummary: sCol.f7InSummary, f7AfterHead: sCol.f7AfterHead, f8InSprue: sCol.f8InSprue, f8AfterHelp: sCol.f8AfterHelp }).slice(0, 260));
  check('S2 独立工具：两图默认折叠、展开前无 SVG、标题与边界说明正确',
    sCol.folds.every(f => !f.open && f.svg === 0) && sCol.svgInCard === 0 &&
    sCol.folds[0].title === '坎贝尔浇注系统整体参考' && sCol.folds[1].title === '坎贝尔推荐的偏置式浇口杯结构' &&
    sCol.folds.every(f => f.note === BOUNDARY), JSON.stringify(sCol.folds.map(f => f.title)).slice(0, 160));
  await scrollTo('[data-cg-result-card]'); await shot('01_standalone_collapsed.png');

  await clickIn('[data-fig-fold="fig7"] summary'); await wait(350);
  const s7 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig7'));
  check('S3 独立工具：展开 fig7 → 注入两张原始 SVG（立体图 + 截面图），各自比例与 viewBox 一致、无横向溢出、边界说明可见',
    s7.open && s7.hydrated === '1' && s7.svgCount === 2 && s7.svgs.every(v => v.ratioOk) && s7.svgs[0].h > s7.svgs[0].w * 0.4 && s7.previewW > 400 && s7.noteVisible && s7.note === BOUNDARY && s7.scrollW <= s7.clientW + 1,
    JSON.stringify({ svgs: s7.svgs, previewW: s7.previewW, sw: s7.scrollW, cw: s7.clientW }));
  await scrollTo('[data-fig-fold="fig7"] summary'); await shot('02_standalone_fig7_expanded.png');

  await clickIn('[data-fig-fold="fig8"] summary'); await wait(350);
  const s8 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig8'));
  const fig8Style = JSON.parse(await evalJs(`(() => {
    const f = document.querySelector('[data-fig-fold="fig8"]'); const svg = f.querySelector('[data-fig-preview] svg');
    const p = svg?.querySelector('path.o'); const cs = p ? getComputedStyle(p) : null;
    const probe = document.createElement('div'); probe.className = 'o'; probe.id = '__leak_probe'; probe.style.cssText = 'position:absolute;left:-9999px;width:4px;height:4px'; document.body.appendChild(probe);
    const pcs = getComputedStyle(probe); const leak = { fill: pcs.fill, stroke: pcs.stroke, sw: pcs.strokeWidth }; probe.remove();
    return JSON.stringify({ oStroke: cs?.stroke || '', oStrokeW: cs?.strokeWidth || '', oFill: cs?.fill || '', leak });
  })()`));
  check('S4 独立工具：展开 fig8 → 注入 1 张原始 SVG（比例一致），原内嵌样式生效且不泄漏到页面其他元素',
    s8.open && s8.hydrated === '1' && s8.svgCount === 1 && s8.svgs[0].ratioOk && s8.svgs[0].h > 200 && s8.previewW > 400 && s8.noteVisible && s8.note === BOUNDARY &&
    fig8Style.oStroke === 'rgb(70, 70, 70)' && fig8Style.oStrokeW === '3.2px' && fig8Style.oFill === 'none' && fig8Style.leak.fill !== 'none',
    JSON.stringify({ svg: s8.svgs, style: fig8Style }));
  await scrollTo('[data-fig-fold="fig8"] summary'); await shot('03_standalone_fig8_expanded.png');

  /* 点击缩略图 → 共享单例弹窗 */
  await clickIn('[data-fig-fold="fig7"] [data-fig-preview]'); await wait(300);
  const o7 = JSON.parse(await overlayInfo());
  check('S5 点击 fig7 缩略图 → 共享单例弹窗：标题/边界/两张 SVG/放大/下载/关闭齐全',
    o7.exists && !o7.hidden && o7.title === '坎贝尔浇注系统整体参考' && o7.disclaimer === BOUNDARY && o7.sub.includes('中文示意图') && o7.svgCount === 2 && o7.svgs.every(v => v.ratioOk) && o7.zoomBtn === '放大' && /下载/.test(o7.dlBtn) && o7.notes.includes('图示内容') && !o7.isZoomed,
    JSON.stringify({ title: o7.title, svgCount: o7.svgCount, svgs: o7.svgs, boxW: o7.boxW }).slice(0, 240));
  await shot('04_overlay_fig7.png');
  await clickIn('#ct-fig-overlay [data-fig-zoom]'); await wait(200);
  const o7z = JSON.parse(await overlayInfo());
  check('S6 弹窗放大：切换 is-zoomed 且图片等比放大、按钮变“还原”', o7z.isZoomed && o7z.zoomBtn === '还原' && o7z.svgs.every(v => v.ratioOk) && o7z.svgs[0].w > o7.svgs[0].w, JSON.stringify({ zoomed: o7z.isZoomed, w: o7z.svgs[0].w, origW: o7.svgs[0].w }));
  await shot('05_overlay_fig7_zoomed.png');
  await clickIn('#ct-fig-overlay [data-fig-zoom]'); await wait(150);
  await closeOverlay();
  const oClosed = JSON.parse(await overlayInfo());
  check('S7 关闭弹窗：遮罩隐藏、取消缩放、恢复页面滚动', oClosed.hidden === true && !oClosed.isZoomed && !(await evalJs(`document.body.classList.contains('ct-fig-open')`)));

  await clickIn('[data-fig-fold="fig8"] [data-fig-preview]'); await wait(300);
  const o8 = JSON.parse(await overlayInfo());
  check('S8 点击 fig8 缩略图 → 弹窗：标题正确、1 张原始 SVG、边界说明正确',
    o8.exists && !o8.hidden && o8.title === '坎贝尔推荐的偏置式浇口杯结构' && o8.svgCount === 1 && o8.svgs[0].ratioOk && o8.disclaimer === BOUNDARY && o8.notes.includes('图示内容'),
    JSON.stringify({ title: o8.title, svgCount: o8.svgCount, svg: o8.svgs }).slice(0, 200));
  await shot('06_overlay_fig8.png');
  await closeOverlay();

  /* 下载：拦截 createObjectURL / anchor.click 验证文件名与 Blob 内容（不真正写盘） */
  const dl = JSON.parse(await evalJs(`(async () => {
    const m = await import('/js/views/processFigures.js');
    const oU = URL.createObjectURL, oC = HTMLAnchorElement.prototype.click;
    const grab = () => { const out = {}; URL.createObjectURL = (b) => { out.blob = b; return 'blob:probe'; }; HTMLAnchorElement.prototype.click = function () { out.name = this.download; }; try { m.downloadCurrentFigure(); } finally { URL.createObjectURL = oU; HTMLAnchorElement.prototype.click = oC; } return out; };
    m.openProcessFigure('fig7');
    const a = grab(); const text = await a.blob.text();
    m.openProcessFigure('fig8');
    const b = grab(); const text2 = await b.blob.text();
    m.closeProcessFigure();
    const fig8 = (await import('/js/views/processFiguresData.js')).PROCESS_FIGURES.fig8;
    return JSON.stringify({ name: a.name, type: a.blob.type, size: a.blob.size, head: text.slice(0, 90), svgOpen: text.split('<svg').length - 1, tailOk: text.trimEnd().endsWith('</svg>'), nested: text.includes('x="384" y="924"'),
      name2: b.name, type2: b.blob.type, size2: b.blob.size, same8: text2 === fig8.svg });
  })()`));
  check('S9 下载：fig7 文件名正确且为单根嵌套 SVG（两原图完整）；fig8 文件名正确且与注册表原文逐字节一致',
    dl.name === '坎贝尔浇注系统整体参考.svg' && /image\/svg\+xml/.test(dl.type) && dl.svgOpen === 3 && dl.tailOk && dl.nested && dl.head.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1714"') &&
    dl.name2 === '坎贝尔偏置式浇口杯结构.svg' && /image\/svg\+xml/.test(dl.type2) && dl.same8 && dl.size2 > 3000,
    JSON.stringify({ name: dl.name, svgOpen: dl.svgOpen, tailOk: dl.tailOk, nested: dl.nested, name2: dl.name2, same8: dl.same8, size2: dl.size2 }));
  const oAfterDl = JSON.parse(await overlayInfo());
  check('S9b 下载流程后弹窗已关闭', oAfterDl.hidden === true);

  /* 重算 / 改输入后图示与交互状态保持 */
  const beforeRe = JSON.parse(await evalJs(`(() => { const f=document.querySelector('[data-fig-fold="fig7"]'); return JSON.stringify({ open: f.open, head: document.querySelector('#cg_head').textContent.slice(0, 80) }); })()`));
  await setInput('cg_w', '18'); await wait(600);
  const afterRe = JSON.parse(await evalJs(`(() => { const card=document.querySelector('[data-cg-result-card]'); const f=document.querySelector('[data-fig-fold="fig7"]'); const g=document.querySelector('[data-fig-fold="fig8"]'); return JSON.stringify({ folds: card.querySelectorAll('[data-fig-fold]').length, f7open: f.open, f7svg: f.querySelectorAll('[data-fig-preview] svg').length, f8svg: g.querySelectorAll('[data-fig-preview] svg').length, head: document.querySelector('#cg_head').textContent.slice(0, 80) }); })()`));
  check('S10 修改输入重算后：两图仍在、已展开状态与缩略图保留、数值已更新', afterRe.folds === 2 && afterRe.f7open === true && afterRe.f7svg === 2 && afterRe.f8svg === 1 && afterRe.head !== beforeRe.head, JSON.stringify({ folds: afterRe.folds, f7open: afterRe.f7open, f7svg: afterRe.f7svg, f8svg: afterRe.f8svg }));
  await evalJs(`(() => { const s=document.getElementById('cg_sprueShape'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'circle'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(500);
  const afterCircle = JSON.parse(await evalJs(`(() => { const card=document.querySelector('[data-cg-result-card]'); const f=document.querySelector('[data-fig-fold="fig8"]'); return JSON.stringify({ folds: card.querySelectorAll('[data-fig-fold]').length, inSprue: !!f.closest('[data-cg-group="sprue"]'), svg: f.querySelectorAll('[data-fig-preview] svg').length, thkWrapDisplay: document.getElementById('cg_sprueThkWrap').style.display }); })()`));
  check('S11 直浇道切“圆形”卡片显隐变化后：fig8 仍在直浇道卡内且已加载', afterCircle.folds === 2 && afterCircle.inSprue && afterCircle.svg === 1 && afterCircle.thkWrapDisplay === 'none', JSON.stringify(afterCircle));
  await evalJs(`(() => { const s=document.getElementById('cg_sprueShape'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'slot'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await wait(500);
  /* 收起/再次展开 */
  await clickIn('[data-fig-fold="fig7"] summary'); await wait(200);
  const c1 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig7'));
  await clickIn('[data-fig-fold="fig7"] summary'); await wait(250);
  const c2 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig7'));
  check('S12 折叠可收起/再次展开，收起后内容隐藏，再展开仍为两张 SVG', c1.open === false && c1.noteVisible === false && c2.open === true && c2.svgCount === 2 && c2.svgs.every(v => v.ratioOk), JSON.stringify({ c1open: c1.open, c1note: c1.noteVisible, c2open: c2.open, c2svg: c2.svgCount }));

  /* 英文界面 */
  await clickIn('[data-fig-fold="fig7"] summary'); await clickIn('[data-fig-fold="fig8"] summary'); await wait(200);
  await switchLang('en-US');
  const enS = JSON.parse(await evalJs(`(() => {
    const card = document.querySelector('[data-cg-result-card]');
    const folds = [...card.querySelectorAll('[data-fig-fold]')].map(f => ({ key: f.dataset.figFold, open: f.open, title: f.querySelector('.ct-fig-fold-title')?.textContent || '', sub: f.querySelector('.ct-fig-fold-sub')?.textContent || '', note: f.querySelector('.ct-fig-fold-note')?.textContent || '', hint: f.querySelector('.ct-fig-fold-hint')?.textContent || '' }));
    return JSON.stringify({ folds, text: card.innerText || '' });
  })()`));
  check('S13 英文界面：两图折叠标题/副标题/边界说明/按钮为英文，结果卡可见文本无中文残留',
    enS.folds.length === 2 && enS.folds.every(f => !f.open) && enS.folds[0].title === 'Campbell gating system overall reference' && enS.folds[1].title === 'Offset sprue cup structure recommended by Campbell' &&
    enS.folds.every(f => f.note.includes(EN_BOUNDARY) && f.hint === 'Expand schematic') && !/[\u4e00-\u9fff]/.test(enS.text),
    JSON.stringify({ titles: enS.folds.map(f => f.title), cn: (enS.text.match(/[\u4e00-\u9fff]+/g) || []).slice(0, 5) }).slice(0, 240));
  await clickIn('[data-fig-fold="fig7"] summary'); await wait(350);
  const en7 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig7'));
  check('S13b 英文界面展开 fig7：仍注入两张原始 SVG、比例一致、英文说明可见', en7.open && en7.svgCount === 2 && en7.svgs.every(v => v.ratioOk) && en7.note.includes(EN_BOUNDARY), JSON.stringify({ svgCount: en7.svgCount, note: en7.note.slice(0, 60) }));
  await scrollTo('[data-fig-fold="fig7"] summary'); await shot('07_standalone_en_fig7_expanded.png');
  await clickIn('[data-fig-fold="fig7"] [data-fig-preview]'); await wait(300);
  const enOv = JSON.parse(await overlayInfo());
  check('S13c 英文界面弹窗：fig7 标题与限定说明为英文，副标题注明中文原图', enOv.title === 'Campbell gating system overall reference' && enOv.disclaimer.includes(EN_BOUNDARY) && /Chinese schematic/.test(enOv.sub) && enOv.svgCount === 2, JSON.stringify({ title: enOv.title, sub: enOv.sub }));
  await shot('08_overlay_fig7_en.png');
  await closeOverlay();
  await switchLang('zh-CN');
  const zhBack = JSON.parse(await evalJs(`(() => { const f=document.querySelector('[data-fig-fold="fig7"]'); return JSON.stringify({ title: f?.querySelector('.ct-fig-fold-title')?.textContent || '', open: !!f?.open }); })()`));
  check('S14 切回中文：折叠标题恢复中文且默认折叠', zhBack.title === '坎贝尔浇注系统整体参考' && zhBack.open === false, JSON.stringify(zhBack));

  /* 移动端 390×844 */
  await viewport(390, 844, true);
  await gotoStandalone('20');
  const mCol = JSON.parse(await evalJs(`(() => { const card=document.querySelector('[data-cg-result-card]'); return JSON.stringify({ folds:[...card.querySelectorAll('[data-fig-fold]')].map(f=>f.dataset.figFold), sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth }); })()`));
  await clickIn('[data-fig-fold="fig7"] summary'); await wait(350);
  const m7 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig7'));
  await clickIn('[data-fig-fold="fig8"] summary'); await wait(350);
  const m8 = JSON.parse(await foldInfo(`document.querySelector('[data-cg-result-card]')`, 'fig8'));
  check('M1 390×844：两图默认折叠存在；展开后 fig7=2 SVG、fig8=1 SVG，比例一致、不超出视口、页面无横向溢出',
    mCol.folds.join(',') === 'fig7,fig8' && mCol.sw <= mCol.cw + 1 && m7.open && m7.svgCount === 2 && m7.svgs.every(v => v.ratioOk) && m7.previewW <= 390 && m7.scrollW <= m7.clientW + 1 &&
    m8.open && m8.svgCount === 1 && m8.svgs[0].ratioOk && m8.previewW <= 390 && m8.scrollW <= m8.clientW + 1,
    JSON.stringify({ col: mCol, p7: m7.previewW, s7: m7.svgs, p8: m8.previewW, s8: m8.svgs, sw7: m7.scrollW }).slice(0, 300));
  await scrollTo('[data-fig-fold="fig7"] summary'); await shot('09_standalone_mobile_fig7_expanded.png');
  await clickIn('[data-fig-fold="fig7"] [data-fig-preview]'); await wait(350);
  const mOv = JSON.parse(await overlayInfo());
  check('M2 390×844 弹窗：可打开、两张 SVG 完整、页面本身无横向溢出（图片区内部滚动沿用既有规则）', mOv.exists && !mOv.hidden && mOv.svgCount === 2 && mOv.sw <= mOv.cw + 1 && mOv.svgs.every(v => v.ratioOk), JSON.stringify({ boxW: mOv.boxW, sw: mOv.sw, cw: mOv.cw, svgs: mOv.svgs }).slice(0, 240));
  await shot('10_standalone_mobile_overlay_fig7.png');
  await closeOverlay();
  await clearViewport();

  /* ================= 工艺设计中心（真实 STL 流程） ================= */
  phase = 'designCenter';
  await send('Page.navigate', { url: URL }); await wait(1500);
  await evalJs(`localStorage.clear()`);
  await send('Page.reload', {}); await wait(1500);
  await viewport(1440, 900, false);
  const projEval = (expr) => evalJs(`(async () => { const p = await import('/js/model/CastingProject.js'); ${expr} })()`);
  const importStl = async (name) => {
    const p = path.join(ROOT, 'tests', 'golden', name);
    const b64 = readFileSync(p).toString('base64');
    await evalJs(`(async () => { const r = await fetch('data:application/octet-stream;base64,${b64}');
      const b = await r.blob(); const f = new File([b], '${name}', { type: 'application/octet-stream' });
      const dt = new DataTransfer(); dt.items.add(f);
      const inp = document.querySelector('#dc_file'); inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  };
  const visibleField = (p) => `[...document.querySelectorAll('[data-pf="${p}"]')].some(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length))`;
  const openParams = async (p) => {
    if (await evalJs(`document.querySelector('#dc_ws')?.dataset.wsview === 'results'`)) { await evalJs(`document.querySelector('#dc_again')?.click()`); await wait(550); }
    await evalJs(`document.querySelector('#dc_paramsBtn')?.click()`); await wait(430);
    if (!p) return;
    if (await evalJs(visibleField(p))) return;
    await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'param')?.click()`); await wait(380);
    if (await evalJs(visibleField(p))) return;
    for (const tab of ['riser', 'gating']) {
      await evalJs(`document.querySelector('[data-ptab="${tab}"]')?.click()`); await wait(300);
      if (await evalJs(visibleField(p))) return;
    }
  };
  const setField = async (p, val) => {
    const ok = await evalJs(`(() => { const el = [...document.querySelectorAll('[data-pf="${p}"]')].find(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length)) || document.querySelector('[data-pf="${p}"]'); if (!el) return false;
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(val))});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`);
    if (!ok) throw new Error('参数界面上找不到字段: ' + p);
    await wait(260);
  };
  const setRadio = async (p, value) => {
    const ok = await evalJs(`(() => { const el = [...document.querySelectorAll('[data-pf="${p}"]')].find(e => e.value === ${JSON.stringify(String(value))}); if (!el) return false; if (!el.checked) el.click(); return el.checked; })()`);
    if (!ok) throw new Error('无法选择单选: ' + p + '=' + value);
    await wait(300);
  };
  const saveOnly = async (ms = 500) => { await evalJs(`document.querySelector('#dc_pfSave')?.click()`); await wait(ms); };
  const runFlow = async (ms = 2200) => { await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'run')?.click()`); await wait(ms); };
  const saveAnalyze = async (ms = 2200) => { await saveOnly(); await runFlow(ms); };
  const showGating = async () => { if (await evalJs(`!!document.querySelector('#dc_resultNav [data-nav="gating"]')`)) { await evalJs(`document.querySelector('#dc_resultNav [data-nav="gating"]')?.click()`); await wait(600); } };
  const switchWeightMode = async (mode, ms = 2000) => {
    const ok = await evalJs(`(() => { const el = document.querySelector('input[name="dc_cgWeightMode"][value="${mode}"]'); if (!el) return false; if (!el.checked) el.click(); return true; })()`);
    if (!ok) throw new Error('找不到总重方式单选: ' + mode);
    await wait(ms);
  };

  await evalJs(`location.hash = '#/designCenter'`); await wait(1000);
  await importStl('cube50.stl');
  await poll(`document.querySelector('#dc_hsBadge') && !document.querySelector('#dc_hsBadge').hidden ? 1 : 0`, 120000, 800);
  await wait(600);
  await openParams('material.family'); await setField('material.family', '灰铁');
  await openParams('process.mcHotspot'); await setField('process.mcHotspot', '15');
  await openParams('process.gatingMode'); await setRadio('process.gatingMode', 'campbell');
  await saveAnalyze(2600); await showGating();
  const dcMode = await projEval(`return p.getV('process.gatingMode')`);
  const dcCol = JSON.parse(await evalJs(`(() => {
    const sec = document.querySelector('#dc_results [data-campbell-section]');
    if (!sec) return JSON.stringify({ exists: false });
    const f7 = sec.querySelector('[data-fig-fold="fig7"]'), f8 = sec.querySelector('[data-fig-fold="fig8"]');
    const core = sec.querySelector('[data-cg-core]'), pick = sec.querySelector('[data-cg-method-pick]');
    const areas = sec.querySelector('.dc-gating-areas'), det = sec.querySelector('[data-cg-details]');
    const kids = areas ? [...areas.children].map(x => x.dataset.cgSprueBox !== undefined ? 'sprue' : x.dataset.cgRunnerBox !== undefined ? 'runner' : x.dataset.cgIngateBox !== undefined ? 'ingate' : 'other') : [];
    const folds = [...sec.querySelectorAll('[data-fig-fold]')].map(f => ({ key: f.dataset.figFold, open: f.open, svg: f.querySelectorAll('svg').length, title: f.querySelector('.ct-fig-fold-title')?.textContent || '', note: f.querySelector('.ct-fig-fold-note')?.textContent || '' }));
    return JSON.stringify({ exists: true, blocked: sec.dataset.cgBlocked || '', weightMode: sec.dataset.cgWeightMode || '', folds, svgInSec: sec.querySelectorAll('svg').length, areaKids: kids,
      f7AfterCore: !!(f7 && core && (core.compareDocumentPosition(f7) & Node.DOCUMENT_POSITION_FOLLOWING)), f7BeforePick: !!(f7 && pick && (f7.compareDocumentPosition(pick) & Node.DOCUMENT_POSITION_FOLLOWING)),
      f8AfterAreas: !!(f8 && areas && (areas.compareDocumentPosition(f8) & Node.DOCUMENT_POSITION_FOLLOWING)), f8BeforeDetails: !!(f8 && det && (f8.compareDocumentPosition(det) & Node.DOCUMENT_POSITION_FOLLOWING)),
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth });
  })()`));
  check('D1 设计中心 Campbell 结果（方式B 真实 STL 流程）：fig7 在核心 4 卡之后/总重计算方式之前；fig8 在三卡组之后/详细信息之前；三卡直接子级不变',
    dcMode === 'campbell' && dcCol.exists && dcCol.blocked !== '1' && dcCol.folds.length === 2 && dcCol.f7AfterCore && dcCol.f7BeforePick && dcCol.f8AfterAreas && dcCol.f8BeforeDetails && dcCol.areaKids.join(',') === 'sprue,runner,ingate',
    JSON.stringify({ mode: dcMode, folds: dcCol.folds?.map(f => f.key), kids: dcCol.areaKids, pos: [dcCol.f7AfterCore, dcCol.f7BeforePick, dcCol.f8AfterAreas, dcCol.f8BeforeDetails] }));
  check('D2 设计中心 Campbell：两图默认折叠、展开前无 SVG、标题与边界说明正确；无经典六图混入',
    dcCol.folds.length === 2 && dcCol.folds.every(f => !f.open && f.svg === 0) && dcCol.svgInSec === 0 &&
    dcCol.folds[0].title === '坎贝尔浇注系统整体参考' && dcCol.folds[1].title === '坎贝尔推荐的偏置式浇口杯结构' && dcCol.folds.every(f => f.note === BOUNDARY) && !/data-fig-fold="fig[1-6]"/.test(await evalJs(`document.querySelector('#dc_results [data-campbell-section]').innerHTML`)),
    JSON.stringify(dcCol.folds.map(f => f.title)).slice(0, 160));
  await evalJs(`document.querySelector('#dc_results [data-campbell-section]').scrollIntoView({ block: 'start' }); window.scrollBy(0, -70)`); await wait(250); await shot('11_dc_campbell_collapsed.png');

  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig7"] summary'); await wait(350);
  const d7 = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig7'));
  check('D3 设计中心展开 fig7：两张原始 SVG、比例一致、完整预览（宽 ≥ 500）、页面无横向溢出',
    d7.open && d7.hydrated === '1' && d7.svgCount === 2 && d7.svgs.every(v => v.ratioOk) && d7.previewW >= 500 && d7.noteVisible && d7.scrollW <= d7.clientW + 1,
    JSON.stringify({ svgs: d7.svgs, previewW: d7.previewW, sw: d7.scrollW, cw: d7.clientW }));
  await scrollTo('#dc_results [data-fig-fold="fig7"] summary'); await shot('12_dc_fig7_expanded.png');
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig8"] summary'); await wait(350);
  const d8 = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig8'));
  check('D4 设计中心展开 fig8：1 张原始 SVG、比例一致、完整预览（宽 ≥ 500）、页面无横向溢出',
    d8.open && d8.hydrated === '1' && d8.svgCount === 1 && d8.svgs[0].ratioOk && d8.previewW >= 500 && d8.noteVisible && d8.scrollW <= d8.clientW + 1,
    JSON.stringify({ svg: d8.svgs, previewW: d8.previewW, sw: d8.scrollW, cw: d8.clientW }));
  await scrollTo('#dc_results [data-fig-fold="fig8"] summary'); await shot('13_dc_fig8_expanded.png');
  /* 弹窗（从设计中心点图打开同一个 body 级单例） */
  await clickIn('#dc_results [data-fig-fold="fig8"] [data-fig-preview]'); await wait(350);
  const dOv = JSON.parse(await overlayInfo());
  check('D5 设计中心点 fig8 缩略图 → 同一 body 级单例弹窗（仅一个 #ct-fig-overlay），标题/图/按钮正确',
    dOv.exists && !dOv.hidden && dOv.title === '坎贝尔推荐的偏置式浇口杯结构' && dOv.svgCount === 1 && dOv.zoomBtn === '放大' && (await evalJs(`document.querySelectorAll('#ct-fig-overlay').length`)) === 1,
    JSON.stringify({ title: dOv.title, svgCount: dOv.svgCount, overlays: await evalJs(`document.querySelectorAll('#ct-fig-overlay').length`) }));
  await shot('14_dc_overlay_fig8.png');
  await closeOverlay();

  /* 切换总重方式（默认方式A → 方式B → 再回方式A）→ 结果区整块重渲染 */
  const dcState = () => evalJs(`(() => { const sec=document.querySelector('#dc_results [data-campbell-section]'); if(!sec) return JSON.stringify({exists:false}); const folds=[...sec.querySelectorAll('[data-fig-fold]')].map(f=>({key:f.dataset.figFold, open:f.open, svg:f.querySelectorAll('svg').length})); return JSON.stringify({ exists:true, mode:sec.dataset.cgWeightMode||'', blocked:sec.dataset.cgBlocked||'', folds }); })()`);
  const wmInit = JSON.parse(await dcState());
  /* 前置：进入本步骤前 fig7/fig8 均处于展开态（D3/D4）→ 先验证切换到方式B 会重渲染并复位 */
  await switchWeightMode('ratio', 2400);
  const dcRatio = JSON.parse(await dcState());
  check('D6 切换总重方式（默认方式A→方式B）结果重渲染后：两图仍在、恢复默认折叠、无残留 SVG',
    wmInit.mode === 'actual' && dcRatio.exists && dcRatio.mode === 'ratio' && dcRatio.blocked !== '1' && dcRatio.folds.length === 2 && dcRatio.folds.every(f => !f.open && f.svg === 0), JSON.stringify({ before: wmInit.mode, after: dcRatio }));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig7"] summary'); await wait(350);
  const d7r = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig7'));
  check('D6b 方式B 重渲染后展开 fig7 正常（交互未丢失）', d7r.open && d7r.svgCount === 2 && d7r.svgs.every(v => v.ratioOk), JSON.stringify({ open: d7r.open, svg: d7r.svgCount }));
  await switchWeightMode('actual', 2400);
  const dcAct = JSON.parse(await dcState());
  check('D6c 切回方式A（实际冒口重量）结果重渲染后：两图仍在、恢复默认折叠、无残留 SVG',
    dcAct.exists && dcAct.mode === 'actual' && dcAct.blocked !== '1' && dcAct.folds.length === 2 && dcAct.folds.every(f => !f.open && f.svg === 0), JSON.stringify(dcAct));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig7"] summary'); await wait(350);
  const d7b = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig7'));
  check('D6d 方式A 重渲染后再次展开 fig7 正常（交互未丢失）', d7b.open && d7b.svgCount === 2 && d7b.svgs.every(v => v.ratioOk), JSON.stringify({ open: d7b.open, svg: d7b.svgCount }));
  /* 改内浇口数量 → 重算 */
  const gcOk = await evalJs(`(() => { const el = document.getElementById('dc_cgGateCount'); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '3'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await wait(1700);
  const dcAfterGc = JSON.parse(await evalJs(`(() => { const sec=document.querySelector('#dc_results [data-campbell-section]'); const folds=[...sec.querySelectorAll('[data-fig-fold]')].map(f=>({key:f.dataset.figFold, open:f.open, svg:f.querySelectorAll('svg').length})); return JSON.stringify({ gc: document.getElementById('dc_cgGateCount')?.value, folds }); })()`));
  check('D7 改内浇口数量重算/重渲染后：两图仍在且默认折叠（无 SVG）', gcOk && dcAfterGc.gc === '3' && dcAfterGc.folds.length === 2 && dcAfterGc.folds.every(f => !f.open && f.svg === 0), JSON.stringify(dcAfterGc));

  /* 切回经典模式 → 两图消失，经典四图保留 */
  await openParams('process.gatingMode'); await setRadio('process.gatingMode', 'classic');
  await saveAnalyze(2600); await showGating();
  const classicUi = JSON.parse(await evalJs(`(() => { const root=document.querySelector('#dc_results'); const folds=[...root.querySelectorAll('[data-fig-fold]')].map(f=>f.dataset.figFold); return JSON.stringify({ folds, hasCampbellSec: !!root.querySelector('[data-campbell-section]'), text: root.innerText || '' }); })()`));
  const dcProjMode = await projEval(`return p.getV('process.gatingMode')`);
  check('D8 切回经典浇注模式：不显示 fig7/fig8，无 Campbell 参考图标题；经典四张教学图 fig1/2/3/6 保留',
    dcProjMode === 'classic' && classicUi.hasCampbellSec === false && !classicUi.folds.includes('fig7') && !classicUi.folds.includes('fig8') &&
    ['fig1', 'fig2', 'fig3', 'fig6'].every(k => classicUi.folds.includes(k)) && !/坎贝尔浇注系统整体参考|坎贝尔推荐的偏置式浇口杯结构/.test(classicUi.text),
    JSON.stringify({ mode: dcProjMode, folds: classicUi.folds }).slice(0, 200));
  await evalJs(`document.querySelector('[data-gating-teaching]')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70)`); await wait(250); await shot('15_dc_classic_no_campbell_figs.png');

  /* 切回 Campbell → 两图重新出现、默认折叠、可展开 */
  await openParams('process.gatingMode'); await setRadio('process.gatingMode', 'campbell');
  await saveAnalyze(2600); await showGating();
  const dcBack = JSON.parse(await evalJs(`(() => { const sec=document.querySelector('#dc_results [data-campbell-section]'); if(!sec) return JSON.stringify({exists:false}); const folds=[...sec.querySelectorAll('[data-fig-fold]')].map(f=>({key:f.dataset.figFold, open:f.open, svg:f.querySelectorAll('svg').length})); return JSON.stringify({ exists:true, blocked:sec.dataset.cgBlocked||'', folds }); })()`));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig8"] summary'); await wait(350);
  const d8b = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig8'));
  check('D9 切回 Campbell 模式：两图恢复显示（默认折叠），展开 fig8 正常', dcBack.exists && dcBack.blocked !== '1' && dcBack.folds.length === 2 && dcBack.folds.every(f => !f.open && f.svg === 0) && d8b.open && d8b.svgCount === 1 && d8b.svgs[0].ratioOk, JSON.stringify({ back: dcBack.folds, d8open: d8b.open, svg: d8b.svgCount }));

  /* 英文界面（设计中心） */
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig8"] summary'); await wait(200);
  await switchLang('en-US');
  await showGating();
  const enDc = JSON.parse(await evalJs(`(() => { const sec=document.querySelector('#dc_results [data-campbell-section]'); if(!sec) return JSON.stringify({exists:false}); const folds=[...sec.querySelectorAll('[data-fig-fold]')].map(f=>({key:f.dataset.figFold, open:f.open, title:f.querySelector('.ct-fig-fold-title')?.textContent||'', note:f.querySelector('.ct-fig-fold-note')?.textContent||'', hint:f.querySelector('.ct-fig-fold-hint')?.textContent||''})); return JSON.stringify({ exists:true, folds, text: sec.innerText||'' }); })()`));
  check('D10 设计中心英文界面：两图标题/边界说明/展开提示为英文，可见文本无中文残留',
    enDc.exists && enDc.folds.length === 2 && enDc.folds.every(f => !f.open) && enDc.folds[0].title === 'Campbell gating system overall reference' && enDc.folds[1].title === 'Offset sprue cup structure recommended by Campbell' &&
    enDc.folds.every(f => f.note.includes(EN_BOUNDARY) && f.hint === 'Expand schematic') && !/[\u4e00-\u9fff]/.test(enDc.text),
    JSON.stringify({ titles: enDc.folds.map(f => f.title), cn: (enDc.text.match(/[\u4e00-\u9fff]+/g) || []).slice(0, 5) }).slice(0, 240));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig7"] summary'); await wait(350);
  const enD7 = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig7'));
  await scrollTo('#dc_results [data-fig-fold="fig7"] summary'); await shot('16_dc_en_fig7_expanded.png');
  check('D10b 设计中心英文界面展开 fig7：2 张原始 SVG 正常加载，英文说明可见', enD7.open && enD7.svgCount === 2 && enD7.svgs.every(v => v.ratioOk) && enD7.note.includes(EN_BOUNDARY), JSON.stringify({ svg: enD7.svgCount }));
  await switchLang('zh-CN');

  /* 移动端 390×844（设计中心 Campbell 结果） */
  await viewport(390, 844, true);
  await showGating();
  const mobDcCol = JSON.parse(await evalJs(`(() => { const sec=document.querySelector('#dc_results [data-campbell-section]'); return JSON.stringify({ exists:!!sec, folds: sec ? [...sec.querySelectorAll('[data-fig-fold]')].map(f=>({key:f.dataset.figFold, open:f.open})) : [], sw:document.documentElement.scrollWidth, cw:document.documentElement.clientWidth }); })()`));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig7"] summary'); await wait(400);
  const md7 = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig7'));
  await clickIn('#dc_results [data-campbell-section] [data-fig-fold="fig8"] summary'); await wait(400);
  const md8 = JSON.parse(await foldInfo(`document.querySelector('#dc_results [data-campbell-section]')`, 'fig8'));
  check('M3 设计中心 390×844：Campbell 结果两图存在且默认折叠；展开后 fig7=2 SVG、fig8=1 SVG，比例一致、不超视口、页面无横向溢出',
    mobDcCol.exists && mobDcCol.folds.length === 2 && mobDcCol.folds.every(f => !f.open) && mobDcCol.sw <= mobDcCol.cw + 1 &&
    md7.open && md7.svgCount === 2 && md7.svgs.every(v => v.ratioOk) && md7.previewW <= 390 && md7.scrollW <= md7.clientW + 1 &&
    md8.open && md8.svgCount === 1 && md8.svgs[0].ratioOk && md8.previewW <= 390 && md8.scrollW <= md8.clientW + 1,
    JSON.stringify({ col: mobDcCol, p7: md7.previewW, s7: md7.svgs, p8: md8.previewW, s8: md8.svgs }).slice(0, 320));
  await scrollTo('#dc_results [data-fig-fold="fig7"] summary'); await shot('17_dc_mobile_fig7_expanded.png');
  await clearViewport();

  /* ================= 运行期异常 / 网络 / 外部依赖 ================= */
  const badLogs = logErrors.filter(e => !/favicon\.ico/i.test(e.url || ''));
  check('E1 全程无未捕获运行期异常', exceptions.length === 0, exceptions.slice(0, 3).map(e => e.text).join(' | ').slice(0, 240));
  check('E2 全程无 console.error / 非 favicon 资源错误', consoleErrors.length === 0 && badLogs.length === 0, JSON.stringify([consoleErrors.slice(0, 2), badLogs.slice(0, 2)]).slice(0, 240));
  check('E3 两张图不触发任何外部网络请求（离线自包含，矢量内联）', externalRequests.length === 0 && failedRequests.length === 0, JSON.stringify([externalRequests.slice(0, 3), failedRequests.slice(0, 3)]).slice(0, 240));

  const metrics = { checks: results, exceptions, consoleErrors, logErrors, externalRequests, failedRequests, failures };
  writeFileSync(path.join(TASK_OUT, 'logs', 'browser_phase353_metrics.json'), JSON.stringify(metrics, null, 2), 'utf8');
  console.log(`\nPHASE353 浏览器验收：${checks} 项检查，${failures === 0 ? '全部通过 ✅' : failures + ' 项失败 ❌'}`);
} catch (e) {
  failures++; console.error('脚本异常：', e.stack || e.message);
  try { writeFileSync(path.join(TASK_OUT, 'logs', 'browser_phase353_metrics.json'), JSON.stringify({ error: String(e.stack || e.message), results, failures }, null, 2), 'utf8'); } catch (e2) {}
} finally {
  try { ws && ws.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server && server.kill(); } catch (e) {}
  await wait(300);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  process.exit(failures === 0 ? 0 : 1);
}
