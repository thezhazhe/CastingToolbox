// ============================================================
// PHASE 352 browser acceptance（实时浏览器 + CDP，复用 phase351 脚本框架）
// 覆盖：桌面 1280×860 双二维码并排 240×240、真实图片加载（支付宝 + 微信）、
//       常见宽度无横向溢出、点击两种二维码放大且大图=原图（SHA256）、
//       移动 390×844 上下排列 240×240、英文、加载失败降级、无图片错误/运行时异常。
// 用法: node scripts/browser_phase352_test.mjs
// 输出：控制台 check 结果 + 任务目录 screenshots/*.png + logs/browser_phase352_metrics.json
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TASK_OUT = 'D:/CDXProject/CastingResearch/StepToV2_3_0_UI_Guide_Support_352';
const SHOT_DIR = path.join(TASK_OUT, 'screenshots');
try { mkdirSync(SHOT_DIR, { recursive: true }); try { mkdirSync(path.join(TASK_OUT, 'logs'), { recursive: true }); } catch (e) {} } catch (e) {}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9302;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(TASK_OUT, 'logs', '_edge_profile_p352');
const WECHAT_SHA = '99557596fe00f9e1d27679c3df8b83cc7473af06767616eff70504421193cb38';
const ALIPAY_SHA = 'bfa6f5bc47adecbd8646a5da6ed47c159bd9b576119f353877893d324b1f420f';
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

