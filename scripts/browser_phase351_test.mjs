// ============================================================
// PHASE 351 browser acceptance（实时浏览器 + CDP）
// 覆盖：顶部关于整合、关于/反馈窗口打开关闭、使用说明独立窗口与 A–H 章节导航/滚动/公式、
//       支持与资源双二维码（支付宝加载 / 微信占位 / 图片放入后自动显示）、桌面端与移动端布局。
// 用法: node scripts/browser_phase351_test.mjs
// 输出：控制台 check 结果 + 任务目录 screenshots/*.png
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { VERSION_LABEL } from '../js/version.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TASK_OUT = 'D:/CDXProject/CastingResearch/StepToV2_3_0_UI_Guide_Support_351';
const SHOT_DIR = path.join(TASK_OUT, 'screenshots');
try { mkdirSync(SHOT_DIR, { recursive: true }); } catch (e) {}
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const CDP_PORT = 9301;
const URL = 'http://localhost:8090/';
const PROFILE = path.join(TASK_OUT, 'logs', '_edge_profile_p351');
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
  const click = (sel) => evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const poll = async (expr, ms = 20000, step = 300) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await evalJs(expr); if (v) return v; await wait(step); } return null; };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
  };
  const switchLang = async (loc) => { await click(`.lang-btn[data-lang="${loc}"]`); await wait(700); };
  const viewport = async (w, h, mobile = false) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }); await wait(300); };

  await send('Page.navigate', { url: URL }); await wait(1800);
  await evalJs(`localStorage.clear()`);
  await send('Page.reload', {}); await wait(1800);
  await viewport(1280, 860, false);

  /* ================= 1. 顶部状态栏合并 ================= */
  console.log('\n【1 顶部状态栏】');
  const top = await evalJs(`(() => ({
    guide: !!document.getElementById('btnGuide') && !document.getElementById('btnGuide').hidden,
    about: !!document.getElementById('btnAbout') && !document.getElementById('btnAbout').hidden,
    noSource: !document.getElementById('btnSource') && !document.getElementById('feedbackModal'),
    aboutText: document.getElementById('btnAbout')?.innerText.trim(),
    guideText: document.getElementById('btnGuide')?.innerText.trim(),
    visibleTopBtns: [...document.querySelectorAll('.topbar-actions button')].filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.id),
  }))()`);
  check('顶部保留「使用说明」「关于」', top.guide && top.about && top.aboutText === '关于', JSON.stringify(top));
  check('顶部不再有独立「反馈」入口/旧反馈弹窗', top.noSource && !top.visibleTopBtns.includes('btnSource'), JSON.stringify(top.visibleTopBtns));
  check('使用说明命名更新为「使用说明」', top.guideText === '使用说明', top.guideText);

  /* ================= 2. 关于窗口（含反馈） ================= */
  console.log('\n【2 关于窗口 + 反馈】');
  await click('#btnAbout'); await wait(300);
  const about = await evalJs(`(() => {
    const m = document.getElementById('aboutModal'); const fb = document.querySelector('#aboutFeedback');
    return {
      open: m && !m.hidden,
      text: m?.innerText || '',
      feedbackVisible: !!fb && fb.offsetParent !== null,
      feedbackText: fb?.innerText || '',
      issuesHref: fb?.querySelector('a[href*="github.com/thezhazhe/CastingToolbox/issues"]')?.href || '',
      mailtos: [...(fb?.querySelectorAll('a[href^="mailto:"]') || [])].map(a => a.getAttribute('href')),
      guideStillHidden: document.getElementById('guideModal').hidden,
      noDupFeedback: !document.getElementById('feedbackModal'),
      hasScroll: m ? m.scrollHeight >= m.clientHeight : false,
    };
  })()`);
  check('点击「关于」打开关于窗口', about.open);
  check('关于窗口内包含反馈区（可见，非嵌套第二个窗口）', about.feedbackVisible && /反馈与建议/.test(about.feedbackText) && about.noDupFeedback);
  check('反馈渠道保留：GitHub Issues + 邮箱', /github\.com\/thezhazhe\/CastingToolbox\/issues/.test(about.issuesHref) && about.mailtos.some(h => /320451242@QQ\.COM/i.test(h)), JSON.stringify({ issues: about.issuesHref, mailtos: about.mailtos }));
  check('关于含版本/主要功能/使用边界/许可', about.text.includes(VERSION_LABEL) && /15 个计算器/.test(about.text) && /使用边界/.test(about.text) && /MIT/.test(about.text));
  check('反馈含不上传说明与感谢', /不会自动上传/.test(about.feedbackText) && /谢谢你/.test(about.feedbackText));
  await shot('01_desktop_about_feedback.png');
  await click('[data-close-about]'); await wait(200);
  check('关于窗口关闭按钮可关闭', (await evalJs(`document.getElementById('aboutModal').hidden`)) === true);
  await click('#btnAbout'); await wait(200);
  await click('#btnAbout'); // no-op on btn; close by Escape
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`); await wait(150);
  check('关于窗口 Esc 可关闭', (await evalJs(`document.getElementById('aboutModal').hidden`)) === true);
  await click('#btnAbout'); await wait(200);
  await evalJs(`document.getElementById('aboutModal').click()`); await wait(150);
  check('关于窗口点击遮罩可关闭', (await evalJs(`document.getElementById('aboutModal').hidden`)) === true);

  /* ================= 3. 使用说明独立窗口 ================= */
  console.log('\n【3 使用说明（独立窗口 / A–H / 公式 / 导航 / 滚动）】');
  await click('#btnGuide'); await wait(350);
  const g1 = await evalJs(`(() => {
    const m = document.getElementById('guideModal'); const root = document.getElementById('guideRoot');
    const items = [...root.querySelectorAll('.guide-nav-item')];
    return {
      open: m && !m.hidden,
      aboutHidden: document.getElementById('aboutModal').hidden,
      title: document.getElementById('guideTitle')?.textContent || '',
      navIds: items.map(b => b.dataset.guideTopic),
      navCount: items.length,
      groupTitles: [...root.querySelectorAll('.guide-nav-title')].map(e => e.textContent),
      hasScrollContainer: !!root.querySelector('.guide-article'),
    };
  })()`);
  check('点击「使用说明」打开独立窗口（关于仍关闭）', g1.open && g1.aboutHidden);
  check('默认总览为 A 章', /^A\./.test(g1.title) && /产品总览/.test(g1.title), g1.title);
  check('导航 24 章节且 A–H 排首位', g1.navCount === 24 && JSON.stringify(g1.navIds.slice(0, 8)) === JSON.stringify(['overview', 'quickStart', 'hotspotPrinciples', 'riserPrinciples', 'gatingPrinciples', 'campbellPrinciples', 'parameters', 'troubleshooting']), g1.navIds.slice(0, 8).join(','));
  // C 章：公式、警告、滚动
  await click('.guide-nav-item[data-guide-topic="hotspotPrinciples"]'); await wait(250);
  const gC = await evalJs(`(() => {
    const root = document.getElementById('guideRoot');
    const art = root.querySelector('.guide-article');
    const before = art.scrollTop; art.scrollTop = 200;
    return {
      title: document.getElementById('guideTitle')?.textContent || '',
      text: art.innerText,
      formulas: root.querySelectorAll('.guide-formula').length,
      formulaExpr: [...root.querySelectorAll('.guide-formula-expr')].map(e => e.textContent).join('\\n'),
      warnings: root.querySelectorAll('.guide-warnings').length,
      scrollable: art.scrollHeight > art.clientHeight,
      scrolled: art.scrollTop > before,
      deepCount: root.querySelectorAll('.guide-deep').length,
    };
  })()`);
  check('C 章热节原理公式卡与重要警告可见', /^C\./.test(gC.title) && gC.formulas >= 4 && gC.warnings >= 1 && /M_detect = min\(V \/ A, d \/ 3\)/.test(gC.formulaExpr), JSON.stringify({ f: gC.formulas, w: gC.warnings }));
  check('C 章含 G1/置信度/设计Mc/单侧距离说明', /uniform_wall_plateau/.test(gC.text) && /fracThin/.test(gC.text) && /0\.40×normM/.test(gC.text) && /单侧距离/.test(gC.text));
  check('使用说明正文可滚动（scrollTop 生效）', gC.hasScrollContainer !== false && gC.scrollable && gC.scrolled);
  await shot('02_desktop_guide_hotspot.png');
  // D/E/F 公式检查
  await click('.guide-nav-item[data-guide-topic="riserPrinciples"]'); await wait(250);
  const gD = await evalJs(`document.querySelector('.guide-article')?.innerText || ''`);
  check('D 章含 Mr=1.2Mc、η·Vr≥ε·(Vc+Vr)、Vc 非 regionVolume、体积校核局限', /Mr_target = 1\.2 × Mc/.test(gD) && /η·Vr ≥ ε·\(Vc \+ Vr\)/.test(gD) && /不是软件自动识别的局部热节体积/.test(gD) && /不代表铸件已致密/.test(gD));
  await click('.guide-nav-item[data-guide-topic="gatingPrinciples"]'); await wait(250);
  const gE = await evalJs(`document.querySelector('.guide-article')?.innerText || ''`);
  check('E 章含浇注时间/奥赞/速度目标与适用边界', /71\.47/.test(gE) && /0\.70×\(1\.41 \+ wall\/14\.59\)/.test(gE) && /A_rec = max\(A_gt, A_target\)/.test(gE) && /企业/.test(gE));
  await click('.guide-nav-item[data-guide-topic="campbellPrinciples"]'); await wait(250);
  const gF = await evalJs(`document.querySelector('.guide-article')?.innerText || ''`);
  check('F 章声明简化 Campbell-inspired、1:1:4 与最终速度仅显示', /Campbell-inspired/.test(gF) && /不是完整原始方法|不得宣称完整复现/.test(gF) && /1:1:4/.test(gF) && /仅显示/.test(gF));
  await click('.guide-nav-item[data-guide-topic="parameters"]'); await wait(250);
  const gG = await evalJs(`document.querySelector('.guide-article')?.innerText || ''`);
  check('G 章含材料表/液态-固态密度/来源可信度分类及标准标注', /RISER_MATERIALS/.test(gG) && /液态/.test(gG) && /固态/.test(gG) && /GB\/T 42124\.3-2025/.test(gG) && /GB\/T 6414-2017/.test(gG));
  await click('.guide-nav-item[data-guide-topic="troubleshooting"]'); await wait(250);
  const gH = await evalJs(`document.querySelector('.guide-article')?.innerText || ''`);
  check('H 章覆盖无热节/多热节/置信度/校核通过≠合格/导入/缺陷不一致', /为什么没有识别出热节/.test(gH) && /为什么出现多个热节/.test(gH) && /置信度/.test(gH) && /为什么冒口校核通过仍不能保证没有缩松/.test(gH) && /模型导入后结果异常/.test(gH) && /实际铸件缺陷不一致/.test(gH));
  // 相关章节跳转
  await click('.guide-related button[data-guide-topic="overview"]'); await wait(200);
  check('相关章节链接可跳转', /^A\./.test(await evalJs(`document.getElementById('guideTitle')?.textContent || ''`)));
  // 计算器情境入口
  await click('[data-close-guide]'); await wait(150);
  await evalJs(`location.hash = '#/calculators/riser'`); await wait(900);
  await click('#btnGuide'); await wait(300);
  check('计算器页面打开说明自动定位对应专题', /冒口设计/.test(await evalJs(`document.getElementById('guideTitle')?.textContent || ''`)) && (await evalJs(`document.querySelector('.guide-nav-item.on')?.dataset.guideTopic`)) === 'riser');
  await click('[data-close-guide]'); await wait(150);
  await evalJs(`location.hash = '#/home'`); await wait(600);

  /* ================= 4. 支持与资源页 + 双二维码真实显示（任务352更新） ================= */
  console.log('\n【4 支持与资源 / 双二维码真实显示】');
  await evalJs(`location.hash = '#/donate'`); await wait(800);
  const dn = await evalJs(`(() => {
    const page = document.querySelector('.donate-page');
    const frames = [...document.querySelectorAll('.donate-page .sr-qr-frame')].map(e => { const r = e.getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; });
    const ali = document.querySelector('.donate-page img[data-qr="alipay"]');
    const wx = document.querySelector('.donate-page img[data-qr="wechat"]');
    const ph = document.querySelector('.donate-page [data-qr-placeholder]');
    const styles = wx ? getComputedStyle(wx) : null;
    return {
      page: !!page,
      text: page?.innerText || '',
      entries: document.querySelectorAll('.donate-page .sr-qr-entry').length,
      titles: [...document.querySelectorAll('.donate-page .sr-qr-title')].map(e => e.textContent.trim()),
      frames,
      aliLoaded: !!ali && ali.complete && ali.naturalWidth > 0 && getComputedStyle(ali).display !== 'none',
      wxSrcAttr: wx?.getAttribute('src') || '',
      wxLoaded: !!wx && wx.complete && wx.naturalWidth > 0 && !wx.hidden && styles?.display !== 'none',
      wxNaturalWidth: wx ? wx.naturalWidth : null,
      wxNaturalHeight: wx ? wx.naturalHeight : null,
      wxPlaceholderHidden: !ph || ph.hidden || ph.offsetParent === null,
      lightboxHidden: document.getElementById('qrLightbox').hidden,
    };
  })()`);
  check('支持与资源页打开且双入口（支付宝 / 微信支付）', dn.page && dn.entries === 2 && dn.titles.includes('支付宝') && dn.titles.includes('微信支付'), JSON.stringify(dn.titles));
  check('两个二维码显示框尺寸一致（等宽等高）', dn.frames.length === 2 && Math.abs(dn.frames[0].w - dn.frames[1].w) < 1 && Math.abs(dn.frames[0].h - dn.frames[1].h) < 1, JSON.stringify(dn.frames));
  check('支付宝二维码完整加载', dn.aliLoaded);
  check('微信二维码真实加载显示（原图 1440×1928）、降级占位隐藏、路径 assets/wechat_qr.png', dn.wxLoaded && dn.wxPlaceholderHidden && dn.wxSrcAttr === 'assets/wechat_qr.png' && dn.wxNaturalWidth === 1440 && dn.wxNaturalHeight === 1928, JSON.stringify({ loaded: dn.wxLoaded, phHidden: dn.wxPlaceholderHidden, src: dn.wxSrcAttr, nw: dn.wxNaturalWidth, nh: dn.wxNaturalHeight }));
  check('自愿支持/不影响功能文案', /自愿支持/.test(dn.text) && /不影响任何功能使用/.test(dn.text));
  await shot('03b_desktop_support_qr_codes.png');
  // 点击支付宝放大
  await click('.donate-page img[data-qr="alipay"]'); await wait(250);
  const lb1 = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return { open: !l.hidden, src: im?.getAttribute('src') || '' }; })()`);
  check('点击支付宝二维码打开放大层且大图为支付宝', lb1.open && /alipay_qr\.png/.test(lb1.src), JSON.stringify(lb1));
  await evalJs(`document.getElementById('qrLightbox').click()`); await wait(150);
  check('二维码放大层点击关闭', (await evalJs(`document.getElementById('qrLightbox').hidden`)) === true);
  // 点击微信二维码放大（任务352：真实图片可放大）
  await click('.donate-page img[data-qr="wechat"]'); await wait(350);
  const lb2 = await evalJs(`(() => { const l = document.getElementById('qrLightbox'); const im = l.querySelector('.lightbox-img'); return { open: !l.hidden, src: im?.getAttribute('src') || '', nw: im?.naturalWidth || 0, nh: im?.naturalHeight || 0 }; })()`);
  check('点击微信二维码打开放大层且大图为微信原图', lb2.open && /wechat_qr\.png/.test(lb2.src) && lb2.nw === 1440 && lb2.nh === 1928, JSON.stringify(lb2));
  await evalJs(`document.getElementById('qrLightbox').click()`); await wait(150);
  check('微信二维码放大层点击关闭', (await evalJs(`document.getElementById('qrLightbox').hidden`)) === true);
  // 重新进入支持页仍直接显示真实微信二维码（占位隐藏）
  await evalJs(`location.hash = '#/home'`); await wait(400); await evalJs(`location.hash = '#/donate'`); await wait(700);
  check('重新进入支持页两个二维码均正常加载、占位保持隐藏', await evalJs(`(() => { const ph = document.querySelector('[data-qr-placeholder]'); const ims = [...document.querySelectorAll('.donate-page .donate-qr')]; return ims.length === 2 && ims.every(im => im.complete && im.naturalWidth > 0 && !im.hidden) && (!ph || ph.hidden); })()`) === true);

  /* ================= 5. 英文切换 ================= */
  console.log('\n【5 i18n 英文】');
  await switchLang('en-US'); await wait(500);
  await evalJs(`location.hash = '#/donate'`); await wait(700);
  const enDonate = await evalJs(`document.querySelector('.donate-page')?.innerText || ''`);
  check('英文支持页：Alipay / WeChat Pay 且不再出现占位文案', /Alipay/.test(enDonate) && /WeChat Pay/.test(enDonate) && !/coming soon|待补充/i.test(enDonate), enDonate.slice(0, 160));
  await click('#btnAbout'); await wait(250);
  const enAbout = await evalJs(`document.getElementById('aboutModal')?.innerText || ''`);
  check('英文关于含 Feedback/Main features/15 calculators 且无旧检测中心', /Feedback/.test(enAbout) && /Main features/.test(enAbout) && /15 calculators/.test(enAbout) && !/Process Inspection Center/.test(enAbout));
  await click('[data-close-about]'); await wait(150);
  await click('#btnGuide'); await wait(300);
  check('英文使用说明核心章节标题正确', /^A\./.test(await evalJs(`document.getElementById('guideTitle')?.textContent || ''`)) || /A\./.test(await evalJs(`document.getElementById('guideTitle')?.textContent || ''`)));
  await click('[data-close-guide]'); await wait(150);
  await switchLang('zh-CN'); await wait(500);

  /* ================= 6. 移动端 390×844 ================= */
  console.log('\n【6 移动端 390×844】');
  await evalJs(`location.hash = '#/home'`); await wait(500);
  await viewport(390, 844, true);
  const mTop = await evalJs(`(() => {
    const b = document.getElementById('btnAbout'); const g = document.getElementById('btnGuide');
    const rb = b?.getBoundingClientRect(); const rg = g?.getBoundingClientRect();
    return { aboutVisible: !!b && getComputedStyle(b).display !== 'none' && rb.width > 0 && rb.right <= innerWidth + 1, guideVisible: !!g && getComputedStyle(g).display !== 'none' && rg.width > 0, overflow: document.documentElement.scrollWidth > innerWidth + 1, sw: document.documentElement.scrollWidth, vw: innerWidth };
  })()`);
  check('移动端顶栏：关于/使用说明可用且无横向溢出', mTop.aboutVisible && mTop.guideVisible && !mTop.overflow, JSON.stringify(mTop));
  await click('#btnAbout'); await wait(250);
  const mAbout = await evalJs(`(() => { const m = document.querySelector('#aboutModal .modal'); const r = m.getBoundingClientRect(); const fb = document.querySelector('#aboutFeedback'); return { fits: r.left >= -1 && r.right <= innerWidth + 1, feedbackVisible: !!fb && fb.offsetParent !== null, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; })()`);
  check('移动端关于窗口适配且反馈区可见', mAbout.fits && mAbout.feedbackVisible && !mAbout.overflow, JSON.stringify(mAbout));
  await shot('04_mobile_about_feedback.png');
  await click('[data-close-about]'); await wait(150);
  await click('#btnGuide'); await wait(300);
  const mGuide = await evalJs(`(() => {
    const modal = document.querySelector('.guide-modal'); const r = modal.getBoundingClientRect();
    const root = document.getElementById('guideRoot');
    const item = root.querySelector('.guide-nav-item[data-guide-topic="hotspotPrinciples"]');
    return { fits: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, navVisible: !!item && item.offsetParent !== null, navCount: root.querySelectorAll('.guide-nav-item').length, overflow: document.documentElement.scrollWidth > innerWidth + 1, sw: document.documentElement.scrollWidth, vw: innerWidth };
  })()`);
  check('移动端使用说明窗口适配、章节导航可见', mGuide.fits && mGuide.navVisible && mGuide.navCount === 24 && !mGuide.overflow, JSON.stringify(mGuide));
  await evalJs(`document.querySelector('.guide-nav-item[data-guide-topic="hotspotPrinciples"]')?.scrollIntoView({block:'nearest'}); document.querySelector('.guide-nav-item[data-guide-topic="hotspotPrinciples"]')?.click()`);
  await wait(250);
  const mGuideC = await evalJs(`(() => {
    const art = document.querySelector('.guide-article'); const r = art.getBoundingClientRect();
    const t0 = art.scrollTop; art.scrollTop = 180;
    return { title: document.getElementById('guideTitle')?.textContent || '', readWidth: r.width, scrolled: art.scrollTop > t0, articleOverflowX: art.scrollWidth > art.clientWidth + 1, docOverflow: document.documentElement.scrollWidth > innerWidth + 1 };
  })()`);
  check('移动端说明正文可读/可滚动/无横向溢出', /^C\./.test(mGuideC.title) && mGuideC.readWidth > 250 && mGuideC.scrolled && !mGuideC.docOverflow, JSON.stringify(mGuideC));
  await shot('05_mobile_guide_hotspot.png');
  await click('[data-close-guide]'); await wait(150);
  await evalJs(`location.hash = '#/donate'`); await wait(700);
  const mDn = await evalJs(`(() => {
    const frames = [...document.querySelectorAll('.sr-qr-frame')].map(e => { const r = e.getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1) }; });
    const ph = document.querySelector('[data-qr-placeholder]'); const ims = [...document.querySelectorAll('.donate-page .donate-qr')];
    return { frames, phHidden: !ph || ph.hidden || ph.offsetParent === null, bothLoaded: ims.length === 2 && ims.every(im => im.complete && im.naturalWidth > 0 && !im.hidden && getComputedStyle(im).display !== 'none'), overflow: document.documentElement.scrollWidth > innerWidth + 1, sw: document.documentElement.scrollWidth, vw: innerWidth };
  })()`);
  check('移动端支持页双框等尺寸、上下排列、真实二维码均加载、占位隐藏、无横向溢出', mDn.frames.length === 2 && Math.abs(mDn.frames[0].w - mDn.frames[1].w) < 1 && Math.abs(mDn.frames[0].h - mDn.frames[1].h) < 1 && mDn.frames[1].top >= mDn.frames[0].bottom - 1 && mDn.bothLoaded && mDn.phHidden && !mDn.overflow, JSON.stringify(mDn));
  await shot('06b_mobile_support_qr_codes.png');
  await send('Emulation.clearDeviceMetricsOverride', {}); await wait(200);

  check('无运行时异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));
} catch (e) {
  failures++; console.error('脚本异常：', e.stack || e.message);
} finally {
  try { ws?.close(); } catch (e) {}
  try { edge.kill(); } catch (e) {}
  try { server?.kill(); } catch (e) {}
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
}
console.log(`\nResult: ${failures ? 'FAIL' : 'PASS'} (${failures} failures)`);
process.exit(failures ? 1 : 0);
