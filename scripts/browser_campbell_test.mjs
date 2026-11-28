// ============================================================
// Campbell 浇注系统速算 · V2.1 专用浏览器交互测试（259.txt）
// Usage: node scripts/browser_campbell_test.mjs
// 覆盖：设计流量/设计速度、固定 1:1:4、物理口数只分配单口、
//       目标/实际面积与比例、默认无 1.2 补偿、三处提示平铺、390px。
// 复用现有 CDP + serve.js 基础设施，不引入测试框架。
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
    await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`);
    await wait(500);
  };
  const gotoCampbell = async () => {
    await evalJs(`location.hash = '#/calculators'`); await wait(300);
    await evalJs(`location.hash = ${JSON.stringify(ROUTE)}`);
    const ok = await poll(`document.querySelector('#cg_w') ? 1 : 0`, 15000, 200);
    await wait(400);
    return !!ok;
  };

  await send('Page.navigate', { url: URL }); await wait(1500);
  check('Campbell 页面可打开', await gotoCampbell());
  check('标题正确', /Campbell 浇注系统速算/.test(await text('.page-title')));

  // ---- 1. 默认输入 ----
  check('默认输入 10kg / 20mm / 1件 / 4口',
    (await val('#cg_w')) === '10' && (await val('#cg_wall')) === '20' && (await val('#cg_cav')) === '1' && (await val('#cg_n')) === '4');
  check('内浇口厚度默认 ⌊壁厚/2⌋ = 10', (await val('#cg_t')) === '10');
  check('横浇道高度自动值存在', Number(await val('#cg_rh')) >= 5, String(await val('#cg_rh')));

  // ---- 2. 设计流量 / 设计速度 ----
  let v = await nums();
  check('设计质量流率 = 平均 × 1.95',
    Math.abs(v['mdot-design'] - v['mdot-avg'] * 1.95) / v['mdot-design'] < 0.002,
    `${v['mdot-avg']} -> ${v['mdot-design']}`);
  check('总内浇口目标面积 = 设计流量 × 500',
    Math.abs(v['area-target'] - v['mdot-design'] * 500) < 0.6, `${v['area-target']}`);
  check('最终面积 = 目标面积（未触发放大）', Math.abs(v['area-final'] - v['area-target']) < 1e-6);
  check('设计速度与平均速度分开显示，平均 = 设计 ÷ 1.95',
    Math.abs(v.vavg - v.vdesign / 1.95) < 1e-6 && v.vdesign > v.vavg,
    `${v.vdesign} / ${v.vavg}`);
  check('设计速度 ≤ 灰铁限值 1.0', v.vdesign <= 1.0 + 1e-9);
  check('限值来源标注项目上限与原著 0.4 参考',
    /项目上限/.test(await text('#cg_head')) && /0\.4/.test(await text('#cg_head')));

  // ---- 3. 固定 1:1:4 ----
  check('基础比例固定 1:1:4', String(v['ratio-target']) === '1:1:4');
  check('直浇道目标 = A/4', Math.abs(v['sprue-target'] - v['area-target'] / 4) < 1e-6);
  check('横浇道基础目标 = A/4（弯角补偿默认关闭）',
    Math.abs(v['runner-target'] - v['area-target'] / 4) < 1e-6 && /弯角补偿默认关闭/.test(await text('#cg_ratioInfo')));
  check('实际面积均 ≥ 目标面积',
    v['sprue-actual'] >= v['sprue-target'] - 1e-6 && v['runner-actual'] >= v['runner-target'] - 1e-6 && v['gate-actual'] >= v['gate-target'] - 1e-6);
  check('实际比例单独显示且不等于 1:1:4',
    typeof v['ratio-actual'] === 'string' && /\d+\s*:\s*\d+\.\d+\s*:\s*\d+\.\d+/.test(v['ratio-actual']) && v['ratio-actual'].replace(/\s/g, '') !== '1:1:4',
    String(v['ratio-actual']));

  // ---- 4. 物理口数只分配单口 ----
  const a4 = v['area-target'], s4 = v['sprue-target'], r4 = v['runner-target'], g4 = v['gate-target'];
  await setInput('#cg_n', 2);
  v = await nums();
  check('口数=2：比例仍 1:1:4', String(v['ratio-target']) === '1:1:4');
  check('口数=2：直浇道/横浇道目标不变',
    Math.abs(v['area-target'] - a4) < 1e-6 && Math.abs(v['sprue-target'] - s4) < 1e-6 && Math.abs(v['runner-target'] - r4) < 1e-6);
  check('口数=2：单口目标 = A/2', Math.abs(v['gate-target'] - v['area-target'] / 2) < 1e-6);
  await setInput('#cg_n', 8);
  v = await nums();
  check('口数=8：比例仍 1:1:4，单口 = A/8',
    String(v['ratio-target']) === '1:1:4' && Math.abs(v['gate-target'] - v['area-target'] / 8) < 1e-6);
  check('口数=8：直浇道/横浇道目标不变',
    Math.abs(v['sprue-target'] - s4) < 1e-6 && Math.abs(v['runner-target'] - r4) < 1e-6);
  await setInput('#cg_n', 4);

  // ---- 5. 材料切换 ----
  await setInput('#cg_mat', '铝合金(Al)');
  v = await nums();
  check('铝：规则 1000 / 目标 0.5', /轻合金/.test(await text('#cg_rule')) && /1000/.test(await text('#cg_rule')) && /0\.5/.test(await text('#cg_rule')));
  check('铝：速度依据 Campbell 明确', /Campbell 明确/.test(await text('#cg_speedNote')));
  check('铝：设计速度 ≤ 0.5', v.vdesign <= 0.5 + 1e-9 && /0\.5/.test(await text('#cg_head')));
  await setInput('#cg_mat', '灰铁(HT)');

  // ---- 6. 厚度与横浇道自定义 ----
  await gotoCampbell();
  v = await nums();
  const gLen0 = v['gate-length'];
  await setInput('#cg_t', 6);
  v = await nums();
  check('厚度 6mm：单口实际 ≥ 目标，长度联动',
    v['gate-thickness'] === 6 && v['gate-actual'] >= v['gate-target'] - 1e-6 && v['gate-length'] !== gLen0,
    `L ${gLen0} -> ${v['gate-length']}`);
  check('厚度元提示 = 已用修改值', /已用你修改的厚度/.test(await text('#cg_tMeta')));
  await setInput('#cg_rh', 100);
  v = await nums();
  check('横浇道 h=100：实际 ≥ 目标，出现长<高提醒',
    v['runner-actual'] >= v['runner-target'] - 1e-6 && (await evalJs(`!!document.querySelector('[data-cg-runner-shape]')`)) === true);
  await setInput('#cg_rh', 10);
  check('横浇道 h=10：长>高，无提醒', (await evalJs(`!!document.querySelector('[data-cg-runner-shape]')`)) === false);
  await setInput('#cg_rh', '');
  check('清空高度 → 回到自动值', Number(await val('#cg_rh')) >= 5);

  // ---- 7. 壁厚自动跟随 / 手改保留 ----
  await gotoCampbell();
  await setInput('#cg_wall', 40);
  check('壁厚 40 → 厚度自动 20', (await val('#cg_t')) === '20');
  await setInput('#cg_t', 12);
  await setInput('#cg_wall', 10);
  check('手改厚度后壁厚变化不回写', (await val('#cg_t')) === '12');

  // ---- 8. 门禁 ----
  await setInput('#cg_w', -5);
  check('负重量 → 头部错误且结果清空', /单件铸件重量/.test(await text('#cg_head')) && (await text('#cg_gateActual')).trim() === '');
  await setInput('#cg_w', 10);
  check('恢复重量 → 结果回来', (await text('#cg_gateActual')).trim().length > 0);
  await setInput('#cg_cav', 64); await setInput('#cg_n', 64);
  check('物理口数 4096 → 门禁提示', /物理内浇口总数过大/.test(await text('#cg_head')));
  await setInput('#cg_cav', 1); await setInput('#cg_n', 4);
  check('恢复 1×4 → 比例回来', /1 : 1 : 4/.test(await text('#cg_ratioInfo')));

  // ---- 9. 旧文案清理 ----
  const body = await evalJs(`document.body.innerText`);
  check('不再出现旧 1:1:n / 总内浇口数 n / 速度校验通过',
    !/1:1:n|1\s*:\s*1\s*:\s*n|总内浇口数 n|速度校验通过/.test(body));

  // ---- 10. 三处工程提示平铺 ----
  const tips = await evalJs(`(() => {
    const out = {};
    for (const k of ['gate','sprue','runner']) {
      const el = document.querySelector('[data-cg-tip="' + k + '"]');
      out[k] = el ? { visible: el.offsetHeight > 0, details: !!el.closest('details'), text: el.innerText } : null;
    }
    return out;
  })()`);
  check('内浇口款式提示平铺可见', !!tips.gate && tips.gate.visible && !tips.gate.details && /垂直扇形/.test(tips.gate.text));
  check('直浇道提示平铺可见', !!tips.sprue && tips.sprue.visible && !tips.sprue.details && /上大下小/.test(tips.sprue.text) && /直浇道窝/.test(tips.sprue.text));
  check('横浇道提示平铺可见', !!tips.runner && tips.runner.visible && !tips.runner.details && /下箱/.test(tips.runner.text) && /1~2 倍/.test(tips.runner.text));
  check('三处提示不依赖点击展开', !(await evalJs(`!!document.querySelector('[data-cg-tip]')?.closest('details')`)));

  // ---- 11. 390px ----
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await wait(500);
  const overflow = await evalJs(`({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw: innerWidth })`);
  check('390px 无横向溢出', overflow.doc <= overflow.vw + 1 && overflow.body <= overflow.vw + 1, JSON.stringify(overflow));
  const tipBox = await evalJs(`(() => { const e = document.querySelector('[data-cg-tip="gate"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth }; })()`);
  check('390px 工程提示在视口内', !!tipBox && tipBox.l >= 0 && tipBox.r <= tipBox.vw + 1, JSON.stringify(tipBox));
  await send('Emulation.clearDeviceMetricsOverride');

  check('无运行时异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
