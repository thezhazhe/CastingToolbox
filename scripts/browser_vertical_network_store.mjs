// ============================================================
// 自由结构 · 本地草稿 / JSON 导出 / JSON 导入 浏览器验收
// 覆盖：自动保存、刷新恢复、真实下载截获、成功导入、失败保护、
//       损坏本地草稿保留、版本拒绝、清除损坏草稿。
// 用法: node scripts/browser_vertical_network_store.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9248;
const URL = 'http://localhost:8090/';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_store';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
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
const reload = async () => { await send('Page.reload'); await wait(800); };
const waitFor = async (expr, ms = 6000, label = expr) => {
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
  writeFileSync(`${SHOT}/${String(shotN).padStart(2, '0')}_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 ${name}.png`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const setSelect = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; })()`);
const storage = () => evalJS(`localStorage.getItem(${JSON.stringify(DRAFT_KEY)})`);
const setStorage = (raw) => evalJS(`localStorage.setItem(${JSON.stringify(DRAFT_KEY)}, ${JSON.stringify(raw)}); true`);
const importFile = (name, body) => evalJS(`(() => { const input = document.getElementById('vgn_importFile'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: 'application/json' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const enterFree = async () => {
  const already = await evalJS(`!!document.getElementById('vgn_sys')`);
  if (!already) {
    await waitFor(`document.querySelector('[data-open-network]')`, 5000, 'default entry');
    await click('[data-open-network]');
  }
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_saveState')`, 6000, 'free view');
};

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
  check('P1 无草稿时正常进入示例，并显示保存/导入导出入口',
    (await text('#vgn_sampleNotice')).includes('示例结构')
    && (await evalJS(`!!document.getElementById('vgn_export') && !!document.getElementById('vgn_importBtn')`)));
  check('P2 初次进入未保存示例前的状态明确', (await text('#vgn_saveState')).includes('编辑后自动保存'));

  // 自动保存（结构重量 + 材料 + 时间）
  await setSelect('#vgn_mat', '铝合金');
  await setInput('#vgn_t', '5');
  await setInput('[data-casting-weight]', '1.1');
  await waitFor(`document.querySelector('#vgn_saveState').textContent.includes('已自动保存')`, 5000, 'autosave state');
  const draftRaw = await storage();
  const draft = JSON.parse(draftRaw || '{}');
  check('P3 编辑后自动保存到本地草稿（材料/时间/重量）',
    draft.schema === 'casting-toolbox.vertical-network' && draft.schemaVersion === 1
      && draft.data.settings.material === '铝合金' && draft.data.settings.t === 5
      && draft.data.castings[0].weightKg === 1.1);
  check('P4 草稿只含输入数据，不保存结果字段',
    !('result' in draft) && !('Fsingle' in draft.data) && !('H' in draft.data.settings));
  await shot('vgn_store_saved');

  // 刷新恢复
  await reload();
  await enterFree();
  await waitFor(`document.querySelector('[data-casting-weight]').value === '1.1'`, 6000, 'restored weight');
  check('P5 刷新后恢复重量并注明本地草稿来源',
    (await text('#vgn_sampleNotice')).includes('已恢复')
    && (await text('#vgn_storageNotice')).includes('已恢复'));
  check('P6 恢复后结果重新计算（摘要存在）', (await text('#vgn_summary')).includes('整体状态'));

  // 导出：拦截真实下载链接并读取 Blob 内容
  await evalJS(`(() => {
    window.__vgnDownloads = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        const name = this.download;
        fetch(this.href).then((r) => r.text()).then((t) => window.__vgnDownloads.push({ name, text: t })).catch(() => {});
      }
      return orig.call(this);
    };
    return true;
  })()`);
  await click('#vgn_export');
  await waitFor(`window.__vgnDownloads && window.__vgnDownloads.length === 1`, 5000, 'download captured');
  const dl = await evalJS(`window.__vgnDownloads[0]`);
  const exported = JSON.parse(dl.text);
  check('P7 导出文件命名/schema/版本正确',
    /^垂直造型线自由结构_\d{8}_\d{4}\.json$/.test(dl.name)
      && exported.schema === 'casting-toolbox.vertical-network' && exported.schemaVersion === 1);
  check('P8 导出内容可回读且不含结果字段',
    exported.data.castings[0].weightKg === 1.1 && exported.data.settings.material === '铝合金'
      && exported.data.settings.t === 5 && !('result' in exported) && !('Fsingle' in exported.data));

  // 成功导入：修改重量后替换当前方案
  const importDoc = JSON.parse(JSON.stringify(exported));
  importDoc.data.castings[0].weightKg = 3.3;
  importDoc.savedAt = new Date().toISOString();
  await importFile('replace_ok.json', JSON.stringify(importDoc));
  await waitFor(`document.querySelector('[data-casting-weight]').value === '3.3'`, 6000, 'import applied');
  check('P9 成功导入后替换结构并重新计算',
    (await text('#vgn_storageNotice')).includes('已导入')
      && (await text('#vgn_summary')).includes('整体状态'));
  await waitFor(`JSON.parse(localStorage.getItem('${DRAFT_KEY}')).data.castings[0].weightKg === 3.3`, 5000, 'import saved');

  // 失败导入：当前方案必须保持
  const badDoc = JSON.parse(JSON.stringify(exported));
  badDoc.data.branches[1].id = badDoc.data.branches[0].id; // duplicate ID
  await importFile('duplicate.json', JSON.stringify(badDoc));
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('导入失败')`, 5000, 'import failure');
  check('P10 导入失败不替换当前方案或本地草稿',
    (await evalJS(`document.querySelector('[data-casting-weight]').value`)) === '3.3'
      && JSON.parse(await storage()).data.castings[0].weightKg === 3.3
      && (await text('#vgn_storageNotice')).includes('当前方案未改变'));

  // 保存失败必须明确提示，旧草稿不能被破坏
  await evalJS(`(() => { window.__vgnOrigSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === '${DRAFT_KEY}') throw new Error('quota'); return window.__vgnOrigSetItem.call(this, k, v); }; return true; })()`);
  await setInput('[data-casting-weight]', '3.4');
  await waitFor(`document.querySelector('#vgn_saveState').textContent.includes('保存失败')`, 5000, 'save failure state');
  check('P10b 保存失败有明确提示且旧草稿未被破坏',
    (await text('#vgn_saveState')).includes('保存失败')
      && JSON.parse(await storage()).data.castings[0].weightKg === 3.3);
  await evalJS(`Storage.prototype.setItem = window.__vgnOrigSetItem; true`);
  await setInput('[data-casting-weight]', '3.3');
  await waitFor(`document.querySelector('#vgn_saveState').textContent.includes('已自动保存')`, 5000, 'save recovery');

  // 损坏草稿：先离开自由结构（pagehide 会保存当前有效方案），再模拟外部损坏
  await click('#vgn_toDefault');
  await waitFor(`document.querySelector('[data-open-network]')`, 5000, 'back to default before corrupt test');
  await setStorage('{bad json');
  await reload();
  await enterFree();
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('损坏')`, 5000, 'corrupt notice');
  check('P11 损坏草稿显示警告，使用默认示例且不覆盖原始数据',
    (await text('#vgn_sampleNotice')).includes('示例结构')
      && (await storage()) === '{bad json'
      && !(await evalJS(`document.getElementById('vgn_clearDraft').hidden`)));
  await click('#vgn_clearDraft');
  await waitFor(`localStorage.getItem('${DRAFT_KEY}') === null`, 3000, 'clear corrupt');
  check('P12 清除损坏草稿后恢复可保存状态', (await text('#vgn_storageNotice')).includes('已清除'));

  // 不支持的版本：拒绝、不覆盖
  await click('#vgn_toDefault');
  await waitFor(`document.querySelector('[data-open-network]')`, 5000, 'back to default before version test');
  const future = JSON.parse(JSON.stringify(exported));
  future.schemaVersion = 99;
  await setStorage(JSON.stringify(future));
  await reload();
  await enterFree();
  await waitFor(`document.querySelector('#vgn_storageNotice').textContent.includes('不支持')`, 5000, 'unsupported version');
  const p13raw = await storage();
  const p13ver = (() => { try { return JSON.parse(p13raw).schemaVersion; } catch (e) { return 'parse-error'; } })();
  check('P13 不支持的版本被拒绝且原始草稿保留',
    p13ver === 99
      && (await text('#vgn_storageNotice')).includes('未被覆盖'), `version=${p13ver}(${typeof p13ver}) | raw=${String(p13raw).slice(0, 60)} | notice=${await text('#vgn_storageNotice')}`);
  await click('#vgn_clearDraft');
  await waitFor(`localStorage.getItem('${DRAFT_KEY}') === null`, 3000, 'clear unsupported');

  check('P14 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
