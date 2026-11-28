// ============================================================
// 垂直造型线 M 按内浇口厚度 / 材质默认系统 / 速度分级 / 自动优化 / 尺寸卡片验收
// 用法: node scripts/browser_vertical_m_auto_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9244;
const URL = 'http://localhost:8090/';
const SHOT = 'D:/CDXProject/_disa_tmp/shots_m_auto';
mkdirSync(SHOT, { recursive: true });
let shotN = 0;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${SHOT}/${String(++shotN).padStart(2, '0')}_${name}.png`, Buffer.from(r.data, 'base64')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('no'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); console.log('(serve.js 已启动)'); }
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL)).ok) break; } catch (e) {} await wait(300); }
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run', '--disable-extensions', `--user-data-dir=${ROOT}/_edge_profile_vg_m_auto`, 'about:blank'], { stdio: 'ignore' });
let wsUrl;
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`); const list = await r.json(); const p = list.find((t) => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } } catch (e) {} await wait(300); }
if (!wsUrl) throw new Error('CDP not reachable');
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const exceptions = [];
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } else if (m.method === 'Runtime.exceptionThrown') exceptions.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') exceptions.push(m.params.entry.text); };
await send('Runtime.enable'); await send('Log.enable');
const evalJS = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('page-exc: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text).slice(0, 300)); return r.result.value; };
const waitFor = async (expr, ms = 6000, label = expr) => { const t0 = Date.now(); let last = ''; while (Date.now() - t0 < ms) { try { if (await evalJS(expr)) return; } catch (e) { last = String(e).slice(0, 160); } await wait(180); } throw new Error(`waitFor超时: ${label} | ${last || exceptions.slice(0, 2).join(' / ')}`); };
const nav = async () => { await send('Page.navigate', { url: URL + '#/calculators/vertical_gating/legacy' }); await wait(700); };
const setInput = (id, val) => evalJS(`(() => { const el = document.getElementById('${id}'); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const setSelect = (id, val) => evalJS(`(() => { const el = document.getElementById('${id}'); Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const setLayerA = (idx, val) => evalJS(`(() => { const el = document.querySelectorAll('#vg_layers [data-la]')[${idx}]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, '${val}'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const text = (id) => evalJS(`document.getElementById('${id}').textContent`);
let pass = 0, fail = 0;
const check = (n, ok, extra = '') => { console.log(`  ${ok ? '✓' : '✗'} ${n}${extra ? ' — ' + extra : ''}`); ok ? pass++ : fail++; };
try {
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await nav(); await waitFor(`document.getElementById('vg_summary').textContent.includes('单腔充型时间') || document.getElementById('vg_summary').textContent.includes('Cavity fill time')`, 8000, 'page');
  await evalJS(`document.querySelector('.lang-btn[data-lang="zh-CN"]').click()`); await wait(300);
  check('M1 初始灰铁 → 加压式', await evalJS(`document.getElementById('vg_mat').value === '灰铸铁' && document.getElementById('vg_sys').value === 'pressurized'`), '');
  check('M2 s=3 自动 M=0.25 + 主 M 显示', (await text('vg_gates')).includes('0.25') && (await text('vg_head')).includes('0.25'), '');
  check('M3 布置图有加压 F1-F5 编号标记', await evalJS(`!!document.querySelector('#vg_diagram [data-mark="F4"]') && !!document.querySelector('#vg_diagram [data-mark="F5"]') && !!document.querySelector('#vg_diagram [data-mark="F3"]')`), '');
  check('M4 尺寸卡片与标记存在', await evalJS(`!!document.querySelector('#vg_dimCards [data-mark="F4"]') && !!document.querySelector('#vg_dimCards [data-mark="F3"]')`), '');
  // Material default / touched state
  await setSelect('vg_mat', '球铁(QT)'); await waitFor(`document.getElementById('vg_sys').value === 'decompressed'`, 4000, 'ball default');
  check('M5 球铁默认 → 减压式 + F8/F1/F4-TOP 卡片', await evalJS(`document.getElementById('vg_sys').value === 'decompressed' && !!document.querySelector('#vg_dimCards [data-mark="F8"]') && !!document.querySelector('#vg_dimCards [data-mark="F1"]') && !!document.querySelector('#vg_dimCards [data-mark="F4-TOP"]')`), '');
  await setSelect('vg_mat', '灰铸铁'); await waitFor(`document.getElementById('vg_sys').value === 'pressurized'`, 4000, 'gray default');
  check('M6 未手动选系统时灰铁回加压', true, '');
  await setSelect('vg_sys', 'pressurized'); await setSelect('vg_mat', '铝合金'); await wait(350);
  check('M7 手动系统不被材质变化覆盖', await evalJS(`document.getElementById('vg_sys').value === 'pressurized'`), '');
  // Per-layer M via sPerLayer
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload');
  await evalJS(`document.querySelector('#vg_sPerWrap summary').click()`);
  await waitFor(`document.querySelectorAll('#vg_sPer [data-ps]').length === 3`, 4000, 'sPer');
  await evalJS(`(() => { const els = document.querySelectorAll('#vg_sPer [data-ps]'); [[0,'3'],[1,'5'],[2,'9']].forEach(([i,v]) => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(els[i],v); els[i].dispatchEvent(new Event('input',{bubbles:true})); }); })()`);
  await wait(450);
  const per = await text('vg_gates');
  check('M8 逐层 s → 逐层 M 0.25/0.38/0.52', per.includes('0.25') && per.includes('0.38') && per.includes('0.52'), '');
  // Speed grade visible
  await setInput('vg_mi', '0.5'); await wait(350);
  check('M9 速度分级可见（normal/acceptable/light 至少一种）', /正常|可接受|轻微超限/.test(await text('vg_gates')), '');
  // Auto optimization: auto s=12 (wall80), severe bottom H=500
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload2');
  await setInput('vg_wall', '80');
  await setLayerA(2, '500');
  await waitFor(`document.getElementById('vg_head').textContent.includes('自动优化')`, 8000, 'auto applied');
  const autoHead = await text('vg_head');
  check('M10 加压严重超速 → 只调整速度，不宣称整体成功', autoHead.includes('自动优化') && autoHead.includes('速度已调整（局部）') && autoHead.includes('F4/流道适用性尚未校核'), '');
  check('M11 自动优化不写入用户 s 输入', await evalJS(`document.getElementById('vg_s').value === ''`), '');
  await shot('auto_pressurized');
  // Manual M prevents auto
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload3');
  await setInput('vg_wall', '80'); await setLayerA(2, '500'); await setInput('vg_mi', '0.5'); await wait(500);
  const manualHead = await text('vg_head');
  check('M12 手动 M 时保留输入并提示不自动改 s', manualHead.includes('用户已手动指定 M'), '');
  // Manual s must not be overwritten
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload3b');
  await setInput('vg_wall', '80'); await setLayerA(2, '500'); await setInput('vg_s', '12'); await wait(600);
  const manualSHead = await text('vg_head');
  check('M12b 手动 s 严重超速只建议、不改输入', manualSHead.includes('用户手动厚度') && await evalJS(`document.getElementById('vg_s').value === '12'`), '');
  // Auto infeasible: aluminum p, H500, target .625 but min M .25 gives .783
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload3c');
  await setSelect('vg_sys', 'pressurized'); await setInput('vg_wall', '80'); await setLayerA(2, '500'); await setSelect('vg_mat', '铝合金'); await wait(700);
  const failHead = await text('vg_head');
  check('M12c 无法达到目标时明确失败，不改原始结果', failHead.includes('无法') || failHead.includes('无解'), '');
  // Decomp severe: safe degrade (no gate-area auto claim)
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload3d');
  await setInput('vg_wall', '80'); await setLayerA(2, '500'); await setSelect('vg_mat', '铝合金'); await wait(700);
  const decompHead = await text('vg_head');
  check('M13b 减压式严重超速只给安全降级提示', decompHead.includes('减压式需 F9') && decompHead.includes('未自动应用'), '');
  // Mixed severe: safe degrade
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload4');
  await setInput('vg_wall', '80'); await setLayerA(2, '500'); await setSelect('vg_sys', 'mixed'); await wait(600);
  const mixedHead = await text('vg_head');
  check('M13 混合式严重超速不冒充整体自动优化', mixedHead.includes('混合式') && mixedHead.includes('未自动应用'), '');
  // Per-layer n and F mapping
  await nav(); await waitFor(`document.getElementById('vg_head').textContent.includes('浇注时间')`, 8000, 'reload-n');
  const nInputs = await evalJS(`document.querySelectorAll('#vg_layers [data-ln]').length`);
  check('M15 每层 n 输入存在', nInputs === 3, `inputs=${nInputs}`);
  await evalJS(`(() => { const el = document.querySelectorAll('#vg_layers [data-ln]')[2]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,'3'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await waitFor(`document.getElementById('vg_summary').textContent.includes('14 件')`, 5000, 'n summary');
  check('M16 n=3 层 → 每型 14 件、F4 联动', (await text('vg_summary')).includes('层3=3') && (await text('vg_summary')).includes('14 件') && (await text('vg_dimCards')).includes('363'), '');
  await evalJS(`(() => { const el = document.querySelectorAll('#vg_layers [data-ln]')[2]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,'0'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await waitFor(`!document.getElementById('vg_formError').hidden`, 4000, 'n invalid');
  check('M22 每层 n 非法（0）阻断', (await text('vg_formError')).includes('每层每面件数'), '');
  await evalJS(`(() => { const el = document.querySelectorAll('#vg_layers [data-ln]')[2]; Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,'2'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await wait(350);
  await setSelect('vg_sys', 'decompressed'); await wait(500);
  check('M17 减压 F 编号：F1/F2/F3 + F4-TOP + F8 + F9', await evalJS(`['F1','F2','F3','F4-TOP','F8','F9'].every(id=>!!document.querySelector('#vg_dimCards [data-mark="'+id+'"]'))`), '');
  check('M23 F4 顶部/F5/F6/F7 明确未计算，不复制 F1-F3 数值', await evalJS(`(() => { const c=document.querySelector('#vg_dimCards [data-mark="F4-TOP"]')?.textContent||''; const f5=document.querySelector('#vg_dimCards [data-mark="F5"]')?.textContent||''; const f6=document.querySelector('#vg_dimCards [data-mark="F6"]')?.textContent||''; const f7=document.querySelector('#vg_dimCards [data-mark="F7"]')?.textContent||''; return c.includes('230.9') && c.includes('未计算') && f5.includes('未计算') && f6.includes('未计算') && f7.includes('未计算'); })()`), '');
  await setSelect('vg_sys', 'mixed'); await wait(500);
  check('M18 混合 F 编号：F11/F10/F9', await evalJS(`['F11','F10','F9'].every(id=>!!document.querySelector('#vg_dimCards [data-mark="'+id+'"]'))`), '');
  // English / dark theme
  await evalJS(`document.querySelector('.lang-btn[data-lang="en-US"]').click()`); await wait(600);
  check('M19 English summary/cards', (await text('vg_summary')).includes('Key parameter summary') && (await text('vg_dimCards')).includes('Top ingate') && (await text('vg_dimCards')).includes('Calculated'), '');
  check('M20 English section titles', (await evalJS(`[...document.querySelectorAll('.section-card-title')].map(x=>x.innerText).join('|')`)).includes('Input') && (await evalJS(`[...document.querySelectorAll('.section-card-title')].map(x=>x.innerText).join('|')`)).includes('Calc result'), '');
  await evalJS(`document.documentElement.setAttribute('data-theme','dark')`); await wait(250);
  check('M21 dark theme summary/diagram visible', await evalJS(`getComputedStyle(document.getElementById('vg_summary')).display !== 'none' && !!document.querySelector('#vg_diagram svg')`), '');
  await evalJS(`document.documentElement.setAttribute('data-theme','light')`);
  await evalJS(`document.querySelector('.lang-btn[data-lang="zh-CN"]').click()`); await wait(400);
  // Mobile content
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true }); await wait(400);
  check('M14 360px 垂直工具内容无横向溢出', !(await evalJS(`document.querySelector('.calc-single').scrollWidth > document.querySelector('.calc-single').clientWidth + 2`)), '');
  await evalJS(`window.scrollTo(0, document.querySelector('#vg_diagram').getBoundingClientRect().top + window.scrollY - 80)`);
  await shot('mobile_360_cards');
  console.log(`\n══ M/自动优化浏览器验收：${pass} 通过 / ${fail} 失败；JS异常 ${exceptions.length} ══`);
  if (exceptions.length) console.log(exceptions.slice(0, 5).join('\n'));
  process.exitCode = fail || exceptions.length ? 1 : 0;
} finally { ws.close(); edge.kill(); if (server) server.kill(); }
