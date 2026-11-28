// ============================================================
// 272：三类 HTML 计算报告基础设施 / 设计中心报告结构 / 文件命名
// 证据口径：真实 buildWorkflowReport + reportDocument + download.js 命名函数。
// 说明：独立浇注与冒口报告的本地模板由浏览器脚本走真实 UI 验收；
//       Node 侧不复制它们的私有 buildReportHtml。
// ============================================================
import { buildWorkflowReport } from '../js/views/reportGenerator.js';
import { reportDocument, reportInline } from '../js/views/reportTemplate.js';
import { cleanReportBase, reportStamp, reportFileName } from '../js/download.js';
import * as proj from '../js/model/CastingProject.js';
import { VERSION_LABEL } from '../js/version.js';

const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const count = (s, needle) => (String(s).match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

function seed() {
  proj.reset();
  proj.set('material.family', '球铁', proj.SRC.USER_INPUT, proj.CONF.USER_CONFIRMED);
  proj.set('geometry.blankWeightKg', 10, proj.SRC.STL_GEOMETRY_ANALYSIS, proj.CONF.HIGH);
  proj.set('geometry.netWeightKg', 9.5, proj.SRC.STL_GEOMETRY_ANALYSIS, proj.CONF.HIGH);
  proj.set('geometry.triCount', 1200, proj.SRC.STL_GEOMETRY_ANALYSIS, proj.CONF.HIGH);
  proj.set('meta.stlSession', { fingerprint: 'S.stl|1', fileName: 'S.stl', importedAt: 1 }, proj.SRC.STL_GEOMETRY_ANALYSIS, proj.CONF.HIGH);
}

export const tests = [
  {
    name: '272-R1 设计中心报告新结构：摘要/模型/关键输入/热结/冒口/浇注/风险/版本，且不重复核心参数',
    fn: () => {
      seed();
      const results = {
        gating: { G: 15, t: 12, A: 400, sugs: [] },
        riser: { D: 90, H: 90, Mr_act: 18, Mr_need: 16, eff: 0.14, Vr: 381700, effV: 53438, M_neck: 15, d_neck: 60, modOk: true, volOk: true },
      };
      const html = buildWorkflowReport(results, {
        status: { k: 'ok', text: '✓ Current results are valid: calculated with current parameters' },
        modelImage: 'data:image/jpeg;base64,AAAA',
      });
      for (const h of ['0. 报告摘要', '1. 零件与模型信息', '2. 关键输入与来源', '3. 热结与结构分析',
        '4. 🏗️ 冒口设计', '5. 🏗️ 浇注系统设计', '7. 风险、校验与适用限制', '8. 版本与生成信息']) {
        assert(html.includes(h), `缺少章节：${h}`);
      }
      assert(!html.includes('3.5 铸件结构性检查'), '旧 3.5 章节应已并入第 3 节');
      assert(count(html, '<td>材料大类</td>') === 1, '材料大类只能出现一次');
      assert(count(html, '<td>STL 文件</td>') === 1, 'STL 文件只能出现一次');
      assert(count(html, '<td>净重 / 毛坯重</td>') === 1, '净重/毛坯重只能出现一次');
      assert(html.includes('🟢 STL 自动') && html.includes('🟡 用户输入'), '参数来源徽章必须保留');
      assert(html.includes('data:image/jpeg;base64,AAAA') && html.includes('<figure class="rpt-head-figure"'), '有效模型图应嵌入报告页眉');
      assert(html.includes('<div class="rpt-head-aside"') && html.includes('class="rpt-head rpt-head--image"'), '模型图应位于整个报告页眉右上方');
      assert(!html.includes('rpt-model-preview') && !html.includes('rpt-model-block'), '零件信息正文内不得再留模型图布局');
      assert(html.includes('Hotspot Engine V3') && html.includes(VERSION_LABEL), '版本信息必须保留');
      assert(html.includes('冒口颈直径 d_N') && html.includes('60 mm'), '设计报告必须保留冒口颈尺寸');
    },
  },
  {
    name: '272-R2 报告状态中文化：英文 UI 状态不得把英文带进中文报告',
    fn: () => {
      seed();
      const html = buildWorkflowReport({}, { status: { k: 'ok', text: '✓ Current results are valid' } });
      assert(html.includes('✓ 当前结果有效'), '应输出中文有效状态');
      assert(!html.includes('Current results are valid'), '不得把英文 UI 状态带进报告');
      const stale = buildWorkflowReport({}, { status: { k: 'stale', text: '⚠️ Parameters changed' } });
      assert(stale.includes('待重新分析') && stale.includes('本报告只代表上一次成功结果'), '过期状态必须保留警示');
    },
  },
  {
    name: '272-R3 图片失败自动跳过；无状态/空结果仍可生成；风险与采样提示不丢失',
    fn: () => {
      proj.reset();
      const html = buildWorkflowReport({}, { modelImage: 'http://external.example/x.png', sampling: { warning: true, detail: '采样欠解析：壁厚小于采样分辨率' } });
      assert(!html.includes('<figure class="rpt-head-figure"') && !html.includes('external.example'), '非 data:image 的图片必须跳过');
      assert(!html.includes('<div class="rpt-head-aside"') && !html.includes('class="rpt-head rpt-head--image"'), '图片缺失时不得留下页眉小图空位');
      assert(html.includes('未提供结果状态'), '无 status 时必须明确提示');
      assert(html.includes('本次未执行冒口计算') && html.includes('本次未执行浇注系统计算'), '缺失模块应明确写未执行');
      assert(html.includes('采样欠解析') && html.includes('采样欠解析：'), '采样警告必须完整保留');
      assert(!/undefined|NaN/.test(html), '空结果也不得出现 undefined/NaN');
      assert(html.includes('—'), '缺失数据应使用占位符');
    },
  },
  {
    name: '272-R4 报告生成不得修改 results / 不得引入外部资源',
    fn: () => {
      seed();
      const results = { gating: { G: 15, t: 12, A: 400, sugs: [] } };
      const before = JSON.stringify(results);
      const html = buildWorkflowReport(results, { status: { k: 'ok' } });
      assert(JSON.stringify(results) === before, '报告生成不得修改结果对象');
      assert(!/<link\b/i.test(html), '不得依赖外部 CSS');
      assert(!/<(script|img)[^>]+src=["']https?:/i.test(html), '不得依赖外部脚本/图片');
      assert(html.includes('@media print') && html.includes('@page'), '必须包含打印分页样式');
    },
  },
  {
    name: '272-R5 统一文件名：路径/.stl/非法字符/保留名/中文/长度/同秒重名',
    fn: () => {
      const d = new Date(2026, 10, 28, 17, 35, 0);
      assert(reportStamp(d) === '20261128_173500', '时间戳格式');
      assert(cleanReportBase('C:/temp/Pump<01>.stl') === 'Pump_01', `STL 清洗结果：${cleanReportBase('C:/temp/Pump<01>.stl')}`);
      assert(cleanReportBase('CON') === '_CON', 'Windows 保留名需加前缀');
      assert(cleanReportBase('A?B*C:D"E|F') === 'A_B_C_D_E_F', 'Windows 非法字符应替换');
      assert(cleanReportBase('球铁(QT)') === '球铁(QT)', '中文/括号应保留');
      assert(cleanReportBase('...') === 'CastingToolbox', '空名回退');
      const n1 = reportFileName('C:/temp/Pump<01>.stl', '工艺设计报告', d);
      assert(n1 === 'Pump_01_工艺设计报告_20261128_173500.html', `设计报告命名：${n1}`);
      const n2 = reportFileName('C:/temp/Pump<01>.stl', '工艺设计报告', d);
      assert(n2 === 'Pump_01_工艺设计报告_20261128_173500_2.html', `同秒重名序号：${n2}`);
      const cn = reportFileName('球铁(QT)', '浇注系统计算报告', d);
      assert(cn === '球铁(QT)_浇注系统计算报告_20261128_173500.html', `浇注报告命名：${cn}`);
      const longBase = 'x'.repeat(100);
      const longName = reportFileName(longBase, '冒口设计报告', d);
      assert(longName.startsWith('x'.repeat(72) + '_冒口设计报告_'), '产品名应限制为 72 字符');
    },
  },
  {
    name: '272-R6 公共模板自身可独立打开，Inline 预览不注入 body 级样式',
    fn: () => {
      const doc = reportDocument({ title: '测试报告', subtitle: 'S.stl', meta: ['生成时间：2026'], body: '<h2>正文</h2>' });
      assert(doc.startsWith('<!DOCTYPE html>') && doc.includes('<body class="rpt-body">'), '必须输出完整独立 HTML');
      assert(doc.includes('@media print') && doc.includes('rpt-footer'), '打印/页脚样式必须内嵌');
      const inline = reportInline({ meta: ['生成时间：2026'], body: '<h2>正文</h2>' });
      assert(inline.includes('<style>') && inline.includes('rpt-inline'), '模态预览应带 scoped 样式');
      assert(!/(^|\n)\s*body\s*\{/.test(inline), 'Inline 样式不得直接命中应用 body');
    },
  },
];
