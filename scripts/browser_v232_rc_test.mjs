// ============================================================
// V2.3.0（332.txt）浏览器验收：设计中心 R阶段（冒口体积校核）+ C阶段（Campbell 模式）
//   R：Vc 输入可见/单位 mm³/默认空；η/ε 自动值及来源性质；非法拦截（负/极大）保存禁用；
//      合法保存重算 → 结果页通过块；不通过仅警告且不改 D/H/modOk；超过整件警告；
//      发热保温 67% 说明；换 STL 后 Vc 清零；移动端无溢出。
//   C：模式选择在「浇注系统设计」最上方；默认经典；切 Campbell 时经典字段隐藏、参数保留；
//      结果页「Campbell浇注系统设计」含 3 个专属输入（单件物理内浇口数在结果页而非前置参数页）；
//      模型数据复用 + Auto/来源标签；单件口数语义/非法行内拦截/自动重算；厚/横浇道高度与重置；
//      切回经典参数保留且结果恢复经典；英文界面；移动端无溢出；全程无异常/控制台 error。
//   334 同步更新：模式选择改为常驻展开式 radio（与过滤网同组件，字符串值）；
//      结果页主界面 = 核心 4 卡 + 输入条件 + 直/横/内三尺寸盒（gateCount 普通输入）；
//      详细信息默认折叠，收纳计算参数/几何明细/高级工程调整（厚度、横浇道高度 Auto/User）/过程/五项限制；
//      编辑高级参数触发 600ms 重算后 details 保持展开并恢复焦点；经典结果 details 行为不变；
//      中英文新增文案与 390×844 单选/结果页无溢出。
//   336 同步更新：Campbell 下隐藏 material.yieldSug / production.line（cavities/method 保留）；
//      结果页「关键输入条件及数据来源」移入详细信息改名「计算条件」（仅 5 项、无 volume）；
//      方法说明改文案并移至详细信息之后最底部小字；更新相应 UI 断言与 A/B 验收。
// 用法: node scripts/browser_v232_rc_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { rmSync, readFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9270;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(os.tmpdir(), 'ct_edge_profile_v232_rc');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('x'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); }
let serverReady = false;
for (let i = 0; i < 60; i++) { try { const r = await fetch(URL); if (r.ok) { serverReady = true; break; } } catch (e) {} await wait(250); }

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--disable-gpu', '--no-first-run',
  '--window-size=1440,900', `--user-data-dir=${PROFILE}`, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    if (r.ok) { const l = await r.json(); const p = l.find(t => t.type === 'page'); if (p) { wsUrl = p.webSocketDebuggerUrl; break; } }
  } catch (e) {}
  await wait(200);
}
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };
const ws = new WebSocket(wsUrl);
let id = 0; const pending = new Map(); const exceptions = []; const consoleErrors = [];
const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })); });
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
  }
};
await new Promise(r => (ws.onopen = r));
await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const poll = async (expr, timeout = 60000, step = 500) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const v = await evalJs(expr); if (v) return v; await wait(step); }
  return null;
};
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
const visibleField = (path) => `[...document.querySelectorAll('[data-pf="${path}"]')].some(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length))`;
const openParams = async (path) => {
  if (await evalJs(`document.querySelector('#dc_ws')?.dataset.wsview === 'results'`)) {
    await evalJs(`document.querySelector('#dc_again')?.click()`); await wait(550);
  }
  await evalJs(`document.querySelector('#dc_paramsBtn')?.click()`); await wait(430);
  if (!path) return;
  if (await evalJs(visibleField(path))) return;
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'param')?.click()`);
  await wait(380);
  if (await evalJs(visibleField(path))) return;
  for (const tab of ['riser', 'gating']) {
    await evalJs(`document.querySelector('[data-ptab="${tab}"]')?.click()`); await wait(300);
    if (await evalJs(visibleField(path))) return;
  }
};
const setField = async (path, val) => {
  const ok = await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="${path}"]')].find(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length)) || document.querySelector('[data-pf="${path}"]');
    if (!el) return false;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(val))});
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    return true; })()`);
  if (!ok) throw new Error('参数界面上找不到字段: ' + path);
  await wait(260);
};
const setRadio = async (path, value) => {
  const ok = await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="${path}"]')].find(e => e.value === ${JSON.stringify(String(value))});
    if (!el) return false;
    if (!el.checked) el.click();
    return el.checked; })()`);
  if (!ok) throw new Error('无法选择单选: ' + path + '=' + value);
  await wait(300);
};
const setById = async (id, val) => {
  const ok = await evalJs(`(() => {
    const el = document.getElementById(${JSON.stringify(id)});
    if (!el) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true; })()`);
  if (!ok) throw new Error('找不到结果页输入: #' + id);
  await wait(200);
};
const saveOnly = async (ms = 500) => { await evalJs(`document.querySelector('#dc_pfSave')?.click()`); await wait(ms); };
const runFlow = async (ms = 2200) => {
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'run')?.click()`);
  await wait(ms);
};
const saveAnalyze = async (ms = 2200) => { await saveOnly(); await runFlow(ms); };
const showGating = async () => {
  const has = await evalJs(`!!document.querySelector('#dc_resultNav [data-nav="gating"]')`);
  if (has) { await evalJs(`document.querySelector('#dc_resultNav [data-nav="gating"]')?.click()`); await wait(500); }
};
const showRiser = async () => {
  const has = await evalJs(`!!document.querySelector('#dc_resultNav [data-nav="riser"]')`);
  if (has) { await evalJs(`document.querySelector('#dc_resultNav [data-nav="riser"]')?.click()`); await wait(500); }
};
// 334：用真实 summary 点击展开 Campbell「详细信息 → 高级工程调整」（仅当前未展开时）
const openCgDetailsAdv = async () => {
  await evalJs(`(() => {
    const d = document.querySelector('#dc_results [data-cg-details]');
    if (d && !d.open) d.querySelector('summary')?.click();
  })()`);
  await wait(260);
  await evalJs(`(() => {
    const a = document.querySelector('#dc_results [data-cg-adv]');
    if (a && !a.open) a.querySelector('summary')?.click();
  })()`);
  await wait(260);
};
const resText = () => evalJs(`document.querySelector('#dc_results')?.textContent || ''`);
const resHtml = () => evalJs(`document.querySelector('#dc_results')?.innerHTML || ''`);

