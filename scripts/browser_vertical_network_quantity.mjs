// ============================================================
// 垂直造型线自由结构 · 产品重量与 Branch 数量 浏览器验收
// 覆盖：统一产品重量、数量生成/增减、ID 稳定、图/结果同步、
//       统一/混合模式、混合导入刷新、主动统一确认、固定面积阻断、
//       本地保存/刷新、JSON 导出/导入、零数量。
// 用法: node scripts/browser_vertical_network_quantity.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9251;
const URL = 'http://localhost:8090/';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_quantity';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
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
const nav = async (hash) => { await send('Page.navigate', { url: URL + '#' + hash }); await wait(700); };
const reload = async () => { await send('Page.reload'); await wait(900); };
const waitFor = async (expr, ms = 8000, label = expr) => {
  const t0 = Date.now(); let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 240); }
    await wait(150);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 3).join(' / ') || '无'}`);
};
let shotN = 0;
const shot = async (name) => {
  shotN++;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${SHOT}/qty_${String(shotN).padStart(2, '0')}_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 ${name}.png`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const p = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const clickAllIndex = (sel, index) => evalJS(`(() => { const el = document.querySelectorAll(${JSON.stringify(sel)})[${index}]; if (!el) throw new Error('no index ' + ${index}); el.click(); return true; })()`);
