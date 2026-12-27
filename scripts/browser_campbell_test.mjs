// ============================================================
// Campbell 浇注系统速算（独立工具）· 任务344/346 浏览器交互测试
// 覆盖：局部壁厚必填（不再自动采用主体）、内浇口数量名称/位置/可改、直浇道形状位置、
//       卡片分组与折叠、长条形自动/手动厚度、圆形隔离、横浇道联动、宽度>100提示、390px。
// 复用现有 CDP + serve.js 基础设施，不引入测试框架。
// Usage: node scripts/browser_campbell_test.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9312;
const URL = 'http://localhost:8090/';
const ROUTE = '#/calculators/campbell_gating';
const PROFILE = path.join(ROOT, '_edge_profile_campbell');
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
  const poll = async (expr, ms = 15000, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const text = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
  const val = (sel) => evalJs(`document.querySelector(${JSON.stringify(sel)})?.value ?? null`);
  const nums = () => evalJs(`(() => { const o = {}; document.querySelectorAll('[data-cg]').forEach(el => {
    const raw = el.dataset.v;
    o[el.dataset.cg] = raw === undefined ? el.innerText : (raw !== '' && !isNaN(Number(raw)) ? Number(raw) : raw);
  }); return o; })()`);
  const setInput = async (sel, value) => {
    const ok = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`);
    await wait(450);
    return ok;
  };
  const click = async (sel) => { await evalJs(`document.querySelector(${JSON.stringify(sel)})?.click()`); await wait(450); };
  const gotoCampbell = async () => {
    await evalJs(`location.hash = '#/calculators'`); await wait(300);
    await evalJs(`location.hash = ${JSON.stringify(ROUTE)}`);
    const ok = await poll(`document.querySelector('#cg_w') ? 1 : 0`, 15000, 200);
    await wait(500);
    return !!ok;
  };
  // 任务346：独立工具局部壁厚必须由用户填写；后续常规场景先填 20 mm 再验证
  const gotoReady = async (local = '20') => { await gotoCampbell(); await setInput('#cg_localWall', local); };
  const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

  await send('Page.navigate', { url: URL }); await wait(1500);
  check('Campbell 页面可打开', await gotoCampbell());
  check('标题正确', /Campbell 浇注系统速算/.test(await text('.page-title')));

  // ---- 1. 默认输入 / 新布局 / 局部壁厚必填 ----
  const layout = JSON.parse(await evalJs(`(() => {
    const q = s => document.querySelector(s);
    const inputCard = q('[data-cg-input-card]');
    const resultCard = q('[data-cg-result-card]');
    const grp = q('.cg-groups');
    return JSON.stringify({
      groups: [...document.querySelectorAll('[data-cg-group]')].map(x => x.dataset.cgGroup),
      n: q('#cg_n')?.value, nLabel: q('#cg_n')?.closest('.dc-edit-fld')?.textContent || '',
      nInInput: !!inputCard?.contains(q('#cg_n')), nInIngate: !!q('[data-cg-group="ingate"]')?.contains(q('#cg_n')),
      shapeInInput: !!inputCard?.contains(q('#cg_sprueShape')), shapeInSprue: !!q('[data-cg-group="sprue"]')?.contains(q('#cg_sprueShape')),
      helpClosed: q('[data-cg-help]') && !q('[data-cg-help]').open,
      processClosed: !!q('.cg-process-fold') && !q('.cg-process-fold').open,
      oldText: /物理内浇口数|槽形/.test(document.body.innerText) || !!q('#cg_aspect'),
      localLabel: q('#cg_localWall')?.closest('.field')?.textContent || '',
      productOutside: !!q('[data-cg-group="product"]') && !grp?.contains(q('[data-cg-group="product"]')),
      inGroups: [...(grp?.querySelectorAll('[data-cg-group]') || [])].map(x => x.dataset.cgGroup),
      groupDir: grp ? getComputedStyle(grp).flexDirection : '',
      reuseClasses: !!q('[data-cg-result-card] .dc-core-row') && document.querySelectorAll('[data-cg-result-card] .dc-edit-box.dc-gating-area').length >= 3 && document.querySelectorAll('[data-cg-result-card] .dc-gating-metrics').length >= 3,
    });
  })()`));
  check('默认输入 10kg/主体20/局部留空(必填未填)/产品重量占比80%/1件/内浇口数量4/直浇道长条形',
    (await val('#cg_w')) === '10' && (await val('#cg_wall')) === '20' && (await val('#cg_localWall')) === '' && (await val('#cg_ratio')) === '80' &&
    (await val('#cg_cav')) === '1' && layout.n === '4' && (await val('#cg_sprueShape')) === 'slot' && (await val('#cg_runnerShape')) === '');
  check('任务347布局：总体/产品重量占比独立卡/直-横-内单列组成卡/比例与结论；复用设计中心卡片类；形状/数量在对应结果区',
    layout.groups.join(',') === 'summary,product,sprue,runner,ingate,conclusion' && layout.productOutside && layout.inGroups.join(',') === 'sprue,runner,ingate' && layout.groupDir === 'column' &&
    layout.reuseClasses && layout.shapeInSprue && !layout.shapeInInput && layout.nInIngate && !layout.nInInput &&
    /内浇口数量/.test(layout.nLabel) && layout.helpClosed && layout.processClosed && layout.oldText === false && /内浇口连接处局部壁厚/.test(layout.localLabel), JSON.stringify(layout));
  check('宽厚比/旧槽形输入已移除；局部壁厚为连接处新标签/新说明',
    (await evalJs(`!!document.querySelector('#cg_aspect')`)) === false && (await evalJs(`document.body.innerText.includes('槽形')`)) === false &&
    (await evalJs(`document.body.innerText.includes('内浇口连接处局部壁厚（mm）')`)) &&
    (await evalJs(`document.body.innerText.includes('产品重量占产品与冒口总重量的比例，不包含浇道系统。尚未确定冒口重量时，可使用该比例估算浇注总重量。')`)));
  check('局部壁厚未填 → 明确必填错误且不自动采用主体壁厚、不输出结果',
    /内浇口连接处局部壁厚/.test(await text('#cg_head')) && /不能为空|请输入/.test(await text('#cg_head')) &&
    (await text('#cg_sprue')).trim() === '' && (await text('#cg_gateActual')).trim() === '' && /请先填写局部壁厚/.test(await text('#cg_tMeta')),
    (await text('#cg_head')).slice(0, 60));
  await setInput('#cg_wall', 40);
  check('主体壁厚改为 40 但局部壁厚仍空 → 不自动采用 40，仍为必填错误、无结果',
    (await val('#cg_localWall')) === '' && /内浇口连接处局部壁厚/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_wall', 20);
  await setInput('#cg_localWall', 20);
  check('用户填写局部壁厚 20 → 自动内浇口厚度 max(3,20/2)=10、结果恢复计算', (await val('#cg_t')) === '10' && /内浇口厚度/.test(await text('#cg_gateActual')));
  check('无旧横浇道高度输入', (await evalJs(`!!document.querySelector('#cg_rh')`)) === false);
  let v = await nums();
  check('W_total=W_product/产品重量占比=10/0.8=12.5', near(v.wtotal, 12.5, 1e-4), String(v.wtotal));
  check('W_riser=W_total−W_product=2.5', near(v.wriser, 2.5, 1e-4), String(v.wriser));
  check('浇注时间按产品本体重量 calc_t(10kg,20mm)', near(v.pourtime, 6.155567, 1e-4), String(v.pourtime));
  check('G = 500 × W_total / t', near(v['area-target'], 500 * 12.5 / v.pourtime, 1e-3), String(v['area-target']));
  check('实际内浇口总面积 ≥ 理论 G', v['gate-total-actual'] >= v['area-target'] - 1e-4, `${v['gate-total-actual']} vs ${v['area-target']}`);
  check('最终速度 v = 1000×mdot/(rho×G_actual)', near(v.v, 1000 * (12.5 / v.pourtime) / (7 * v['gate-total-actual']), 1e-3), String(v.v));
  check('目标比例 1:1:4 显示', String(v['ratio-target']) === '1:1:4' && /1 : 1 : 4/.test(await text('#cg_ratioInfo')));
  check('实际比例按实际面积重算', typeof v['ratio-actual'] === 'string' && /^1 : \d+\.\d{2} : \d+\.\d{2}$/.test(v['ratio-actual']) && v['ratio-actual'].replace(/\s/g, '') !== '1:1:4', String(v['ratio-actual']));
  check('直浇道目标 S=G/4，横浇道目标 R=S', near(v['sprue-target'], v['area-target'] / 4, 1e-6) && near(v['runner-target'], v['area-target'] / 4, 1e-6));
  check('直浇道实际≥目标、横浇道实际≥目标、单口实际≥目标',
    v['sprue-actual'] >= v['sprue-target'] - 1e-6 && v['runner-actual'] >= v['runner-target'] - 1e-6 && v['gate-actual'] >= v['gate-target'] - 1e-6);
  const spTxt = await text('#cg_sprue');
  check('默认长条形：最小厚度/实际宽厚比/当前采用厚度/顶部1.20 均显示',
    /长条形/.test(spTxt) && spTxt.includes('自动推荐') && spTxt.includes('内部4:1') && spTxt.includes('当前采用厚度') && spTxt.includes('实际宽厚比 W/T') && /实际比 1\.20/.test(spTxt) && !/扁平/.test(spTxt));
  check('默认长条形自动推荐厚度/宽度与输入框一致（T=8/W=32）', (await val('#cg_sprueThk')) === '8' && near(v['sprue-thickness'], 8) && near(v['sprue-width'], 32) && near(v['sprue-aspect'], 4), `${await val('#cg_sprueThk')}/${v['sprue-width']}/${v['sprue-aspect']}`);
  check('默认横浇道扁梯形+顶部=底部×1.20', /扁梯形/.test(await text('#cg_runner')) && /顶部/.test(spTxt));
  check('默认无形状不匹配提示', (await evalJs(`document.querySelector('#cg_mismatch').hidden`)) === true);
  check('横浇道形状选择位于横浇道结果区域上方', await evalJs(`(() => { const f = document.querySelector('[data-cg-runner-shape-field]'); const r = document.querySelector('#cg_runner'); const resultCard = f?.closest('.section-card'); return !!f && !!r && f.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING && !!(resultCard && resultCard.textContent.includes('计算结果')) && !!f.closest('[data-cg-group="runner"]'); })()`));
  check('局部壁厚来源标注为用户填写（不再出现自动采用主体壁厚）', /用户填写/.test(await text('#cg_gateActual')) && !/自动采用主体壁厚/.test(await text('#cg_gateActual')));

  // ---- 2. 材料切换 → 产品重量占比默认随动 ----
  await gotoReady();
  await setInput('#cg_mat', '铝合金(Al)');
  check('切铝：产品重量占比默认 70%、规则 1000', (await val('#cg_ratio')) === '70' && /1000/.test(await text('#cg_rule')));
  v = await nums();
  check('切铝：W_total=10/0.7，G 按 1000 规则', near(v.wtotal, 10 / 0.7, 1e-4) && near(v['area-target'], 1000 * v.wtotal / v.pourtime, 1e-2), `${v.wtotal}/${v['area-target']}`);
  await setInput('#cg_ratio', 75);
  await setInput('#cg_mat', '球铁(QT)');
  check('用户改产品重量占比 75% 后切材料不被覆盖', (await val('#cg_ratio')) === '75');
  await click('#cg_ratioReset');
  check('恢复材料默认 → 球铁 70%', (await val('#cg_ratio')) === '70');
  await setInput('#cg_mat', '灰铁(HT)');

  // ---- 3. 产品重量占比修改驱动 W_total/W_riser/G ----
  await gotoReady();
  v = await nums();
  const v80 = { ...v };
  await setInput('#cg_ratio', 60);
  v = await nums();
  check('产品重量占比 60% → W_total=10/0.6，W_riser 增大，G 同步', near(v.wtotal, 10 / 0.6, 1e-4) && near(v.wriser, 10 / 0.6 - 10, 1e-4) && v['area-target'] > v80['area-target'] * 1.3);
  check('100% 可输入：W_riser=0', await (async () => { await setInput('#cg_ratio', 100); const x = await nums(); return x.wriser === 0 && x.wtotal === 10; })());
  await setInput('#cg_ratio', 0);
  check('产品重量占比 0 → 行内错误并清空', /产品重量占比/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_ratio', 120);
  check('产品重量占比 120 → 行内错误', /产品重量占比/.test(await text('#cg_head')));
  await setInput('#cg_ratio', 80);

  // ---- 4. 局部壁厚 / 内浇口厚度 / 内浇口数量 ----
  await gotoReady(8);
  check('局部壁厚 8 → 厚度自动 max(3,4)=4，来源用户填写', (await val('#cg_t')) === '4' && /用户填写/.test(await text('#cg_gateActual')));
  await setInput('#cg_t', 6);
  await setInput('#cg_localWall', 20);
  check('手改厚度 6 后局部壁厚变化不回写', (await val('#cg_t')) === '6');
  await setInput('#cg_t', 2);
  check('厚度 <3 → 错误提示', /内浇口厚度/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_t', 3);
  await setInput('#cg_localWall', '0');
  check('局部壁厚显式 0 → 行内错误（不静默当自动/0）', /内浇口连接处局部壁厚/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_localWall', '');
  check('局部壁厚清空 → 必填错误并清空结果（不再自动采用主体壁厚）', /内浇口连接处局部壁厚/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await gotoReady(20);
  await setInput('#cg_cav', 2); await setInput('#cg_n', 6);
  const n6 = await nums();
  check('内浇口数量默认4可改：改6 → 内浇口总数 12、单口目标面积按总数分配', n6['n-gate'] === 12 && near(n6['gate-target'], 4 * n6['sprue-actual'] / 12, 1e-4), JSON.stringify({ n: n6['n-gate'], target: n6['gate-target'] }));
  await setInput('#cg_cav', 1); await setInput('#cg_n', 4);

  // ---- 5. 薄壁警告 ----
  await gotoReady(3);
  let warnTxt = await text('#cg_gateActual');
  check('局部壁厚3mm（用户填写）：厚度3mm，精简显示“局部壁厚较薄/已大于半壁厚”必要警告', (await val('#cg_t')) === '3' && /局部壁厚 3 mm 较薄/.test(warnTxt) && /已大于半壁厚/.test(warnTxt), warnTxt.slice(0, 120));
  check('局部壁厚3mm：薄壁提示（等于壁厚）', /等于局部壁厚/.test(warnTxt));
  await setInput('#cg_localWall', 4);
  check('局部壁厚4mm（手填）：精简薄壁警告（厚度小于局部壁厚）', /内浇口厚度 3 mm 小于局部壁厚/.test(await text('#cg_gateActual')));
  await setInput('#cg_wall', 20); await setInput('#cg_localWall', 20); await setInput('#cg_t', '');

  // ---- 6. 形状联动 / 手动不覆盖 / 恢复跟随 / 不匹配建议 ----
  await gotoReady();
  await setInput('#cg_sprueShape', 'circle');
  check('长条形改圆形 → 横浇道自动跟随圆形；隐藏长条形厚度输入', (await val('#cg_runnerShape')) === '' && /圆形/.test(await text('#cg_runner')) && /⌀/.test(await text('#cg_sprue')) && (await evalJs(`getComputedStyle(document.querySelector('#cg_sprueThkWrap')).display`)) === 'none');
  await setInput('#cg_runnerShape', 'flat');
  check('手动改横浇道扁梯形 → 不被自动覆盖，出现简短建议', (await val('#cg_runnerShape')) === 'flat' && /扁梯形/.test(await text('#cg_runner')) && (await evalJs(`document.querySelector('#cg_mismatch').hidden`)) === false &&
    (await text('#cg_mismatch')).includes('建议直浇道与横浇道采用相匹配的形状，有利于金属液平稳过渡。'));
  await setInput('#cg_sprueShape', 'slot');
  check('直浇道改回长条形 → 手动扁梯形保留、匹配建议消失', (await val('#cg_runnerShape')) === 'flat' && /扁梯形/.test(await text('#cg_runner')) && (await evalJs(`document.querySelector('#cg_mismatch').hidden`)) === true);
  await setInput('#cg_runnerShape', 'circle');
  check('手动圆形（长条形直浇道）→ 不匹配建议出现', (await evalJs(`document.querySelector('#cg_mismatch').hidden`)) === false && /圆形/.test(await text('#cg_runner')));
  await click('#cg_runnerFollow');
  check('恢复跟随 → 长条形自动扁梯形、建议消失', (await val('#cg_runnerShape')) === '' && /扁梯形/.test(await text('#cg_runner')) && (await evalJs(`document.querySelector('#cg_mismatch').hidden`)) === true);
  await setInput('#cg_sprueShape', 'circle');
  check('再次改圆形 → 继续自动跟随圆形', /圆形/.test(await text('#cg_runner')) && /⌀/.test(await text('#cg_sprue')));
  await setInput('#cg_sprueShape', 'slot');

  // ---- 7. 长条形手动厚度 ----
  await gotoReady();
  v = await nums();
  const autoThk = v['sprue-thickness'], autoW = v['sprue-width'];
  const sprueBefore = await text('#cg_sprue');
  await setInput('#cg_sprueThk', 6);
  v = await nums();
  check('手动厚度 6mm → 采用用户厚度、宽度按目标面积重算、来源用户手动指定',
    near(v['sprue-thickness'], 6) && v['sprue-width'] !== autoW && Math.ceil(v['sprue-target'] / 6 - 1e-12) === Math.round(v['sprue-width']) &&
    v['sprue-actual'] >= v['sprue-target'] - 1e-6 && /用户手动指定/.test(await text('#cg_sprue')) && (await text('#cg_sprue')) !== sprueBefore,
    `${autoThk}/${autoW} → ${v['sprue-thickness']}/${v['sprue-width']}`);
  check('手动厚度后顶部同步更新且面积比≈1.20', /实际比 1\.20/.test(await text('#cg_sprue')) && (await evalJs(`!document.querySelector('#cg_sprueThkReset').hidden`)));
  await setInput('#cg_sprueThk', 4);
  check('手动厚度 4mm(<5) → 行内错误、结果清空、不写错误值', /直浇道厚度必须为 5~500/.test(await text('#cg_head')) && (await text('#cg_sprue')).trim() === '' && (await evalJs(`!document.querySelector('[data-cg-sprue-warn]').hidden`)));
  await setInput('#cg_sprueThk', '');
  check('手动厚度清空 → 行内错误（不静默回退自动）', /直浇道厚度不能为空/.test(await text('#cg_head')));
  await click('#cg_sprueThkReset');
  v = await nums();
  check('恢复自动推荐 → 厚度/宽度/顶部回到自动值，不残留旧手动尺寸',
    near(v['sprue-thickness'], autoThk) && near(v['sprue-width'], autoW) && near(v['sprue-actual'], Math.max(autoW * autoThk, v['sprue-target'])) &&
    /自动推荐/.test(await text('#cg_sprue')) && (await evalJs(`document.querySelector('#cg_sprueThkReset').hidden`)) === true,
    `${autoThk}/${autoW} vs ${v['sprue-thickness']}/${v['sprue-width']}`);
  check('恢复自动后无输入框错误标记', (await evalJs(`!!document.querySelector('#cg_sprueThk').classList.contains('bad')`)) === false);

  // ---- 8. 宽度 >100mm 非阻断提示（大件） ----
  await gotoReady(60);
  await setInput('#cg_mat', '铸钢(ZG)');
  await setInput('#cg_w', 2000);
  await setInput('#cg_wall', 60);
  await wait(500);
  const wideTxt = await text('#cg_sprue');
  const wideOk = await evalJs(`!!document.querySelector('[data-cg-sprue-width-warning]')`);
  check('宽度>100mm：显示非阻断工程提示，结果仍正常计算', wideOk && /非标准限值/.test(wideTxt) && /不会自动改变直浇道数量/.test(wideTxt) && (await text('#cg_sprue')).includes('长条形') && (await nums())['sprue-width'] > 100,
    `W=${(await nums())['sprue-width']}`);

  // ---- 9. 折叠区可展开/收起 ----
  await gotoReady();
  const foldOpen = await evalJs(`(() => { const d = document.querySelector('[data-cg-help]'); const before = d.open; d.querySelector('summary')?.click(); return { before, after: d.open, hasText: d.textContent.includes('直浇道') }; })()`);
  check('设计要点与说明默认折叠、可点击展开并保留内容', foldOpen.before === false && foldOpen.after === true && foldOpen.hasText, JSON.stringify(foldOpen));
  await evalJs(`document.querySelector('[data-cg-help] summary')?.click()`);
  const processFold = await evalJs(`(() => { const d = document.querySelector('.cg-process-fold'); const before = d.open; d.querySelector('summary')?.click(); const after = d.open; d.querySelector('summary')?.click(); return { before, after, hasSteps: d.textContent.includes('Step') }; })()`);
  check('计算过程默认折叠、可展开并显示计算步骤', processFold.before === false && processFold.after === true && processFold.hasSteps, JSON.stringify(processFold));

  // ---- 10. 门禁 / 旧文案清理 ----
  await gotoReady();
  await setInput('#cg_w', -5);
  check('负重量 → 错误且结果清空', /单件铸件重量/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_w', 10);
  await setInput('#cg_cav', 64); await setInput('#cg_n', 64);
  check('总口数 4096 → 门禁', /内浇口总数过大/.test(await text('#cg_head')));
  await setInput('#cg_cav', 1); await setInput('#cg_n', 4);
  const body = await evalJs(`document.body.innerText`);
  check('页面不含旧 1.95/设计速度/速度校验/槽形/宽厚比输入/过滤网选项/横浇道高度/物理内浇口数', !/1\.95|设计速度|速度校验|速度限值|横浇道高度|物理内浇口数/.test(body) && !body.includes('槽形宽厚比') && !body.includes('槽形（默认）'));
  check('页面无 undefined/NaN', !/undefined|NaN/.test(body));

  // ---- 11. 390px ----
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await wait(500);
  const overflow = await evalJs(`({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw: innerWidth })`);
  check('390px 无横向溢出', overflow.doc <= overflow.vw + 1 && overflow.body <= overflow.vw + 1, JSON.stringify(overflow));
  await send('Emulation.clearDeviceMetricsOverride');

  // ---- 12. 英文界面检查（任务346：新增/修改文案同步英文） ----
  await evalJs(`document.querySelector('.lang-btn[data-lang="en-US"]')?.click()`); await wait(1100);
  const enUi = JSON.parse(await evalJs(`(() => { const fld = document.querySelector('#cg_localWall')?.closest('.field'); return JSON.stringify({
    title: document.querySelector('.page-title')?.textContent || '', localLabel: fld?.querySelector('.field-label')?.textContent || '',
    groups: [...document.querySelectorAll('[data-cg-group] .dc-edit-head')].map(e => e.textContent.trim()).join(' | '),
    helpSummary: document.querySelector('[data-cg-help] summary')?.textContent || '',
  }); })()`));
  check('英文界面：标题/局部壁厚标签/卡片分组/折叠标题为英文',
    /Campbell Gating Quick-Calc/.test(enUi.title) && /Local wall thickness at the ingate connection/.test(enUi.localLabel) &&
    /Sprue/.test(enUi.groups) && /Runner/.test(enUi.groups) && /Ingate/.test(enUi.groups) && /Overall results/.test(enUi.groups) &&
    /Product weight ratio/.test(enUi.groups) && /Ratios and conclusion/.test(enUi.groups) &&
    /Design notes and basis/.test(enUi.helpSummary), JSON.stringify(enUi).slice(0, 240));
  await setInput('#cg_localWall', '');
  const enErr = await evalJs(`document.querySelector('#cg_head')?.innerText || ''`);
  check('英文界面：局部壁厚必填错误本地化（无中文）', /Local wall thickness at the ingate connection is required/.test(enErr) && !/[一-鿿]/.test(enErr), enErr.slice(0, 120));
  await setInput('#cg_localWall', '20');
  const enResult = await evalJs(`document.querySelector('[data-cg-result-card]')?.innerText || ''`);
  check('英文界面：结果区可见文本无中文残留（含直浇道/横浇道/内浇口/总体结果）',
    /Pouring time t/.test(enResult) && /Sprue \(long strip\)/.test(enResult) && /Total ingates/.test(enResult) && /Runner/.test(enResult) && !/[一-鿿]/.test(enResult),
    (enResult.match(/[一-鿿]+/g) || []).slice(0, 8).join(','));
  await setInput('#cg_localWall', '3');
  const enWarn = await evalJs(`document.querySelector('#cg_gateActual')?.innerText || ''`);
  check('英文界面：薄壁/3mm 下限精简警告本地化（无中文）',
    /Local wall 3 mm is thin/.test(enWarn) && /equals the local wall/.test(enWarn) && !/[一-鿿]/.test(enWarn), enWarn.slice(0, 160));
  await setInput('#cg_localWall', '20');

  check('无运行时异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
