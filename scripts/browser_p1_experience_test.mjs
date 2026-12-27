// ============================================================
// PHASE V2.1-P1 browser acceptance: guide / About / Feedback / material tips
// Usage: node scripts/browser_p1_experience_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, existsSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9291;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(ROOT, '_edge_profile_p1exp');
const STL = path.join(ROOT, 'tests', 'golden', 'cube50.stl');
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
  const switchLang = async (loc) => { await click(`.lang-btn[data-lang="${loc}"]`); await wait(900); };
  const importStl = async (file) => {
    if (!existsSync(file)) throw new Error('missing STL: ' + file);
    const doc = await send('DOM.getDocument', { depth: 1 });
    const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#dc_file' });
    await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [file.replace(/\\/g, '/')] });
  };
  const openCondField = async () => {
    await click('#dc_paramsBtn'); await wait(500);
    if (await evalJs(`!!document.querySelector('#dc_condStep:not([hidden]) [data-pf="material.family"]')`)) return true;
    await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'cond')?.click()`); await wait(500);
    return !!(await evalJs(`document.querySelector('#dc_condStep:not([hidden]) [data-pf="material.family"]')`));
  };
  const saveAndWait = async () => {
    await evalJs(`document.querySelector('#dc_pfSave')?.click()`); await wait(250);
    await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'run')?.click()`);
    await poll(`(document.querySelector('#dc_stateChip')?.textContent || '').includes('一致') ? 1 : 0`, 60000, 400);
    await wait(400);
  };
  const clickResultNav = async (nav) => {
    const ready = await poll(`document.querySelector('#dc_resultNav [data-nav="${nav}"]') ? 1 : 0`, 20000, 200);
    if (!ready) return false;
    await evalJs(`(() => { const b = document.querySelector('#dc_resultNav [data-nav="${nav}"]');
      if (b) b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); })()`);
    await wait(350);
    return (await evalJs(`document.querySelector('#dc_resultNav .on')?.dataset.nav || ''`)) === nav;
  };
  const setFamilyAndRun = async (family) => {
    await openCondField();
    await setSelect('[data-pf="material.family"]', family); await wait(300);
    await saveAndWait();
    return clickResultNav('riser');
  };

  await send('Page.navigate', { url: URL }); await wait(1800);
  const theme0 = await evalJs(`document.documentElement.getAttribute('data-theme')`);
  await click('#themeBtn'); await wait(300);
  const theme1 = await evalJs(`document.documentElement.getAttribute('data-theme')`);
  check('theme toggle works', !!theme0 && !!theme1 && theme0 !== theme1, `${theme0} -> ${theme1}`);
  await click('#btnGuide'); await wait(300);
  check('topbar guide opens', (await evalJs(`document.querySelector('#guideModal')?.hidden`)) === false);
  check('default guide = overview', /产品总览/.test(await evalJs(`document.querySelector('#guideTitle')?.textContent || ''`)));
  check('guide has 24 topics (A–H core + calculator topics)', (await evalJs(`document.querySelectorAll('.guide-nav-item').length`)) === 24, String(await evalJs(`document.querySelectorAll('.guide-nav-item').length`)));
  check('guide has A–H core chapters', await evalJs(`['overview','quickStart','hotspotPrinciples','riserPrinciples','gatingPrinciples','campbellPrinciples','parameters','troubleshooting'].every(id => document.querySelector('.guide-nav-item[data-guide-topic="'+id+'"]'))`));
  await click('[data-close-guide]'); await wait(200);

  await evalJs(`location.hash = '#/calculators/riser'`); await wait(1000);
  await click('#btnGuide'); await wait(300);
  check('calculator context = riser', /冒口设计/.test(await evalJs(`document.querySelector('#guideTitle')?.textContent || ''`)));
  check('active topic = riser', (await evalJs(`document.querySelector('.guide-nav-item.on')?.dataset.guideTopic`)) === 'riser');
  await switchLang('en-US');
  check('guide follows English', /Riser design/.test(await evalJs(`document.querySelector('#guideTitle')?.textContent || ''`)));
  check('guide labels English', /Reading the results/.test(await evalJs(`document.querySelector('#guideRoot')?.textContent || ''`)));
  await click('[data-close-guide]'); await switchLang('zh-CN');
  await evalJs(`location.hash = '#/designCenter'`); await wait(1000);
  await click('#btnGuide'); await wait(300);
  check('design center context guide', /工艺设计中心/.test(await evalJs(`document.querySelector('#guideTitle')?.textContent || ''`)));
  await click('[data-close-guide]');

  check('topbar has no separate Feedback button', (await evalJs(`!document.getElementById('btnSource') && !document.getElementById('feedbackModal')`)) === true);
  await click('#btnAbout'); await wait(250);
  const about = await evalJs(`document.querySelector('#aboutModal')?.innerText || ''`);
  check('About has v2.3.0', /v2\.3\.0/.test(about));
  check('About has MIT/GitHub', /MIT/.test(about) && /GitHub/.test(about));
  check('About has features/bounds', /15 个计算器/.test(about) && /使用边界/.test(about));
  const feedback = await evalJs(`document.querySelector('#aboutFeedback')?.innerText || ''`);
  check('About contains feedback section', /反馈与建议/.test(feedback));
  check('Feedback has GitHub Issues', /github\.com\/thezhazhe\/CastingToolbox\/issues/.test(feedback));
  check('Feedback has email', /320451242@QQ\.COM/.test(feedback));
  check('Feedback says no automatic upload', /不会自动上传/.test(feedback));
  await click('[data-close-about]'); await wait(150);

  await evalJs(`location.hash = '#/designCenter'`); await wait(1600);
  await importStl(STL);
  await poll(`document.querySelector('#dc_view3d') && !document.querySelector('#dc_view3d').hidden && !document.querySelector('#dc_paramsBtn')?.hidden`, 90000, 500);
  await openCondField();
  await setSelect('[data-pf="material.family"]', '灰铁'); await wait(300);
  check('condition area has no grey tip (moved to riser results)',
    (await evalJs(`!!document.querySelector('#dc_sec_cond [data-material-tip]')`)) === false);
  await saveAndWait();
  check('grey iron riser result available', await clickResultNav('riser'));
  const grayTip = await evalJs(`(() => {
    const t = document.querySelector('#dc_resultActive [data-riser-material-tip] [data-material-tip]');
    if (!t) return null;
    const sec = t.closest('.dc-result-sec');
    const core = sec?.querySelector('.dc-core-row');
    return {
      kind: t.dataset.tipKind,
      text: t.innerText || '',
      inRiser: /冒口设计/.test(sec?.querySelector('.dc-sec-title')?.textContent || ''),
      aboveCore: !!(core && (t.compareDocumentPosition(core) & Node.DOCUMENT_POSITION_FOLLOWING)),
    };
  })()`);
  check('grey iron tip visible in riser results', !!grayTip && grayTip.kind === 'gray' && grayTip.inRiser, JSON.stringify(grayTip));
  check('grey tip above recommended riser params', !!grayTip && grayTip.aboveCore === true, JSON.stringify(grayTip));
  check('grey tip keeps original text / no 4.8', !!grayTip && /石墨化膨胀/.test(grayTip.text) && !/4\.8 mm/.test(grayTip.text), (grayTip?.text || '').slice(0, 80));

  for (const fam of ['球铁', '铸钢', '铝合金']) {
    check(`${fam} riser result available`, await setFamilyAndRun(fam));
    check(`${fam} has no grey tip`, (await evalJs(`!!document.querySelector('#dc_resultActive [data-riser-material-tip]')`)) === false);
  }
  check('grey riser result after switching back', await setFamilyAndRun('灰铁'));
  check('grey tip returns after material switch',
    (await evalJs(`document.querySelector('#dc_resultActive [data-riser-material-tip] [data-material-tip]')?.dataset.tipKind`)) === 'gray');

  await switchLang('en-US'); await wait(800);
  await clickResultNav('riser');
  check('English riser tip', /Grey iron notice/.test(await evalJs(`document.querySelector('#dc_resultActive [data-riser-material-tip] [data-material-tip]')?.innerText || ''`)));
  await switchLang('zh-CN'); await wait(800);
  await clickResultNav('riser');

  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await wait(400);
  const tipBox = await evalJs(`(() => {
    const t = document.querySelector('#dc_resultActive [data-riser-material-tip] .dc-material-tip');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width, vw: innerWidth };
  })()`);
  check('360px riser tip fits viewport', !!tipBox && tipBox.left >= 0 && tipBox.right <= tipBox.vw + 1, JSON.stringify(tipBox));
  await evalJs(`location.hash = '#/home'`); await wait(800);
  await click('#btnGuide'); await wait(300);
  const guideBox = await evalJs(`(() => { const m=document.querySelector('#guideModal .guide-modal'); if(!m) return null; const r=m.getBoundingClientRect(); return {w:r.width,h:r.height,vw:innerWidth}; })()`);
  check('360px guide fits viewport', !!guideBox && guideBox.w <= guideBox.vw, JSON.stringify(guideBox));
  await click('[data-close-guide]');
  check('mobile guide button visible', (await evalJs(`(() => { const b=document.querySelector('#btnGuide'); if(!b) return false; const r=b.getBoundingClientRect(); return r.width>0 && r.height>0; })()`)) === true);
  check('mobile topbar no horizontal overflow', (await evalJs(`(() => { const t=document.querySelector('.topbar'); return !!t && t.scrollWidth <= innerWidth + 1; })()`)) === true, String(await evalJs(`document.querySelector('.topbar')?.scrollWidth`)) + '/' + String(await evalJs(`innerWidth`)));
  check('no runtime exceptions', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
