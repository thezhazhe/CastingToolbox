// ============================================================
// PHASE189-B · 工艺检测中心入口隐藏（静态契约）
//   入口 hidden、路由/页面保留、指南/关于不再引导普通用户。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

export const tests = [
  {
    name: '189-B-1 导航与首页卡片 hidden；DOM/点击监听保留',
    fn: () => {
      const html = read('index.html');
      const navTag = html.match(/<button[^>]*data-view="inspection"[^>]*>/)?.[0] || '';
      assert(/\bhidden\b/.test(navTag), '检测中心导航必须带 hidden');
      assert(/data-view="inspection"/.test(navTag) && /nav\.inspectionTitle/.test(navTag), '导航 DOM / i18n title 必须保留');

      const home = read('js/views/home.js');
      const cardTag = home.match(/<div[^>]*data-inspection[^>]*>/)?.[0] || '';
      assert(/\bhidden\b/.test(cardTag), '首页检测中心卡片必须带 hidden');
      assert(home.includes("querySelector('[data-inspection]')"), '首页卡片点击监听必须保留');

      const css = read('css/app.css');
      assert(/\.home-wizard-cta\[data-inspection\]\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/.test(css),
        '必须显式压过 .home-wizard-cta 的 display:flex');
    },
  },
  {
    name: '189-B-2 指南/关于不再向普通用户介绍检测中心',
    fn: () => {
      const guide = read('js/views/guideContent.js');
      assert(!guide.includes('工艺检测中心'), '指南中英文总览不得再引导检测中心');
      assert(!guide.includes('Process Inspection Center'), '指南英文总览不得再引导检测中心');

      const html = read('index.html');
      const aboutLine = html.match(/<p><b>主要功能：<\/b>[^<]*<\/p>/)?.[0] || '';
      assert(aboutLine && !aboutLine.includes('工艺检测中心'), 'About 静态回退的主要功能不得再列检测中心');

      const zh = read('js/i18n/zh-CN.js');
      const zhAbout = zh.match(/'about\.body': `([\s\S]*?)`,\r?\n/)?.[1] || '';
      assert(zhAbout && !zhAbout.includes('工艺检测中心'), 'About 中文 about.body 不得再列检测中心');

      const en = read('js/i18n/en-US.js');
      const enAbout = en.match(/'about\.body': `([\s\S]*?)`,\r?\n/)?.[1] || '';
      assert(enAbout && !enAbout.includes('Process Inspection Center'), 'About 英文 about.body 不得再列检测中心');
    },
  },
  {
    name: '189-B-3 路由、页面、i18n key 与底层能力保留',
    fn: () => {
      const app = read('js/app.js');
      assert(/inspection:\s*\(\)\s*=>\s*import\('\.\/views\/inspectionCenter\.js'\)/.test(app),
        'inspection lazy route 必须保留');
      const page = read('js/views/inspectionCenter.js');
      assert(page.includes('工艺检测中心'), '检测中心页面必须保留');
      const zh = read('js/i18n/zh-CN.js');
      const en = read('js/i18n/en-US.js');
      assert(zh.includes("'nav.inspection'") && en.includes("'nav.inspection'"), 'nav.inspection i18n key 必须保留');
    },
  },
];
