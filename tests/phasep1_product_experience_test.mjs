// ============================================================
// PHASE V2.1-P1 · 产品体验静态回归
//   指南主题覆盖 / 材料提示条件 / About-Feedback 必要入口
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALCULATORS } from '../calcs/registry.js';
import { GUIDE_TOPICS, GUIDE_BY_ID } from '../js/views/guideContent.js';
import { materialTipState, maxDetectedHotspotMc, DUCTILE_MC_LIMIT_MM, conditionMaterialTipHtml, grayIronRiserTipHtml } from '../js/views/materialTips.js';
import { VERSION_LABEL } from '../js/version.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

export const tests = [
  {
    name: 'P1-T1 指南覆盖 15 个计算器 + 总览 + 设计中心，中英正文完整',
    fn: () => {
      const ids = GUIDE_TOPICS.map(t => t.id);
      assert(new Set(ids).size === ids.length, '指南主题 id 不得重复');
      assert(ids.includes('overview') && ids.includes('designCenter'), '指南必须有总览与设计中心');
      for (const c of CALCULATORS) assert(ids.includes(c.id), `指南缺少计算器 ${c.id}（${c.name}）`);
      for (const t of GUIDE_TOPICS) {
        for (const lang of ['zh', 'en']) {
          const c = t[lang];
          assert(c && c.title && c.purpose, `${t.id}/${lang} 缺标题或用途`);
          for (const k of ['inputs', 'steps', 'results', 'notes']) {
            assert(Array.isArray(c[k]) && c[k].length > 0, `${t.id}/${lang} 缺少 ${k}`);
            assert(c[k].every(x => typeof x === 'string' && x.length > 0), `${t.id}/${lang}/${k} 有空项`);
          }
        }
      }
      assert(GUIDE_BY_ID.gating && GUIDE_BY_ID.riser, 'GUIDE_BY_ID 索引可用');
    },
  },
  {
    name: 'P1-T2 材料提示：灰铁无条件、球铁仅 ok 且最大 Mc≤4.8、铝合金不提示',
    fn: () => {
      const items = (mc) => [{ id: 1, mc }];
      assert(materialTipState('灰铁', 'ok', []).kind === 'gray', '灰铁应显示知识提示');
      assert(materialTipState('灰铁', 'NO_HOTSPOT', []).kind === 'gray', '灰铁提示不依赖热点');
      assert(materialTipState('球铁', 'ok', items(4.8)).kind === 'ductile', '球铁 4.8 应显示条件提示');
      assert(materialTipState('球铁', 'ok', items(4.9)).kind === null, '球铁 4.9 不应显示条件提示');
      assert(materialTipState('球铁', 'NO_HOTSPOT', items(4.8)).kind === null, '无有效热结状态不显示球铁提示');
      assert(materialTipState('球铁', 'ok', []).kind === null, '无热点不显示球铁提示');
      assert(materialTipState('球铁', 'ok', [{ mc: 0 }, { mc: NaN }]).kind === null, '无效 Mc 不显示球铁提示');
      assert(materialTipState('铝合金', 'ok', items(4.8)).kind === null, '铝合金不显示未经验证的模数提示');
      assert(maxDetectedHotspotMc([{ mc: 2.1 }, { mc: 4.8 }, { mc: 3.2 }]) === 4.8, '最大 Mc 取实际最大值');
      assert(DUCTILE_MC_LIMIT_MM === 4.8, '球铁提示阈值固定为 4.8 mm');
    },
  },
  {
    name: 'P1-T4 灰铁提示位置：仅在冒口结果区显示，条件区不再重复',
    fn: () => {
      const gray = grayIronRiserTipHtml('灰铁', 'ok', []);
      assert(/data-tip-kind="gray"/.test(gray), '灰铁结果提示应复用 gray 卡片');
      assert(/石墨化膨胀/.test(gray), '灰铁结果提示应保留原全文');
      assert(!/4\.8 mm/.test(gray), '灰铁结果提示不得出现 4.8 mm 阈值');
      assert(conditionMaterialTipHtml('灰铁', 'ok', []) === '', '分析条件区不再显示灰铁提示');
      assert(grayIronRiserTipHtml('球铁', 'ok', [{ mc: 2 }]) === '', '球铁不显示灰铁结果提示');
      assert(grayIronRiserTipHtml('铸钢', 'ok', [{ mc: 2 }]) === '', '铸钢不显示灰铁结果提示');
      assert(grayIronRiserTipHtml('铝合金', 'ok', [{ mc: 2 }]) === '', '铝合金不显示灰铁结果提示');
      assert(/data-tip-kind="ductile"/.test(conditionMaterialTipHtml('球铁', 'ok', [{ mc: 4.8 }])), '球铁条件卡仍保留在分析条件区');
      assert(conditionMaterialTipHtml('球铁', 'ok', [{ mc: 4.9 }]) === '', '球铁 >4.8 条件卡不显示');
      const dc = read('js/views/designCenter.js');
      const rc = read('js/views/resultsCenter.js');
      assert(!dc.includes('conditionMaterialTipHtml') && !dc.includes('data-riser-material-tip'), '任务347：球铁提示不再显示于分析条件或冒口参数区（helper 保留在 materialTips.js）');
      assert(!/materialTipHtml\(/.test(dc), '分析条件区不再直接渲染灰铁提示');
      assert(rc.includes('grayIronRiserTipHtml'), '冒口结果区复用灰铁提示 helper');
      assert(rc.includes('data-riser-material-tip'), '冒口结果区有独立提示容器');
      assert(!/石墨化膨胀/.test(rc), '结果区不得复制一份灰铁文案');
    },
  },
  {
    name: 'P1-T3 顶栏指南、About/Feedback、版本与 GitHub Issues 入口存在',
    fn: () => {
      const html = read('index.html');
      assert(html.includes('id="btnGuide"'), '顶栏指南按钮存在');
      assert(html.includes('id="guideModal"') && html.includes('id="guideRoot"'), '指南弹窗容器存在');
      assert(html.includes('https://github.com/thezhazhe/CastingToolbox/issues'), 'GitHub Issues 链接存在');
      assert(html.includes('<b>版本：</b>' + VERSION_LABEL + ' '), '关于弹窗保留版本一致性口径（随 js/version.js）');
      const zh = read('js/i18n/zh-CN.js');
      const en = read('js/i18n/en-US.js');
      for (const k of ["'topbar.guide'", "'guide.kicker'", "'feedback.title'"]) {
        assert(zh.includes(k) && en.includes(k), `缺少 i18n key ${k}`);
      }
      assert(!/google-analytics|cloudflare|gtag\(|plausible|umami/i.test(html + zh + en), '不得引入统计脚本/埋点');
    },
  },
];
