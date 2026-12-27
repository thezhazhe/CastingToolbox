// ============================================================
// PHASE 352 回归测试（任务352：微信收款二维码正式接入 + 双二维码 240×240 与响应式布局）
// 静态契约：微信原图逐字节一致 / 支持页直接显示微信二维码（失败才降级）/
//           桌面双框 240×240 / 移动端上下排列 / 点击放大层 / 中英文降级文案。
// 用法: node tests/runner.mjs 或 node tests/phase352_test.mjs
// ============================================================
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WECHAT_QR_SRC } from '../js/views/donateView.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// 用户提供的微信收款码原图（任务352）与本仓库原支付宝收款码的 SHA256
export const WECHAT_QR_SHA256 = '99557596fe00f9e1d27679c3df8b83cc7473af06767616eff70504421193cb38';
export const ALIPAY_QR_SHA256 = 'bfa6f5bc47adecbd8646a5da6ed47c159bd9b576119f353877893d324b1f420f';

export const tests = [
  {
    name: '352-A1 微信收款码资源：文件存在、与用户原图 SHA256 逐字节一致、有效 PNG 1440×1928、未用支付宝图冒充',
    fn: () => {
      const p = join(ROOT, 'assets/wechat_qr.png');
      assert(existsSync(p), '缺少微信收款码资源 assets/wechat_qr.png');
      const buf = readFileSync(p);
      assert(statSync(p).size === 192534, `微信原图字节数应为 192534，实际 ${statSync(p).size}`);
      assert(sha256(buf) === WECHAT_QR_SHA256, `微信收款码 SHA256 与原图不一致：${sha256(buf)}`);
      // PNG 签名 + IHDR（宽 1440 / 高 1928 / 8bit RGBA）
      assert(buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', '微信收款码不是有效 PNG（签名不符）');
      assert(buf.subarray(12, 16).toString('latin1') === 'IHDR', 'PNG 缺少 IHDR 块');
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      assert(w === 1440 && h === 1928, `微信原图尺寸应为 1440×1928，实际 ${w}×${h}`);
      assert(buf[24] === 8 && buf[25] === 6, '微信原图应为 8bit RGBA PNG');
      // 支付宝原图未被替换/误用
      const ali = join(ROOT, 'assets/alipay_qr.png');
      assert(existsSync(ali), '支付宝二维码资源存在');
      const aliHash = sha256(readFileSync(ali));
      assert(aliHash === ALIPAY_QR_SHA256, '支付宝二维码内容不应被改动');
      assert(aliHash !== sha256(buf), '微信与支付宝不得为同一文件');
    },
  },
  {
    name: '352-A2 donateView：微信二维码与支付宝同样直接 src 引用，正常态可见；仅加载失败时降级占位',
    fn: () => {
      const js = read('js/views/donateView.js');
      assert(WECHAT_QR_SRC === 'assets/wechat_qr.png', `WECHAT_QR_SRC 应为 assets/wechat_qr.png，实际 ${WECHAT_QR_SRC}`);
      const wxTag = (js.match(/<img[^>]*data-qr="wechat"[^>]*>/) || [''])[0];
      assert(wxTag.includes('src="assets/wechat_qr.png"'), '微信收款码图片应直接引用 assets/wechat_qr.png（与支付宝一致）');
      assert(wxTag.includes('data-open-lightbox'), '微信收款码应支持点击放大');
      assert(!/\bhidden\b/.test(wxTag), '正常交付状态微信二维码 img 不应默认 hidden');
      assert(!/data-qr="wechat"[^>]*src="assets\/alipay_qr\.png"/.test(js), '不得拿支付宝二维码冒充微信二维码');
      assert(js.includes('src="assets/alipay_qr.png"'), '支付宝二维码原引用保留');
      const phTag = (js.match(/<div[^>]*data-qr-placeholder[^>]*>/) || [''])[0];
      assert(/\bhidden\b/.test(phTag), '降级占位默认应隐藏（仅加载失败出现）');
      assert(js.includes('微信收款码暂时无法加载') && js.includes('请检查网络或稍后重试'), '加载失败降级提示文案存在');
      assert(!js.includes('微信收款码待补充') && !js.includes('二维码图片补齐后会自动显示'), '正常态不得再保留“待补充”占位文案');
      assert(/bindWechatQr\(container\)/.test(js) && /addEventListener\('error'/.test(js) && /addEventListener\('load'/.test(js), '保留 load/error 降级绑定');
      assert(!/img\.src\s*=\s*img\.dataset\.qrSrc/.test(js), '图片 src 已在 HTML 直接给出（不再依赖脚本延迟设置）');
      const app = read('js/app.js');
      assert(/data-open-lightbox/.test(app) && /lightbox-img/.test(app) && /currentSrc/.test(app), '点击放大层继续按被点击图片设置大图');
    },
  },
  {
    name: '352-A3 CSS：桌面双框 240×240 并排且卡片等宽、移动端上下排列仍 240、contain 不裁剪、常见宽度不溢出',
    fn: () => {
      const css = read('css/app.css');
      assert(/\.donate-page \.sr-grid\s*\{[^}]*grid-template-columns:\s*534px\s+minmax\(0,\s*1fr\)/.test(css), '桌面左栏应为 534px（容纳两个 240 框 + 间距 + 卡片内边距）');
      assert(/\.donate-page \.sr-card-qr\s*\{[^}]*max-width:\s*534px/.test(css), '单列时二维码卡片限宽居中');
      assert(/\.sr-qr-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css), '桌面双二维码并排等宽');
      assert(/\.sr-qr-grid\s*\{[^}]*max-width:\s*492px/.test(css), '双二维码栅格最大宽度 492px（2×240+12）');
      assert(/\.sr-qr-frame\s*\{[^}]*width:\s*240px[^}]*aspect-ratio:\s*1\s*\/\s*1/.test(css), '二维码框默认 240×240 正方形');
      assert(/\.sr-qr-frame \.donate-qr\s*\{[^}]*object-fit:\s*contain/.test(css), '二维码 object-fit: contain 完整显示不裁剪不拉伸');
      assert(/@media \(max-width: 1200px\)\s*\{\s*\.donate-page \.sr-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(css), '中等宽度提前单列，避免右栏被挤窄');
      assert(/@media \(max-width: 520px\)\s*\{[\s\S]*?\.sr-qr-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)[^}]*max-width:\s*240px/.test(css), '移动端二维码上下排列且保持 240px');
      assert(/\.sr-qr-frame \.donate-qr\[hidden\]\s*\{\s*display:\s*none/.test(css), '加载失败隐藏 img 时不出现破损图标');
    },
  },
  {
    name: '352-A4 降级文案中英文齐全，旧“待补充”英文词条已移除；支持页其他文案不变',
    fn: () => {
      const en = read('js/i18n/en-US.js');
      assert(en.includes("'微信收款码暂时无法加载': 'WeChat Pay QR code could not be loaded'"), '英文降级标题词条缺失');
      assert(en.includes("'请检查网络或稍后重试；也可使用支付宝支持。': 'Please check your connection or try again later; you can also support via Alipay.'"), '英文降级说明词条缺失');
      assert(!en.includes('微信收款码待补充') && !en.includes('WeChat Pay QR code coming soon'), '旧占位英文词条应清理');
      const js = read('js/views/donateView.js');
      for (const s of ['支付宝扫码支持，金额随意，量力而行。', '微信扫码支持，金额随意，量力而行。', '👆 点击二维码可放大 · 金额随意', '自愿支持，金额随意，不影响任何功能使用。']) {
        assert(js.includes(s), `支持页既有文案不应丢失：${s}`);
      }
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
  console.log(`\nPHASE 352 测试：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
