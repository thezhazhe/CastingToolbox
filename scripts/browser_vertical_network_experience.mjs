// ============================================================
// 248 自由结构体验优化验收
// 结构图同级 Branch 水平布局、统一命名、开发者折叠、
// Ingate 厚度自动/手动/恢复、保存恢复、材料建议。
// 用法: node scripts/browser_vertical_network_experience.mjs
// ============================================================
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9257;
const URL = 'http://localhost:8090/';
const DRAFT_KEY = 'castingToolbox.verticalNetwork.draft';
const SHOT = 'D:/CDXProject/_disa_tmp/shots';
const PROFILE = 'D:/CDXProject/_disa_tmp/edge_profile_vgn_experience';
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
const waitFor = async (expr, ms = 7000, label = expr) => {
  const t0 = Date.now(); let lastErr = '';
  while (Date.now() - t0 < ms) {
    try { if (await evalJS(expr)) return; } catch (e) { lastErr = String(e).slice(0, 220); }
    await wait(150);
  }
  throw new Error(`waitFor 超时: ${label} | ${lastErr || exceptions.slice(0, 3).join(' / ') || '无'}`);
};
const text = (sel) => evalJS(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? Array.from(e.textContent || '').filter(c => c.trim() !== '').join('') : ''; })()`);
const setInput = (sel, val) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(val))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
const click = (sel) => evalJS(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); el.click(); return true; })()`);
const screenshot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${SHOT}/exp_${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(`  📸 exp_${name}.png`);
};

const baseSettings = (overrides = {}) => ({
  material: '灰铸铁', system: 'pressurized', position: 'top', wallMm: 20, t: 4,
  moldSpeed: 480, yieldRate: 0.7, sIngate: null, mIngate: null, mRunner: 0.7, cbMm: null,
  ...overrides,
});

const layoutNetwork = () => {
  const layers = [{ id: 'L1', index: 1, aMm: 135 }, { id: 'L2', index: 2, aMm: 260 }];
  const runners = [{ id: 'R1', label: 'R1' }, { id: 'R2', label: 'R2' }];
  const segments = [], branches = [], castings = [], ingates = [];
  const segIds = new Map();
  const ensureSegment = (rid, layer) => {
    const sid = `${rid}-S${layer.index}`;
    if (!segIds.has(sid)) {
      segIds.set(sid, true);
      segments.push({ id: sid, runnerId: rid, layerId: layer.id });
    }
    return sid;
  };
  const add = (rid, layer, bi, weights) => {
    const sid = ensureSegment(rid, layer);
    const bid = `${sid}-B${bi}`;
    branches.push({ id: bid, segmentId: sid });
    weights.forEach((w, i) => {
      const cid = `${bid}-C${i + 1}`;
      castings.push({ id: cid, branchId: bid, weightKg: w });
      ingates.push({ id: `${bid}-I${i + 1}`, branchId: bid, castingId: cid });
    });
  };
  // R1 L1 两个同级 Branch，各带多个 Casting；L2 只一个 Branch。
  add('R1', layers[0], 1, [0.7, 0.7, 0.7]);
  add('R1', layers[0], 2, [0.7, 0.7]);
  add('R1', layers[1], 1, [0.7]);
  // R2 L1 两 Branch，L2 一 Branch。
  add('R2', layers[0], 1, [0.7, 0.7]);
  add('R2', layers[0], 2, [0.7]);
  add('R2', layers[1], 1, [0.7]);
  return {
    version: 1, settings: baseSettings(), layers, runners,
    segments, branches, castings, ingates, fixedAreas: [],
  };
};

const loadNetwork = async (network) => {
  // 先前页面若已编辑，pagehide 会保存旧草稿；先 reload 让它落盘并让新页面 edited=false，
  // 再写入目标草稿并 reload，避免旧页面在 pagehide 覆盖测试夹具。
  await send('Page.reload');
  await wait(700);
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
  await waitFor(`document.getElementById('vgn_sys') && document.getElementById('vgn_recommend')`, 7000, 'free view');
  await wait(250);
};

