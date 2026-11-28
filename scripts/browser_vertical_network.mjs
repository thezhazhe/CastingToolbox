// ============================================================
// 垂直造型线自由结构 · 浏览器验收（Batch 2/3）
// 覆盖：入口/默认示例/结构增删/独立重量/固定面积/状态/图节点定位/
//       手机宽度/返回旧默认模板/无页面异常。
// 用法: node scripts/browser_vertical_network.mjs
// ============================================================
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9247;
const URL = 'http://localhost:8090/';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn';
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
      if (r.ok) {
        const list = await r.json();
        const p = list.find((t) => t.type === 'page');
        if (p) return p.webSocketDebuggerUrl;
      }
    } catch (e) { /* noop */ }
    await wait(300);
  }
  throw new Error('CDP not reachable');
}

let server = null;
try { const r = await fetch(URL); if (!r.ok) throw new Error('no'); }
catch (e) { server = spawn(process.execPath, ['serve.js'], { cwd: ROOT, stdio: 'ignore' }); console.log('(serve.js 已启动)'); }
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
const waitFor = async (expr, ms = 7000, label = expr) => {
  const t0 = Date.now(); let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 200); }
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
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const p = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true; })()`);
const clickLast = (sel) => evalJS(`(() => { const a = document.querySelectorAll(${JSON.stringify(sel)}); const el = a[a.length - 1]; if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return true; })()`);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await nav('calculators/vertical_gating');
  await evalJS(`localStorage.removeItem('castingToolbox.verticalNetwork.draft'); true`);
  await send('Page.reload');
  await wait(700);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await wait(300);
  await waitFor(`document.getElementById('vgn_sys') && !document.getElementById('vg_summary')`, 6000, 'normal entry free structure');
  check('0.1 普通工具入口直接进入自由结构，不先显示旧默认模板',
    (await evalJS(`!!document.getElementById('vgn_sys') && !document.getElementById('vg_summary')`)));
  check('0.2 普通界面不再显示返回 DISA 默认模板入口',
    (await evalJS(`document.getElementById('vgn_toDefault').hidden === true`)));
  check('0.3 A/B/C 几何输入集中于自由结构区域，H 图在旁',
    (await evalJS(`!!document.querySelector('#vgn_pos')?.closest('.vgn-geometry-panel')`))
    && (await evalJS(`!!document.querySelector('#vgn_hGuide')?.closest('.vgn-geometry-panel')`))
    && (await evalJS(`document.querySelector('#vgn_layerStrip')?.closest('.section-card') === document.querySelector('#vgn_pos')?.closest('.section-card')`)));
  check('0.4 顶入 H 示意图显示 H=A', (await text('#vgn_hGuide')).includes('H=A'));

  // 旧默认模板仅保留在兼容路由，普通入口不再暴露。
  await nav('calculators/vertical_gating/legacy');
  await waitFor(`document.querySelector('[data-open-network]') && document.getElementById('vg_summary')`, 6000, 'legacy default view');
  check('1.1 旧默认兼容路由仍可计算', (await text('#vg_summary')).includes('单腔充型时间'));
  check('1.2 旧默认模板内部仍可进入自由结构', (await text('[data-open-network]')).includes('自由结构'));

  await click('[data-open-network]');
  await waitFor(`document.getElementById('vgn_sys') && document.querySelector('#vgn_summary .vgn-overall')`, 7000, 'network view');
  check('1.3 自由结构入口进入', (await text('.vgn-head h1')).includes('自由结构'));
  check('1.4 默认示例：2 层、1 流道、2 个 gate', (await evalJS(`document.querySelectorAll('.vgn-layer-chip').length`)) === 2
    && (await evalJS(`document.querySelectorAll('.vgn-runner-card').length`)) === 1
    && (await evalJS(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 2);
  check('1.5 整体状态为未验证而不是假合格', (await text('.vgn-overall')).includes('整体状态') && (await text('.vgn-overall')).includes('未验证'));
  check('1.6 逐 gate 状态为正式计算', (await evalJS(`document.querySelectorAll('#vgn_gates .vgn-status-calculated').length`)) === 2);
  check('1.7 下游需求 1.4 kg / 0.333 kg/s', (await text('.vgn-kpis')).includes('1.4') && (await text('.vgn-kpis')).includes('0.333'));
  check('1.8 图由结构节点生成（含 Runner/Segment/Branch/Casting/Ingate）',
    (await evalJS(`document.querySelectorAll('#vgn_diagram [data-node^="R"]').length`)) >= 1
    && (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-branch-node').length`)) === 2
    && (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 2
    && (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-ingate-node').length`)) === 2);
  check('1.9 上游/F8-F9/F5-F7 限制明确显示', (await text('#vgn_limits')).includes('自由结构的上游') && (await text('#vgn_limits')).includes('F5/F6/F7'));
  check('1.10 统一产品重量与每分支数量已显示，逐件重量默认折叠',
    (await evalJS(`document.getElementById('vgn_productWeightField').hidden === false`))
    && (await evalJS(`document.getElementById('vgn_productWeight').value`)) === '0.7'
    && (await evalJS(`Array.from(document.querySelectorAll('[data-branch-qty]')).map(x => x.value).join(',')`)) === '1,1'
    && (await evalJS(`Array.from(document.querySelectorAll('.vgn-castings-details')).every(x => !x.open)`)));
  await shot('vgn_default');

  // 结构增删 + 独立重量：新分支在统一模式下默认 1 件
  await click('#vgn_addLayer');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 3`, 3000, '3 layers');
  check('2.1 增加层后每条流道自动获得 Segment', (await evalJS(`document.querySelectorAll('.vgn-segment').length`)) === 3);
  await clickLast('[data-add-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 3 && document.querySelectorAll('#vgn_gates tbody tr').length === 3`, 4000, '3 branches + default qty 1');
  check('2.2 新分支默认 1 件并进入独立计算与图', (await text('.vgn-kpis')).includes('2.1')
    && (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 3);
  await setInput('[data-casting-weight]', '2.0');
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 3 && document.querySelector('.vgn-kpis').textContent.includes('3.4')`, 4000, 'weight update');
  check('2.3 高级逐件重量独立驱动下游 G 重算并进入混合模式',
    (await text('.vgn-kpis')).includes('3.4')
    && (await evalJS(`document.getElementById('vgn_productWeightField').hidden`))
    && !(await evalJS(`document.getElementById('vgn_mixedPanel').hidden`)));
  await click('#vgn_addRunner');
  await waitFor(`document.querySelectorAll('.vgn-runner-card').length === 2`, 3000, '2 runners');
  check('2.4 第二条流道未被平均或合并', (await evalJS(`document.querySelectorAll('.vgn-runner-card').length`)) === 2
    && (await evalJS(`document.querySelectorAll('.vgn-runner-meta').length`)) === 2);
  await clickLast('.vgn-runner-card [data-add-branch]');
  await waitFor(`document.querySelectorAll('.vgn-runner-card:nth-child(2) .vgn-branch').length >= 1`, 3000, 'second runner branch');
  await clickLast('.vgn-runner-card:nth-child(2) [data-add-casting]');
  await waitFor(`document.querySelectorAll('#vgn_gates tbody tr').length === 4`, 4000, '4 gates');
  check('2.5 多流道不等结构仍分别汇总', (await text('.vgn-kpis')).includes('4') && (await evalJS(`document.querySelectorAll('.vgn-runner-meta').length`)) === 2);
  await shot('vgn_edited');

  // 删除是级联的：先删第二条流道，再删一个含铸件的分支
  await evalJS(`window.confirm = () => true; true`);
  await clickLast('[data-del-runner]');
  await waitFor(`document.querySelectorAll('.vgn-runner-card').length === 1 && document.querySelectorAll('#vgn_gates tbody tr').length === 3`, 4000, 'delete runner');
  check('2.6 删除流道会级联清理分支/铸件/图', (await evalJS(`document.querySelectorAll('.vgn-runner-card').length`)) === 1
    && (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 3);
  await clickLast('[data-del-branch]');
  await waitFor(`document.querySelectorAll('.vgn-branch').length === 2 && document.querySelectorAll('#vgn_gates tbody tr').length === 2`, 4000, 'delete branch');
  check('2.7 删除分支级联清理铸件与结果', (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === 2);
  check('2.8 空层缺失输入 → 整体 MISSING_INPUT', (await text('.vgn-overall')).includes('缺少输入'));
  await clickLast('[data-del-layer]');
  await waitFor(`document.querySelectorAll('.vgn-layer-chip').length === 2 && document.querySelectorAll('.vgn-segment').length === 2`, 4000, 'remove empty layer');
  check('2.9 删除空层后结构恢复可计算', (await text('.vgn-overall')).includes('未验证'));

  // 固定面积
  await click('#vgn_addFixed');
  await waitFor(`document.querySelectorAll('.vgn-fixed-row').length === 1 && document.querySelectorAll('#vgn_fixedResults tbody tr').length === 1`, 4000, 'fixed row');
  check('3.1 固定面积区分面积/理论可通过重量/实际分流',
    (await text('#vgn_fixedResults')).includes('固定面积')
    && (await text('#vgn_fixedResults')).includes('理论可通过重量')
    && (await text('#vgn_fixedResults')).includes('实际分流')
    && (await text('#vgn_fixedResults')).includes('校核结论与下一步')
    && (await text('#vgn_fixedResults')).includes('理论通过能力足够'));
  await setInput('[data-fa-geometry]', '1');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('不足')`, 4000, 'fixed short');
  check('3.2 固定面积不足报警且不自动修改面积', (await evalJS(`document.querySelector('[data-fa-geometry]').value`)) === '1'
    && (await text('#vgn_fixedResults')).includes('不足'));
  check('3.2b 固定截面不足 → 节点和整体 BLOCKED', (await text('#vgn_fixedResults')).includes('已阻断')
    && (await text('.vgn-overall')).includes('已阻断'));
  await setInput('[data-fa-geometry]', '1000');
  await waitFor(`!document.querySelector('#vgn_fixedResults').textContent.includes('不足')`, 4000, 'fixed sufficient');
  // 指定层段固定截面：必须使用该段自身 H，不能套用整条 Runner 的最小 H。
  await setInput('[data-fa-kind]', 'segment');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('某一层段')`, 4000, 'segment target');
  await setInput('[data-fa-geometry]', '1');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('已阻断')`, 4000, 'segment blocked');
  check('3.3 Segment 目标独立表达并进入 BLOCKED', (await text('#vgn_fixedResults')).includes('某一层段')
    && (await text('#vgn_fixedResults')).includes('已阻断')
    && (await text('.vgn-overall')).includes('已阻断'));
  await setInput('[data-fa-geometry]', '1000');
  await waitFor(`!document.querySelector('#vgn_fixedResults').textContent.includes('不足')`, 4000, 'segment sufficient');
  await setInput('[data-fa-limit-kind]', 'max');
  await waitFor(`document.querySelector('[data-fa-limit-area]') && !document.querySelector('[data-fa-limit-area]').disabled`, 3000, 'design limit');
  await setInput('[data-fa-limit-area]', '100');
  await waitFor(`document.querySelector('#vgn_fixedResults').textContent.includes('上限 100 mm²') && document.querySelector('#vgn_fixedResults').textContent.includes('✗')`, 4000, 'design limit shown');
  check('3.4 固定面积设计上限独立校核并进入 BLOCKED', await evalJS(`!document.getElementById('vgn_resultAlert').hidden`)
    && (await text('#vgn_fixedResults')).includes('✗') && (await text('.vgn-overall')).includes('已阻断'),
    await text('#vgn_resultAlert') + ' | ' + (await text('#vgn_fixedResults')).slice(0, 160));
  await click('[data-del-fa]');
  await waitFor(`document.querySelectorAll('.vgn-fixed-row').length === 0`, 3000, 'remove fixed');

  // 几何派生 H
  await setInput('#vgn_pos', 'bottom');
  await setInput('#vgn_cb', '100');
  await waitFor(`Array.from(document.querySelectorAll('.vgn-layer-h')).map(x => x.textContent).join('|').includes('H=85')`, 4000, 'bottom H');
  check('3.5 底入时 H 由 A 与 C 派生（135/260→85/210）',
    (await evalJS(`Array.from(document.querySelectorAll('.vgn-layer-h')).map(x => x.textContent).join('|')`)).includes('H=210'));
  check('3.6 底入时 B/C 输入与 H=A−C/2 图同区显示',
    (await evalJS(`document.getElementById('vgn_cbField').hidden === false`))
    && (await text('#vgn_hGuide')).includes('H=A−C/2')
    && (await text('#vgn_hGuide')).includes('C=产品+冒口总高')
    && (await evalJS(`!!document.querySelector('#vgn_hGuide svg')`)));

  // 图节点 -> 输入/结果定位
  await click('#vgn_diagram .vgn-casting-node');
  await waitFor(`document.querySelector('#vgn_focusNote').textContent.includes('已定位')`, 2500, 'focus note');
  check('4.1 点击结构节点定位输入并高亮普通推荐结果', (await evalJS(`document.querySelectorAll('.vgn-casting-row.is-focus').length`)) >= 1
    && (await evalJS(`document.querySelectorAll('#vgn_recommend .vgn-rec-row.is-focus').length`)) >= 1);

  // 语言切换：状态保留、重绘不丢结构，旧默认视图监听器不得误触发
  const castBeforeLang = await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`);
  await click('[data-lang="en-US"]');
  await waitFor(`document.querySelector('.vgn-head h1').textContent.includes('free structure')`, 4000, 'English redraw');
  check('4.2 语言切换保留自由结构编辑状态', (await evalJS(`document.querySelectorAll('#vgn_diagram .vgn-casting-node').length`)) === castBeforeLang
    && (await evalJS(`document.querySelectorAll('#vgn_gates tbody tr').length`)) === 2);
  await click('[data-lang="zh-CN"]');
  await waitFor(`document.querySelector('.vgn-head h1').textContent.includes('自由结构')`, 4000, 'Chinese redraw');

  // 减压/混合安全状态
  await setInput('#vgn_sys', 'decompressed');
  await waitFor(`document.querySelector('#vgn_gates').textContent.includes('未验证')`, 5000, 'decompressed');
  check('5.1 自由减压不产生正式 gate/F8/F9', (await evalJS(`document.querySelectorAll('#vgn_gates .vgn-status-calculated').length`)) === 0
    && (await text('#vgn_limits')).includes('F8/F9'));
  check('5.2 自由减压整体仍为未验证', (await text('.vgn-overall')).includes('未验证'));
  await setInput('#vgn_sys', 'mixed');
  await waitFor(`document.querySelectorAll('#vgn_gates .vgn-status-calculated').length > 0`, 5000, 'mixed gates');
  check('5.3 混合 gate 可按加压式逐件计算，但整体未验证', (await text('.vgn-overall')).includes('未验证')
    && (await text('#vgn_limits')).includes('混合式') && (await text('#vgn_limits')).includes('F8'));
  await shot('vgn_decomp_mixed');

  // 手机宽度（内容可横滚，页面本身不撑宽）
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(500);
  const overflow = await evalJS(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  check('6.1 手机端页面不横向撑破（结构图容器内部滚动）', overflow <= 2, `overflow=${overflow}`);
  check('6.2 手机端结构图保留自然宽度并可横向滚动', await evalJS(`document.querySelector('.vgn-diagram-wrap svg').getBoundingClientRect().width >= 1000 && document.querySelector('.vgn-diagram-wrap').scrollWidth > document.querySelector('.vgn-diagram-wrap').clientWidth`));
  check('6.2b 手机端 H 示意图保持可读尺寸，并在自身容器内滚动', await evalJS(`(() => {
    const g = document.querySelector('#vgn_hGuide');
    const s = g?.querySelector('svg');
    return !!g && !!s && s.getBoundingClientRect().width >= 600
      && g.scrollWidth > g.clientWidth;
  })()`));
  await shot('vgn_mobile');
  await send('Emulation.clearDeviceMetricsOverride');
  await wait(300);

  // 暗色主题：结构图/卡片不残留白底
  await evalJS(`document.documentElement.setAttribute('data-theme', 'dark'); true`);
  await wait(300);
  const darkFill = await evalJS(`getComputedStyle(document.querySelector('.vgn-canvas')).fill`);
  check('6.3 暗色主题下结构图使用主题底色', !/255,\s*255,\s*255/.test(darkFill) && darkFill !== 'none', darkFill);
  check('6.3b 暗色主题下 H 示意图仍存在且可读', await evalJS(`!!document.querySelector('#vgn_hGuide svg') && document.querySelector('#vgn_hGuide').textContent.includes('H = A − C/2')`));
  await shot('vgn_dark');
  await evalJS(`document.documentElement.setAttribute('data-theme', 'auto'); true`);

  // 返回默认模板
  await click('#vgn_toDefault');
  await waitFor(`document.getElementById('vg_summary') && document.querySelector('[data-open-network]')`, 5000, 'back to default');
  check('7.1 可返回旧 DISA 默认模板且结果仍可计算', (await text('#vg_summary')).includes('单腔充型时间')
    && (await evalJS(`document.querySelectorAll('#vg_gates .rrow').length`)) >= 3);
  check('7.2 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
