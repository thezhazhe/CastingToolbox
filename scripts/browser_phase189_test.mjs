// ============================================================
// PHASE189-B browser acceptance: hide Process Inspection entry,
// keep direct route/page, verify guide/About cleanup + mobile nav.
// Usage: node scripts/browser_phase189_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9293;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(ROOT, '_edge_profile_p189');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}

let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('x'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
for (let i = 0; i < 40; i++) { try { const r = await fetch(URL); if (r.ok) break; } catch (e) {} await wait(250); }

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--disable-extensions', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`); if (r.ok) { const p = (await r.json()).find(t => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } } } catch (e) {}
  await wait(200);
}

let failures = 0;
const check = (name, ok, extra = '') => { console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };
let ws = null;
try {
  ws = new WebSocket(wsUrl);
  let id = 0; const pending = new Map(); const exceptions = [];
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  };
  await new Promise(r => (ws.onopen = r));
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
  const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  const click = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const poll = async (expr, ms = 30000, step = 400) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const switchLang = async (loc) => { await click(`.lang-btn[data-lang="${loc}"]`); await wait(900); };
  const guideText = () => evalJs(`document.querySelector('#guideRoot')?.innerText || ''`);
  const aboutText = () => evalJs(`document.querySelector('#aboutModal')?.innerText || ''`);

  await send('Page.navigate', { url: URL }); await wait(1800);
  await evalJs(`localStorage.clear()`);
  await send('Page.reload', {});
  await wait(1800);

  /* ---- 1. 桌面首页：导航和卡片隐藏，其他首页内容正常 ---- */
  console.log('\n【桌面首页】');
  const home = await evalJs(`(() => {
    const nav = document.querySelector('.nav-item[data-view="inspection"]');
    const card = document.querySelector('[data-inspection]');
    return {
      navExists: !!nav,
      navHidden: !!nav && nav.hidden,
      navDisplay: nav ? getComputedStyle(nav).display : null,
      visibleNav: [...document.querySelectorAll('#nav .nav-item')].filter(n => !n.hidden).length,
      cardExists: !!card,
      cardHidden: !!card && card.hidden,
      cardDisplay: card ? getComputedStyle(card).display : null,
      toolCards: document.querySelectorAll('.tool-card').length,
    };
  })()`);
  check('检测中心导航 DOM 存在但 hidden', home.navExists && home.navHidden === true, JSON.stringify(home));
  check('桌面端检测中心导航不可见（display:none）', home.navDisplay === 'none', home.navDisplay);
  check('可见导航 = 4（首页/计算器/设计中心/支持）', home.visibleNav === 4, String(home.visibleNav));
  check('首页检测中心卡片存在但 hidden', home.cardExists && home.cardHidden === true, JSON.stringify(home));
  check('首页检测中心卡片不可见（display:none）', home.cardDisplay === 'none', home.cardDisplay);
  check('其他首页工具卡不受影响（15 个）', home.toolCards === 15, String(home.toolCards));

  /* ---- 2. 中文指南 / 关于 ---- */
  console.log('\n【中文指南/关于】');
  await click('#btnGuide'); await wait(300);
  const gZh = await guideText();
  check('中文指南不再引导检测中心', !/工艺检测中心/.test(gZh), gZh.slice(0, 80));
  await click('[data-close-guide]'); await wait(150);
  await click('#btnAbout'); await wait(250);
  const aZh = await aboutText();
  check('中文关于主要功能不再列检测中心', !/工艺检测中心/.test(aZh), aZh.slice(0, 80));
  check('关于仍保留其他主要功能', /15 个计算器/.test(aZh) && /使用边界/.test(aZh));
  await click('[data-close-about]'); await wait(150);

  /* ---- 3. 英文指南 / 关于 ---- */
  console.log('\n【英文指南/关于】');
  await switchLang('en-US');
  await click('#btnGuide'); await wait(300);
  const gEn = await guideText();
  check('英文指南不再引导检测中心', !/Process Inspection Center/.test(gEn), gEn.slice(0, 100));
  await click('[data-close-guide]'); await wait(150);
  await click('#btnAbout'); await wait(250);
  const aEn = await aboutText();
  check('英文关于主要功能不再列检测中心', !/Process Inspection Center/.test(aEn), aEn.slice(0, 100));
  check('英文关于仍保留主要功能', /Main features/.test(aEn) && /15 calculators/.test(aEn));
  await click('[data-close-about]'); await wait(150);
  await switchLang('zh-CN');

  /* ---- 4. 直接路由仍可访问 ---- */
  console.log('\n【直接路由 #/inspection】');
  await evalJs(`location.hash = '#/inspection'`);
  const inspectReady = await poll(`document.querySelector('.pi-ws') ? 1 : 0`, 30000, 400);
  await wait(500);
  const inspect = await evalJs(`(() => {
    const nav = document.querySelector('.nav-item[data-view="inspection"]');
    return {
      ready: !!document.querySelector('.pi-ws'),
      title: document.querySelector('.page-title')?.textContent || '',
      navHidden: !!nav && nav.hidden,
      trial: document.querySelector('.pi-trial') ? getComputedStyle(document.querySelector('.pi-trial')).display !== 'none' : false,
    };
  })()`);
  check('直接访问 #/inspection 页面仍可加载', !!inspectReady && inspect.ready === true, JSON.stringify(inspect));
  check('检测中心页面标题仍为工艺检测中心', /工艺检测中心/.test(inspect.title), inspect.title);
  check('直接访问时导航仍隐藏、页面试用标记可见', inspect.navHidden === true && inspect.trial === true, JSON.stringify(inspect));

  /* ---- 5. 其他工具/路由不受影响 ---- */
  console.log('\n【其他工具】');
  await evalJs(`location.hash = '#/calculators'`); await wait(1000);
  check('计算工具页正常', (await evalJs(`document.querySelectorAll('.tool-card').length`)) >= 15);
  await evalJs(`location.hash = '#/designCenter'`); await wait(800);
  const dcReady = await poll(`document.querySelector('#dc_file') ? 1 : 0`, 30000, 400);
  check('设计中心入口/页面正常', !!dcReady);
  await evalJs(`location.hash = '#/home'`); await wait(1000);

  /* ---- 6. 移动端 360px 底部导航 ---- */
  console.log('\n【移动端 360px】');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await wait(500);
  const mobile = await evalJs(`(() => {
    const nav = document.querySelector('.nav-item[data-view="inspection"]');
    const card = document.querySelector('[data-inspection]');
    return {
      navHidden: !!nav && nav.hidden,
      navDisplay: nav ? getComputedStyle(nav).display : null,
      visibleNav: [...document.querySelectorAll('#nav .nav-item')].filter(n => !n.hidden).length,
      cardHidden: !!card && card.hidden,
      bodyScrollW: document.documentElement.scrollWidth,
      vw: innerWidth,
    };
  })()`);
  check('360px 检测中心底部导航仍隐藏', mobile.navHidden === true && mobile.navDisplay === 'none', JSON.stringify(mobile));
  check('360px 可见底部导航 = 4', mobile.visibleNav === 4, String(mobile.visibleNav));
  check('360px 首页检测中心卡片仍隐藏', mobile.cardHidden === true, String(mobile.cardHidden));
  check('360px 导航布局无横向溢出', mobile.bodyScrollW <= mobile.vw + 1, `${mobile.bodyScrollW}/${mobile.vw}`);
  await send('Emulation.clearDeviceMetricsOverride', {});

  check('无运行时异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
