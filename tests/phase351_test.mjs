// ============================================================
// PHASE 351 回归测试（任务351：顶部「关于」整合 + 使用说明专业化 + 支持页微信二维码占位）
// 静态契约：入口合并 / 关于内含反馈 / 独立使用说明 / 核心章节 A–H 内容与公式 /
//           双二维码占位与资源路径 / 中英文词条齐备。
// 用法: node tests/runner.mjs 或 node tests/phase351_test.mjs
// ============================================================
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_TOPICS, GUIDE_BY_ID, GUIDE_GROUPS } from '../js/views/guideContent.js';
import { WECHAT_QR_SRC } from '../js/views/donateView.js';
import { VERSION_LABEL } from '../js/version.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

export const tests = [
  {
    name: '351-A1 顶部只保留一个「关于」入口（无独立反馈按钮/反馈弹窗）；关于窗口内含反馈渠道',
    fn: () => {
      const html = read('index.html');
      assert(html.includes('id="btnGuide"'), '使用说明入口必须保留');
      assert(html.includes('id="btnAbout"'), '关于入口必须保留');
      assert(!/id="btnSource"/.test(html), '顶部不得再有独立反馈按钮 btnSource');
      assert(!/id="feedbackModal"/.test(html), '原独立反馈弹窗应合并入关于窗口');
      assert(/id="aboutModal"[\s\S]*id="aboutFeedback"[\s\S]*data-about-feedback/.test(html), '关于窗口内应有反馈区');
      const aboutBlock = (html.match(/<div class="modal-overlay" id="aboutModal"[\s\S]*?<\/div>\s*<!-- ===== 使用说明/) || [''])[0];
      assert(/github\.com\/thezhazhe\/CastingToolbox\/issues/.test(aboutBlock), '关于窗口应保留 GitHub Issues');
      assert(/320451242@QQ\.COM/.test(aboutBlock), '关于窗口应保留邮箱');
      assert(/不会自动上传/.test(aboutBlock), '关于窗口应保留不上传说明');
      assert(/data-about-feedback-jump/.test(aboutBlock) && /about-feedback-jump/.test(html), '关于窗口应有反馈快捷跳转入口');
      assert(/感谢每一天的生活/.test(aboutBlock), '关于窗口应保留作者信息');
      assert(aboutBlock.includes('<b>版本：</b>' + VERSION_LABEL + ' '), '静态关于保留版本口径（任务测试契约，随 js/version.js）');
      assert(/<p><b>主要功能：<\/b>15 个计算器[^<]*<\/p>/.test(aboutBlock), '静态关于保留主要功能口径');
      assert(!/工艺检测中心|Process Inspection Center/.test(aboutBlock), '关于不得引导未开放检测中心');
      assert(html.includes('id="guideModal"') && html.includes('id="guideRoot"'), '使用说明独立窗口容器必须保留');
      assert(!/id="aboutModal"[\s\S]{0,800}id="guideRoot"/.test(html), '使用说明不得合并进关于窗口');
    },
  },
  {
    name: '351-A2 app.js 不再绑定 btnSource/feedbackModal；关于与二维码放大层事件完整',
    fn: () => {
      const app = read('js/app.js');
      assert(!/btnSource|feedbackModal/.test(app), 'app.js 不应残留旧反馈入口/弹窗引用');
      assert(/btnAbout[\s\S]*aboutModal'\)\.hidden = false/.test(app), '关于入口监听存在');
      assert(/data-close-about/.test(app), '关于关闭事件存在');
      assert(/data-about-feedback-jump/.test(app) && /scrollIntoView/.test(app), '关于反馈跳转事件存在');
      assert(/data-open-lightbox/.test(app) && /lightbox-img/.test(app), '二维码放大层按点击图片设置大图');
      assert(/querySelector\('\.lightbox-img'\)/.test(app), '放大层使用现有 .lightbox-img');
    },
  },
  {
    name: '351-A3 中英文关于正文覆盖定位/主要功能/使用边界/许可/反馈/免责声明，且无旧检测中心入口',
    fn: () => {
      const zh = read('js/i18n/zh-CN.js');
      const en = read('js/i18n/en-US.js');
      const getBody = (src) => (src.match(/'about\.body': `([\s\S]*?)`,\r?\n/) || [])[1] || '';
      const zb = getBody(zh), eb = getBody(en);
      assert(zb.length > 500 && eb.length > 500, '中英文 about.body 应完整');
      for (const s of ['软件定位', '主要功能', '使用边界', '项目与许可', '第三方组件', '反馈与建议', '不会自动上传', '免责声明']) {
        assert(zb.includes(s), `中文关于缺少区块：${s}`);
      }
      for (const s of ['Positioning', 'Main features', 'Scope', 'Project', 'Third-party components', 'Feedback', 'does not automatically upload', 'Disclaimer', '15 calculators']) {
        assert(eb.includes(s), `英文关于缺少区块：${s}`);
      }
      assert(!/工艺检测中心|Process Inspection Center/.test(zb + eb), '关于中英文不得引导检测中心');
      assert(zh.includes("'feedback.title'") && en.includes("'feedback.title'"), 'feedback.title 词条保留（兼容）');
      assert(zh.includes("'topbar.guide': '使用说明'") && en.includes("'topbar.guide': 'User guide'"), '顶栏使用说明命名');
    },
  },
  {
    name: '351-B1 使用说明独立窗口 + 章节导航 + 可滚动/公式卡/警告/FAQ/折叠/相关章节渲染能力',
    fn: () => {
      const js = read('js/views/guide.js');
      for (const k of ['guide-nav', 'guide-article', 'guide-warnings', 'guide-formula', 'guide-deep', 'guide-related', 'data-guide-topic']) {
        assert(js.includes(k), `guide.js 缺少渲染结构 ${k}`);
      }
      const css = read('css/app.css');
      for (const k of ['.guide-warnings', '.guide-formula-vars', '.guide-faq-item', '.guide-deep', '.guide-related', '.guide-nav']) {
        assert(css.includes(k), `css 缺少 ${k} 样式`);
      }
      assert(/guide-article\s*\{[^}]*overflow-y:\s*auto/.test(css), '正文支持滚动');
      assert(/@media \(max-width: 768px\)[\s\S]*guide-layout|guide-nav/.test(css), '存在移动端布局规则');
    },
  },
  {
    name: '351-B2 使用说明覆盖 A–H 核心章节，且保持 15 个计算器 + 总览/设计中心全覆盖',
    fn: () => {
      const ids = GUIDE_TOPICS.map(t => t.id);
      assert(ids.length === 24, `当前应为 24 个章节（A–H + 设计中心 + 15 计算器），实际 ${ids.length}`);
      const core = ['overview', 'quickStart', 'hotspotPrinciples', 'riserPrinciples', 'gatingPrinciples', 'campbellPrinciples', 'parameters', 'troubleshooting'];
      for (const id of core) {
        const t = GUIDE_BY_ID[id];
        assert(t && t.group === 'guide', `缺少核心章节 ${id}`);
        assert(t.zh.title.includes(id === 'overview' ? 'A.' : id === 'quickStart' ? 'B.' : id === 'hotspotPrinciples' ? 'C.' : id === 'riserPrinciples' ? 'D.' : id === 'gatingPrinciples' ? 'E.' : id === 'campbellPrinciples' ? 'F.' : id === 'parameters' ? 'G.' : 'H.'), `${id} 标题应带 A–H 序号`);
      }
      assert(GUIDE_GROUPS[0].id === 'guide', '核心章节分组应排在导航首位');
      assert(GUIDE_BY_ID.gating && GUIDE_BY_ID.riser && GUIDE_BY_ID.campbell_gating, '计算器专题保留');
      for (const t of GUIDE_TOPICS) for (const l of ['zh', 'en']) {
        assert(t[l] && t[l].title && t[l].purpose, `${t.id}/${l} 标题/用途缺失`);
        for (const k of ['inputs', 'steps', 'results', 'notes']) assert(Array.isArray(t[l][k]) && t[l][k].length, `${t.id}/${l}/${k} 缺失`);
      }
    },
  },
  {
    name: '351-B3 关键公式/原理与代码一致：M_detect、d 单侧距离、G1、置信度、Mr=1.2Mc、ηVr≥ε(Vc+Vr)、Campbell 简化声明',
    fn: () => {
      const c = GUIDE_BY_ID.hotspotPrinciples, d = GUIDE_BY_ID.riserPrinciples, e = GUIDE_BY_ID.gatingPrinciples, f = GUIDE_BY_ID.campbellPrinciples, g = GUIDE_BY_ID.parameters, h = GUIDE_BY_ID.troubleshooting;
      const all = JSON.stringify([c, d, e, f, g, h]);
      for (const key of [
        'M_detect = min(V / A, d / 3)', '单侧距离', 'd + d2', 'fracThin', 'uniform_wall_plateau',
        '0.40×normM + 0.25×prominence + 0.15×volumeScore + 0.20×stability',
        'Mr_target = 1.2 × Mc', 'η·Vr ≥ ε·(Vc + Vr)', 'Vc', 'regionVolume', '发热/保温', '0.4×V0',
        '71.47', '0.70×(1.41 + wall/14.59)', 'calc_t', '1.05~1.15',
        'Campbell-inspired', '1:1:4', '500', '1000', '最终速度仅显示',
        'GB/T 42124.3-2025', 'GB/T 6414-2017', 'ISO 8062-3:2023',
      ]) {
        assert(all.includes(key), `核心说明缺少关键内容：${key}`);
      }
      // 关键公式卡的变量定义必须非空
      for (const t of [c, d, e, f]) {
        for (const l of ['zh', 'en']) {
          assert(Array.isArray(t[l].formulas) && t[l].formulas.length >= 4, `${t.id}/${l} 公式卡不足`);
          for (const formula of t[l].formulas) {
            assert(formula.name && formula.expr && Array.isArray(formula.vars) && formula.vars.length >= 1, `${t.id}/${l} 公式卡字段不完整`);
            assert(formula.vars.every(v => Array.isArray(v) && v.length === 2 && v[0] && v[1]), `${t.id}/${l} 变量定义不完整`);
          }
        }
      }
      assert(!/工艺检测中心|Process Inspection Center/.test(read('js/views/guideContent.js') + read('js/views/guideCoreContent.js')), '使用说明不得引导检测中心');
      assert(JSON.stringify(f).includes('不得宣称完整复现') || JSON.stringify(f).includes('不是完整原始'), 'Campbell 必须声明为简化实现');
      assert(JSON.stringify(d).includes('不代表实际补缩成功') || JSON.stringify(d).includes('不代表铸件已致密'), '体积校核需声明不代表实际成功');
    },
  },
  {
    name: '351-C1 支持与资源页：支付宝/微信支付并列、双框等尺寸、微信路径独立且未复制支付宝图片',
    fn: () => {
      const js = read('js/views/donateView.js');
      assert(WECHAT_QR_SRC === 'assets/wechat_qr.png', `微信资源路径应为 assets/wechat_qr.png，实际 ${WECHAT_QR_SRC}`);
      assert(js.includes("src=\"assets/alipay_qr.png\""), '支付宝二维码沿用现有资源');
      assert(js.includes('data-qr="wechat"') && js.includes('data-qr-src='), '微信二维码图片元素/预留路径存在');
      assert(!/data-qr="wechat"[^>]*src="assets\/alipay_qr\.png"/.test(js), '不得复制支付宝二维码充当微信二维码');
      assert(js.includes('data-qr-placeholder') && js.includes('微信收款码暂时无法加载'), '加载失败降级提示存在（任务352：正常态直接显示真实微信二维码）');
      assert(/bindWechatQr\(container\)/.test(js) && /addEventListener\('error'/.test(js), '图片缺失/加载失败保持降级提示');
      assert(existsSync(join(ROOT, 'assets/alipay_qr.png')), '支付宝资源文件存在');
      const css = read('css/app.css');
      assert(/\.sr-qr-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2/.test(css), '两个入口并列等宽');
      assert(/\.sr-qr-frame\s*\{[^}]*aspect-ratio:\s*1\s*\/\s*1/.test(css), '两个二维码框尺寸一致');
      assert(/object-fit:\s*contain/.test(css), '二维码等比完整显示不裁剪');
      assert(/@media \(max-width: 520px\)[\s\S]*\.sr-qr-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(css), '手机端单列布局');
      const html = read('index.html');
      assert(/id="qrLightbox"[\s\S]*class="lightbox-img"/.test(html), '二维码放大层保留');
    },
  },
  {
    name: '351-C2 支持页文案：自愿支持/不影响功能/感谢；中英词条齐全（phase72 词条完整性）',
    fn: () => {
      const js = read('js/views/donateView.js');
      for (const s of ['自愿支持项目持续维护与改进', '不影响任何功能使用', '支付宝', '微信支付', '微信收款码暂时无法加载']) assert(js.includes(s), `支持页缺少文案：${s}`);
      const en = read('js/i18n/en-US.js');
      for (const s of [
        "'💚 支持 Casting Toolbox'", "'微信支付': 'WeChat Pay'", "'微信收款码暂时无法加载': 'WeChat Pay QR code could not be loaded'",
        "'自愿支持，金额随意，不影响任何功能使用。'", "'微信扫码支持，金额随意，量力而行。'", "'guide.warnings'", "'guide.formulas'",
      ]) assert(en.includes(s), `英文词条缺失：${s}`);
    },
  },
];

import { pathToFileURL } from 'node:url';
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`  ✓ ${t.name}`); pass++; }
    catch (e) { console.log(`  ✗ ${t.name}\n    ${e.message}`); fail++; }
  }
  console.log(`\nPHASE 351 测试：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
