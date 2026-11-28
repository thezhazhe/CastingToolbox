// ============================================================
// 垂直造型线自由结构 · 全浇注系统尺寸推荐 UI 验收
// 覆盖：P/D/M 三种方式、四类节点、正式/参考、父级阻断、
//       缺失输入、警告聚合、F9统一、F8/F9报警、固定面积只读、
//       目标速度、系统/几何刷新、桌面/390/暗色。
// 用法: node scripts/browser_vertical_network_recommend.mjs
// ============================================================
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9256;
const URL = 'http://localhost:8090/';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_recommend';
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
    exceptions.push((m.params.exceptionDetails.exception?.description) || m.params.exceptionDetails.text);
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
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 220); }
    await wait(150);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 3).join(' / ') || '无'}`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setSelect = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const screenshot = async (name) => {
  await evalJS(`document.querySelector('#vgn_recommend')?.scrollIntoView({ block: 'start' }); true`);
  await wait(150);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${SHOT}/rec_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 rec_${name}.png`);
};

const settings = (overrides = {}) => ({
  material: '灰铸铁', system: 'pressurized', position: 'top', wallMm: 20, t: 4,
  moldSpeed: 480, yieldRate: 0.7, sIngate: 3, mIngate: 0.5, mRunner: 0.7, cbMm: null,
  ...overrides,
});

/** 两层、一条 Runner、每层一个 Branch；用于 P/D/M 基本展示。 */
const twoLayerNetwork = (system = 'pressurized', overrides = {}) => ({
  version: 1,
  settings: settings({ system, ...overrides }),
  layers: [{ id: 'L1', index: 1, aMm: 135 }, { id: 'L2', index: 2, aMm: 260 }],
  runners: [{ id: 'R1', label: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }, { id: 'S2', runnerId: 'R1', layerId: 'L2' }],
  branches: [{ id: 'B1', segmentId: 'S1' }, { id: 'B2', segmentId: 'S2' }],
  castings: [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }, { id: 'C2', branchId: 'B2', weightKg: 0.7 }],
  ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }, { id: 'I2', branchId: 'B2', castingId: 'C2' }],
  fixedAreas: [],
});

/** 底部 F1 H 无效：父级阻断。 */
const blockedNetwork = () => {
  const net = {
    version: 1,
    settings: settings({ system: 'decompressed', position: 'bottom', cbMm: 300 }),
    layers: [
      { id: 'L1', index: 1, aMm: 400 },
      { id: 'L2', index: 2, aMm: 300 },
      { id: 'L3', index: 3, aMm: 100 },
    ],
    runners: [{ id: 'R1' }],
    segments: [], branches: [], castings: [], ingates: [],
    fixedAreas: [{ id: 'FA-BLOCK', targetKind: 'branch', targetId: 'B3', geometryMm2: 100 }],
  };
  for (let i = 1; i <= 3; i++) {
    net.segments.push({ id: `S${i}`, runnerId: 'R1', layerId: `L${i}` });
    net.branches.push({ id: `B${i}`, segmentId: `S${i}` });
    net.castings.push({ id: `C${i}`, branchId: `B${i}`, weightKg: 0.7 });
    net.ingates.push({ id: `I${i}`, branchId: `B${i}`, castingId: `C${i}` });
  }
  return net;
};

/** 混合式 H 小、两个重 gate：触发 Branch 合计诊断。 */
const mixedWarningNetwork = () => ({
  version: 1,
  settings: settings({ system: 'mixed', t: 4, sIngate: 3, mIngate: 0.5 }),
  layers: [{ id: 'L1', index: 1, aMm: 20 }],
  runners: [{ id: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: [{ id: 'B1', segmentId: 'S1' }],
  castings: [{ id: 'C1', branchId: 'B1', weightKg: 2 }, { id: 'C2', branchId: 'B1', weightKg: 2 }],
  ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }, { id: 'I2', branchId: 'B1', castingId: 'C2' }],
  fixedAreas: [],
});

/** 混合式单口面积超过独立 Branch F8：只应进入开发诊断。 */
const mixedAreaNetwork = () => ({
  version: 1,
  settings: settings({ system: 'mixed', t: 4, sIngate: 3, mIngate: 0.5 }),
  layers: [{ id: 'L1', index: 1, aMm: 20 }],
  runners: [{ id: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: [{ id: 'B1', segmentId: 'S1' }],
  castings: [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }],
  ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }],
  fixedAreas: [],
});