const clickLast = (sel) => evalJS(`(() => { const a = document.querySelectorAll(${JSON.stringify(sel)}); const el = a[a.length - 1]; if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const importFile = (name, body) => evalJS(`(() => { const input = document.getElementById('vgn_importFile'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: 'application/json' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const enterFree = async () => {
  const already = await evalJS(`!!document.getElementById('vgn_sys')`);
  if (!already) {
    await waitFor(`document.querySelector('[data-open-network]')`, 6000, 'default entry');
    await click('[data-open-network]');
  }
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_productWeight')`, 7000, 'free view');
};
const branchSnapshot = () => evalJS(`Array.from(document.querySelectorAll('.vgn-branch')).map((b) => ({
  label: b.querySelector('.vgn-branch-head b').textContent.trim(),
  qty: b.querySelector('[data-branch-qty]').value,
  ids: Array.from(b.querySelectorAll('[data-casting-weight]')).map((x) => x.dataset.castingWeight),
  summary: b.querySelector('[data-qty-summary]').textContent,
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
const clickDeleteLastCastingByBranch = (label) => evalJS(`(() => {
  const b = Array.from(document.querySelectorAll('.vgn-branch')).find((x) => x.querySelector('.vgn-branch-head b').textContent.trim() === ${JSON.stringify(label)});
  if (!b) throw new Error('no branch ' + ${JSON.stringify(label)});
  const d = b.querySelector('.vgn-castings-details'); if (d) d.open = true;
  const rows = b.querySelectorAll('.vgn-casting-row');
  const row = rows[rows.length - 1];
  if (!row) throw new Error('no casting row in ' + ${JSON.stringify(label)});
  row.querySelector('[data-del-casting]').click();
  return true;
})()`);
const setFirstCastingWeight = (value) => evalJS(`(() => {
  const inp = document.querySelector('[data-casting-weight]');
  const d = inp.closest('details'); if (d) d.open = true;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, ${JSON.stringify(String(value))});
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
const globalCastingWeights = () => evalJS(`Array.from(document.querySelectorAll('[data-casting-weight]')).map((x) => x.value)`);
const run = async (code) => evalJS(code);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await nav('calculators/vertical_gating');
  await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`);
  await reload();
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await wait(300);
  await enterFree();

  // 统一产品重量 + 默认数量
  check('P1 默认统一模式：产品重量 0.7，两分支各 1 件，逐件输入折叠',
    (await evalJS(`document.getElementById('vgn_productWeightField').hidden === false`))
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.7'
    && (await branchSnapshot()).map((b) => b.qty).join(',') === '1,1'
    && (await evalJS(`Array.from(document.querySelectorAll('.vgn-castings-details')).every((d) => !d.open)`)));
  await setInput('#vgn_productWeight', '0.8');
  await waitFor(`document.querySelector('.vgn-kpis').textContent.includes('1.6') && Array.from(document.querySelectorAll('[data-casting-weight]')).every((x) => x.value === '0.8')`, 5000, 'product weight updates all');
  check('P2 修改产品重量批量更新全部 Casting，总数不变',
    (await run(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 2
    && (await text('.vgn-kpis')).includes('1.6')
    && (await globalCastingWeights()).every((x) => x === '0.8'));
  await setInput('#vgn_productWeight', '0');
  await waitFor(`!document.getElementById('vgn_productWeightError').hidden`, 4000, 'invalid product weight error');
  check('P2b 产品重量 0 被拒绝，已有 Casting 重量不被覆盖',
    (await globalCastingWeights()).every((x) => x === '0.8')
    && (await text('.vgn-kpis')).includes('1.6')
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.8');
  await setInput('#vgn_productWeight', '0.7');
  await waitFor(`document.querySelector('.vgn-kpis').textContent.includes('1.4') && Array.from(document.querySelectorAll('[data-casting-weight]')).every((x) => x.value === '0.7')`, 5000, 'back to 0.7');

  // 数量：4 / 2 / 6
  await setQtyByLabel('R1·L1·B1', 4);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 5`, 5000, '4 in L1 branch');
  const firstFour = (await branchSnapshot()).find((b) => b.label === 'R1·L1·B1').ids;
  check('P3 单 Branch 多件：4 件 × 0.7 = 2.8 kg，结果和图同步',
    firstFour.length === 4
    && (await branchSnapshot()).find((b) => b.label === 'R1·L1·B1').summary.includes('2.8')
    && (await run(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 5);
  await setQtyByLabel('R1·L1·B1', 6);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 7`, 5000, 'increase to 6');
  const six = (await branchSnapshot()).find((b) => b.label === 'R1·L1·B1').ids;
  check('P4 增加数量保留原 Casting ID，只新增缺少记录',
    six.slice(0, 4).join(',') === firstFour.join(',') && six.length === 6);
  await setQtyByLabel('R1·L1·B1', 4);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 5`, 5000, 'decrease back to 4');
  const reduced = (await branchSnapshot()).find((b) => b.label === 'R1·L1·B1').ids;
  check('P5 减少数量保留剩余 Casting ID 与对应 Ingate',
    reduced.join(',') === firstFour.join(',') && reduced.length === 4);

  await setQtyByLabel('R1·L2·B1', 2);
  await clickAllIndex('[data-add-branch]', 0);
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 3`, 4000, 'third branch');
  check('P6 统一模式下新建 Branch 默认 1 件', (await branchSnapshot()).some((b) => b.label === 'R1·L1·B2' && b.qty === '1' && b.ids.length === 1));
  await setQtyByLabel('R1·L1·B2', 6);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12 && document.querySelector('.vgn-kpis').textContent.includes('8.4')`, 6000, '12 castings / 8.4 kg');
  const snap12 = await branchSnapshot();
  check('P7 多 Branch 不同数量独立：4/2/6，总重 8.4 kg',
    snap12.find((b) => b.label === 'R1·L1·B1').qty === '4'
    && snap12.find((b) => b.label === 'R1·L2·B1').qty === '2'
    && snap12.find((b) => b.label === 'R1·L1·B2').qty === '6'
    && (await text('.vgn-kpis')).includes('12件')
    && (await text('.vgn-kpis')).includes('8.4'));
  check('P8 结构图、逐件输入、结果表数量一致',
    (await run(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 12
    && (await run(`document.querySelectorAll('[data-casting-weight]').length`)) === 12
    && (await run(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 12);
  await shot('quantity_12');

  // 产品重量更新后 Casting ID 不变
  const idsBeforeWeight = await run(`Array.from(document.querySelectorAll('[data-casting-weight]')).map((x) => x.dataset.castingWeight).join(',')`);
  await setInput('#vgn_productWeight', '0.8');
  await waitFor(`document.querySelector('.vgn-kpis').textContent.includes('9.6') && Array.from(document.querySelectorAll('[data-casting-weight]')).every((x) => x.value === '0.8')`, 5000, '0.8 × 12');
  check('P9 修改产品重量不重建 Casting，全部 0.8 kg / 9.6 kg',
    (await run(`Array.from(document.querySelectorAll('[data-casting-weight]')).map((x) => x.dataset.castingWeight).join(',')`)) === idsBeforeWeight
    && (await text('.vgn-kpis')).includes('9.6'));

  // 自动保存 + 刷新恢复
  await waitFor(`(() => { const d = JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}) || 'null'); return d && d.data.castings.length === 12 && d.data.castings.every((c) => c.weightKg === 0.8); })()`, 7000, 'draft 12 × 0.8');
  await reload();
  await enterFree();
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 8000, 'restored 12');
  check('P10 刷新恢复数量、重量与统一模式',
    (await branchSnapshot()).find((b) => b.label === 'R1·L1·B1').qty === '4'
    && (await branchSnapshot()).find((b) => b.label === 'R1·L1·B2').qty === '6'
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.8'
    && (await globalCastingWeights()).every((x) => x === '0.8'));

  // JSON 导出 / 导入
  await evalJS(`(() => {
    window.__qtyDownloads = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        const name = this.download;
        fetch(this.href).then((r) => r.text()).then((t) => window.__qtyDownloads.push({ name, text: t })).catch(() => {});
      }
      return orig.call(this);
    };
    return true;
  })()`);
  await click('#vgn_export');
  await waitFor(`window.__qtyDownloads && window.__qtyDownloads.length === 1`, 5000, 'export');
  const exported = JSON.parse((await run(`window.__qtyDownloads[0]`)).text);
  check('P11 导出仍是独立 Casting，不新增产品重量/模式字段',
    exported.data.castings.length === 12
    && !('productWeightKg' in exported.data) && !('weightMode' in exported.data));
  await importFile('qty_equal.json', JSON.stringify(exported));
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('已导入') && document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 7000, 'import equal');
  check('P12 等重 JSON 导入恢复统一模式', (await evalJS(`document.getElementById('vgn_productWeightField').hidden === false`)) && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.8');

  // 混合导入 + 刷新不被统一
  const mixedDoc = JSON.parse(JSON.stringify(exported));
  mixedDoc.data.castings[0].weightKg = 1.1;
  await importFile('qty_mixed.json', JSON.stringify(mixedDoc));
  await waitFor(`!document.getElementById('vgn_mixedPanel').hidden && document.getElementById('vgn_productWeightField').hidden`, 7000, 'mixed imported');
  check('P13 混合 JSON 导入保留逐件重量并进入混合模式',
    (await globalCastingWeights())[0] === '1.1'
    && (await globalCastingWeights()).filter((x) => x === '0.8').length === 11
    && (await text('.vgn-kpis')).includes('9.9')
    && (await run(`document.querySelector('#vgn_productWeightField').hidden`)));
  await waitFor(`(() => { const d = JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}) || 'null'); return d && d.data.castings.length === 12 && d.data.castings[0].weightKg === 1.1; })()`, 7000, 'draft mixed 1.1');
  await reload();
  await enterFree();
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 12`, 8000, 'mixed restored');
  check('P14 混合重量刷新后保持，不被自动统一',
    !(await run(`document.getElementById('vgn_mixedPanel').hidden`))
    && (await run(`document.getElementById('vgn_productWeightField').hidden`))
    && (await globalCastingWeights())[0] === '1.1'
    && (await globalCastingWeights()).filter((x) => x === '0.8').length === 11);
  await shot('mixed_mode');

  // 主动统一必须确认
  await evalJS(`(() => { window.__qtyConfirms = []; window.confirm = (m) => { window.__qtyConfirms.push(m); return true; }; return true; })()`);
  await setInput('#vgn_unifyWeight', '0.9');
  await click('#vgn_unifyWeights');
  await waitFor(`document.getElementById('vgn_productWeightField').hidden === false && document.getElementById('vgn_mixedPanel').hidden === true && document.querySelector('.vgn-kpis').textContent.includes('10.8')`, 7000, 'unify');
  const unifyMsg = await run(`window.__qtyConfirms[0] || ''`);
  check('P15 混合转统一有明确数量/目标重量确认，确认后全部更新',
    /12/.test(unifyMsg) && /0\.9/.test(unifyMsg)
    && (await globalCastingWeights()).every((x) => x === '0.9')
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.9');

  // 固定面积引用待删除 Ingate → 阻止数量减少
  await click('#vgn_addFixed');
  await setInput('[data-fa-kind]', 'ingate');
  const opts = await run(`Array.from(document.querySelector('[data-fa-target]').options).map((o) => ({ value: o.value, text: o.textContent }))`);
  const lastOpt = opts[opts.length - 1];
  await setInput('[data-fa-target]', lastOpt.value);
  const castLabel = String(lastOpt.text).split(' · ')[0];
  const branchLabel = castLabel.replace(/·C\d+$/, '');
  const fixedId = await run(`document.querySelector('[data-fixed-row]').dataset.fixedRow`);
  const qtyBefore = (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty;
  const otherBranchesBefore = (await branchSnapshot()).filter((b) => b.label !== branchLabel);
  const gatesBefore = await run(`document.querySelectorAll('#vgn_gates tbody tr').length`);
  const castingRowsBefore = await run(`document.querySelectorAll('.vgn-casting-row').length`);
  const diagramIngatesBefore = await run(`document.querySelectorAll('#vgn_diagram .vgn-ingate-node').length`);
  await setQtyByLabel(branchLabel, Number(qtyBefore) - 1);
  await waitFor(`document.getElementById('vgn_formError').textContent.includes(${JSON.stringify(fixedId)})`, 5000, 'fixed block');
  check('P16 固定面积引用待删 Ingate 时阻断数量减少，约束保留',
    (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty === qtyBefore
    && (await run(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === gatesBefore
    && (await run(`document.querySelectorAll('.vgn-fixed-row').length`)) === 1
    && (await text('#vgn_formError')).includes(fixedId));
  await shot('fixed_block');

  // 逐件 ✕ 删除同一被引用 Casting：必须同样阻断，且不得触发确认
  const confirmsBeforeBlockedDelete = await run(`window.__qtyConfirms.length`);
  // 清掉上一步数量阻断留下的提示，确保随后捕获的是“逐件删除”自己的阻断路径。
  await evalJS(`(() => { const e = document.getElementById('vgn_formError'); e.textContent = ''; e.hidden = true; return true; })()`);
  await clickDeleteLastCastingByBranch(branchLabel);
  await waitFor(`document.getElementById('vgn_formError').textContent.includes(${JSON.stringify(fixedId)}) && document.getElementById('vgn_formError').textContent.includes(${JSON.stringify(lastOpt.value)})`, 4000, 'casting delete block message');
  check('P16a 逐件删除被固定面积引用的 Casting 被阻止，Cast/Ingate/约束不变',
    (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty === qtyBefore
    && (await run(`document.querySelectorAll('.vgn-casting-row').length`)) === castingRowsBefore
    && (await run(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === gatesBefore
    && (await run(`document.querySelectorAll('#vgn_diagram .vgn-ingate-node').length`)) === diagramIngatesBefore
    && (await run(`document.querySelectorAll('.vgn-fixed-row').length`)) === 1
    && (await evalJS(`document.querySelector('[data-fa-target]').value`)) === lastOpt.value
    && (await text('#vgn_formError')).includes(fixedId)
    && (await text('#vgn_formError')).includes(lastOpt.value)
    && (await run(`window.__qtyConfirms.length`)) === confirmsBeforeBlockedDelete);
  await shot('casting_delete_block');

  // 改绑到不受影响的 Ingate 后，原 Casting 可正常 ✕ 删除
  await setInput('[data-fa-target]', opts[0].value);
  const confirmsBeforeNormalDelete = await run(`window.__qtyConfirms.length`);
  await clickDeleteLastCastingByBranch(branchLabel);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === ${gatesBefore - 1}`, 6000, 'delete after retarget');
  check('P17 改绑后原 Casting 可正常逐件删除，固定约束与其他分支不变',
    (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty === String(Number(qtyBefore) - 1)
    && (await run(`document.querySelectorAll('.vgn-fixed-row').length`)) === 1
    && (await run(`document.getElementById('vgn_formError').hidden`)) === true
    && (await run(`window.__qtyConfirms.length`)) === confirmsBeforeNormalDelete + 1
    && JSON.stringify((await branchSnapshot()).filter((b) => b.label !== branchLabel)) === JSON.stringify(otherBranchesBefore));

  // 未引用固定面积的剩余 Casting 仍可通过数量调整减少
  await setQtyByLabel(branchLabel, Number(qtyBefore) - 2);
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === ${gatesBefore - 2}`, 6000, 'quantity reduce after retarget');
  check('P17b 改绑后数量调整仍正常，固定约束保留',
    (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty === String(Number(qtyBefore) - 2)
    && (await run(`document.querySelectorAll('.vgn-fixed-row').length`)) === 1
    && (await run(`document.getElementById('vgn_formError').hidden`)) === true);

  // 数量 0：不生成 Casting / Ingate，结构进入缺少输入
  await setQtyByLabel(branchLabel, 0);
  await waitFor(`Array.from(document.querySelectorAll('.vgn-branch')).find((b) => b.querySelector('.vgn-branch-head b').textContent.trim() === ${JSON.stringify(branchLabel)})?.querySelectorAll('[data-casting-weight]').length === 0`, 6000, 'zero castings');
  check('P18 数量 0 不生成铸件/内浇口，分支保留且结果转为缺少输入',
    (await branchSnapshot()).find((b) => b.label === branchLabel)?.qty === '0'
    && (await branchSnapshot()).find((b) => b.label === branchLabel)?.ids.length === 0
    && (await text('.vgn-overall')).includes('缺少输入'));

  // 全部 Casting 删除后产品重量不得伪造
  await click('[data-del-fa]');
  await waitFor(`document.querySelectorAll('.vgn-fixed-row').length === 0`, 3000, 'remove fixed before empty');
  const labels = (await branchSnapshot()).map((b) => b.label);
  for (const label of labels) {
    if ((await branchSnapshot()).find((b) => b.label === label)?.qty !== '0') await setQtyByLabel(label, 0);
  }
  await waitFor(`document.querySelectorAll('[data-casting-weight]').length === 0`, 6000, 'all castings removed');
  check('P19 全部 Casting 删除后产品重量按空处理，不虚构持久化重量',
    (await evalJS(`document.getElementById('vgn_productWeightField').hidden === false`))
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === ''
    && (await evalJS(`document.getElementById('vgn_mixedPanel').hidden`))
    && (await branchSnapshot()).length === 3);
  await shot('empty_weight');
  check('P20 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