const val = async (sel) => evalJS(`document.querySelector(${JSON.stringify(sel)})?.value`);
const attr = async (sel, name) => evalJS(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(name)})`);
const bbox = async (sel) => evalJS(`(() => { const e=document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getBBox) return null; const b=e.getBBox(); return {x:b.x,y:b.y,w:b.width,h:b.height}; })()`);
const openDev = () => evalJS(`(() => { const d=document.querySelector('#vgn_devDetails'); if (d) d.open=true; return true; })()`);

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};

try {
  await send('Page.enable');
  await send('Page.navigate', { url: URL + '#/calculators/vertical_gating' });
  await wait(900);
  await loadNetwork(layoutNetwork());
  await evalJS(`document.querySelector('.vgn-key-process')?.scrollIntoView({ block: 'center' }); true`);
  await wait(250);
  await screenshot('key_process');
  check('D01 三步上手引导存在，并能跳到结构区', await evalJS(`document.querySelectorAll('[data-vgn-jump]').length === 3`));
  await click('[data-vgn-jump="vgn_step_structure"]');
  await wait(650);
  const jumpTop = await evalJS(`document.querySelector('#vgn_step_structure')?.getBoundingClientRect().top`);
  const jumpHash = await evalJS('location.hash');
  check('D02 引导跳转落到结构区，不改变路由', jumpTop != null && jumpTop >= -20 && jumpTop < 160
    && jumpHash.includes('#/calculators/vertical_gating'), `top=${jumpTop} hash=${jumpHash}`);
  await evalJS('window.scrollTo(0,0); true');
  check('D03 已恢复草稿时不再重复显示第二条恢复横幅', await evalJS(`document.querySelector('#vgn_sampleNotice')?.hidden === true`));

  // 1. 图形布局与命名
  const b11 = await bbox('[data-node="R1-S1-B1"] .vgn-branch-box');
  const b12 = await bbox('[data-node="R1-S1-B2"] .vgn-branch-box');
  const b21 = await bbox('[data-node="R1-S2-B1"] .vgn-branch-box');
  check('E01 同一 Segment 的 B1/B2 水平并列（y 相同，x 不同）',
    b11 && b12 && Math.abs(b11.y - b12.y) < 0.6 && Math.abs(b11.x - b12.x) > 40,
    JSON.stringify({ b11, b12 }));
  check('E02 不同 Layer 的 Branch 仍垂直排列', b11 && b21 && b21.y > b11.y + 20,
    JSON.stringify({ b11, b21 }));
  const castings = await evalJS(`Array.from(document.querySelectorAll('#vgn_diagram .vgn-casting')).map((e)=>{const b=e.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height};})`);
  let overlap = false;
  for (let i = 0; i < castings.length; i++) for (let j = i + 1; j < castings.length; j++) {
    const a = castings[i], b = castings[j];
    if (a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5) overlap = true;
  }
  check('E03 多 Runner/多 Branch/多 Casting 不重叠', !overlap, `castings=${castings.length}`);
  const diagramText = await text('#vgn_diagram');
  check('E04 图形命名统一为 R1·L1 / L1，不混用 R1层1/R1L1',
    diagramText.includes('R1·L1') && diagramText.includes('L1') && !diagramText.includes('R1层1') && !diagramText.includes('R1L1'));
  await evalJS(`(() => { const e=document.querySelector('[data-node="R1-S1-B1"]'); e?.dispatchEvent(new MouseEvent('click',{bubbles:true})); return true; })()`);
  await wait(200);
  check('E05 图形节点点击定位仍正常', await evalJS(`document.querySelectorAll('.is-focus').length > 0`));
  const topDirs = await evalJS(`Array.from(document.querySelectorAll('#vgn_diagram [data-flow-dir]')).map(x=>x.dataset.flowDir)`);
  check('E05b 顶入结构图的内浇口方向全部向下', topDirs.length > 0 && topDirs.every((x) => x === 'down'), JSON.stringify(topDirs));
  await screenshot('layout');

  // 2. 开发者信息默认折叠
  const devState = await evalJS(`(() => { const d=document.querySelector('#vgn_devDetails'); const g=document.querySelector('#vgn_gates'); return { dev:!!d, open:d?.open, gateRects:g?.getClientRects().length||0, gateDisplay:g?getComputedStyle(g).display:null, gateVisibility:g?.checkVisibility?.(), gateOffset:g?.offsetParent!==null, gateBox:g?JSON.stringify(g.getBoundingClientRect()):null, detailsAttr:d?.hasAttribute('open') }; })()`);
  check('E06 普通用户默认看不到基础 gate 诊断', devState.dev && devState.open === false && devState.gateVisibility === false, JSON.stringify(devState));
  check('E07 普通推荐和固定面积结论仍可见', await evalJS(`document.querySelector('#vgn_recommend')?.getClientRects().length > 0 && document.querySelector('#vgn_fixedSummary')?.getClientRects().length > 0`));
  await openDev();
  await wait(150);
  check('E08 开发者折叠区可打开并查看原始限制/诊断',
    await evalJS(`document.querySelector('#vgn_devDetails')?.open === true && document.querySelector('#vgn_gates')?.getClientRects().length > 0`) && (await text('#vgn_limits')).includes('FREE-UPSTREAM'));
  check('E08b s 和 t 在普通页直接可见，不依赖高级折叠', await evalJS(`(() => {
    const s=document.querySelector('#vgn_s'), t=document.querySelector('#vgn_t');
    return !!s && !!t && s.checkVisibility() && t.checkVisibility()
      && !s.closest('.vgn-advanced') && !t.closest('.vgn-advanced');
  })()`));

  // 3. Ingate 厚度自动/手动/恢复
  const sState = async () => ({
    value: await val('#vgn_s'),
    badge: await text('#vgn_sState'),
    mode: await attr('#vgn_s', 'data-s-mode'),
    hint: await text('#vgn_sHint'),
  });
  const s0 = await sState();
  check('E09 自动 s 真实填入 3.0，状态为自动', s0.value === '3' && s0.badge === '自动推荐' && s0.mode === 'auto', JSON.stringify(s0));
  const gateBefore = await text('#vgn_gates');
  await setInput('#vgn_s', '4');
  await wait(350);
  const s1 = await sState();
  check('E10 手动 s=4 切换为手动，并参与计算结果', s1.value === '4' && s1.badge === '手动' && s1.mode === 'manual' && (await text('#vgn_gates')) !== gateBefore, JSON.stringify(s1));
  await wait(700);
  const draftManual = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.settings?.sIngate`);
  check('E11 手动 s 写入本地草稿为数值', draftManual === 4, String(draftManual));
  await send('Page.reload'); await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await wait(300);
  await waitFor(`document.getElementById('vgn_s')`, 6000, 'reload s');
  const s2 = await sState();
  check('E12 刷新后手动 s 仍为 4、状态为手动', s2.value === '4' && s2.badge === '手动' && s2.mode === 'manual', JSON.stringify(s2));
  await click('#vgn_sReset');
  await wait(500);
  const s3 = await sState();
  const draftAuto = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.settings?.sIngate`);
  check('E13 恢复推荐回到自动 3，草稿写回 null', s3.value === '3' && s3.badge === '自动推荐' && s3.mode === 'auto' && draftAuto == null, JSON.stringify({ s3, draftAuto }));
  await setInput('#vgn_wall', '10');
  await wait(400);
  const s4 = await sState();
  check('E14 壁厚变化时自动 s 跟随推荐为 2（2mm 自动下限）', s4.value === '2' && s4.badge === '自动推荐', JSON.stringify(s4));
  await setInput('#vgn_s', '4');
  await wait(300);
  await setInput('#vgn_wall', '20');
  await wait(400);
  const s5 = await sState();
  check('E15 手动 s 不随壁厚变化覆盖，并提示当前推荐', s5.value === '4' && s5.badge === '手动' && (s5.hint.includes('3') || s5.hint.includes('推荐')), JSON.stringify(s5));
  await setInput('#vgn_s', '1');
  await wait(300);
  const sLow = await sState();
  check('E15b 手动 1mm 允许，但提示低于2mm自动推荐下限', sLow.value === '1' && sLow.badge === '手动' && sLow.hint.includes('低于2mm'), JSON.stringify(sLow));

  // 4. 逐 Ingate sMm 不被全局自动/保存覆盖
  const perIngate = layoutNetwork();
  perIngate.ingates[0].sMm = 2;
  await loadNetwork(perIngate);
  const per = await sState();
  await setInput('#vgn_wall', '10');
  await wait(700);
  const perDraft = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.ingates?.[0]?.sMm`);
  check('E16 已有逐 Ingate sMm 保留，不被全局自动 s 覆盖', per.badge === '自动推荐' && perDraft === 2, JSON.stringify({ per, perDraft }));

  // 5. 统一浇注时间 t 自动/手动/恢复/保存/刷新
  const tState = async () => ({
    value: await val('#vgn_t'),
    badge: await text('#vgn_tState'),
    mode: await attr('#vgn_t', 'data-t-mode'),
    hint: await text('#vgn_tHint'),
  });
  await loadNetwork(layoutNetwork());
  const t0 = await tState();
  check('T01 初始手动 t=4 直接可见并标为手动', t0.value === '4' && t0.badge === '手动' && t0.mode === 'manual', JSON.stringify(t0));
  await setInput('#vgn_t', '');
  await wait(1100);
  const t1 = await tState();
  const draftTAuto = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.settings?.t`);
  check('T02 清空后自动填入 4.2 s，草稿保持自动', t1.value === '4.2' && t1.badge === '自动推荐' && t1.mode === 'auto' && draftTAuto == null, JSON.stringify({ t1, draftTAuto }));
  await setInput('#vgn_t', '5');
  await wait(700);
  const draftTManual = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.settings?.t`);
  check('T03 手动 t=5 写入草稿为数值', draftTManual === 5, String(draftTManual));
  await send('Page.reload'); await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await waitFor(`document.getElementById('vgn_t')`, 6000, 'reload t');
  const t2 = await tState();
  check('T04 刷新后手动 t=5 仍为手动', t2.value === '5' && t2.badge === '手动' && t2.mode === 'manual', JSON.stringify(t2));
  await click('#vgn_tReset');
  await wait(500);
  const t3 = await tState();
  const draftTReset = await evalJS(`JSON.parse(localStorage.getItem(${JSON.stringify(DRAFT_KEY)}))?.data?.settings?.t`);
  check('T05 恢复推荐回到自动 4.2，草稿写回 null', t3.value === '4.2' && t3.badge === '自动推荐' && t3.mode === 'auto' && draftTReset == null, JSON.stringify({ t3, draftTReset }));
  await send('Page.reload'); await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await waitFor(`document.getElementById('vgn_t')`, 6000, 'reload auto t');
  const t4 = await tState();
  check('T06 刷新后自动 t 仍为自动 4.2', t4.value === '4.2' && t4.badge === '自动推荐' && t4.mode === 'auto', JSON.stringify(t4));
  await setInput('#vgn_wall', '5');
  await wait(400);
  const t5 = await tState();
  check('T07 自动 t 随壁厚变化更新（5mm → 2.5 s）', t5.value === '2.5' && t5.badge === '自动推荐', JSON.stringify(t5));

  // 6. 铜合金普通入口隐藏、历史数据保留
  const normalMats = await evalJS(`Array.from(document.querySelectorAll('#vgn_mat option')).map(x=>x.value)`);
  check('B01 普通新建材料只显示灰铁/球铁/铝', normalMats.join(',') === '灰铸铁,球铁(QT),铝合金', JSON.stringify(normalMats));
  const copperNet = layoutNetwork();
  copperNet.settings = { ...copperNet.settings, material: '铜合金', system: 'decompressed' };
  await loadNetwork(copperNet);
  const copperSel = await evalJS(`(() => { const el=document.querySelector('#vgn_mat'); return {value:el?.value, options:Array.from(el?.options||[]).map(x=>x.textContent), notice:document.querySelector('#vgn_materialNotice')?.innerText||''}; })()`);
  check('B02 历史铜合金保持选中并显示历史/受限提示', copperSel.value === '铜合金'
    && copperSel.options.some((x) => x.includes('历史/受限')) && copperSel.notice.includes('历史铜合金'), JSON.stringify(copperSel));
  await send('Page.reload'); await wait(900);
  await evalJS(`document.querySelector('[data-lang="zh-CN"]')?.click(); true`);
  await waitFor(`document.getElementById('vgn_mat')`, 6000, 'copper reload');
  check('B03 刷新后铜合金没有被替换成首个普通材料', (await val('#vgn_mat')) === '铜合金', await val('#vgn_mat'));

  // 7. 减压/混合底入推荐：只提示，用户确认才切换
  const bottomCandidate = layoutNetwork();
  bottomCandidate.settings = { ...bottomCandidate.settings, system: 'decompressed', position: 'top', cbMm: 300 };
  bottomCandidate.layers = [
    { id: 'L1', index: 1, aMm: 400 },
    { id: 'L2', index: 2, aMm: 500 },
  ];
  await loadNetwork(bottomCandidate);
  check('C01 减压式保持顶入时显示非阻塞底入推荐', await evalJS(`document.querySelector('#vgn_posRecommend')?.checkVisibility() === true`)
    && (await text('#vgn_posRecommend')).includes('底入'), await text('#vgn_posRecommend'));
  await click('#vgn_useBottom');
  await wait(400);
  check('C02 用户确认后切换底入并提示H重算', (await val('#vgn_pos')) === 'bottom'
    && (await evalJS(`document.querySelector('#vgn_cbField')?.checkVisibility() === true`))
    && (await text('#vgn_posChangeNote')).includes('H'), JSON.stringify({ pos: await val('#vgn_pos'), note: await text('#vgn_posChangeNote') }));
  const bottomDirs = await evalJS(`Array.from(document.querySelectorAll('#vgn_diagram [data-flow-dir]')).map(x=>x.dataset.flowDir)`);
  check('C02b 底入结构图的内浇口方向全部向上', bottomDirs.length > 0 && bottomDirs.every((x) => x === 'up'), JSON.stringify(bottomDirs));
  check('C03 切换后底入推荐消失，H图改为 A−C/2', await evalJS(`document.querySelector('#vgn_posRecommend')?.checkVisibility() === false`)
    && (await text('#vgn_hGuide')).includes('A−C/2'), await text('#vgn_hGuide'));
  const missingC = layoutNetwork();
  missingC.settings = { ...missingC.settings, system: 'mixed', position: 'top', cbMm: null };
  await loadNetwork(missingC);
  await click('#vgn_useBottom');
  await wait(250);
  check('C04 C缺失时不切换底入，并提示补充C', (await val('#vgn_pos')) === 'top'
    && (await text('#vgn_posRecommend')).includes('C'), JSON.stringify({ pos: await val('#vgn_pos'), hint: await text('#vgn_posRecommendHint') }));
  await loadNetwork(layoutNetwork());
  await evalJS(`(() => { const e=document.querySelector('#vgn_sys'); e.value='decompressed'; e.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
  await wait(350);
  check('C05 切换系统不会静默改变已有顶入位置', (await val('#vgn_pos')) === 'top'
    && await evalJS(`document.querySelector('#vgn_posRecommend')?.checkVisibility() === true`), JSON.stringify({ pos: await val('#vgn_pos') }));

  // 8. 材料建议非阻塞
  await loadNetwork(layoutNetwork());
  const sysBefore = await val('#vgn_sys');
  await evalJS(`(() => { const e=document.querySelector('#vgn_mat'); e.value='铝合金'; e.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
  await wait(300);
  check('E17 材料建议出现但不静默改变用户系统', (await text('#vgn_sysSuggestion')).includes('减压') && (await val('#vgn_sys')) === sysBefore, `sys=${await val('#vgn_sys')} suggestion=${await text('#vgn_sysSuggestion')}`);

  // 6. 移动端、暗色、异常
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait(300);
  const overflow = await evalJS(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  check('E18 390px 无横向页面撑破', overflow <= 2, `overflow=${overflow}`);
  await screenshot('mobile');
  await send('Emulation.clearDeviceMetricsOverride');
  await wait(250);
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait(250);
  await evalJS(`document.documentElement.setAttribute('data-theme','dark'); true`);
  await wait(250);
  check('E19 暗色主题可见推荐与自动 s 状态', (await evalJS(`getComputedStyle(document.querySelector('#vgn_sState')).color`)) && (await evalJS(`document.querySelector('#vgn_recommend')?.getClientRects().length > 0`)));
  await screenshot('dark');
  await evalJS(`document.documentElement.setAttribute('data-theme','auto'); true`);
  check('E20 页面无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' / '));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  if (fail) process.exitCode = 1;
} finally {
  try { await evalJS(`localStorage.removeItem(${JSON.stringify(DRAFT_KEY)}); true`); } catch (e) { /* noop */ }
  try { ws.close(); } catch (e) { /* noop */ }
  try { edge.kill(); } catch (e) { /* noop */ }
  if (server) { try { server.kill(); } catch (e) { /* noop */ } }
}
