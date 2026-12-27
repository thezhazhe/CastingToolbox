// ============================================================
// 310 · STEP/STP 无感导入浏览器验收
// 用法: node scripts/browser_step310_test.mjs
// 依赖本地产品 server（默认 8090）；找不到时自动启动。
// 样品在仓库外 StepToStl309/samples，避免把试验 STEP 塞进产品测试夹具。
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP = 9260;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(ROOT, '_edge_profile_p310');
const RESEARCH = 'D:/CDXProject/CastingResearch/StepToStl309/samples';
const STL = path.join(ROOT, 'tests/golden/cube50.stl');
const STEP = path.join(RESEARCH, 'ALR3050S.STEP');
const STP = path.join(RESEARCH, 'boss-plate-generated.stp');
const EMPTY = path.join(RESEARCH, 's1-c5-214.stp');
const ASM = path.join(RESEARCH, 'as1_pe_203.stp');
const CORRUPT = path.join(RESEARCH, 'corrupt.step');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

async function reachable(url) { try { const r = await fetch(url); return r.ok; } catch { return false; } }
async function getWs() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP}/json/list`);
      if (r.ok) { const list = await r.json(); const p = list.find(t => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; }
    } catch {}
    await wait(200);
  }
  throw new Error('CDP not reachable');
}
try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
let server = null;
if (!(await reachable(URL))) server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' });
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP}`, '--disable-gpu', '--no-first-run', '--disable-extensions', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });

let ws;
const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok: !!ok, extra: String(extra).slice(0, 500) }); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