/** 自动 M 且风险速度超目标、设计速度不超目标的边界。 */
const autoRiskNetwork = () => ({
  version: 1,
  settings: settings({ system: 'pressurized', t: 4, sIngate: 3, mIngate: null }),
  layers: [{ id: 'L1', index: 1, aMm: 700 }],
  runners: [{ id: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: [{ id: 'B1', segmentId: 'S1' }],
  castings: [{ id: 'C1', branchId: 'B1', weightKg: 0.7 }],
  ingates: [{ id: 'I1', branchId: 'B1', castingId: 'C1' }],
  fixedAreas: [],
});

const emptyNetwork = () => ({
  version: 1,
  settings: settings(),
  layers: [{ id: 'L1', index: 1, aMm: 135 }],
  runners: [{ id: 'R1' }],
  segments: [{ id: 'S1', runnerId: 'R1', layerId: 'L1' }],
  branches: [{ id: 'B1', segmentId: 'S1' }],
  castings: [], ingates: [], fixedAreas: [],
});

const loadNetwork = async (network) => {
  // 草稿信封的 data 是输入数据，不含 network.version；
  // version 只在 hydrateNetwork 时补回。
  const data = { ...network };
  delete data.version;
  const doc = {
    schema: 'casting-toolbox.vertical-network', schemaVersion: 1,
    savedAt: new Date().toISOString(), data,
  };
  await evalJS(`localStorage.setItem(${JSON.stringify(DRAFT_KEY)}, ${JSON.stringify(JSON.stringify(doc))}); true`);
  await send('Page.reload');
  await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await wait(250);
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_recommend')`, 7000, 'recommendation view');
  await wait(250);
};

const snapshot = () => evalJS(`(() => {
  const rows = (sel) => Array.from(document.querySelectorAll(sel));
  return {
    text: document.querySelector('#vgn_recommend')?.innerText || '',
    runners: rows('[data-rec-runner]').length,
    segments: rows('[data-rec-segment]').length,
    branches: rows('[data-rec-branch]').length,
    gates: rows('[data-rec-ingate]').length,
    warnings: rows('[data-rec-warning]').map((x) => x.innerText),
    fixed: rows('[data-rec-fixed]').length,
    badges: rows('.vgn-rec-badge').map((x) => x.textContent.trim()),
    gateTexts: rows('[data-rec-ingate]').map((x) => x.innerText),
    recHtml: document.querySelector('#vgn_recommend')?.innerHTML.slice(0, 500) || '',
  };
})()`);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await nav('calculators/vertical_gating');
  await loadNetwork(twoLayerNetwork('pressurized'));

  const p = await snapshot();
  check('U01 加压式：推荐区显示 Runner/Segment/Branch/Ingate 四类',
    p.runners === 1 && p.segments === 2 && p.branches === 2 && p.gates === 2);
  check('U02 正式推荐与工程参考可区分', p.badges.includes('正式推荐') && p.badges.includes('工程参考'));
  check('U03 推荐区展示面积和清晰截面尺寸，不显示公式',
    p.text.includes('mm²') && p.text.includes('上') && p.text.includes('高') && !p.text.includes('mUsed') && !p.text.includes('F4='));
  check('U04 推荐区不展示内部中间量或候选结果',
    !p.text.includes('mUsed') && !p.text.includes('候选') && !p.text.includes('M='));
  await screenshot('pressurized');

  await loadNetwork(twoLayerNetwork('decompressed'));
  const d = await snapshot();
  check('U04 减压式：显示 F1/F2/F3、F8、统一 F9',
    d.segments === 2 && d.branches === 2 && d.gates === 2
      && d.text.includes('F9 尺寸') && d.gateTexts.every((x) => x.includes('厚3')));
  check('U05 减压 F9 同一 Runner 内统一尺寸',
    d.gateTexts.length === 2 && new Set(d.gateTexts.map((x) => x.replace(/R1·L[12]·B[12]·C1/, ''))).size === 1);
  await screenshot('decompressed');

  await loadNetwork(twoLayerNetwork('mixed'));
  const m = await snapshot();
  check('U06 混合式：管道与各层 Ingate 均显示，整体为工程参考',
    m.runners === 1 && m.segments === 2 && m.branches === 2 && m.gates === 2
      && m.badges.includes('工程参考'));
  await screenshot('mixed');

  await loadNetwork(blockedNetwork());
  const b = await snapshot();
  check('U07 父级 BLOCKED：只显示 Runner 阻断，不泄漏子级尺寸',
    b.runners === 1 && b.segments === 0 && b.branches === 0 && b.gates === 0
      && b.badges.includes('已阻断') && !b.text.includes('上8')
      && b.fixed === 1 && b.text.includes('上游已阻断'));
  await screenshot('blocked');

  await loadNetwork(emptyNetwork());
  const e = await snapshot();
  check('U08 缺少输入不展示虚假尺寸',
    e.gates === 0 && !e.text.includes('mm²') && (e.text.includes('缺少') || e.text.includes('暂不')));
  await screenshot('missing');

  await loadNetwork(mixedWarningNetwork());
  const w = await snapshot();
  check('U09 混合 F8/F9 面积关系不再作为普通警告；Branch 独立容量可见',
    w.warnings.length === 0 && !w.text.includes('大于上游 F8') && !w.text.includes('面积合计')
      && w.text.includes('简化容量足够'));
  await evalJS(`(() => { const d=document.querySelector('#vgn_devDetails'); if (d) d.open=true; return true; })()`);
  const devWarn = await text('#vgn_devDetails');
  check('U09b 开发者折叠区可查看并联口面积/F8信息，并注明不是限流判据',
    devWarn.includes('ΣIngate') && (devWarn.includes('不是限流') || devWarn.includes('not a choke')));
  await loadNetwork(mixedAreaNetwork());
  const wa = await snapshot();
  check('U09c 单口面积>F8 不产生普通警告，仍显示独立 Branch 工程参考',
    wa.warnings.length === 0 && !wa.text.includes('大于上游 F8')
      && wa.text.includes('工程参考') && wa.text.includes('简化容量足够'));
  await evalJS(`(() => { const d=document.querySelector('#vgn_devDetails'); if (d) d.open=true; return true; })()`);
  const devArea = await text('#vgn_devDiagnostics');
  check('U09d 单口面积关系保留在开发诊断，并注明不等于实际节流',
    devArea.includes('MIXED_F9_GT_F8')
      && (devArea.includes('不等于实际节流') || devArea.includes('does not prove choking')));
  await screenshot('mixed_warnings');

  const fixedNet = twoLayerNetwork('decompressed');
  fixedNet.fixedAreas = [{ id: 'FA1', targetKind: 'branch', targetId: 'B1', geometryMm2: 100 }];
  await loadNetwork(fixedNet);
  const fixedBefore = await snapshot();
  check('U10 固定面积只读对照，不自动改写',
    fixedBefore.fixed === 1 && fixedBefore.text.includes('固定 100 mm²')
      && (await evalJS(`document.querySelector('[data-fa-geometry="FA1"]')?.value`)) === '100');

  await loadNetwork(twoLayerNetwork('pressurized', { material: '铜合金' }));
  const cu = await snapshot();
  check('U11 无目标速度材料不显示虚假通过',
    cu.gates > 0 && !cu.badges.includes('通过')
      && (cu.text.includes('无法校核目标') || cu.text.includes('高于手册上限')));

  await loadNetwork(autoRiskNetwork());
  const ar = await snapshot();
  check('U11b 自动 M：目标校核使用风险速度（设计速度未超、风险超时仍提示）',
    ar.gates === 1 && ar.text.includes('超出目标') && ar.text.includes('1.11'));

  await setSelect('#vgn_sys', 'decompressed');
  await waitFor(`document.querySelector('#vgn_recommend').innerText.includes('F9 尺寸')`, 6000, 'switch to decompressed');
  const switched = await text('#vgn_recommend');
  const switchedSys = await evalJS(`document.querySelector('#vgn_sys')?.value`);
  check('U12 切换浇注方式后推荐结果刷新',
    switched.includes('F9尺寸'),
    `sys=${switchedSys} tail=${switched.slice(-180)}`);

  const beforeGeom = await text('#vgn_recommend');
  await setInput('[data-layer-a="L1"]', '500');
  await wait(500);
  const afterGeom = await text('#vgn_recommend');
  check('U13 修改几何后推荐结果刷新', beforeGeom !== afterGeom);

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(400);
  const overflow = await evalJS(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const tableWrap = await evalJS(`(() => { const w = document.querySelector('#vgn_recommend .vgn-table-wrap'); return w ? { sw: w.scrollWidth, cw: w.clientWidth } : null; })()`);
  check('U14 390px 页面不横向撑破，推荐表在容器内',
    overflow <= 2 && !!tableWrap,
    `overflow=${overflow} table=${JSON.stringify(tableWrap)}`);
  await screenshot('mobile_390');
  await send('Emulation.clearDeviceMetricsOverride');
  await wait(250);
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(250);
  await evalJS(`document.documentElement.setAttribute('data-theme', 'dark'); true`);
  await wait(300);
  const dark = await evalJS(`(() => { const p = document.querySelector('.vgn-rec-panel'); const b = document.querySelector('.vgn-rec-badge'); return { theme: document.documentElement.getAttribute('data-theme'), bg: p ? getComputedStyle(p).backgroundColor : '', badge: b ? getComputedStyle(b).color : '' }; })()`);
  check('U15 暗色主题下推荐区可读', dark.theme === 'dark' && dark.bg !== 'rgb(255, 255, 255)' && !!dark.badge, JSON.stringify(dark));
  await screenshot('dark');
  await evalJS(`document.documentElement.setAttribute('data-theme', 'auto'); true`);

  check('U16 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