try {
  if (!serverReady) throw new Error('本地服务未启动');
  await send('Page.navigate', { url: URL });
  await wait(1400);
  await evalJs(`location.hash = '#/designCenter'`); await wait(900);
  await importStl('cube50.stl');
  await poll(`document.querySelector('#dc_hsBadge') && !document.querySelector('#dc_hsBadge').hidden ? 1 : 0`, 90000, 800);
  await wait(600);
  await openParams('material.family');
  await setField('material.family', '灰铁');
  await openParams('process.mcHotspot');
  await setField('process.mcHotspot', '15');
  await saveAnalyze(2200);
  const riser0 = await projEval(`const it = p.getV('risers.items')?.[0] || {}; return { D: it.D, H: it.H, modOk: it.modOk, Vr: it.Vr };`);
  check('前置：设计中心导入 cube50、材料灰铁、人工 Mc=15、已完成分析并产出冒口结果', riser0.D > 0 && riser0.H > 0 && riser0.modOk === true, JSON.stringify(riser0));

  /* ================= R 阶段 ================= */
  await openParams('process.riserVolumeMm3');
  const rUi = JSON.parse(await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="process.riserVolumeMm3"]')].find(e => !!(e.offsetWidth || e.offsetHeight));
    const fld = el?.closest('.dc-dlg-fld');
    const notes = [...(fld?.querySelectorAll('.dc-dlg-note') || [])].map(n => n.textContent);
    const proj = null;
    return JSON.stringify({
      visible: !!el && !!fld && !fld.hidden, value: el?.value, unit: fld?.querySelector('.f-unit')?.textContent || '',
      required: !!fld?.querySelector('.dc-req'), label: fld?.querySelector('label')?.textContent || '',
      notes, params: fld?.querySelector('[data-volume-params]')?.textContent || '',
    }); })()`));
  const rDef = await projEval(`return { vc: p.getV('process.riserVolumeMm3'), shape: p.getV('process.riserShape'), mode: p.getV('process.gatingMode'), gc: p.getV('process.campbellGateCount'), thk: p.getV('process.campbellGateThk'), rh: p.getV('process.campbellRunnerH') };`);
  check('R1 Vc 输入可见、单位 mm³、默认空/非必填、默认值 0（不启用）', rUi.visible && rUi.value === '' && rUi.unit === 'mm³' && rUi.required === false && rDef.vc === 0, JSON.stringify({ visible: rUi.visible, value: rUi.value, unit: rUi.unit, req: rUi.required, vc: rDef.vc }));
  check('R2 字段说明明确 Vc 口径（该冒口负责补缩的铸件区域体积、留空/0 不校核）', rUi.notes.some(t => t.includes('该冒口负责补缩的铸件区域体积') && t.includes('留空或 0 不校核')), (rUi.notes[0] || '').slice(0, 100));
  const mcvcHelp = JSON.parse(await evalJs(`(() => { const d = document.querySelector('[data-mc-vc-help]'); return JSON.stringify({ exists: !!d, open: !!d?.open, txt: d?.textContent || '' }); })()`));
  check('R2b MC/VC 说明完整（任务347）：MC 作用/VC 口径非局部热节/填写与留空区别/四种结果含义/多热节各自 VC；默认折叠',
    !!mcvcHelp.exists && mcvcHelp.open === false &&
    /MC 反映热节的凝固特征/.test(mcvcHelp.txt) && /MC 越大，通常凝固越慢，是冒口设计的重要依据/.test(mcvcHelp.txt) &&
    /VC 是该冒口负责补缩的铸件区域体积/.test(mcvcHelp.txt) && /不是检测到的局部热节体积/.test(mcvcHelp.txt) &&
    /填写 VC 后，软件增加一项冒口补缩体积校核/.test(mcvcHelp.txt) && /留空仍可进行基于 MC 的冒口设计，但不进行这项体积校核/.test(mcvcHelp.txt) &&
    /通过表示在当前 VC 下容量满足/.test(mcvcHelp.txt) && /不通过表示容量不足/.test(mcvcHelp.txt) && /未填写表示未校核，不视为通过/.test(mcvcHelp.txt) && /无法校核/.test(mcvcHelp.txt) &&
    /每个热节对应自己的 VC/.test(mcvcHelp.txt), JSON.stringify(mcvcHelp).slice(0, 180));
  check('R3 页面显示自动取值 η=15%（圆柱形，项目经验参数）与 ε=2%（灰铁，项目现有体积收缩率参数）及来源性质', /η = 15%（圆柱形，项目经验参数，非行业标准\/原著统一规定）/.test(rUi.params) && /ε = 2%（灰铁，项目现有体积收缩率参数/.test(rUi.params), rUi.params.slice(0, 120));
  check('R4 默认经典模式与 Campbell 参数默认值 4/0/0', rDef.mode === 'classic' && rDef.gc === 4 && rDef.thk === 0 && rDef.rh === 0, JSON.stringify(rDef));

  // 非法输入拦截
  await setField('process.riserVolumeMm3', '-100');
  const negUi = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-volume-warn]'); const el = document.querySelector('[data-pf="process.riserVolumeMm3"]'); return JSON.stringify({ hidden: w?.hidden, text: w?.textContent || '', saveDisabled: document.querySelector('#dc_pfSave')?.disabled, bad: el?.classList.contains('bad') }); })()`));
  const projNeg = await projEval(`return p.getV('process.riserVolumeMm3')`);
  check('R5 负数 Vc：行内提示 + 标红 + 保存禁用；项目仍是 0（不静默写入）', negUi.hidden === false && /必须为大于 0 的有限数字/.test(negUi.text) && negUi.saveDisabled === true && negUi.bad === true && projNeg === 0, JSON.stringify(negUi).slice(0, 130));
  await setField('process.riserVolumeMm3', '1e13');
  const hugeUi = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-volume-warn]'); return JSON.stringify({ hidden: w?.hidden, text: w?.textContent || '', saveDisabled: document.querySelector('#dc_pfSave')?.disabled }); })()`));
  check('R6 极大值 Vc=1e13（>上限）：行内提示 + 保存禁用', hugeUi.hidden === false && /超过上限/.test(hugeUi.text) && hugeUi.saveDisabled === true, hugeUi.text);
  await setField('process.riserVolumeMm3', '500000');
  const okUi = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-volume-warn]'); return JSON.stringify({ hidden: w?.hidden, saveDisabled: document.querySelector('#dc_pfSave')?.disabled }); })()`));
  check('R7 合法 Vc=500000：提示隐藏、保存可用', okUi.hidden === true && okUi.saveDisabled === false, JSON.stringify(okUi));
  await saveOnly(); const savedVc = await projEval(`return p.getV('process.riserVolumeMm3')`);
  check('R8 保存后项目写入 Vc=500000', savedVc === 500000, String(savedVc));
  await runFlow(2200); await showRiser();
  const rPassHtml = await resHtml(); const rPassText = await resText();
  const riserPass = await projEval(`const it = p.getV('risers.items')?.[0] || {}; return { D: it.D, H: it.H, modOk: it.modOk, vc: it.volumeCheck };`);
  check('R9 结果页显示独立体积校核块（通过）：仅容量校核、非致密/非凝固验证、不改尺寸/模数', rPassHtml.includes('data-riser-volume-check') && rPassHtml.includes('data-volume-status="pass"') && rPassText.includes('通过（仅容量校核）') && rPassText.includes('不代表铸件已致密、无缩松或已完成凝固验证') && rPassText.includes('不改变冒口尺寸/模数结论'),
    (rPassText.match(/冒口体积补缩校核[^\n]{0,60}/) || [''])[0]);
  check('R10 结果页显示 η/ε 自动值与项目经验参数性质、V_e=0、公式', rPassText.includes('η（自动 · 冒口类型 圆柱形）') && rPassText.includes('15%') && rPassText.includes('ε（自动 · 当前材料 灰铁）') && rPassText.includes('2%') && rPassText.includes('项目经验参数') && rPassText.includes('未计型壁移动/湿型胀大（V_e = 0）') && rPassText.includes('η·Vr ≥ ε·(Vc+Vr)'), '');
  check('R11 填写 Vc 不改变既有冒口尺寸/模数结果（D/H/modOk 与未填时一致）', riserPass.D === riser0.D && riserPass.H === riser0.H && riserPass.modOk === riser0.modOk && riserPass.vc && riserPass.vc.pass === true, JSON.stringify({ D0: riser0.D, D1: riserPass.D, pass: riserPass.vc?.pass }));
  check('R12 R 阶段渲染无 undefined/NaN', !/undefined|NaN/.test(rPassHtml), '');

  // 不通过 + 超过整件警告
  await openParams('process.riserVolumeMm3');
  await setField('process.riserVolumeMm3', '8000000');
  await saveAnalyze(2200); await showRiser();
  const rFailHtml = await resHtml(); const rFailText = await resText();
  const riserFail = await projEval(`const it = p.getV('risers.items')?.[0] || {}; return { D: it.D, H: it.H, modOk: it.modOk, vc: it.volumeCheck };`);
  check('R13 体积校核不通过：仅警告（不通过（仅提示）），不改变 D/H/modOk', rFailHtml.includes('data-volume-status="fail"') && rFailText.includes('不通过（仅提示）') && rFailText.includes('不通过仅作警告提示，不改变冒口直径、高度、推荐尺寸及模数法结论。') && riserFail.D === riser0.D && riserFail.H === riser0.H && riserFail.modOk === riser0.modOk && riserFail.vc?.pass === false,
    JSON.stringify({ pass: riserFail.vc?.pass, D: riserFail.D }));
  check('R14 Vc 超过整件毛坯体积参考：结果页显示超过警告', rFailHtml.includes('data-volume-warning="exceeds"') && rFailText.includes('超过整件铸件毛坯体积参考值'), '');
  check('R15 不通过渲染无 undefined/NaN', !/undefined|NaN/.test(rFailHtml), '');

  // 发热/保温冒口 67%
  await openParams('process.riserVolumeMm3');
  await setField('process.riserVolumeMm3', '500000');
  await openParams('process.riserShape');
  await setField('process.riserShape', 'insulated');
  await saveAnalyze(2200); await showRiser();
  const rInsHtml = await resHtml(); const rInsText = await resText();
  const riserIns = await projEval(`const it = p.getV('risers.items')?.[0] || {}; return { shape: p.getV('process.riserShape'), type: it.designType, vc: it.volumeCheck };`);
  check('R16 发热/保温冒口：体积校核用项目经验 η=67%，显示差异/不新增物理模型说明', riserIns.shape === 'insulated' && riserIns.type === 'insulated' && riserIns.vc?.etaPct === 67 && rInsHtml.includes('data-volume-insulated-note') && rInsText.includes('发热/保温冒口采用项目经验效率 η = 67%') && rInsText.includes('实际产品与工艺可能存在差异') && rInsText.includes('不新增物理模型') && rInsText.includes('67%'),
    JSON.stringify({ eta: riserIns.vc?.etaPct, pass: riserIns.vc?.pass }));
  check('R17 发热保温渲染无 undefined/NaN', !/undefined|NaN/.test(rInsHtml), '');

  // 移动端 R
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(600);
  const rMobile = JSON.parse(await evalJs(`(() => { const doc = document.documentElement; const el = document.querySelector('#dc_results [data-riser-volume-check]'); const b = el?.getBoundingClientRect(); return JSON.stringify({ docOver: Math.round(doc.scrollWidth - doc.clientWidth), blockVisible: !!b && b.width > 0 && b.height > 0 }); })()`));
  check('R18 移动端 390×844：结果页无横向溢出、体积校核块可见', rMobile.docOver <= 1 && rMobile.blockVisible === true, JSON.stringify(rMobile));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(600);

  // 换 STL：Vc 清零
  const beforeImport = await projEval(`return { vc: p.getV('process.riserVolumeMm3'), at: p.getV('meta.stlSession')?.importedAt || 0 };`);
  await importStl('cube50.stl');
  await poll(`(async () => { const p = await import('/js/model/CastingProject.js'); return (p.getV('meta.stlSession')?.importedAt || 0) > ${beforeImport.at} ? 1 : 0; })()`, 90000, 600);
  await wait(800);
  const afterImport = await projEval(`return { vc: p.getV('process.riserVolumeMm3'), shape: p.getV('process.riserShape'), gmode: p.getV('process.gatingMode') };`);
  check('R19 更换 STL 后 Vc 自动清零（不把旧模型体积套到新模型）', beforeImport.vc === 500000 && afterImport.vc === 0, JSON.stringify(afterImport));

  /* ================= C 阶段（任务344 新算法/方式A/B/局部壁厚/长条形厚度界面验收） ================= */
  const setResultInput = async (id, value) => {
    const ok = await evalJs(`(() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el) return false;
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`);
    if (!ok) throw new Error('找不到结果页输入: #' + id);
    await wait(1050);
  };
  const clickResult = async (id, ms = 1050) => { await evalJs(`document.getElementById(${JSON.stringify(id)})?.click()`); await wait(ms); };
  const clickSel = async (sel, ms = 1500) => { await evalJs(`document.querySelector(${JSON.stringify(sel)})?.click()`); await wait(ms); };
  const switchWeightMode = async (mode, ms = 1900) => {
    const ok = await evalJs(`(() => { const el = document.querySelector('input[name="dc_cgWeightMode"][value="${mode}"]'); if (!el) return false; if (!el.checked) el.click(); return true; })()`);
    if (!ok) throw new Error('找不到总重方式单选: ' + mode);
    await wait(ms);
  };

  await openParams('process.gatingMode');
  const cUi = JSON.parse(await evalJs(`(() => {
    const radios = [...document.querySelectorAll('[data-pf="process.gatingMode"]')];
    const fld = radios[0]?.closest('.dc-dlg-fld');
    const group = fld?.querySelector('.dc-radio-group');
    const prod = document.querySelector('#dc_sec_gating [data-group="prod"]');
    const vis = (e) => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length));
    return JSON.stringify({
      count: radios.length, values: radios.map(r => r.value), labels: radios.map(r => (r.closest('label')?.textContent || '').trim()),
      checked: radios.filter(r => r.checked).map(r => r.value),
      groupVisible: !!group && vis(group) && radios.every(r => vis(r)), inDetails: radios.some(r => !!r.closest('details')),
      visible: vis(radios[0]) && !!fld && !fld.hidden, hint: fld?.querySelector('.dc-dlg-note')?.textContent || '',
      foldOpen: !!fld?.querySelector('[data-help-fold="process.gatingMode"]')?.open,
      foldTxt: fld?.querySelector('[data-help-fold="process.gatingMode"]')?.textContent || '',
      top: Math.round(group?.getBoundingClientRect().top || 0), prodTop: Math.round(prod?.getBoundingClientRect().top || 0),
      classicVisible: vis(document.querySelector('[data-pf="process.pourPos"]')),
      selectExists: !!document.querySelector('#dc_sec_gating select[data-pf="process.gatingMode"]')
    });
  })()`));
  check('C1 计算模式为常驻展开式单选（非下拉/非折叠），位于「浇注系统设计」最上方（生产条件之前），默认经典，两选项常显',
    cUi.count === 2 && cUi.values.join('|') === 'classic|campbell' && cUi.labels.join('|') === '经典浇注系统（默认）|Campbell新型浇注系统' && cUi.checked.join('|') === 'classic' &&
    cUi.groupVisible && !cUi.inDetails && !cUi.selectExists && cUi.visible && cUi.top > 0 && cUi.prodTop > 0 && cUi.top < cUi.prodTop && cUi.classicVisible);
  const classicProdUi = JSON.parse(await evalJs(`(() => {
    const vis = (p) => { const el = document.querySelector('#dc_taskPanel [data-pf="' + p + '"]'); const fld = el?.closest('.dc-dlg-fld'); return !!(el && fld && !fld.hidden && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); };
    return JSON.stringify({ yieldSug: vis('material.yieldSug'), line: vis('production.line'), cavities: vis('production.cavities'), method: vis('production.method'), rh: vis('process.riserHeight') });
  })()`));
  check('C1b 经典默认模式：预估出品率/造型线/型腔数/铸造方法/RH 全部正常可见', classicProdUi.yieldSug && classicProdUi.line && classicProdUi.cavities && classicProdUi.method && classicProdUi.rh);
  check('C2 模式说明（任务347）：主提示一句话；折叠只保留两种方法各自特点/适用（两句），不再罗列内部参数位置',
    /经典模式沿用现有奥赞公式与企业规则/.test(cUi.hint) && /简化速算/.test(cUi.hint) && /不可混拼/.test(cUi.hint) && cUi.hint.length < 110 &&
    cUi.foldOpen === false && /经典浇注系统：沿用现有奥赞公式与企业浇注规则/.test(cUi.foldTxt) && /Campbell 新型浇注系统：基于 Campbell 思想的简化速算（非原著完整方法）/.test(cUi.foldTxt) &&
    /适合前期快速估算/.test(cUi.foldTxt) && !/Campbell 专属参数/.test(cUi.foldTxt) && !/产品重量占比方式/.test(cUi.foldTxt), cUi.hint.slice(0, 110));
  // 经典模式下局部壁厚字段（Campbell-only）隐藏
  await evalJs(`[...document.querySelectorAll('#dc_flowbar [data-flow-step]')].find(b => b.dataset.flowStep === 'param')?.click()`); await wait(350);
  const lwHiddenClassic = await evalJs(`(() => { const el = document.querySelector('[data-pf="process.campbellLocalWall"]'); if (!el) return false; const fld = el.closest('.dc-dlg-fld'); return !fld || fld.hidden || !(el.offsetWidth || el.offsetHeight || el.getClientRects().length); })()`);
  check('C2b 经典模式隐藏 Campbell 专属局部壁厚字段（值保留）', lwHiddenClassic === true);

  await openParams('process.gatingMode');
  await setField('process.pourPos', '底注');
  await setField('production.cavities', '2');
  await setField('material.yieldSug', '66');
  await setField('production.line', '水平线');
  await setRadio('process.filterUsed', 'true');
  await saveOnly();
  const classicSaved = await projEval(`return { pos: p.getV('process.pourPos'), cav: p.getV('production.cavities'), ys: p.getV('material.yieldSug'), line: p.getV('production.line'), method: p.getV('production.method'), filter: p.getV('process.filterUsed'), mode: p.getV('process.gatingMode') };`);
  check('C3 前置：经典参数已保存（底注/型腔2/出品率66/造型线水平线/过滤网使用/模式 classic）', classicSaved.pos === '底注' && classicSaved.cav === 2 && classicSaved.ys === 66 && classicSaved.line === '水平线' && classicSaved.filter === true && classicSaved.mode === 'classic');

  await openParams('process.gatingMode');
  await setRadio('process.gatingMode', 'campbell');
  const draftMode = JSON.parse(await evalJs(`(() => {
    const vis = (p) => { const el = document.querySelector('#dc_taskPanel [data-pf="' + p + '"]'); const fld = el?.closest('.dc-dlg-fld'); return !!(el && fld && !fld.hidden && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); };
    const fldHidden = (p) => { const fld = document.querySelector('#dc_taskPanel [data-pf="' + p + '"]')?.closest('.dc-dlg-fld'); return !!fld?.hidden; };
    const radios = [...document.querySelectorAll('[data-pf="process.gatingMode"]')];
    const gfold = document.querySelector('[data-help-fold="process.gatingMode"]');
    return JSON.stringify({ pourVisible: vis('process.pourPos'), noteVisible: !!gfold && gfold.open === false && /Campbell 新型浇注系统/.test(gfold.textContent || ''), checked: radios.filter(r => r.checked).map(r => r.value).join(','),
      yieldSugHidden: fldHidden('material.yieldSug') && !vis('material.yieldSug'), lineHidden: fldHidden('production.line') && !vis('production.line'), rhHidden: fldHidden('process.riserHeight') && !vis('process.riserHeight'),
      cavVisible: vis('production.cavities'), methodVisible: vis('production.method'), localWallVisible: vis('process.campbellLocalWall') });
  })()`));
  const draftProj = await projEval(`return { mode: p.getV('process.gatingMode'), ys: p.getV('material.yieldSug'), line: p.getV('production.line') };`);
  check('C4 选 Campbell 草稿态：单选切 campbell、经典专属字段隐藏、提示出现；型腔数/铸造方法可见；局部壁厚字段（底部）显示；项目仍未保存',
    draftMode.pourVisible === false && draftMode.noteVisible === true && draftMode.checked === 'campbell' && draftMode.yieldSugHidden && draftMode.lineHidden && draftMode.rhHidden && draftMode.cavVisible && draftMode.methodVisible && draftMode.localWallVisible &&
    draftProj.mode === 'classic' && draftProj.ys === 66 && draftProj.line === '水平线');

  // C5：默认方式A，但当前模型无热节/无冒口结果（重导后人工Mc被清）→ 必须阻断并提示，不输出数值/不静默用0
  await saveAnalyze(2800); await showGating();
  const blockedProj = await projEval(`return { mode: p.getV('process.gatingMode'), weightMode: p.getV('process.campbellWeightMode'), gc: p.getV('process.campbellGateCount'), thk: p.getV('process.campbellGateThk'), ratio: p.getV('process.campbellProductRatio'), sp: p.getV('process.campbellSprueShape'), rs: p.getV('process.campbellRunnerShape'), lw: p.getV('process.campbellLocalWall'), sth: p.getV('process.campbellSprueThk'), runnerResult: p.getV('runner.result') };`);
  const blockedHtml = await resHtml(); const blockedText = await resText();
  check('C5 默认方式A缺有效冒口：明确阻断提示（完成冒口设计或切换方式B），不输出错误数值、不静默回退B',
    blockedProj.mode === 'campbell' && blockedProj.weightMode === 'actual' && blockedHtml.includes('data-cg-blocked="1"') && blockedHtml.includes('data-cg-blocked-reason="riser_weight_unavailable"') &&
    blockedHtml.includes('id="dc_cgSwitchRatio"') && /方式A.*当前被阻断/.test(blockedText) && blockedText.includes('完成冒口设计') && blockedText.includes('方式B') && blockedText.includes('按产品重量占比估算') &&
    !blockedHtml.includes('data-cg-core') && !/undefined|NaN/.test(blockedHtml), blockedText.slice(0, 120));
  check('C6 阻断时保留经典/Campbell 参数、不写经典 runner.result', blockedProj.gc === 4 && blockedProj.thk === 0 && blockedProj.ratio === 0 && blockedProj.sp === 'slot' && blockedProj.rs === '' && blockedProj.lw === 0 && blockedProj.sth === 0 && blockedProj.runnerResult === null, JSON.stringify(blockedProj));

  // 阻断页切换方式B：应重新计算并正常显示方式B结果（不静默，用户显式切换）
  await clickSel('#dc_cgSwitchRatio', 2000); await showGating();
  const ratioAfterSwitch = await projEval(`return { mode: p.getV('process.campbellWeightMode'), ratio: p.getV('process.campbellProductRatio') };`);
  const ratioHtml1 = await resHtml(); const ratioText1 = await resText();
  check('C7 阻断页点击「切换到方式B」→ 写入 ratio 并重算，显示方式B产品重量占比结果',
    ratioAfterSwitch.mode === 'ratio' && ratioAfterSwitch.ratio === 0 && ratioHtml1.includes('data-cg-weight-mode="ratio"') && ratioHtml1.includes('id="dc_cgProductRatio"') &&
    !ratioHtml1.includes('data-cg-blocked="1"') && /材料默认 80%/.test(ratioText1) && !/undefined|NaN/.test(ratioHtml1), JSON.stringify(ratioAfterSwitch));

  // 设置冒口形状 cyl + 人工 Mc=15，重新分析 → 冒口完成，方式B下结果更新
  await openParams('process.mcHotspot');
  await setField('process.mcHotspot', '15');
  await openParams('process.riserShape');
  await setField('process.riserShape', 'cyl');
  await saveAnalyze(2800); await showGating();
  const riserReady = await projEval(`const items = p.getV('risers.items') || []; return { n: items.length, D: items[0]?.D, H: items[0]?.H, Vr: items[0]?.Vr, rho: items[0]?.rhoUsed, mc: p.getV('process.mcHotspot') };`);
  check('C8 人工Mc=15+圆柱形冒口分析完成：本次冒口结果可读（D/H/Vr/rho）', riserReady.n === 1 && riserReady.D > 0 && riserReady.H > 0 && riserReady.Vr > 0 && riserReady.rho > 0 && riserReady.mc === 15, JSON.stringify(riserReady));

  // 切换方式A（实际冒口重量）→ 应正常计算
  await switchWeightMode('actual', 2200); await showGating();
  const actualProj = await projEval(`return { mode: p.getV('process.campbellWeightMode'), ratio: p.getV('process.campbellProductRatio'), gc: p.getV('process.campbellGateCount'), thk: p.getV('process.campbellGateThk'), sp: p.getV('process.campbellSprueShape'), rs: p.getV('process.campbellRunnerShape'), lw: p.getV('process.campbellLocalWall'), sth: p.getV('process.campbellSprueThk'), aspect: p.getV('process.campbellSprueAspect'), runnerResult: p.getV('runner.result') };`);
  const cHtml = await resHtml(); const cText = await resText();
  check('C9 切到默认方式A：有本次冒口结果 → 正常显示实际冒口重量（不再阻断）',
    actualProj.mode === 'actual' && cHtml.includes('data-campbell-section') && cHtml.includes('data-cg-weight-mode="actual"') && !cHtml.includes('data-cg-blocked="1"') &&
    cHtml.includes('data-cg-riser-per-set') && cHtml.includes('data-cg-riser-mold') && /冒口实际重量（单套，合计）/.test(cText) && cText.includes('kg') && !/undefined|NaN/.test(cHtml),
    `riser items count ready; weightMode=${actualProj.mode}`);
  check('C10 方式A界面：产品重量占比输入不存在；局部壁厚无第二入口；无宽厚比输入；旧横浇道高度/过滤网/1.95/速度校验移除',
    !cHtml.includes('id="dc_cgProductRatio"') && !cHtml.includes('id="dc_cgLocalWall"') && !cHtml.includes('id="dc_cgSprueAspect"') && !cHtml.includes('dc_cgRunnerH') &&
    !/1\.95|设计速度|速度校验|过滤网/.test(cText) && cText.includes('方式A') && cText.includes('长条形') && !cText.includes('槽形'));
  const c7 = JSON.parse(await evalJs(`(() => {
    const sec = document.querySelector('#dc_results [data-campbell-section]');
    const ids = [...sec.querySelectorAll('input,select')].map(i => i.id).filter(Boolean);
    const labels = [...sec.querySelectorAll('[data-cg-core] .dc-core-label')].map(x => x.textContent.trim());
    const d = sec.querySelector('[data-cg-details]'); const a = sec.querySelector('[data-cg-adv]');
    const cond = sec.querySelector('[data-cg-input-reuse]'); const tblRows = cond ? [...cond.querySelectorAll('tr[data-cg-input]')].map(r => r.dataset.cgInput) : [];
    return JSON.stringify({ ids, labels, hasRatio: !!sec.querySelector('#dc_cgProductRatio'), hasSprueShape: !!sec.querySelector('#dc_cgSprueShape'), hasRunnerShape: !!sec.querySelector('#dc_cgRunnerShape'),
      hasSprueThk: !!sec.querySelector('#dc_cgSprueThk'), hasLocalWall: !!sec.querySelector('#dc_cgLocalWall'), hasLocalReadonly: !!sec.querySelector('[data-cg-localwall-used]'), hasGateCount: !!sec.querySelector('#dc_cgGateCount'), hasGateThk: !!sec.querySelector('#dc_cgGateThk'), hasAspect: !!sec.querySelector('#dc_cgSprueAspect'), hasOldRunnerH: !!sec.querySelector('#dc_cgRunnerH'),
      detailsOpen: !!d?.open, advOpen: !!a?.open, advInDetails: !!(a && d && d.contains(a)), condRows: tblRows, condInDetails: !!(cond && d && d.contains(cond)),
      totalText: sec.textContent || '', hasOld: /1\\.95|设计速度|速度校验|横浇道高度|过滤网|槽形/.test(sec.textContent || '') });
  })()`));
  check('C11 结果页输入齐全（方式A）：长条形厚度/口数/形状/运行方式；口数/厚度/形状/长条形厚度/薄壁来源；无占比输入/无局部壁厚输入/无宽厚比',
    c7.hasSprueShape && c7.hasRunnerShape && c7.hasGateCount && c7.hasGateThk && c7.hasSprueThk && c7.hasLocalReadonly && !c7.hasRatio && !c7.hasLocalWall && !c7.hasAspect && !c7.hasOldRunnerH && !c7.hasOld,
    JSON.stringify({ ids: c7.ids, old: c7.hasOld }));
  check('C12 核心 4 卡 = t / G / 单口目标 / 最终速度；详细信息默认折叠，高级参数/计算条件在其中；计算条件 5 项',
    c7.labels.join('|') === '浇注时间 t|总内浇口目标面积 G|单口目标面积|最终速度 v' && c7.detailsOpen === false && c7.advOpen === false && c7.advInDetails && c7.condInDetails && c7.condRows.join(',') === 'family,weight,wall,cavities,liquidDensity', JSON.stringify({ labels: c7.labels, rows: c7.condRows }));
  check('C13 指定文案（方式A/局部壁厚/顶部规则/目标比例/速度）',
    c7.totalText.includes('按已设计冒口重量计算：W_total = W_product + W_riser实际') && c7.totalText.includes('用于确定内浇口厚度及相关尺寸。建议填写内浇口连接位置的实际铸件壁厚；留空时自动采用模型识别的主体壁厚。') &&
    c7.totalText.includes('目标比例 1 : 1 : 4') && c7.totalText.includes('速度仅按最终实际内浇口面积显示') && c7.totalText.includes('顶部面积 = 底部实际面积 × 1.20（项目规则）') &&
    c7.totalText.includes('长条形') && !c7.totalText.includes('槽形'));

  // C13a 任务347：Campbell 结果方法选择排版与卡片结构
  const cgLayout = JSON.parse(await evalJs(`(() => {
    const sec = document.querySelector('#dc_results [data-campbell-section]');
    const pick = sec?.querySelector('[data-cg-method-pick]');
    const labels = pick ? [...pick.querySelectorAll('.radio-label')] : [];
    const rects = labels.map(l => l.getBoundingClientRect());
    const cur = pick?.querySelector('[data-cg-method-current]');
    const weight = sec?.querySelector('.dc-cg-weight-card');
    const areas = sec?.querySelector('.dc-gating-areas');
    const areaKids = areas ? [...areas.children].map(x => x.dataset.cgSprueBox !== undefined ? 'sprue' : x.dataset.cgRunnerBox !== undefined ? 'runner' : x.dataset.cgIngateBox !== undefined ? 'ingate' : 'other') : [];
    const folds = ['data-cg-weight-help','data-cg-sprue-help','data-cg-runner-help','data-cg-ingate-help'].map(a => sec?.querySelector('[' + a + ']'));
    const labelsCore = [...(sec?.querySelectorAll('[data-cg-core] .dc-core-label') || [])].map(x => x.textContent.trim());
    return JSON.stringify({ pickTitle: pick?.querySelector('.dc-cg-method-title')?.textContent || '', labelCount: labels.length, stacked: rects.length === 2 && rects[1].top >= rects[0].bottom - 1, current: cur?.textContent || '', curVisible: !!cur && cur.getBoundingClientRect().height > 0, weightOutside: !!weight && !areas?.contains(weight), areaKids, foldsClosed: folds.every(f => !!f && f.open === false), disclosureBottom: !!sec?.querySelector('[data-cg-disclosure]'), labelsCore });
  })()`));
  check('C13a 任务347 Campbell 结果：总重方式标题/选项/当前采用分行；产品重量占比/总重卡独立于浇道三卡；长说明折叠；核心 4 卡不变',
    cgLayout.pickTitle === '选择总重计算方式' && cgLayout.labelCount === 2 && cgLayout.stacked && /当前采用：方式A/.test(cgLayout.current) && cgLayout.curVisible &&
    cgLayout.weightOutside && cgLayout.areaKids.join(',') === 'sprue,runner,ingate' && cgLayout.foldsClosed && cgLayout.disclosureBottom &&
    cgLayout.labelsCore.join('|') === '浇注时间 t|总内浇口目标面积 G|单口目标面积|最终速度 v', JSON.stringify(cgLayout));

  // C13b 冒口参数变化 → Campbell 方式A结果立即标记过期；重新分析后读取最新冒口结果并清除过期
  await openParams('process.hdRatio');
  await setField('process.hdRatio', '1.2');
  await saveOnly(); await wait(500);
  const staleAfterRiserChange = JSON.parse(await evalJs(`(() => { const bar = document.querySelector('#dc_staleBar'); return JSON.stringify({ barShown: !!bar && !bar.hidden }); })()`));
  check('C13b 修改冒口参数(HD)保存 → Campbell 方式A结果标记过期（不保留旧重量显示有效）', staleAfterRiserChange.barShown === true, JSON.stringify(staleAfterRiserChange));
  await runFlow(2800); await showGating();
  const staleCleared = JSON.parse(await evalJs(`(() => { const bar = document.querySelector('#dc_staleBar'); const sec = document.querySelector('#dc_results [data-campbell-section]'); return JSON.stringify({ barHidden: !bar || bar.hidden, actual: sec?.dataset.cgWeightMode === 'actual', blocked: sec?.dataset.cgBlocked === '1' }); })()`));
  check('C13c 重新分析：读取最新冒口结果，Campbell 过期清除且仍为方式A实际重量', staleCleared.barHidden && staleCleared.actual && staleCleared.blocked === false, JSON.stringify(staleCleared));

  // C14 方式切换保留用户占比：B 改 75% → A → B 仍 75%；非法/恢复默认行为
  await switchWeightMode('ratio', 2200); await showGating();
  const ratioHtml2 = await resHtml(); const ratioText2 = await resText();
  check('C14 切到方式B：显示产品重量占比输入及新说明（不丢失当前占比）',
    ratioHtml2.includes('data-cg-weight-mode="ratio"') && ratioHtml2.includes('id="dc_cgProductRatio"') && ratioText2.includes('产品重量占产品与冒口总重量的比例，不包含浇道系统。尚未确定冒口重量时，可使用该比例估算浇注总重量。') && /材料默认 80%/.test(ratioText2));
  await setResultInput('dc_cgProductRatio', '75');
  const r75 = await projEval(`return { ratio: p.getV('process.campbellProductRatio'), mode: p.getV('process.campbellWeightMode') }`);
  const c75 = await resHtml();
  check('C15 方式B改产品重量占比 75% → 写入项目并重算（用户设置状态）', r75.ratio === 75 && r75.mode === 'ratio' && /data-cg-ratio-state="user"/.test(c75) && c75.includes('75%'), JSON.stringify(r75));
  await setResultInput('dc_cgProductRatio', '0');
  check('C15b 产品重量占比 0 → 行内错误，不写非法值', /产品重量占比必须为大于 0 且不超过 100/.test(await evalJs(`document.querySelector('[data-cg-warn="productRatio"]')?.textContent || ''`)) && (await projEval(`return p.getV('process.campbellProductRatio')`)) === 75);
  await setResultInput('dc_cgProductRatio', '75');
  await switchWeightMode('actual', 2200); await showGating();
  const afterA = await projEval(`return { mode: p.getV('process.campbellWeightMode'), ratio: p.getV('process.campbellProductRatio') }`);
  const aHtmlNoRatio = await resHtml();
  check('C15c 切到方式A：保留占比75、不提供占比输入、用实际冒口重量计算', afterA.mode === 'actual' && afterA.ratio === 75 && !aHtmlNoRatio.includes('id="dc_cgProductRatio"') && aHtmlNoRatio.includes('data-cg-riser-per-set'));
  await switchWeightMode('ratio', 2200); await showGating();
  const bBack = await projEval(`return { mode: p.getV('process.campbellWeightMode'), ratio: p.getV('process.campbellProductRatio') }`);
  const bVal = await evalJs(`document.getElementById('dc_cgProductRatio')?.value ?? null`);
  check('C15d 切回方式B：恢复用户占比75%（切换不丢）', bBack.mode === 'ratio' && bBack.ratio === 75 && String(bVal) === '75' && /data-cg-ratio-state="user"/.test(await resHtml()));
  await clickResult('dc_cgProductRatioReset');
  const rAuto = await projEval(`return { ratio: p.getV('process.campbellProductRatio'), src: p.get('process.campbellProductRatio').src }`);
  check('C15e 恢复材料默认 → 项目值 0/Auto，灰铁默认 80%', rAuto.ratio === 0 && rAuto.src === 'DEFAULT' && (await resText()).includes('80%'));

  // C16 局部壁厚：参数面板唯一编辑入口 / 空=Auto / 非法拦截 / 来源显示 / 结果页只读
  const lwReadOnly0 = JSON.parse(await evalJs(`(() => { const sec = document.querySelector('#dc_results [data-campbell-section]'); const el = sec?.querySelector('[data-cg-localwall-used]'); return JSON.stringify({ noInput: !document.querySelector('#dc_cgLocalWall'), used: el?.textContent || '', autoChip: !!sec?.querySelector('[data-cg-localwall-auto]'), editBtn: !!sec?.querySelector('[data-edit-param="process.campbellLocalWall"]') }); })()`));
  check('C16 结果页局部壁厚只读显示采用值/来源，无输入框，编辑指向参数面板', lwReadOnly0.noInput && lwReadOnly0.used.includes('50') && lwReadOnly0.autoChip && lwReadOnly0.editBtn, JSON.stringify(lwReadOnly0));
  await openParams('process.campbellLocalWall');
  const lwUi = JSON.parse(await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-pf="process.campbellLocalWall"]')].find(e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length));
    const fld = el?.closest('.dc-dlg-fld');
    return JSON.stringify({ visible: !!el && !!fld && !fld.hidden, value: el?.value, placeholder: el?.placeholder || '', label: fld?.querySelector('label')?.textContent || '', current: fld?.querySelector('[data-cg-localwall-current]')?.textContent || '', note: fld?.querySelector('.dc-dlg-note')?.textContent || '', foldTxt: fld?.querySelector('[data-help-fold="process.campbellLocalWall"] .dc-dlg-help-body')?.textContent || '', foldOpen: !!fld?.querySelector('[data-help-fold="process.campbellLocalWall"]')?.open });
  })()`));
  check('C16b 参数面板局部壁厚字段可见：短输入提示 + 默认折叠详细说明；留空Auto占位/当前采用值来源',
    lwUi.visible && lwUi.value === '' && lwUi.label.includes('内浇口连接处局部壁厚（mm）') && lwUi.placeholder.includes('留空') && lwUi.placeholder.includes('50') && lwUi.current.includes('50') && lwUi.current.includes('模型自动识别') &&
    lwUi.note.includes('填写内浇口连接处的实际铸件壁厚；留空时自动采用主体壁厚。') && lwUi.foldOpen === false &&
    lwUi.foldTxt.includes('用于确定内浇口厚度及相关尺寸。建议填写内浇口连接位置的实际铸件壁厚；留空时自动采用模型识别的主体壁厚。') && lwUi.foldTxt.includes('自动厚度 = max(3 mm, 局部壁厚 ÷ 2)'), JSON.stringify(lwUi).slice(0, 260));
  await setField('process.campbellLocalWall', '3');
  await saveAnalyze(2600); await showGating();
  const lw3 = await projEval(`return { lw: p.getV('process.campbellLocalWall'), src: p.get('process.campbellLocalWall').src, thk: p.getV('process.campbellGateThk') };`);
  const lw3Text = await resText(); const lw3Html = await resHtml();
  check('C17 参数面板改局部壁厚 3mm 保存分析 → 项目写入、结果只读显示用户来源3mm；精简警告（局部壁厚较薄/已大于半壁厚/等于局部壁厚）',
    lw3.lw === 3 && lw3.src === 'USER_INPUT' && lw3.thk === 0 && lw3Html.includes('data-cg-localwall-user') && lw3Html.includes('data-cg-localwall-source="user"') && lw3Text.includes('3 mm') &&
    lw3Text.includes('局部壁厚 3 mm 较薄') && lw3Text.includes('已大于半壁厚') && /等于局部壁厚/.test(lw3Text) &&
    !lw3Text.includes('受3mm最小尺寸限制，未满足通常小于半壁厚的条件') && !lw3Text.includes('局部壁厚 ≤4mm：'), JSON.stringify(lw3));
  await openParams('process.campbellLocalWall');
  await setField('process.campbellLocalWall', '0');
  const lwBad = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-localwall-warn]'); const el = document.querySelector('[data-pf="process.campbellLocalWall"]'); const cur = document.querySelector('[data-cg-localwall-current]'); return JSON.stringify({ hidden: w?.hidden, text: w?.textContent || '', saveDisabled: document.querySelector('#dc_pfSave')?.disabled, bad: el?.classList.contains('bad'), current: cur?.textContent || '' }); })()`));
  const lwProjBad = await projEval(`return p.getV('process.campbellLocalWall')`);
  check('C17b 局部壁厚显式 0 → 行内错误+标红+保存禁用，不写入项目（不静默Auto/0）', lwBad.hidden === false && /局部壁厚必须为大于 0/.test(lwBad.text) && lwBad.saveDisabled === true && lwBad.bad === true && lwProjBad === 3 && /留空/.test(lwBad.current), JSON.stringify(lwBad).slice(0, 180));
  await setField('process.campbellLocalWall', '');
  const lwBlank = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-localwall-warn]'); return JSON.stringify({ hidden: w?.hidden, saveDisabled: document.querySelector('#dc_pfSave')?.disabled, placeholder: document.querySelector('[data-pf="process.campbellLocalWall"]')?.placeholder || '' }); })()`));
  check('C17c 局部壁厚清空 → 有效 Auto（不当作0），提示采用主体壁厚，保存可用', lwBlank.hidden === true && lwBlank.saveDisabled === false && lwBlank.placeholder.includes('50'), JSON.stringify(lwBlank));
  await saveAnalyze(2600); await showGating();
  const lwReset = await projEval(`return { lw: p.getV('process.campbellLocalWall'), src: p.get('process.campbellLocalWall').src };`);
  const lwResetHtml = await resHtml();
  check('C17d 清空保存 → 项目 0/DEFAULT(Auto)，结果恢复模型自动来源并显示采用主体壁厚',
    lwReset.lw === 0 && lwReset.src === 'DEFAULT' && lwResetHtml.includes('data-cg-localwall-auto') && lwResetHtml.includes('data-cg-localwall-source="model-auto"') && /50 mm/.test(lwResetHtml) && /模型自动识别主体壁厚/.test(lwResetHtml), JSON.stringify(lwReset));

  // 形状联动
  await setResultInput('dc_cgSprueShape', 'circle');
  const sh1 = await resHtml();
  check('C18 直浇道改圆形 → 横浇道自动跟随圆形；隐藏长条形厚度并说明5mm', sh1.includes('data-cg-runner-shape="circle"') && /data-cg-runner-follow/.test(sh1) && !sh1.includes('data-cg-shape-hint') && !sh1.includes('id="dc_cgSprueThk"') && sh1.includes('data-cg-sprue-circle-note'));
  await setResultInput('dc_cgRunnerShape', 'flat');
  const sh2 = await resHtml();
  check('C19 手动改横浇道扁梯形 → 不被覆盖、出现简短建议、状态用户设置', sh2.includes('data-cg-runner-shape="flat"') && sh2.includes('data-cg-shape-hint') && sh2.includes('建议直浇道与横浇道采用相匹配的形状，有利于金属液平稳过渡。') && sh2.includes('data-cg-runner-state="user"') && (await projEval(`return p.getV('process.campbellRunnerShape')`)) === 'flat');
  await setResultInput('dc_cgSprueShape', 'slot');
  const sh3 = await resHtml();
  check('C20 直浇道改回长条形 → 手动扁梯形保留、匹配建议消失', sh3.includes('data-cg-runner-shape="flat"') && !sh3.includes('data-cg-shape-hint') && (await projEval(`return p.getV('process.campbellRunnerShape')`)) === 'flat');
  await clickResult('dc_cgRunnerFollowReset');
  const sh4 = await projEval(`return { rs: p.getV('process.campbellRunnerShape'), src: p.get('process.campbellRunnerShape').src }`);
  check('C21 恢复跟随 → 项目值空/DEFAULT，横浇道自动扁梯形', sh4.rs === '' && sh4.src === 'DEFAULT' && (await resHtml()).includes('data-cg-runner-shape="flat"') && /data-cg-runner-follow/.test(await resHtml()));

  // C22 长条形直浇道手动厚度（结果区）
  const autoThkVal = await evalJs(`Number(document.getElementById('dc_cgSprueThk')?.value || 0)`);
  await setResultInput('dc_cgSprueThk', '6');
  const sth6 = await projEval(`return { v: p.getV('process.campbellSprueThk'), src: p.get('process.campbellSprueThk').src }`);
  const sthHtml = await resHtml();
  check('C22 结果区手动改直浇道厚度 6mm → 写入项目并重算、显示用户手动指定/实际宽厚比',
    sth6.v === 6 && sth6.src === 'USER_OVERRIDE' && sthHtml.includes('data-cg-sprue-thk-user') && sthHtml.includes('6 mm（用户手动指定）') && sthHtml.includes('data-cg-sprue-aspect') && sthHtml.includes('data-cg-sprue-width') && (await projEval(`return p.getV('process.campbellSprueThk')`)) === 6, JSON.stringify(sth6));
  await setResultInput('dc_cgSprueThk', '4');
  const sthBad = await projEval(`return p.getV('process.campbellSprueThk')`);
  check('C22b 手动厚度 4mm(<5) → 行内错误、不写非法值', /直浇道厚度必须为 5~500/.test(await evalJs(`document.querySelector('[data-cg-warn="sprueThickness"]')?.textContent || ''`)) && sthBad === 6);
  await clickResult('dc_cgSprueThkReset');
  const sthAuto = await projEval(`return { v: p.getV('process.campbellSprueThk'), src: p.get('process.campbellSprueThk').src }`);
  const sthAutoHtml = await resHtml(); const sthAutoInp = Number(await evalJs(`document.getElementById('dc_cgSprueThk')?.value || 0`));
  check('C22c 恢复自动推荐 → 项目 0/DEFAULT，输入框/结果回到自动推荐厚度（不残留旧手动值）', sthAuto.v === 0 && sthAuto.src === 'DEFAULT' && sthAutoHtml.includes('data-cg-sprue-thk-auto') && Math.abs(sthAutoInp - autoThkVal) < 1e-9, JSON.stringify({ sthAuto, autoThkVal, sthAutoInp }));

  // C23 内浇口厚度手动（advanced）
  await openCgDetailsAdv();
  await setResultInput('dc_cgGateThk', '15');
  const thk15 = await resHtml();
  check('C23 手动内浇口厚度 15mm → 项目写入、超半壁提示', (await projEval(`return p.getV('process.campbellGateThk')`)) === 15 && /超过局部壁厚一半|data-cg-thk-user/.test(thk15));
  await setResultInput('dc_cgGateThk', '2');
  check('C23b 手动厚度 2mm → 非法行内错误，不写非法值', /内浇口厚度必须为 3~200/.test(await evalJs(`document.querySelector('[data-cg-warn="gateThk"]')?.textContent || ''`)) && (await projEval(`return p.getV('process.campbellGateThk')`)) === 15);
  await clickResult('dc_cgGateThkReset');
  check('C23c 恢复厚度自动 → 项目值 0', (await projEval(`return p.getV('process.campbellGateThk')`)) === 0);

  // C24 设计中心改主体壁厚 → 局部壁厚 Auto 跟随；结果只读显示30
  await openParams('process.wallUsed');
  await setField('process.wallUsed', '30');
  await saveAnalyze(2600); await showGating();
  const wallChk = await projEval(`return { wall: p.getV('process.wallUsed'), lw: p.getV('process.campbellLocalWall') }`);
  const lwUsedTxt = await evalJs(`document.querySelector('#dc_results [data-campbell-section] [data-cg-localwall-used]')?.textContent || ''`);
  check('C24 改主体壁厚 30 → 局部壁厚 Auto 仍为0/Auto，结果采用主体30并显示自动来源', wallChk.wall === 30 && wallChk.lw === 0 && /30 mm/.test(lwUsedTxt) && (await resHtml()).includes('data-cg-localwall-auto'), JSON.stringify({ wallChk, lwUsedTxt }));
  await openParams('material.family');
  await setField('material.family', '球铁');
  await saveAnalyze(2600); await showGating();
  const famChk = await projEval(`return { fam: p.getV('material.family'), ratio: p.getV('process.campbellProductRatio'), ys: p.getV('material.yieldSug'), mode: p.getV('process.campbellWeightMode') };`);
  const famText = await resText();
  check('C25 切材料到球铁（方式B、占比Auto）→ 新材料默认 70% 自动带入；经典出品率66保留；方式切换状态保留', famChk.fam === '球铁' && famChk.ratio === 0 && famChk.ys === 66 && famChk.mode === 'ratio' && /材料默认 70%/.test(famText), JSON.stringify(famChk));

  // C26 Campbell 移动端 390 无横向溢出
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await wait(600);
  const mobCamp = JSON.parse(await evalJs(`(() => { const doc = document.documentElement; const sec = document.querySelector('#dc_results [data-campbell-section]'); const b = sec?.getBoundingClientRect(); return JSON.stringify({ docOver: doc.scrollWidth - doc.clientWidth, visible: !!b && b.width > 0 && b.height > 0 }); })()`));
  check('C26 Campbell 移动端 390×844：无横向溢出、结果区域可见', mobCamp.docOver <= 1 && mobCamp.visible === true, JSON.stringify(mobCamp));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await wait(500);
  await showGating();

  // C27 切回经典 → 经典结果恢复；Campbell 参数（含方式、局部壁厚、厚度）保留
  await openParams('process.gatingMode'); await setRadio('process.gatingMode', 'classic'); await saveAnalyze(2400); await showGating();
  const backHtml = await resHtml(); const backProj = await projEval(`return { mode: p.getV('process.gatingMode'), pos: p.getV('process.pourPos'), ys: p.getV('material.yieldSug'), line: p.getV('production.line'), filter: p.getV('process.filterUsed'), gc: p.getV('process.campbellGateCount'), thk: p.getV('process.campbellGateThk'), wm: p.getV('process.campbellWeightMode'), lw: p.getV('process.campbellLocalWall'), sth: p.getV('process.campbellSprueThk'), sp: p.getV('process.campbellSprueShape'), rs: p.getV('process.campbellRunnerShape') };`);
  check('C27 切回经典：结果恢复经典（含过滤网/阻流截面），Campbell 参数保留', backProj.mode === 'classic' && backProj.pos === '底注' && backProj.ys === 66 && backProj.line === '水平线' && backProj.filter === true && backProj.gc === 4 && backProj.thk === 0 && backProj.wm === 'ratio' && backProj.lw === 0 && backProj.sth === 0 && backProj.sp === 'slot' && backProj.rs === '' && backHtml.includes('阻流截面 A') && !backHtml.includes('data-campbell-section'), JSON.stringify(backProj));

  // C28 经典移动端无溢出
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await wait(500);
  const mob = JSON.parse(await evalJs(`JSON.stringify({ over: document.documentElement.scrollWidth - window.innerWidth })`));
  check('C28 390×844 移动端无横向溢出（经典结果）', mob.over <= 1, JSON.stringify(mob));
  await send('Emulation.clearDeviceMetricsOverride');

  /* ================= C29+ 多热节逐热节 Mc/Vc 独立编辑与逐项校核（任务344） ================= */
  // 注入3个热节（cube50 模型本身通常无热节；这里专门验证多热节 UI 数据链，不改计算模块）
  await projEval(`
    p.set('hotspots.status', 'ok', 'STL_GEOMETRY_ANALYSIS', 'medium');
    p.set('hotspots.items', [{ id: 1, mc: 18, regionVolumeCm3: 4.2 }, { id: 2, mc: 12, regionVolumeCm3: 3.1 }, { id: 3, mc: 9, regionVolumeCm3: 2.2 }], 'STL_GEOMETRY_ANALYSIS', 'medium');
    p.set('process.hsPick', [], 'DEFAULT', 'low');
    p.set('process.riserVcByHs', [], 'DEFAULT', 'low');
    p.set('process.riserShape', 'cyl', 'USER_INPUT', 'user_confirmed');
    return 1;`);
  await openParams('process.riserShape');
  const hsUi0 = JSON.parse(await evalJs(`(() => {
    const rows = [...document.querySelectorAll('.dc-hsp')];
    const vis = (p) => { const el = document.querySelector('[data-pf="' + p + '"]'); return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); };
    const help = document.querySelector('[data-mc-vc-help]');
    return JSON.stringify({
      rows: rows.length,
      checked: rows.filter(r => r.querySelector('[data-dlg-hs]')?.checked).length,
      vcDisabled: rows.map(r => !!r.querySelector('[data-dlg-hs-vc]')?.disabled),
      hasDet: rows.every(r => !!r.querySelector('[data-hsp-detected]')),
      hasMc: rows.every(r => !!r.querySelector('[data-dlg-hs-mc]')),
      hasVc: rows.every(r => !!r.querySelector('[data-dlg-hs-vc]')),
      metaCount: document.querySelectorAll('[data-dlg-hs-meta]').length,
      oldText: /最终采用 Mc|当前为自动模式|勾选热节|未勾选热节时/.test(document.querySelector('#dc_paramBody')?.textContent || ''),
      helpClosed: !!help && help.open === false,
      dupMc: vis('process.mcHotspot'), dupVc: vis('process.riserVolumeMm3'),
      sectionTitle: document.querySelector('[data-riser-hotspot-block] .dc-dlg-subhead')?.textContent || '',
    });
  })()`));
  check('C29 多热节参数区「热节选择与补缩校核」显示3组对应热节：检出Mc/可编辑Mc/Vc输入（未勾选禁用）；无重复MC/VC区与旧技术提示',
    hsUi0.rows === 3 && hsUi0.checked === 0 && hsUi0.vcDisabled.every(Boolean) && hsUi0.hasDet && hsUi0.hasMc && hsUi0.hasVc &&
    hsUi0.metaCount === 0 && hsUi0.oldText === false && hsUi0.helpClosed && hsUi0.dupMc === false && hsUi0.dupVc === false && hsUi0.sectionTitle.includes('热节选择与补缩校核'), JSON.stringify(hsUi0).slice(0, 240));
  // 勾选 H1、H2：页面显示2组可编辑，H3仍禁用
  await evalJs(`document.querySelector('[data-dlg-hs="1"]')?.click()`); await wait(450);
  await evalJs(`document.querySelector('[data-dlg-hs="2"]')?.click()`); await wait(450);
  const hsUi1 = JSON.parse(await evalJs(`(() => {
    const rows = [...document.querySelectorAll('.dc-hsp')];
    const on = rows.filter(r => r.querySelector('[data-dlg-hs]')?.checked);
    return JSON.stringify({ onCount: on.length, onIds: on.map(r => r.dataset.hsRowId), vcEnabled: on.every(r => !r.querySelector('[data-dlg-hs-vc]')?.disabled), mcEnabled: on.every(r => !r.querySelector('[data-dlg-hs-mc]')?.disabled), vcMultiNote: !!document.querySelector('[data-hs-vc-multi-note]') });
  })()`));
  check('C30 勾选 H1+H2 → 显示2组可编辑 Mc/Vc；旧单值不复制提示出现', hsUi1.onCount === 2 && hsUi1.onIds.join(',') === '1,2' && hsUi1.vcEnabled && hsUi1.mcEnabled && hsUi1.vcMultiNote, JSON.stringify(hsUi1));
  const setElVal = async (sel, value, ms = 250) => {
    const ok = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    if (!ok) throw new Error('找不到输入: ' + sel);
    await wait(ms);
  };
  await setElVal('[data-dlg-hs-vc="1"]', '500000');
  await setElVal('[data-dlg-hs-vc="2"]', '-5');
  const vcBadUi = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-dlg-hs-vc-warn="2"]'); return JSON.stringify({ hidden: w?.hidden, text: w?.textContent || '', saveDisabled: document.querySelector('#dc_pfSave')?.disabled, bad: document.querySelector('[data-dlg-hs-vc="2"]')?.classList.contains('bad') }); })()`));
  check('C31 逐热节 Vc 非法（H2=-5）→ 该行行内提示/标红/保存禁用，不影响 H1 输入', vcBadUi.hidden === false && /热节 H2/.test(vcBadUi.text) && vcBadUi.saveDisabled === true && vcBadUi.bad === true && (await evalJs(`document.querySelector('[data-dlg-hs-vc="1"]')?.value`)) === '500000', JSON.stringify(vcBadUi));
  await setElVal('[data-dlg-hs-vc="2"]', '100000');
  const vcOkUi = JSON.parse(await evalJs(`(() => { const w = document.querySelector('[data-dlg-hs-vc-warn="2"]'); return JSON.stringify({ hidden: w?.hidden, saveDisabled: document.querySelector('#dc_pfSave')?.disabled }); })()`));
  check('C32 修正 H2 Vc=100000 → 提示隐藏、保存可用', vcOkUi.hidden === true && vcOkUi.saveDisabled === false, JSON.stringify(vcOkUi));
  // 独立修改 H2 Mc=13.5（H1/H3 不受影响）
  await setElVal('[data-dlg-hs-mc="2"]', '13.5');
  const hsDraft = await projEval(`return { pick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs') }`);
  check('C33 逐热节 Mc/Vc 编辑先入草稿（保存前项目不变）', hsDraft.pick.length === 0 && hsDraft.vc.length === 0, JSON.stringify(hsDraft));
  await saveOnly(); await wait(700);
  const hsSaved = await projEval(`return { pick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs') };`);
  const pickSorted = [...(hsSaved.pick || [])].sort((a, b) => a.id - b.id);
  const vcSorted = [...(hsSaved.vc || [])].sort((a, b) => a.hsId - b.hsId);
  check('C34 保存 → hsPick 按 hsId 记录 H1=18/H2=13.5；riserVcByHs 记录 H1/H2 各自 Vc（不错配）',
    pickSorted.length === 2 && pickSorted[0].id === 1 && pickSorted[0].mc === 18 && pickSorted[1].id === 2 && Math.abs(pickSorted[1].mc - 13.5) < 1e-9 &&
    vcSorted.length === 2 && vcSorted[0].hsId === 1 && vcSorted[0].vcMm3 === 500000 && vcSorted[1].hsId === 2 && vcSorted[1].vcMm3 === 100000, JSON.stringify({ pickSorted, vcSorted }));
  await runFlow(2800); await showRiser();
  const hsResult = await projEval(`const items = p.getV('risers.items') || []; return { n: items.length, items: items.map(it => ({ hsId: it.hsId, Mc: it.Mc, hsMc: it.hsMc, mcSrc: it.mcSrc, vc: it.volumeCheck && { status: it.volumeCheck.status, Vc: it.volumeCheck.VcMm3, Vr: it.volumeCheck.VrMm3, pass: it.volumeCheck.pass }, userVc: it.userVc, vcSource: it.vcSource })) };`);
  const hsHtml = await resHtml(); const hsText = await resText();
  const h1r = hsResult.items.find(it => it.hsId === 1), h2r = hsResult.items.find(it => it.hsId === 2);
  check('C35 重新分析 → 冒口结果含2项，逐项绑定 hsId 的 Mc 与 Vc 校核结果（H1/H2 各自独立）',
    hsResult.n === 2 && h1r && h2r && h1r.Mc === 18 && h2r.Mc === 13.5 && h2r.hsMc === 12 && h2r.mcSrc === 'USER_OVERRIDE' &&
    h1r.vc && h1r.vc.status === 'pass' && h1r.vc.Vc === 500000 && h1r.vcSource === 'per-heat' &&
    h2r.vc && h2r.vc.Vc === 100000 && h2r.vcSource === 'per-heat' && typeof h2r.vc.pass === 'boolean', JSON.stringify(hsResult).slice(0, 420));
  check('C36 结果页多热节逐项：页签2个、各自校核块（含热节H1/H2标签）、汇总区、无“仅校核主冒口”',
    (hsHtml.match(/data-hs-tab=/g) || []).length === 2 && (hsHtml.match(/data-riser-volume-check/g) || []).length >= 2 && hsHtml.includes('data-riser-volume-summary') &&
    hsHtml.includes('热节 H1') && hsHtml.includes('热节 H2') && !hsText.includes('仅校核主冒口') && !/undefined|NaN/.test(hsHtml),
    (hsHtml.match(/data-volume-overall-status="[^"]+"/) || [''])[0]);
  // 取消 H2：应同时移除其 Vc 草稿与保存记录，不再参与计算；不残留/不错配
  await openParams('process.riserShape');
  const c37Rows = await evalJs(`document.querySelectorAll('.dc-hsp').length`);
  await evalJs(`document.querySelector('[data-dlg-hs="2"]')?.click()`); await wait(500);
  const c37RowsAfter = await evalJs(`document.querySelectorAll('.dc-hsp.on').length`);
  check('C37a 打开参数面板冒口设计页签并取消 H2（选中行 2 → 1）', c37Rows === 3 && c37RowsAfter === 1, JSON.stringify({ c37Rows, c37RowsAfter }));
  await saveOnly(); await wait(700);
  const hsAfter = await projEval(`return { pick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs') };`);
  await runFlow(2400); await showRiser();
  const hsHtml2 = await resHtml(); const hsItems2 = await projEval(`return (p.getV('risers.items') || []).map(it => ({ hsId: it.hsId, Mc: it.Mc }))`);
  check('C37 取消 H2 并保存分析 → hsPick 仅剩 H1、riserVcByHs 仅剩 H1、冒口结果仅1项（无H2错配/残留）',
    hsAfter.pick.length === 1 && hsAfter.pick[0].id === 1 && hsAfter.vc.length === 1 && hsAfter.vc[0].hsId === 1 && hsAfter.vc[0].vcMm3 === 500000 && hsItems2.length === 1 && hsItems2[0].hsId === 1 && hsItems2[0].Mc === 18 && !hsHtml2.includes('data-riser-volume-summary'), JSON.stringify({ hsAfter, hsItems2 }));


  /* ================= D 阶段：任务346 UI 精简/信息层级/导航验收 ================= */
  // D1 结果页顶部流程「分析条件」可点击返回；不先返回三维工作台
  const beforeNav = await projEval(`return JSON.stringify({ fam: p.getV('material.family'), cav: p.getV('production.cavities'), wall: p.getV('process.wallUsed'), hsPick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs'), shape: p.getV('process.riserShape'), hd: p.getV('process.hdRatio'), lw: p.getV('process.campbellLocalWall') });`);
  await evalJs(`document.querySelector('#dc_flowbar [data-flow-step="cond"]')?.click()`); await wait(650);
  const navCond = JSON.parse(await evalJs(`(() => { const ws = document.querySelector('#dc_ws'); const panel = document.querySelector('#dc_taskPanel'); const mt = document.querySelector('#dc_condStep')?.innerText || ''; return JSON.stringify({
    wsview: ws?.dataset.wsview, panelHidden: !!panel?.hidden, title: document.querySelector('#dc_taskTitle')?.textContent || '',
    fam: document.querySelector('#dc_condBody [data-pf="material.family"]')?.value || '',
    oldHint: mt.includes('STL 只能给出几何'), hasTip: !!document.querySelector('#dc_condStep [data-material-tip]'),
    hasWall: !!document.querySelector('#dc_condBody [data-pf="process.wallUsed"]'), hasBlank: !!document.querySelector('#dc_condBody [data-pf="geometry.blankWeightKg"]'), hasUnit: !!document.querySelector('#dc_condBody [data-pf="geometry.unit"]'),
  }); })()`));
  check('D1 结果页点击顶部流程「分析条件」→ 直接回到分析条件面板（wsview=model/面板可见/参数保留）',
    navCond.wsview === 'model' && navCond.panelHidden === false && navCond.title === '分析条件' && navCond.fam === '球铁' &&
    navCond.oldHint === false && navCond.hasTip === false && navCond.hasWall && navCond.hasBlank && navCond.hasUnit, JSON.stringify(navCond));

  // D2 点击顶部流程「工艺参数」→ 回到工艺参数面板；既有多热节/参数不丢失
  await evalJs(`document.querySelector('#dc_flowbar [data-flow-step="param"]')?.click()`); await wait(650);
  await evalJs(`document.querySelector('[data-ptab="riser"]')?.click()`); await wait(450);
  const navParam = JSON.parse(await evalJs(`(() => { const panel = document.querySelector('#dc_taskPanel'); const body = document.querySelector('#dc_paramBody'); const txt = body?.textContent || '';
    const h1 = document.querySelector('[data-dlg-hs="1"]');
    const help = document.querySelector('[data-mc-vc-help]');
    const vis = p => { const el = document.querySelector('[data-pf="' + p + '"]'); return !!(el && !el.closest('.dc-dlg-fld')?.hidden && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); };
    return JSON.stringify({
      wsview: document.querySelector('#dc_ws')?.dataset.wsview, panelHidden: !!panel?.hidden, title: document.querySelector('#dc_taskTitle')?.textContent || '',
      blockTitle: document.querySelector('[data-riser-hotspot-block] .dc-dlg-subhead')?.textContent || '',
      intro: document.querySelector('[data-mc-vc-intro]')?.textContent || '', helpOpen: !!help?.open,
      h1Checked: !!h1?.checked, h1vc: document.querySelector('[data-dlg-hs-vc="1"]')?.value || '',
      oldText: ['最终采用 Mc','当前为自动模式','勾选热节','未勾选热节时','冒口结果来自现有冒口计算器','来源与复核说明','设计输入：改变 H/D','改变 H/D 会改变'].some(s => txt.includes(s)),
      shapeVisible: vis('process.riserShape'), hdVisible: vis('process.hdRatio'), dupMc: vis('process.mcHotspot'), dupVc: vis('process.riserVolumeMm3'),
      rows: document.querySelectorAll('.dc-hsp').length,
    }); })()`));
  const afterNav = await projEval(`return JSON.stringify({ fam: p.getV('material.family'), cav: p.getV('production.cavities'), wall: p.getV('process.wallUsed'), hsPick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs'), shape: p.getV('process.riserShape'), hd: p.getV('process.hdRatio'), lw: p.getV('process.campbellLocalWall') });`);
  check('D2 结果页点击顶部流程「工艺参数」→ 面板可见；热节选择与补缩校核集中说明；无重复MC/VC与内部技术信息；原有输入不丢失',
    navParam.wsview === 'model' && navParam.panelHidden === false && navParam.title === '工艺参数' &&
    navParam.blockTitle.includes('热节选择与补缩校核') && /MC（热节模数）/.test(navParam.intro) && /VC（补缩区体积）/.test(navParam.intro) &&
    navParam.helpOpen === false && navParam.h1Checked === true && navParam.h1vc === '500000' && navParam.rows === 3 &&
    navParam.oldText === false && navParam.shapeVisible && navParam.hdVisible && navParam.dupMc === false && navParam.dupVc === false &&
    beforeNav === afterNav, JSON.stringify({ navParam, preserved: beforeNav === afterNav }).slice(0, 420));

  // D3 冒口形状 / H/D 参数仍可用（面板入口存在且可改）
  const shapeHdUi = JSON.parse(await evalJs(`(() => { const s = document.querySelector('[data-pf="process.riserShape"]'); const h = document.querySelector('[data-pf="process.hdRatio"]'); return JSON.stringify({ shape: s?.value, hd: h?.value, shapeOpts: [...(s?.options || [])].map(o => o.value) }); })()`));
  check('D3 冒口形状与 H/D 参数保留且可操作', shapeHdUi.shape === 'cyl' && ['0.8', '1', '1.0', '1.2', '1.5'].includes(String(shapeHdUi.hd)) && ['sphere_head', 'cyl', 'sphere', 'square', 'insulated'].every(k => shapeHdUi.shapeOpts.includes(k)), JSON.stringify(shapeHdUi));

  // D4 浇注系统设计：计算模式/过滤网/RH 长说明默认折叠；预估出品率说明正确
  await evalJs(`document.querySelector('[data-ptab="gating"]')?.click()`); await wait(450);
  const gatingUi = JSON.parse(await evalJs(`(() => {
    const fldOf = p => document.querySelector('[data-pf="' + p + '"]')?.closest('.dc-dlg-fld');
    const gm = fldOf('process.gatingMode'); const fg = document.querySelector('[data-help-fold="process.gatingMode"]');
    const ff = document.querySelector('[data-help-fold="process.filterUsed"]');
    const rh = document.querySelector('[data-rh-help]'); const rhWrap = document.querySelector('[data-rh-linked]');
    const ys = fldOf('material.yieldSug');
    const visibleNote = (fld) => { const el = fld?.querySelector('.dc-dlg-note'); return el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length) ? el.textContent : ''; };
    return JSON.stringify({
      gmHint: visibleNote(gm), gmFoldOpen: !!fg?.open, gmFoldTxt: fg?.textContent || '',
      fgHint: visibleNote(fldOf('process.filterUsed')), fgFoldOpen: !!ff?.open, fgFoldTxt: ff?.textContent || '',
      rhFoldOpen: !!rh?.open, rhFoldTxt: rh?.textContent || '',
      rhShortVisible: [...(rhWrap?.querySelectorAll('.dc-dlg-note') || [])].filter(el => !el.closest('details') && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)).map(el => el.textContent).join(' | '),
      ysNote: visibleNote(ys),
    });
  })()`));
  check('D4a 计算模式（任务347）：主提示一句话；折叠说明仅保留两种方法特点/适用，无内部参数罗列',
    /经典模式沿用现有奥赞公式与企业规则/.test(gatingUi.gmHint) && gatingUi.gmHint.length < 110 && gatingUi.gmFoldOpen === false &&
    /经典浇注系统：沿用现有奥赞公式与企业浇注规则/.test(gatingUi.gmFoldTxt) && /Campbell 新型浇注系统：基于 Campbell 思想的简化速算（非原著完整方法）/.test(gatingUi.gmFoldTxt) &&
    !/Campbell 专属参数/.test(gatingUi.gmFoldTxt), gatingUi.gmHint);
  check('D4b 过滤网：短提示 + 默认折叠的专业说明', /过滤网/.test(gatingUi.fgHint) && gatingUi.fgHint.length < 80 && gatingUi.fgFoldOpen === false && /0\.8→0\.7/.test(gatingUi.fgFoldTxt) && /GB|企业/.test(gatingUi.fgFoldTxt), gatingUi.fgHint);
  check('D4c RH：短说明可见、详细解释默认折叠且标题通俗',
    gatingUi.rhFoldOpen === false && /RH 是什么？怎么填？/.test(gatingUi.rhFoldTxt) && /冒口顶面高出铸件顶面的距离/.test(gatingUi.rhShortVisible) && /RH 是冒口顶面高出铸件顶面的垂直距离/.test(gatingUi.rhFoldTxt), gatingUi.rhShortVisible.slice(0, 80));
  check('D4d 预估出品率旁显示预估/实际修改回算说明', gatingUi.ysNote === '当前为预估出品率，实际生产后可根据真实出品率修改，并重新回算。', gatingUi.ysNote);
  // 折叠区可实际展开/收起
  const foldToggle = await evalJs(`(() => { const f = document.querySelector('[data-help-fold="process.gatingMode"]'); const before = f.open; f.querySelector('summary')?.click(); const after = f.open; f.querySelector('summary')?.click(); const rh = document.querySelector('[data-rh-help]'); const rb = rh.open; rh.querySelector('summary')?.click(); const ra = rh.open; rh.querySelector('summary')?.click(); return { before, after, rb, ra }; })()`);
  check('D4e 折叠区域可正常展开/收起', foldToggle.before === false && foldToggle.after === true && foldToggle.rb === false && foldToggle.ra === true, JSON.stringify(foldToggle));

  // D5 球墨铸铁工艺提示：仅在冒口设计末尾折叠区（低 Mc 条件）；分析条件不显示
  const savedHsItems = await projEval(`return JSON.stringify(p.getV('hotspots.items'));`);
  await projEval(`p.set('hotspots.items', [{ id: 1, mc: 4.5, x: 0, y: 0, z: 0, regionVolumeCm3: 1 }], 'STL_GEOMETRY_ANALYSIS', 'medium'); return 1;`);
  await evalJs(`document.querySelector('[data-ptab="riser"]')?.click()`); await wait(450);
  const tipUi = JSON.parse(await evalJs(`(() => { const tip = document.querySelector('[data-riser-material-tip]'); const block = document.querySelector('[data-riser-hotspot-block]'); const riserBody = document.querySelector('#dc_paramBody')?.textContent || ''; return JSON.stringify({ exists: !!tip, hasBlock: !!block, hasText: /球墨铸铁提示|4\.8 mm/.test(riserBody) }); })()`));
  check('D5 球墨铸铁工艺提示已从工艺参数冒口设计区移除（任务347；参数区不再显示）',
    tipUi.exists === false && tipUi.hasBlock === true && tipUi.hasText === false, JSON.stringify(tipUi));
  await projEval(`p.set('hotspots.items', ${savedHsItems}, 'STL_GEOMETRY_ANALYSIS', 'medium'); return 1;`);
  await evalJs(`document.querySelector('[data-ptab="riser"]')?.click()`); await wait(350);

  // D6 返回工艺参数后修改并保存 → 原有机制重新分析（用冒口形状 sphere 验证真实重算）
  await setField('process.riserShape', 'sphere');
  await saveOnly(); await wait(500);
  const staleAfterEdit = JSON.parse(await evalJs(`(() => { const bar = document.querySelector('#dc_staleBar'); const ws = document.querySelector('#dc_ws'); return JSON.stringify({ stale: !!bar && !bar.hidden, wsview: ws?.dataset.wsview }); })()`));
  await runFlow(2800); await showRiser();
  const recomputed = await projEval(`const items = p.getV('risers.items') || []; return { shape: p.getV('process.riserShape'), fam: p.getV('material.family'), cav: p.getV('production.cavities'), hsPick: p.getV('process.hsPick'), vc: p.getV('process.riserVcByHs'), shapeKey: items[0]?.shapeKey, wsview: document.querySelector('#dc_ws')?.dataset.wsview };`);
  check('D6 返回工艺参数修改冒口形状并保存 → 结果标记过期；重新分析读取新形状且其它输入保留',
    staleAfterEdit.stale === true && recomputed.shape === 'sphere' && recomputed.shapeKey === 'sphere' && recomputed.fam === '球铁' && recomputed.cav === 2 &&
    recomputed.hsPick?.length === 1 && recomputed.hsPick[0].id === 1 && recomputed.vc?.length === 1 && recomputed.vc[0].hsId === 1 && recomputed.wsview === 'results', JSON.stringify({ staleAfterEdit, recomputed }));

  // D7 结果页 ① 加工余量主展示范围 + 选取建议（不改范围计算）
  await evalJs(`document.querySelector('#dc_resultNav [data-nav="page1"]')?.click()`); await wait(500);
  const machUi = JSON.parse(await evalJs(`(() => { const g = document.querySelector('[data-p1-group="machining"]'); const val = g?.querySelector('.dc-core-value')?.textContent || ''; const txt = g?.textContent || ''; const d = document.querySelector('.dc-page1 details'); return JSON.stringify({ val, txt, advice: txt.includes('当铸造精度不足或尺寸风险较高时，建议优先考虑取较大值。'), hasOldDup: /推荐范围/.test(txt) }); })()`));
  check('D7 铸件结构工艺性：加工余量主展示为推荐范围（非仅中值）+ 取较大值建议，无重复“推荐范围”备注',
    /^\d+(\.\d+)?～\d+(\.\d+)? mm$/.test(machUi.val.trim()) && machUi.advice && machUi.hasOldDup === false, JSON.stringify(machUi).slice(0, 160));

  // D8 冒口结果：图4移到图5下方同区；图5 SVG/文案无 T 字标记；保留工程结构说明
  await showRiser();
  const figRiser = JSON.parse(await evalJs(`(() => { const box = document.querySelector('[data-riser-teaching]'); const folds = [...(box?.querySelectorAll('[data-fig-fold]') || [])]; return JSON.stringify({ keys: folds.map(f => f.dataset.figFold), allClosed: folds.every(f => !f.open), boxExists: !!box }); })()`));
  check('D8a 冒口顶凹槽（图4）移到「冒口应该放在热节正上方吗？」（图5）附近并位于其下方',
    figRiser.boxExists && figRiser.keys.join(',') === 'fig5,fig4' && figRiser.allClosed, JSON.stringify(figRiser));
  await evalJs(`document.querySelector('[data-riser-teaching] [data-fig-fold="fig5"] summary')?.click()`); await wait(350);
  const fig5Ui = JSON.parse(await evalJs(`(() => { const f = document.querySelector('[data-riser-teaching] [data-fig-fold="fig5"]'); const svg = f?.querySelector('[data-fig-preview] svg'); return JSON.stringify({ open: !!f?.open, svg: !!svg, header: svg?.textContent || '', hasT: /T\s*字/.test(svg?.textContent || ''), htmlHasT: /T\s*字/.test(svg?.innerHTML || ''), hasSide: /置于热节一侧/.test(svg?.textContent || ''), hasNeck: /冒口颈/.test(svg?.textContent || ''), hasHot: /热节/.test(svg?.textContent || '') }); })()`));
  check('D8b 图5展开：保留左右对比/置于热节一侧/冒口颈/热节结构说明；T 字文字与标记已删除',
    fig5Ui.open && fig5Ui.svg && fig5Ui.hasSide && fig5Ui.hasNeck && fig5Ui.hasHot && fig5Ui.hasT === false && fig5Ui.htmlHasT === false, JSON.stringify(fig5Ui).slice(0, 220));

  // D11 任务347：冒口补缩校核默认折叠 + 外层状态 + 位置在主要结果之后/详细信息之前
  const volFold = JSON.parse(await evalJs(`(() => {
    const fold = document.querySelector('#dc_results [data-riser-volume-check]');
    const sec = fold?.closest('.dc-result-sec');
    const core = sec?.querySelector('.dc-core-row');
    const det = fold?.parentElement?.querySelector('.dc-adv-detail');
    const sum = fold?.querySelector('.dc-volume-fold-summary');
    const b = fold?.getBoundingClientRect();
    const beforeOpen = fold?.open;
    const detBefore = !!(det && (fold.compareDocumentPosition(det) & Node.DOCUMENT_POSITION_FOLLOWING));
    const coreBefore = !!(core && (core.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING));
    fold?.querySelector('summary')?.click(); const opened = fold?.open;
    fold?.querySelector('summary')?.click(); const closed = fold?.open;
    return JSON.stringify({ exists: !!fold, open: beforeOpen, status: fold?.dataset.volumeStatus || '', summary: sum?.textContent || '', visible: !!b && b.width > 0 && b.height > 0, detBefore, coreBefore, opened, closed });
  })()`));
  check('D11 冒口补缩校核默认折叠：外层保留状态/简短结论；位于主要信息之后、详细信息之前；可展开收起',
    volFold.exists && volFold.open === false && ['pass','fail','not_provided','invalid'].includes(volFold.status) && /(通过|不通过|未填写|无法校核)/.test(volFold.summary) &&
    volFold.visible && volFold.coreBefore && volFold.detBefore && volFold.opened === true && volFold.closed === false, JSON.stringify(volFold).slice(0, 260));

  // D9 浇注结果：四张教学图移出「浇道尺寸与截面」各卡片，统一到靠下的独立「浇注系统结构说明」区域
  await showGating();
  const teachUi = JSON.parse(await evalJs(`(() => {
    const teach = document.querySelector('[data-gating-teaching]');
    const folds = [...document.querySelectorAll('#dc_resultActive [data-fig-fold]')];
    const inTeach = [...(teach?.querySelectorAll('[data-fig-fold]') || [])].map(f => f.dataset.figFold);
    const inAreas = document.querySelectorAll('.dc-gating-areas [data-fig-fold]').length;
    const areas = document.querySelector('.dc-gating-areas');
    return JSON.stringify({ teachExists: !!teach, title: teach?.querySelector('.dc-teaching-head')?.textContent || '', inTeach, totalFolds: folds.length, inAreas,
      allClosed: folds.every(f => !f.open), afterAreas: !!(teach && areas && (areas.compareDocumentPosition(teach) & Node.DOCUMENT_POSITION_FOLLOWING)) });
  })()`));
  check('D9 四张浇注教学图全部移出结果卡片、集中到靠下的独立「浇注系统结构说明」（默认折叠）',
    teachUi.teachExists && /浇注系统结构说明/.test(teachUi.title) && ['fig6','fig3','fig1','fig2'].every(k => teachUi.inTeach.includes(k)) && teachUi.inTeach.length === 4 &&
    teachUi.totalFolds === 4 && teachUi.inAreas === 0 && teachUi.allClosed && teachUi.afterAreas, JSON.stringify(teachUi));
  await evalJs(`document.querySelector('[data-gating-teaching] [data-fig-fold="fig6"] summary')?.click()`); await wait(300);
  const teachOpen = await evalJs(`(() => { const f = document.querySelector('[data-gating-teaching] [data-fig-fold="fig6"]'); return !!f?.open && !!f?.querySelector('[data-fig-preview] svg'); })()`);
  check('D9b 教学图折叠可展开并加载 SVG', teachOpen === true);
  await evalJs(`document.querySelector('[data-gating-teaching] [data-fig-fold="fig6"] summary')?.click()`); await wait(200);

  // D10 窄屏 390px：结果页含独立教学区无横向溢出
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await wait(600);
  const mobDc = JSON.parse(await evalJs(`(() => { const doc = document.documentElement; const teach = document.querySelector('[data-gating-teaching]'); const b = teach?.getBoundingClientRect(); return JSON.stringify({ over: Math.round(doc.scrollWidth - doc.clientWidth), teachW: Math.round(b?.width || 0), teachVisible: !!b && b.width > 0 && b.height > 0 }); })()`));
  check('D10 390×844 结果页（经典/独立教学区）无横向溢出且教学区可见', mobDc.over <= 1 && mobDc.teachVisible, JSON.stringify(mobDc));
  await send('Emulation.clearDeviceMetricsOverride'); await wait(300);

  /* ============ 运行期异常 / 控制台 ============ */
  check('H1 全程无未捕获运行期异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | ').slice(0, 240));
  check('H2 全程浏览器控制台无 error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ').slice(0, 240));

  console.log(`\n结果：${failures === 0 ? '✅ 全部通过' : `❌ ${failures} 项失败`}\n`);
} catch (e) {
  failures++;
  console.error('\n脚本异常：', e.stack || e.message);
} finally {
  try { ws.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  if (server) try { server.kill(); } catch (e) {}
  await wait(700);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  process.exit(failures === 0 ? 0 : 1);
}
