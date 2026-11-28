// ============================================================
// PHASE190-B browser acceptance:
//   compact 3-card result switcher + simplified gating cards.
// Usage: node scripts/browser_phase190_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9297;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(ROOT, '_edge_profile_p190');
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
  const poll = async (expr, ms = 60000, step = 400) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const click = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const setSelect = (sel, value) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);

  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL + '#/designCenter' }); await wait(1600);
  const doc = await send('DOM.getDocument', { depth: 1 });
  const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#dc_file' });
  const stl = path.join(ROOT, 'tests', 'golden', 'cube50.stl').split(path.sep).join('/');
  await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [stl] });
  await poll(`document.querySelector('#dc_view3d') && !document.querySelector('#dc_view3d').hidden && !document.querySelector('#dc_paramsBtn')?.hidden`, 90000, 500);
  await click('#dc_paramsBtn'); await wait(500);
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'cond')?.click()`); await wait(500);
  await setSelect('[data-pf="material.family"]', '灰铁'); await wait(300);
  await evalJs(`document.querySelector('#dc_pfSave')?.click()`); await wait(250);
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'run')?.click()`);
  await poll(`(document.querySelector('#dc_stateChip')?.textContent || '').includes('一致') ? 1 : 0`, 60000, 400); await wait(500);
  await evalJs(`document.querySelector('#dc_resultNav [data-nav="gating"]')?.click()`); await wait(500);

  const measure = () => evalJs(`(() => {
    const nav = document.querySelector('#dc_resultNav');
    const btns = [...nav.querySelectorAll('.dc-result-nav-btn')];
    const nr = nav.getBoundingClientRect();
    const ar = document.querySelector('#dc_resultActive .dc-gating-areas');
    const cards = [...document.querySelectorAll('#dc_resultActive .dc-gating-area')];
    return {
      vw: innerWidth,
      cols: getComputedStyle(nav).gridTemplateColumns.split(' ').filter(Boolean).length,
      nav: { w: Math.round(nr.width), h: Math.round(nr.height) },
      btns: btns.map(b => { const r = b.getBoundingClientRect(); return { text: b.innerText.trim(), w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), on: b.classList.contains('on'), aria: b.getAttribute('aria-selected'), current: b.getAttribute('aria-current') }; }),
      sameRow: new Set(btns.map(b => Math.round(b.getBoundingClientRect().y))).size === 1,
      minH: Math.min(...btns.map(b => Math.round(b.getBoundingClientRect().height))),
      gatingCols: ar ? getComputedStyle(ar).gridTemplateColumns.split(' ').filter(Boolean).length : null,
      cardHeights: cards.map(c => Math.round(c.getBoundingClientRect().height)),
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    };
  })()`);

  console.log('\n【桌面 1366】');
  const desktop = await measure();
  check('三个选择卡片同一行', desktop.sameRow && desktop.btns.length === 3, JSON.stringify(desktop));
  check('桌面三列卡片', desktop.cols === 3 && desktop.gatingCols === 3, JSON.stringify({ navCols: desktop.cols, gatingCols: desktop.gatingCols }));
  check('桌面点击区域 >= 44px', desktop.minH >= 44, `minH=${desktop.minH}`);
  check('选中态有 aria-selected/aria-current', desktop.btns.some(b => b.on && b.aria === 'true' && b.current === 'page'), JSON.stringify(desktop.btns));
  check('桌面无横向溢出', !desktop.overflow);

  const mainText = await evalJs(`['.dc-sec-title','.dc-core-row','.dc-gating-prod','.dc-gating-areas'].map(s => document.querySelector('#dc_resultActive ' + s)?.innerText || '').join(' ')`);
  check('主界面显示浇注系统设计名称', /浇注系统设计/.test(mainText) && !/经典浇注系统/.test(mainText));
  check('主界面保留直/横/内浇道及关键结果', /直浇道/.test(mainText) && /横浇道/.test(mainText) && /内浇道/.test(mainText) && /内浇道数量（整模合计）/.test(mainText));
  check('主界面不再显示目标面积/面积计算过程', !/目标总面积|A_run|A_each/.test(mainText), mainText.slice(0, 160));
  check('主界面无 PHASE 47 / P47 / P51 内部代号', !/PHASE 47|P47|P51/.test(mainText), mainText.slice(0, 160));
  check('主界面无“在目标区间或偏低”错误文案', !/在目标区间或偏低/.test(mainText));
  const detailText = await evalJs(`document.querySelector('#dc_resultActive details.dc-adv-detail')?.textContent || ''`);
  check('详细信息保留目标面积/完整追溯', /目标总面积|A_run/.test(detailText) && /内浇道数量为整套浇注系统中所有铸件的内浇道数量合计/.test(detailText));

  // 梯形/矩形切换与自动匹配入口
  const selectOk = await setSelect('#dc_runnerSection', 'standard'); await wait(700);
  check('梯形截面可切换并重绘', selectOk && (await evalJs(`document.querySelector('[data-runner-section-box]')?.dataset.runnerKind`)) === 'standard');
  check('梯形主卡显示短技术说明', /按梯形面积公式计算，并对显示尺寸进行回算校核；未进行梯形流动仿真。/.test(await evalJs(`document.querySelector('[data-runner-section-box]')?.innerText || ''`)));
  await setSelect('#dc_runnerSection', 'rect'); await wait(700);
  check('矩形截面可切换并保留实际长度/面积输入', (await evalJs(`!!document.querySelector('#dc_rtEdit') && !!document.querySelector('#dc_rcEdit')`)) === true);
  await click('#dc_runnerAuto'); await wait(700);
  check('恢复自动匹配后按钮消失', (await evalJs(`!!document.querySelector('#dc_runnerAuto')`)) === false);

  // 三个选择器真实点击切换
  await click('#dc_resultNav [data-nav="page1"]'); await wait(400);
  check('点击切换到铸件结构工艺性', (await evalJs(`document.querySelector('#dc_resultNav .on')?.dataset.nav`)) === 'page1');
  await click('#dc_resultNav [data-nav="riser"]'); await wait(400);
  check('点击切换到冒口设计', (await evalJs(`document.querySelector('#dc_resultNav .on')?.dataset.nav`)) === 'riser');
  await click('#dc_resultNav [data-nav="gating"]'); await wait(400);
  check('点击切换回浇注系统设计', (await evalJs(`document.querySelector('#dc_resultNav .on')?.dataset.nav`)) === 'gating');

  await evalJs(`document.querySelector('[data-lang="en-US"]')?.click()`); await wait(800);
  const enTitle = await evalJs(`document.querySelector('#dc_resultActive .dc-sec-title')?.textContent || ''`);
  const enMain = await evalJs(`document.querySelector('#dc_resultActive')?.innerText || ''`);
  check('英文标题为 Gating System Design', /Gating System Design/.test(enTitle) && !/Classic Gating System/.test(enMain));
  check('英文主卡无旧名称/内部代号', !/Classic Gating System|PHASE 47|P47|P51/.test(enMain));
  await evalJs(`document.querySelector('[data-lang="zh-CN"]')?.click()`); await wait(700);

  console.log('\n【移动 360】');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await wait(500);
  const mobile = await measure();
  check('360px 三个选择卡片同一行', mobile.sameRow && mobile.btns.length === 3, JSON.stringify(mobile));
  check('360px 点击区域 >= 44px', mobile.minH >= 44, `minH=${mobile.minH}`);
  check('360px 三列且无横向溢出', mobile.cols === 3 && !mobile.overflow, JSON.stringify({ cols: mobile.cols, overflow: mobile.overflow, nav: mobile.nav }));
  check('360px 浇注系统卡片纵向排列', mobile.gatingCols === 1, String(mobile.gatingCols));
  check('无运行时异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