let failures = 0, checks = 0;
const check = (name, ok, extra = '') => { checks++; console.log(`  ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };
const summary = { checks: [], notes: {} };
let ws = null;
try {
  ws = new WebSocket(wsUrl);
  let id = 0; const pending = new Map();
  const exceptions = [], consoleErrors = [], logErrors = [];
  const net = { requests: new Map(), responses: [], failures: [] };
  let phase = 'normal';
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      exceptions.push({ phase, text: m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception' });
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push({ phase, text: (m.params.args || []).map(a => a.value || a.description || '').join(' ') });
    } else if (m.method === 'Log.entryAdded' && m.params.entry?.level === 'error') {
      logErrors.push({ phase, text: m.params.entry.text, url: m.params.entry.url || '' });
    } else if (m.method === 'Network.requestWillBeSent') {
      if (m.params.request?.url) net.requests.set(m.params.requestId, m.params.request.url);
    } else if (m.method === 'Network.responseReceived') {
      const r = m.params.response || {};
      if (/\/assets\/[^/]+\.(png|jpg|jpeg|svg|webp)$/i.test(r.url || '')) net.responses.push({ phase, url: r.url, status: r.status, mime: r.mimeType });
    } else if (m.method === 'Network.loadingFailed') {
      const u = net.requests.get(m.params.requestId) || '';
      if (/\/assets\//.test(u)) net.failures.push({ phase, url: u, errorText: m.params.errorText, type: m.params.type });
    }
  };
  await new Promise(r => (ws.onopen = r));
  await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('Network.enable'); await send('Log.enable');
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const click = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const poll = async (expr, ms = 12000, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
  };
  const rawClick = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await wait(180);
  };
  const clickEl = async (sel) => {
    await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.scrollIntoView({ block: 'center', inline: 'center' }); return true; })()`);
    await wait(140);
    const p = await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return { x: -1, y: -1 }; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await rawClick(p.x, p.y);
    return p;
  };
  const closeLightbox = async () => { await rawClick(14, 14); await wait(160); };
  const viewport = async (w, h, mobile = false) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await wait(350); };
  const switchLang = async (loc) => { await click(`.lang-btn[data-lang="${loc}"]`); await wait(750); };
  const waitImgs = async () => poll(`(() => { const ims = [...document.querySelectorAll('.donate-page .donate-qr')]; return ims.length === 2 && ims.every(im => im.complete); })()`, 8000, 150);
  const gotoDonate = async () => { await evalJs(`location.hash = '#/donate'`); await wait(650); await waitImgs(); await wait(150); };

  const collect = () => evalJs(`(() => {
    const rect = (r) => ({ left: +r.left.toFixed(2), right: +r.right.toFixed(2), top: +r.top.toFixed(2), bottom: +r.bottom.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) });
    const pick = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { ...rect(r), display: cs.display, visibility: cs.visibility, opacity: cs.opacity }; };
    const entries = [...document.querySelectorAll('.donate-page .sr-qr-entry')].map(e => ({ ...pick(e), padding: getComputedStyle(e).padding, gap: getComputedStyle(e).gap }));
    const frames = [...document.querySelectorAll('.donate-page .sr-qr-frame')].map(e => ({ ...pick(e), borderRadius: getComputedStyle(e).borderRadius }));
    const imgs = [...document.querySelectorAll('.donate-page .donate-qr')].map(im => {
      const cs = getComputedStyle(im);
      return { qr: im.dataset.qr, ...pick(im), naturalWidth: im.naturalWidth, naturalHeight: im.naturalHeight, complete: im.complete, hidden: im.hidden, currentSrc: im.currentSrc || '', srcAttr: im.getAttribute('src') || '', objectFit: cs.objectFit, padding: cs.padding, cursor: cs.cursor, alt: im.alt };
    });
    const titles = [...document.querySelectorAll('.donate-page .sr-qr-title')].map(e => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), width: +r.width.toFixed(2), top: +r.top.toFixed(2), fontSize: cs.fontSize, fontWeight: cs.fontWeight, textAlign: cs.textAlign, color: cs.color, margin: cs.margin }; });
    const tips = [...document.querySelectorAll('.donate-page .sr-qr-entry > .donate-tip')].map(e => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { text: e.textContent.trim(), width: +r.width.toFixed(2), height: +r.height.toFixed(2), fontSize: cs.fontSize, color: cs.color, textAlign: cs.textAlign }; });
    const card = document.querySelector('.donate-page .sr-card-qr'); const cr = card.getBoundingClientRect(); const ccs = getComputedStyle(card);
    const grid = document.querySelector('.donate-page .sr-qr-grid'); const gr = grid.getBoundingClientRect(); const gcs = getComputedStyle(grid);
    const ph = document.querySelector('.donate-page [data-qr-placeholder]'); const pcs = getComputedStyle(ph); const pr = ph.getBoundingClientRect();
    const lb = document.getElementById('qrLightbox'); const big = lb.querySelector('.lightbox-img');
    return {
      innerWidth, innerHeight, scrollX: +window.scrollX.toFixed(1), scrollY: +window.scrollY.toFixed(1),
      scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
      entries, frames, imgs, titles, tips,
      card: { ...rect(cr), padding: ccs.padding, borderLeft: ccs.borderLeftWidth, borderRight: ccs.borderRightWidth, maxWidth: ccs.maxWidth },
      grid: { ...rect(gr), gridTemplateColumns: gcs.gridTemplateColumns, gap: gcs.gap, maxWidth: gcs.maxWidth },
      placeholder: { hidden: ph.hidden, display: pcs.display, offsetParent: !!ph.offsetParent, width: +pr.width.toFixed(2), height: +pr.height.toFixed(2), text: (ph.innerText || '').trim() },
      lightbox: { hidden: lb.hidden, bigSrc: big?.getAttribute('src') || '', bigCurrentSrc: big?.currentSrc || '', bigNaturalWidth: big?.naturalWidth || 0, bigNaturalHeight: big?.naturalHeight || 0, bigComplete: !!big?.complete, bigAlt: big?.alt || '' },
      bodyText: document.querySelector('.donate-page')?.innerText || '',
    };
  })()`);
  const pageSha = (url) => evalJs(`(async () => {
    const b = new Uint8Array(await (await fetch(${JSON.stringify(url)}, { cache: 'no-store' })).arrayBuffer());
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', b));
    return [...d].map(x => x.toString(16).padStart(2, '0')).join('');
  })()`);

  /* ================= 0. 加载页面 ================= */
  await send('Page.navigate', { url: URL }); await wait(1800);
  await evalJs(`localStorage.clear()`);
  await send('Page.reload', {}); await wait(1800);
  await viewport(1280, 860, false);
  await gotoDonate();

  /* ================= 1. 桌面 1280×860 双二维码 ================= */
  console.log('\n【1 桌面 1280×860：双二维码真实显示与尺寸】');
  const d = await collect();
  summary.notes.desktop1280 = { frames: d.frames, imgs: d.imgs.map(i => ({ qr: i.qr, w: i.width, h: i.height, nw: i.naturalWidth, nh: i.naturalHeight, hidden: i.hidden, src: i.srcAttr, currentSrc: i.currentSrc })), card: d.card, grid: d.grid, titles: d.titles, tips: d.tips, scrollWidth: d.scrollWidth, innerWidth: d.innerWidth };
  const ali = d.imgs.find(i => i.qr === 'alipay'), wx = d.imgs.find(i => i.qr === 'wechat');
  check('支持页打开且双入口为支付宝 / 微信支付', d.entries.length === 2 && d.imgs.length === 2 && d.titles[0]?.text === '支付宝' && d.titles[1]?.text === '微信支付', JSON.stringify(d.titles.map(t => t.text)));
  check('支付宝二维码完整加载（1260×1960）且可见', !!ali && ali.complete && ali.naturalWidth === 1260 && ali.naturalHeight === 1960 && !ali.hidden && ali.display !== 'none' && ali.visibility === 'visible' && ali.width > 0 && /assets\/alipay_qr\.png$/.test(ali.currentSrc), JSON.stringify(ali && { w: ali.width, h: ali.height, nw: ali.naturalWidth, nh: ali.naturalHeight, hidden: ali.hidden }));
  check('微信二维码真实加载（1440×1928）且正常显示，非占位', !!wx && wx.complete && wx.naturalWidth === 1440 && wx.naturalHeight === 1928 && !wx.hidden && wx.display !== 'none' && wx.visibility === 'visible' && wx.width > 0 && wx.srcAttr === 'assets/wechat_qr.png' && /assets\/wechat_qr\.png$/.test(wx.currentSrc), JSON.stringify(wx && { w: wx.width, h: wx.height, nw: wx.naturalWidth, nh: wx.naturalHeight, hidden: wx.hidden, src: wx.srcAttr }));
  check('降级占位在正常交付态隐藏（hidden + display:none）', d.placeholder.hidden === true && d.placeholder.display === 'none' && d.placeholder.offsetParent === false, JSON.stringify(d.placeholder));
  check('桌面双二维码框均为 240×240px（明显大于原 193px）', d.frames.length === 2 && d.frames.every(f => Math.abs(f.width - 240) < 0.6 && Math.abs(f.height - 240) < 0.6), d.frames.map(f => `${f.width}×${f.height}`).join(' / '));
  check('桌面双二维码左右并排（同一水平线、间距 12px）', Math.abs(d.frames[0].top - d.frames[1].top) < 1 && d.frames[1].left >= d.frames[0].right && Math.abs((d.frames[1].left - d.frames[0].right) - 12) < 0.8, JSON.stringify({ f0: { l: d.frames[0].left, r: d.frames[0].right, t: d.frames[0].top }, f1: { l: d.frames[1].left, r: d.frames[1].right, t: d.frames[1].top } }));
  check('两个二维码卡片（入口）等宽、内边距与留白一致', Math.abs(d.entries[0].width - d.entries[1].width) < 0.6 && d.entries[0].padding === d.entries[1].padding && Math.abs(d.frames[0].width - d.frames[1].width) < 0.6 && ali.padding === wx.padding && ali.padding === '8px', JSON.stringify({ ew: d.entries.map(e => e.width), ep: d.entries.map(e => e.padding), ip: [ali.padding, wx.padding] }));
  check('两个标题样式一致（字号/字重/居中/颜色/宽度）', d.titles.length === 2 && d.titles[0].fontSize === d.titles[1].fontSize && d.titles[0].fontWeight === d.titles[1].fontWeight && d.titles[0].textAlign === d.titles[1].textAlign && d.titles[0].color === d.titles[1].color && Math.abs(d.titles[0].width - d.titles[1].width) < 0.6, JSON.stringify(d.titles));
  check('两个扫码说明样式一致（字号/颜色/居中/宽度）', d.tips.length === 2 && d.tips[0].fontSize === d.tips[1].fontSize && d.tips[0].color === d.tips[1].color && d.tips[0].textAlign === d.tips[1].textAlign && Math.abs(d.tips[0].width - d.tips[1].width) < 0.6, JSON.stringify(d.tips.map(t => ({ w: t.width, fs: t.fontSize }))));
  check('二维码 object-fit: contain（完整显示不裁剪不拉伸）', ali.objectFit === 'contain' && wx.objectFit === 'contain' && ali.cursor === 'zoom-in' && wx.cursor === 'zoom-in', JSON.stringify({ a: ali.objectFit, w: wx.objectFit }));
  check('桌面左栏卡片宽度 534px（2×240 + 12 间距 + 内边距/边框）', Math.abs(d.card.width - 534) < 1, `${d.card.width}px`);
  check('桌面 1280×860 无横向溢出', d.scrollWidth <= d.innerWidth + 1 && d.bodyScrollWidth <= d.innerWidth + 1, JSON.stringify({ sw: d.scrollWidth, bw: d.bodyScrollWidth, vw: d.innerWidth }));
  await shot('01_desktop_1280_donate.png');

  const shaAli = await pageSha('assets/alipay_qr.png');
  const shaWx = await pageSha('assets/wechat_qr.png');
  summary.notes.resourceSha256 = { alipay: shaAli, wechat: shaWx, expectedWechat: WECHAT_SHA };
  check('资源内容校验：微信 SHA256=用户原图、支付宝 SHA256 未变', shaWx === WECHAT_SHA && shaAli === ALIPAY_SHA && shaWx !== shaAli, JSON.stringify({ wechat: shaWx.slice(0, 16), alipay: shaAli.slice(0, 16) }));

  /* ================= 2. 点击放大：支付宝 / 微信 ================= */
  console.log('\n【2 点击放大（真实鼠标点击）】');
  await clickEl('.donate-page img[data-qr="alipay"]');
  await poll(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return !l.hidden && im.complete && im.naturalWidth > 0; })()`, 5000, 100);
  await wait(200);
  const lbA = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); const r = im.getBoundingClientRect(); return { open: !l.hidden, src: im.getAttribute('src') || '', currentSrc: im.currentSrc || '', nw: im.naturalWidth, nh: im.naturalHeight, complete: im.complete, alt: im.alt, width: +r.width.toFixed(1), height: +r.height.toFixed(1), fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }; })()`);
  const shaAliBig = await pageSha(lbA.currentSrc);
  summary.notes.lightboxAlipay = lbA;
  check('点击支付宝二维码打开放大层，大图内容=支付宝原图（1260×1960 且 SHA256 一致）', lbA.open && lbA.complete && /assets\/alipay_qr\.png$/.test(lbA.currentSrc) && lbA.nw === 1260 && lbA.nh === 1960 && shaAliBig === ALIPAY_SHA, JSON.stringify({ open: lbA.open, src: lbA.currentSrc, nw: lbA.nw, nh: lbA.nh, sha: shaAliBig.slice(0, 16) }));
  check('支付宝放大图完整显示在视口内', lbA.fits && lbA.width > 200 && lbA.height > 300, JSON.stringify({ w: lbA.width, h: lbA.height, fits: lbA.fits }));
  await shot('02_desktop_lightbox_alipay.png');
  await closeLightbox();
  check('支付宝放大层点击遮罩关闭', (await evalJs(`document.getElementById('qrLightbox').hidden`)) === true);

  await clickEl('.donate-page img[data-qr="wechat"]');
  await poll(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return !l.hidden && im.complete && im.naturalWidth > 0 && /wechat_qr\\.png$/.test(im.currentSrc || ''); })()`, 5000, 100);
  await wait(200);
  const lbW = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); const r = im.getBoundingClientRect(); const trig = document.querySelector('.donate-page img[data-qr="wechat"]'); return { open: !l.hidden, src: im.getAttribute('src') || '', currentSrc: im.currentSrc || '', triggerSrc: trig.currentSrc || '', nw: im.naturalWidth, nh: im.naturalHeight, complete: im.complete, alt: im.alt, width: +r.width.toFixed(1), height: +r.height.toFixed(1), fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }; })()`);
  const shaWxBig = await pageSha(lbW.currentSrc);
  summary.notes.lightboxWechat = { ...lbW, sha256: shaWxBig };
  check('点击微信二维码打开放大层，大图内容=微信原图（1440×1928 且 SHA256 与原图一致）', lbW.open && lbW.complete && /assets\/wechat_qr\.png$/.test(lbW.currentSrc) && lbW.currentSrc === lbW.triggerSrc && lbW.nw === 1440 && lbW.nh === 1928 && shaWxBig === WECHAT_SHA, JSON.stringify({ open: lbW.open, src: lbW.currentSrc, nw: lbW.nw, nh: lbW.nh, sha: shaWxBig.slice(0, 16) }));
  check('微信放大图完整显示在视口内且 alt 正确', lbW.fits && lbW.width > 200 && lbW.height > 300 && lbW.alt === '微信收款码', JSON.stringify({ w: lbW.width, h: lbW.height, fits: lbW.fits, alt: lbW.alt }));
  await shot('03_desktop_lightbox_wechat.png');
  await closeLightbox();
  check('微信放大层点击遮罩关闭', (await evalJs(`document.getElementById('qrLightbox').hidden`)) === true);

  /* ================= 3. 其他常见宽度 ================= */
  console.log('\n【3 其他常见窗口宽度：布局与无横向溢出】');
  summary.notes.widths = {};
  for (const [w, h] of [[1366, 768], [1440, 900], [1920, 1080], [1024, 768], [900, 700], [800, 600], [768, 800]]) {
    await viewport(w, h, false);
    await wait(200);
    const m = await collect();
    const overflow = m.scrollWidth > w + 1 || m.bodyScrollWidth > w + 1;
    summary.notes.widths[`${w}x${h}`] = { frames: m.frames.map(f => ({ w: f.width, h: f.height, top: f.top, left: f.left })), scrollWidth: m.scrollWidth, innerWidth: m.innerWidth, entries: m.entries.map(e => e.width), card: m.card.width };
    check(`${w}×${h}：无横向溢出`, !overflow, JSON.stringify({ sw: m.scrollWidth, bw: m.bodyScrollWidth, vw: m.innerWidth }));
    if (w >= 1024) {
      const ok240 = m.frames.length === 2 && m.frames.every(f => Math.abs(f.width - 240) < 0.6 && Math.abs(f.height - 240) < 0.6);
      const side = Math.abs(m.frames[0].top - m.frames[1].top) < 1 && m.frames[1].left > m.frames[0].right;
      check(`${w}×${h}：双二维码仍为 240×240 并排`, ok240 && side, JSON.stringify({ frames: m.frames.map(f => `${f.width}×${f.height}`), side }));
    } else if (w === 800) {
      const eq = m.frames.length === 2 && Math.abs(m.frames[0].width - m.frames[1].width) < 0.6 && Math.abs(m.frames[0].width - m.frames[0].height) < 0.6 && m.frames[0].width > 180 && m.frames[0].width < 240;
      check(`800×600：窄桌面下双框等比响应式缩小且等尺寸（不溢出）`, eq, m.frames.map(f => `${f.width}×${f.height}`).join(' / '));
    } else if (w === 768) {
      const ok = m.frames.length === 2 && m.frames.every(f => Math.abs(f.width - 240) < 0.6 && Math.abs(f.height - 240) < 0.6);
      check('768×800：双框仍 240×240', ok, m.frames.map(f => `${f.width}×${f.height}`).join(' / '));
    }
    if (w === 1366) await shot('04_desktop_1366_donate.png');
    if (w === 1024) await shot('05_desktop_1024_donate.png');
  }

  /* ================= 4. 英文界面 ================= */
  console.log('\n【4 英文界面（i18n）】');
  await viewport(1280, 860, false);
  await switchLang('en-US');
  await gotoDonate();
  const en = await collect();
  check('英文支持页显示 Alipay / WeChat Pay，无 coming soon/占位', /Alipay/.test(en.bodyText) && /WeChat Pay/.test(en.bodyText) && !/coming soon|待补充/i.test(en.bodyText), en.bodyText.replace(/\s+/g, ' ').slice(0, 140));
  check('英文界面双二维码仍真实加载、占位隐藏', en.imgs.length === 2 && en.imgs.every(i => i.complete && i.naturalWidth > 0 && !i.hidden) && en.placeholder.hidden === true && en.placeholder.display === 'none');
  await switchLang('zh-CN');
  await gotoDonate();

  /* ================= 5. 移动端 390×844 ================= */
  console.log('\n【5 移动端 390×844：上下排列、240×240】');
  await viewport(390, 844, true);
  await evalJs(`location.hash = '#/home'`); await wait(350);
  await gotoDonate();
  await evalJs(`window.scrollTo(0, 0)`); await wait(200);
  const mo = await collect();
  summary.notes.mobile390 = { frames: mo.frames, imgs: mo.imgs.map(i => ({ qr: i.qr, w: i.width, h: i.height, nw: i.naturalWidth, nh: i.naturalHeight, hidden: i.hidden })), entries: mo.entries.map(e => ({ w: e.width, left: e.left, right: e.right })), card: mo.card, scrollWidth: mo.scrollWidth, innerWidth: mo.innerWidth, scrollHeight: mo.scrollHeight, innerHeight: mo.innerHeight };
  check('移动端双二维码均为 240×240px', mo.frames.length === 2 && mo.frames.every(f => Math.abs(f.width - 240) < 0.6 && Math.abs(f.height - 240) < 0.6), mo.frames.map(f => `${f.width}×${f.height}`).join(' / '));
  check('移动端双二维码上下排列（支付宝在上、微信在下）', mo.frames[1].top >= mo.frames[0].bottom && Math.abs(mo.frames[0].left - mo.frames[1].left) < 1, JSON.stringify({ f0: { t: mo.frames[0].top, b: mo.frames[0].bottom, l: mo.frames[0].left }, f1: { t: mo.frames[1].top, b: mo.frames[1].bottom, l: mo.frames[1].left } }));
  check('移动端两张二维码卡片等宽、内边距一致、居中对称', Math.abs(mo.entries[0].width - mo.entries[1].width) < 0.6 && mo.entries[0].padding === mo.entries[1].padding && Math.abs((mo.frames[0].left - mo.card.left) - (mo.card.right - mo.frames[0].right)) < 2, JSON.stringify({ ew: mo.entries.map(e => e.width), gapL: +(mo.frames[0].left - mo.card.left).toFixed(1), gapR: +(mo.card.right - mo.frames[0].right).toFixed(1) }));
  check('移动端两个二维码均真实加载并可见（非占位）', mo.imgs.length === 2 && mo.imgs.every(i => i.complete && i.naturalWidth > 0 && !i.hidden && i.display !== 'none' && i.width > 0) && mo.imgs[0].naturalWidth === 1260 && mo.imgs[1].naturalWidth === 1440 && mo.placeholder.hidden === true && mo.placeholder.display === 'none', JSON.stringify(mo.imgs.map(i => ({ qr: i.qr, nw: i.naturalWidth, nh: i.naturalHeight, hidden: i.hidden }))));
  check('移动端页面纵向可滚动、无横向溢出', mo.scrollHeight > mo.innerHeight && mo.scrollWidth <= 390 + 1 && mo.bodyScrollWidth <= 390 + 1, JSON.stringify({ sh: mo.scrollHeight, ih: mo.innerHeight, sw: mo.scrollWidth, bw: mo.bodyScrollWidth }));
  // 截图：滚到二维码卡片（实际视口）+ 卡片完整裁剪图
  await evalJs(`(() => { const c = document.querySelector('.donate-page .sr-card-qr'); const y = c.getBoundingClientRect().top + window.scrollY; window.scrollTo(0, Math.max(0, y - 70)); })()`);
  await wait(250);
  await shot('06_mobile_390_donate.png');
  // 移动端点击放大（支付宝 + 微信）
  await clickEl('.donate-page img[data-qr="alipay"]');
  await poll(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return !l.hidden && im.complete && im.naturalWidth > 0; })()`, 5000, 100); await wait(200);
  const mLbA = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); const r = im.getBoundingClientRect(); return { open: !l.hidden, src: im.currentSrc || '', nw: im.naturalWidth, nh: im.naturalHeight, fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }; })()`);
  check('移动端点击支付宝二维码可放大且大图为原图', mLbA.open && /assets\/alipay_qr\.png$/.test(mLbA.src) && mLbA.nw === 1260 && mLbA.nh === 1960 && mLbA.fits, JSON.stringify(mLbA));
  await closeLightbox();
  await clickEl('.donate-page img[data-qr="wechat"]');
  await poll(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return !l.hidden && im.complete && im.naturalWidth > 0 && /wechat_qr\\.png$/.test(im.currentSrc || ''); })()`, 5000, 100); await wait(200);
  const mLbW = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); const r = im.getBoundingClientRect(); return { open: !l.hidden, src: im.currentSrc || '', nw: im.naturalWidth, nh: im.naturalHeight, fits: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })()`);
  const shaMobileWx = await pageSha(mLbW.src);
  summary.notes.mobileLightboxWechat = { ...mLbW, sha256: shaMobileWx };
  check('移动端点击微信二维码可放大且大图=原图（1440×1928、SHA256 一致）', mLbW.open && /assets\/wechat_qr\.png$/.test(mLbW.src) && mLbW.nw === 1440 && mLbW.nh === 1928 && shaMobileWx === WECHAT_SHA && mLbW.fits, JSON.stringify({ ...mLbW, sha: shaMobileWx.slice(0, 16) }));
  await shot('07_mobile_390_lightbox_wechat.png');
  await closeLightbox();
  await send('Emulation.clearDeviceMetricsOverride', {}); await wait(250);

  /* ================= 6. 加载失败降级（保留） ================= */
  console.log('\n【6 图片加载失败降级提示（正常流程检查之后模拟）】');
  await viewport(1280, 860, false);
  await evalJs(`location.hash = '#/home'`); await wait(350);
  await gotoDonate();
  phase = 'fallback';
  await evalJs(`(() => { const im = document.querySelector('.donate-page img[data-qr="wechat"]'); im.src = 'assets/__missing_wechat_qr_test__.png'; })()`);
  await wait(800);
  const fb = await evalJs(`(() => { const im = document.querySelector('.donate-page img[data-qr="wechat"]'); const ph = document.querySelector('.donate-page [data-qr-placeholder]'); const cs = getComputedStyle(ph); const r = ph.getBoundingClientRect(); return { imgHidden: im.hidden, imgDisplay: getComputedStyle(im).display, phHidden: ph.hidden, phDisplay: cs.display, phVisible: ph.offsetParent !== null && r.width > 0 && r.height > 0, phText: ph.innerText || '', lightboxHidden: document.getElementById('qrLightbox').hidden }; })()`);
  check('微信图片加载失败时：img 隐藏、降级提示可见且文案合理', fb.imgHidden === true && fb.imgDisplay === 'none' && fb.phHidden === false && fb.phDisplay !== 'none' && fb.phVisible && /无法加载/.test(fb.phText) && /支付宝/.test(fb.phText), JSON.stringify(fb));
  await click('.donate-page [data-qr-placeholder]'); await wait(200);
  check('失败降级态点击占位不打开空白放大层', (await evalJs(`document.getElementById('qrLightbox').hidden`)) === true);
  await shot('08_desktop_fallback_state.png');
  phase = 'restore';
  await evalJs(`location.hash = '#/home'`); await wait(350);
  await gotoDonate();
  const rs = await evalJs(`(() => { const ims = [...document.querySelectorAll('.donate-page .donate-qr')]; const ph = document.querySelector('[data-qr-placeholder]'); return { both: ims.length === 2 && ims.every(im => im.complete && im.naturalWidth > 0 && !im.hidden), phHidden: ph.hidden && getComputedStyle(ph).display === 'none' }; })()`);
  check('重新进入支持页恢复真实微信二维码（占位隐藏）', rs.both && rs.phHidden, JSON.stringify(rs));

  /* ================= 7. 错误与网络检查 ================= */
  console.log('\n【7 图片加载网络 / 运行时异常】');
  const normalAssetResp = net.responses.filter(r => r.phase === 'normal' && /assets\/(alipay|wechat)_qr\.png/.test(r.url));
  const normalAssetFail = net.failures.filter(f => f.phase === 'normal' && /assets\/(alipay|wechat)_qr\.png/.test(f.url));
  const normalErrors = logErrors.filter(l => l.phase === 'normal' && !/favicon/.test(l.url || l.text));
  const normalConsoleErrors = consoleErrors.filter(l => l.phase === 'normal');
  summary.notes.network = { normalAssetResp, normalAssetFail, failuresAll: net.failures, normalErrors, normalConsoleErrors, exceptions };
  check('正常流程支付宝/微信图片请求均 200 且无加载失败', normalAssetResp.some(r => /alipay_qr\.png/.test(r.url) && r.status === 200) && normalAssetResp.some(r => /wechat_qr\.png/.test(r.url) && r.status === 200) && normalAssetFail.length === 0, JSON.stringify({ resp: normalAssetResp.map(r => `${r.url.split('/').pop()}:${r.status}`), fail: normalAssetFail }));
  check('正常流程无控制台/资源错误、无运行时异常', normalErrors.length === 0 && normalConsoleErrors.length === 0 && exceptions.length === 0, JSON.stringify({ logErrors: normalErrors.slice(0, 2), consoleErrors: normalConsoleErrors.slice(0, 2), exceptions: exceptions.slice(0, 2) }));
  check('模拟失败阶段的网络失败仅来自测试用缺失文件（非真实资源）', net.failures.every(f => f.phase !== 'normal' && /__missing_wechat_qr_test__/.test(f.url)), JSON.stringify(net.failures));

  check('无运行时异常（全流程）', exceptions.length === 0, exceptions.slice(0, 3).map(e => e.text).join(' | '));
} catch (e) {
  failures++; console.error('脚本异常：', e.stack || e.message);
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
summary.checks = { total: checks, failures };
try { writeFileSync(path.join(TASK_OUT, 'logs', 'browser_phase352_metrics.json'), JSON.stringify(summary, null, 2)); } catch (e) {}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${checks} checks, ${failures} failures)`);
process.exit(failures ? 1 : 0);