try {
  for (let i = 0; i < 40 && !(await reachable(URL)); i++) await wait(250);
  ws = new WebSocket(await getWs());
  let id = 0; const pending = new Map(); const exceptions = []; const networkUrls = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id; pending.set(mid, { resolve, reject }); ws.send(JSON.stringify({ id: mid, method, params }));
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails.text || 'exception');
    if (msg.method === 'Network.requestWillBeSent') networkUrls.push(msg.params.request?.url || '');
  };
  await new Promise(r => (ws.onopen = r));
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('Network.enable');
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const poll = async (expr, timeoutMs = 30000, step = 300) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { const v = await evalJs(expr); if (v) return v; await wait(step); }
    return null;
  };
  const setFile = async (file) => {
    if (!existsSync(file)) throw new Error('missing sample: ' + file);
    const doc = await send('DOM.getDocument', { depth: 1 });
    const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#dc_file' });
    await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [file.replace(/\\/g, '/')] });
  };
  const chooseQuality = async (q) => {
    const ok = await poll(`(() => { const b = document.querySelector('.dc-step-quality [data-step-quality="${q}"]'); if (!b) return false; b.click(); return true; })()`, 15000);
    if (!ok) throw new Error('quality dialog/button not found: ' + q);
    return ok;
  };
  const projectState = () => evalJs(`(async () => {
    const p = await import('/js/model/CastingProject.js');
    const h = p.getV('hotspots.items') || [];
    return { status: p.getV('hotspots.status'), n: h.length, mc: p.getV('process.mcHotspot'), file: document.querySelector('#dc_fileName')?.textContent || '', meta: document.querySelector('#dc_metaChip')?.textContent || '', progress: document.querySelector('#dc_progressText')?.textContent || '' };
  })()`);
  const waitDone = async (label, suffix = '') => {
    const r = await poll(`(() => { const f = document.querySelector('#dc_fileName')?.textContent || ''; const ov = document.querySelector('#dc_overviewCard'); const pr = document.querySelector('#dc_progress'); return f.includes(${JSON.stringify(label)}) && f.includes(${JSON.stringify(suffix)}) && ov && !ov.hidden && pr && pr.hidden ? f : false; })()`, 60000);
    if (!r) throw new Error('analysis timeout for ' + label);
    return r;
  };

  await send('Page.navigate', { url: URL + '#/designCenter' }); await wait(1000);
  await evalJs(`(() => { localStorage.clear(); sessionStorage.clear(); return 1; })()`);
  await send('Page.reload', {}); await wait(1500);
  check('进入设计中心', (await evalJs(`document.querySelector('#view .page-title')?.textContent || ''`)).includes('铸造工艺设计中心'));

  const initialWasm = await evalJs(`performance.getEntriesByType('resource').filter(e => e.name.includes('/vendor/occt-wasm/occt-wasm.wasm')).length`);
  check('初始不加载 OCCT WASM', initialWasm === 0, `wasmEntries=${initialWasm}`);

  // 1. STL 回归：不弹精度框、不加载 WASM
  await setFile(STL);
  await waitDone('cube50.stl', '');
  check('STL 仍直接进入原流程', !(await evalJs(`!!document.querySelector('.dc-step-quality')`)), await projectState());
  check('STL 后仍不加载 WASM', (await evalJs(`performance.getEntriesByType('resource').filter(e => e.name.includes('/vendor/occt-wasm/occt-wasm.wasm')).length`)) === 0);

  // 2. STEP normal：精度框、Worker、5 个热节
  await setFile(STEP);
  check('STEP 弹出精度选择', !!(await poll(`!!document.querySelector('.dc-step-quality [data-step-quality="normal"]')`, 15000)));
  await chooseQuality('normal');
  await waitDone('ALR3050S.STEP', 'STEP 正常转换');
  const normal = await projectState();
  check('STEP normal 转换并完成分析', normal.status === 'ok' && normal.n === 5 && normal.mc > 0, JSON.stringify(normal));
  check('STEP normal 文件 chip 标明转换档', normal.file.includes('STEP 正常转换'), normal.file);
  // Worker 的 WASM 请求不出现在主文档 performance 中；STEP 成功本身即证明 Worker 引擎已加载。
  // WASM 初始零请求 + 309 独立 Worker 测试已覆盖实际加载；这里不再依赖主线程 resource entries。

  // 2b. 任务 360：首次 STEP 成功后的 OCCT 轻量提示（非弹窗、可点开关于页 OCCT 区），且仅首次
  const notice1 = await evalJs(`(() => { const el = document.getElementById('ctOcctNotice'); return el ? { text: el.textContent || '', hasLink: !!el.querySelector('[data-occt-open-about]'), role: el.getAttribute('role') } : null; })()`);
  check('首次 STEP 成功后出现 OCCT 轻量提示（非阻塞，可点开关于页）', !!(notice1 && notice1.role === 'status' && notice1.hasLink && /Open CASCADE Technology/.test(notice1.text) && /LGPL/.test(notice1.text)), notice1 && notice1.text);
  await evalJs(`document.querySelector('#ctOcctNotice [data-occt-open-about]')?.click()`); await wait(400);
  const aboutOcct = await evalJs(`(() => { const m = document.getElementById('aboutModal'); const d = document.getElementById('aboutOcct'); return { open: !!m && !m.hidden, details: !!d && d.open, text: d ? d.textContent || '' : '' }; })()`);
  check('提示入口打开关于页并展开 OCCT 许可与源码区', aboutOcct.open && aboutOcct.details && /Open CASCADE Technology/.test(aboutOcct.text) && /LGPL/.test(aboutOcct.text) && /a9620f61/.test(aboutOcct.text), JSON.stringify({ open: aboutOcct.open, details: aboutOcct.details }));
  await evalJs(`document.querySelector('#aboutModal [data-close-about]')?.click()`); await wait(200);

  // 3. STEP fine：重导入同文件，选择精细，结果仍为 5 个热节
  await setFile(STEP);
  await chooseQuality('fine');
  await waitDone('ALR3050S.STEP', 'STEP 精细转换');
  check('第二次 STEP 成功导入不重复提示 OCCT', await evalJs(`!document.getElementById('ctOcctNotice')`));
  const fine = await projectState();
  check('STEP fine 转换并完成分析', fine.status === 'ok' && fine.n === 5 && fine.mc > 0, JSON.stringify(fine));
  check('STEP fine 文件 chip 标明转换档', fine.file.includes('STEP 精细转换'), fine.file);
  check('fine 与 normal 的三角网格不同（精度实际生效）', fine.meta !== normal.meta && /10\.2k/.test(fine.meta) && /4270/.test(normal.meta), `normal=${normal.meta}; fine=${fine.meta}`);

  // 4. STP 后缀
  await setFile(STP);
  await chooseQuality('normal');
  await waitDone('boss-plate-generated.stp', 'STEP 正常转换');
  const stp = await projectState();
  check('STP 后缀可用', stp.status === 'ok' && stp.n === 1, JSON.stringify(stp));

  // 5. 空装配：明确失败，旧模型保持不变
  const beforeEmpty = await projectState();
  await setFile(EMPTY);
  await chooseQuality('normal');
  const emptyToast = await poll(`(() => { const t = document.querySelector('.toast')?.textContent || ''; return /STEP 转换失败|没有有效实体|无有效几何/.test(t) ? t : false; })()`, 15000);
  const afterEmpty = await projectState();
  check('空装配明确报错（不进入空 STL 分析）', /STEP 转换失败|没有有效实体|无有效几何/.test(emptyToast || ''), emptyToast);
  check('空装配失败后旧模型保持不变', afterEmpty.file === beforeEmpty.file && afterEmpty.n === beforeEmpty.n, `${beforeEmpty.file} -> ${afterEmpty.file}`);

  // 5b. 损坏 STEP：明确报错，旧模型保持不变
  const beforeCorrupt = await projectState();
  await setFile(CORRUPT);
  await chooseQuality('normal');
  const corruptToast = await poll(`(() => { const t = document.querySelector('.toast')?.textContent || ''; return /STEP 转换失败/.test(t) ? t : false; })()`, 15000);
  const afterCorrupt = await projectState();
  check('损坏 STEP 明确报错', !!corruptToast, corruptToast);
  check('损坏 STEP 失败后旧模型保持不变', afterCorrupt.file === beforeCorrupt.file && afterCorrupt.n === beforeCorrupt.n, `${beforeCorrupt.file} -> ${afterCorrupt.file}`);
  await wait(800);

  // 6. 取消：开始装配转换后立即取消，旧模型保持不变
  const beforeCancel = await projectState();
  await setFile(ASM);
  // 选择 fine 后立刻点取消；取消按钮在 beginStepProgress 就已存在
  await chooseQuality('fine');
  const cancelVisible = await poll(`!!document.querySelector('#dc_stepCancel')`, 10000);
  if (cancelVisible) await evalJs(`document.querySelector('#dc_stepCancel').click()`);
  const cancelToast = await poll(`(() => { const t = document.querySelector('.toast')?.textContent || ''; return /已取消 STEP 转换/.test(t) ? t : false; })()`, 10000);
  const afterCancel = await projectState();
  check('转换可取消', !!cancelVisible && /已取消 STEP 转换/.test(cancelToast), cancelToast);
  check('取消后旧模型保持不变', afterCancel.file === beforeCancel.file && afterCancel.n === beforeCancel.n, `${beforeCancel.file} -> ${afterCancel.file}`);

  // 7. Worker 取消后恢复：再次导入简单 STP，应重新成功
  await setFile(STP);
  await chooseQuality('normal');
  await waitDone('boss-plate-generated.stp', 'STEP 正常转换');
  const afterCancelReimport = await projectState();
  check('取消后 Worker 可重新转换', afterCancelReimport.status === 'ok' && afterCancelReimport.n === 1, JSON.stringify(afterCancelReimport));
  check('无未捕获异常', exceptions.length === 0, exceptions.join(';'));

  const result = { checks, normal, fine, stp, beforeEmpty, afterEmpty, beforeCancel, afterCancel, afterCancelReimport, emptyToast, corruptToast, cancelToast, exceptions, networkUrls: networkUrls.filter(u => u.includes('occt-wasm')) };
  // 任务359：干净克隆里 tests/experiments/out 是被 gitignore 的空目录，先创建再写（原先缺目录会让全部通过的脚本在最后一步抛 ENOENT）
  mkdirSync(path.join(ROOT, 'tests', 'experiments', 'out'), { recursive: true });
  writeFileSync(path.join(ROOT, 'tests', 'experiments', 'out', 'browser_step310.json'), JSON.stringify(result, null, 2));
  console.log(`\nSTEP 310 browser: ${checks.every(c => c.ok) ? 'PASS ✅' : 'FAIL ❌'}`);
  process.exitCode = checks.every(c => c.ok) ? 0 : 1;
} catch (e) {
  console.error('脚本异常:', e.message);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  edge.kill(); server?.kill();
}
