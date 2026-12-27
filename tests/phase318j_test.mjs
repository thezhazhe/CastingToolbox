// ============================================================
// 318-J：案例参考 UI 统一、知识检索优化与高价值内容补充 测试
// 覆盖：P0 同级 tool-card / 方法页布局复用；P1 同义词扩展、案例 recordType 索引、
//       缺陷俗称精确匹配、案例卡片信息区分；P2 两张新增卡片来源/状态/登记；
//       数据总量 180、校验器/qa/duplicates、计算器常量与旧功能不回归
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DATA_INDEX } from '../data/index.js';
import { TAXONOMY, taxonomyPrimaryIds } from '../data/taxonomy.js';
import { TAGS } from '../data/tags.js';
import { CALCULATORS } from '../calcs/registry.js';
import { searchKnowledge, getSearchExpansion, searchCalcs } from '../js/search.js';
import { caseFacets, caseValidationText, caseCardHtml } from '../js/views/caseView.js';
import { SHRINKAGE } from '../calcs/shrinkage.js';
import { MATERIALS } from '../calcs/gating.js';
import { RISER_MATERIALS, MODULUS_TARGET_RATIO } from '../calcs/riser.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

function loadDocs() {
  const docs = [];
  for (const [cat, files] of Object.entries(DATA_INDEX)) {
    for (const f of files) {
      const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', cat, f), 'utf8'));
      docs.push({ ...j, _cat: cat, _file: f });
    }
  }
  return docs;
}
const allDocs = loadDocs();
const byId = new Map(allDocs.map((d) => [d.id, d]));

export const tests = [
  {
    name: '318J-J01 UI 统一（源码）：案例参考复用 toolCardHtml 同级卡片；列表/详情复用方法页头部与 calc-single',
    fn: () => {
      const calc = read('js/views/calculators.js');
      assert(calc.includes('const CASE_REF_TOOL'), '缺 CASE_REF_TOOL');
      assert(calc.includes("g.key === 'method' ? [...g.items, CASE_REF_TOOL] : g.items"), '案例参考未与 method 工具同组');
      assert(calc.includes('items.map(toolCardHtml)'), '案例参考未复用 toolCardHtml');
      assert(!/class="[^"]*(calc-subbranch|case-ref-card)/.test(calc), '仍有 318-I 单独分支 markup');
      assert(CALCULATORS.length === 15, `CALCULATORS=${CALCULATORS.length}`);
      const lib = read('js/views/caseLibrary.js');
      assert(lib.includes('page-head') && lib.includes('tool-icon') && lib.includes('badge-status badge-ready'), '列表页头部未对齐方法页');
      assert(lib.includes('calc-single') && lib.includes('calc-col'), '列表页未用 calc-single 布局');
      assert(lib.includes('← 返回') && lib.includes('案例参考'), '列表页缺返回/标题');
      const cv = read('js/views/caseView.js');
      assert(cv.includes('tool-icon') && cv.includes('badge-status badge-ready'), '详情页头部未对齐方法页');
      assert(cv.includes('calc-single') && cv.includes('calc-col'), '详情页未用 calc-single 布局');
      assert(cv.includes('case-badge-row') && cv.includes('case-back'), '详情徽章/返回类缺失');
      assert(cv.includes('⑥ 原因分析（区分原文与后续分析）') && cv.includes('局限与注意事项') && cv.includes('证据与使用说明'), '来源/区分/限制区块丢失');
      const css = read('css/app.css');
      assert(/\.case-head\s*\{[^}]*flex-wrap:\s*wrap/.test(css), 'case-head 缺 flex-wrap');
      assert(/\.case-head \.badge-status\s*\{[^}]*white-space:\s*nowrap/.test(css), '状态徽章缺 nowrap');
      assert(/\.case-badge-row\s*\{[^}]*flex-wrap:\s*wrap/.test(css), '徽章行缺 flex-wrap');
      assert(!/class="[^"]*case-ref-card/.test(css + calc), '仍有 case-ref-card 残留');
    },
  },
  {
    name: '318J-J02 同义词扩展表：目标方向覆盖、规范词不触发扩展（旧查询行为不变）',
    fn: () => {
      const ex1 = getSearchExpansion('铁液温度');
      assert(ex1.triggered.includes('pour-temp') && ex1.terms.includes('浇注温度') && ex1.terms.includes('出铁温度'), '铁液温度扩展缺浇注温度/出铁温度');
      assert(ex1.notes.some((n) => /出铁温度 ≠ 浇注温度/.test(n)), '缺概念差异提示');
      const ex2 = getSearchExpansion('氧化膜');
      assert(ex2.terms.includes('双膜') && ex2.terms.includes('bifilm'), '氧化膜扩展缺双膜/bifilm');
      const ex3 = getSearchExpansion('经验公式');
      assert(ex3.terms.includes('适用边界') || ex3.terms.includes('不能互换'), '经验公式扩展缺适用边界/不能互换');
      const ex4 = getSearchExpansion('芯盒');
      assert(ex4.terms.includes('芯头'), '芯盒扩展缺芯头');
      const ex5 = getSearchExpansion('生产改善');
      assert(ex5.triggered.includes('production-improvement'), '生产改善未触发案例记录类型说明');
      const ex6 = getSearchExpansion('缩水');
      assert(ex6.terms.includes('缩尺') && ex6.terms.includes('线收缩') && ex6.terms.includes('缩孔') && ex6.terms.includes('缩松'), '缩水两义扩展不完整');
      assert(ex6.notes.some((n) => /不同概念/.test(n)), '缩水缺概念区分提示');
      for (const q of ['缩孔', '缩松', 'QT450', '缸套', '水平浇注', '湿型砂', '垂直线浇注']) {
        assert(getSearchExpansion(q).terms.length === 0, `规范词不应触发扩展: ${q}`);
      }
    },
  },
  {
    name: '318J-J03 搜索行为（38 题检索改善）：铁液温度/氧化膜/经验公式/芯盒/生产改善/缩水 + 旧查询不回归',
    fn: () => {
      const top = (q, n = 5) => searchKnowledge(q, allDocs).slice(0, n).map((r) => r.doc.id);
      assert(top('铁液温度', 3).includes('pour_temp_ranges'), '铁液温度应命中 pour_temp_ranges 前三');
      assert(!top('铁液温度', 3).includes('heat_treatment_cast_iron'), '铁液温度不应被热处理规范噪词占据前三');
      const ox = top('氧化膜', 3);
      assert(ox.includes('rule_01_melt') && ox.includes('rule_03_laminar'), '氧化膜应命中 rule_01_melt/rule_03_laminar 前三');
      assert(top('经验公式', 3).includes('reference_feeding_distance'), '经验公式应命中 reference_feeding_distance 前三');
      const cb = top('芯盒', 5);
      assert(cb.includes('rule_05_core_blow') || cb.includes('parting_core_design_basics'), '芯盒应命中芯气/砂芯设计相关卡');
      assert(top('生产改善', 1)[0] === 'case_02_082', '生产改善应命中 case_02_082');
      assert(top('失败经验', 1)[0] === 'case_02_221', '失败经验应命中 case_02_221');
      assert(top('诊断过程', 1)[0] === 'case_04_014', '诊断过程应命中 case_04_014');
      const sw = top('缩水', 4);
      assert(sw.includes('shrinkage_table') && sw.includes('reference_shrinkage'), '缩水应命中放尺/线收缩卡');
      assert(searchCalcs('缩水').some((c) => c.id === 'shrinkage'), '缩水应带出线收缩率计算器');
      // 旧查询回归
      const hit = (q, id) => searchKnowledge(q, allDocs).some((r) => r.doc.id === id);
      assert(hit('缸套', 'case_02_082') && hit('皮带轮', 'case_02_221') && hit('中空', 'case_04_014'), '案例旧查询回归');
      assert(hit('缩松', 'shrinkage_defect') && hit('QT450', 'QT450') && hit('水平浇注', 'case_02_082') && hit('浇注温度', 'pour_temp_ranges'), '旧知识查询回归');
      assert(hit('湿型砂', 'green_sand_control') && hit('垂直线浇注', 'vertical_gating_design'), '通用旧查询回归');
    },
  },
  {
    name: '318J-J04 缺陷查找：俗称精确匹配（泛词/部分匹配不再 100 分扩散）；氧化膜/球铁气孔/分型/热节行为',
    fn: async () => {
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(ROOT, String(url)), 'utf8')) });
      try {
        const { searchDefects } = await import('../js/defect.js');
        const run = async (q) => (await searchDefects(q)).hits;
        const h1 = await run('铸件 缩孔');
        assert(h1[0] && h1[0].doc.id === 'shrinkage_defect' && h1[0].score === 100, '铸件 缩孔首位应为 shrinkage_defect 100');
        for (const bad of ['burning_on', 'hot_crack', 'flash']) assert(!h1.slice(0, 4).some((h) => h.doc.id === bad), `泛词“铸件”不应把 ${bad} 推到前列`);
        const h2 = await run('气孔');
        assert(h2[0].doc.id === 'air_hole' && h2[0].score === 100, '气孔首位 air_hole 100');
        const ph = h2.find((h) => h.doc.id === 'pinhole');
        assert(ph && ph.score === 55 && /部分匹配/.test(ph.how), 'pinhole 应为 55 分部分匹配并标注 how');
        const h3 = await run('球铁 气孔');
        assert(h3[0].doc.id === 'air_hole', '球铁 气孔首位 air_hole');
        assert(!h3.slice(0, 3).some((h) => h.doc.id === 'graphite_flotation' || h.doc.id === 'nodularity_failure'), '材料词不应把非气孔缺陷排前三');
        const h4 = await run('铝合金 氧化膜');
        assert(h4[0] && h4[0].doc.id === 'cold_shut' && h4[0].score === 55 && /部分匹配/.test(h4[0].how), '铝合金 氧化膜首位 cold_shut 55 部分匹配');
        const h5 = await run('分型');
        assert(h5.slice(0, 3).every((h) => h.score === 55 && /部分匹配/.test(h.how)), '分型应为 3 条 55 分部分匹配');
        const h6 = await run('热节');
        assert(h6[0].doc.id === 'shrinkage_defect' && h6[0].score === 55, '热节首位 shrinkage_defect 55');
        const h7 = await run('冒口 体积');
        assert(h7.some((h) => h.doc.id === 'shrinkage_defect' && h.score === 55), '冒口 体积应保留 shrinkage_defect 相关召回(55)');
        const h8 = await run('缺陷 原因');
        assert(h8.length === 0, '泛词“缺陷 原因”不应把 white_iron 等误当俗称命中');
      } finally {
        globalThis.fetch = origFetch;
      }
    },
  },
  {
    name: '318J-J05 案例搜索结果区分：原文事实/编者解释/工程推断/方案验证状态 + 单一经验声明',
    fn: () => {
      const c82 = byId.get('case_02_082'), c221 = byId.get('case_02_221'), c14 = byId.get('case_04_014');
      for (const c of [c82, c221, c14]) {
        const f = caseFacets(c);
        assert(f.includes('原文事实') && f.includes('编者/作者解释') && f.includes('工程推断（非原文）'), `${c.id} facets 不全: ${f}`);
      }
      assert(caseValidationText(c82).startsWith('结果：') && /未独立验证/.test(caseValidationText(c82)), '082 验证状态');
      assert(caseValidationText(c221) === '方案验证：未提供', '221 验证状态');
      assert(caseValidationText(c14) === '方案验证：未提供', '014 验证状态');
      const html = caseCardHtml(c82, { snippet: '' });
      assert(html.includes('case-facets') && html.includes('原文事实') && html.includes('工程推断（非原文）') && (html.includes('方案验证') || html.includes('未独立验证')), '卡片缺信息区分标签');
      assert(html.includes('单一案例经验，不构成普遍规律'), '卡片缺单一经验声明');
      assert(html.includes('仅供工程参考，不直接用于计算'), '卡片缺 reference_only 声明');
    },
  },
  {
    name: '318J-J06 新增 2 卡：登记/来源已核（SOE_VERIFIED）/内容要点/状态不越级',
    fn: () => {
      for (const id of ['casting_modulus_basics', 'parting_core_design_basics']) {
        const d = byId.get(id);
        assert(d && d._cat === 'process', `缺新卡 ${id}`);
        assert(DATA_INDEX.process.includes(id + '.json'), `${id} 未登记 DATA_INDEX`);
        const tax = taxonomyPrimaryIds();
        assert(tax.includes(id), `${id} 未入 TAXONOMY 主位置`);
        assert(Array.isArray(TAGS[id]) && TAGS[id].some((x) => x.startsWith('calc:')), `${id} 缺 tags/calc`);
        assert(d.confidence === 'medium-high', `${id} confidence`);
        assert(d.evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED', `${id} evidenceStatus 应只到 SOURCE_VERIFIED`);
        assert(!d.evidenceStatus.includes('ENGINEERING_REVIEWED'), `${id} 不得擅自升 ENGINEERING_REVIEWED`);
        assert(Array.isArray(d.sourceRefs) && d.sourceRefs.length >= 3, `${id} sourceRefs`);
        for (const r of d.sourceRefs) {
          assert(r.status === 'SOURCE_VERIFIED' && r.pdfPage && r.printedPage && r.sourceId, `${id} sourceRef 缺核验页码`);
        }
        assert(d.allowedUse === undefined, `${id} 不应标 reference_only（不是参考汇编卡）`);
        assert(d.links === undefined, `${id} 不应新增 links`);
      }
      const m = byId.get('casting_modulus_basics');
      const mt = JSON.stringify(m.content);
      assert(mt.includes('M = V/A') && mt.includes('t = K·M²') && mt.includes('MR = f·MC') && mt.includes('最后凝固的区域'), '模数卡内容要点缺失');
      assert(m.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-01-V5' && r.pdfPage === '316' && r.printedPage === '299'), '缺 01 p.316 来源');
      assert(m.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-01-V5' && r.pdfPage === '317' && r.printedPage === '300'), '缺 01 p.317 来源');
      assert(m.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-04' && r.pdfPage === '267'), '缺 04 p.267 来源');
      const p = byId.get('parting_core_design_basics');
      const pt = JSON.stringify(p.content);
      assert(pt.includes('分型面') && pt.includes('芯头') && pt.includes('砂芯的排气') && pt.includes('芯骨'), '分型面/砂芯卡内容要点缺失');
      assert(p.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-03' && r.pdfPage === '531-532' && r.printedPage === '521-522'), '缺 03 p.531-532 来源');
      assert(p.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-03' && r.pdfPage === '550-552' && r.printedPage === '540-542'), '缺 03 p.550-552 来源');
      assert(p.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-03' && r.pdfPage === '558' && r.printedPage === '548'), '缺 03 p.558 来源');
      assert(pt.includes('尚未确认') && pt.includes('芯盒本体'), '芯盒排气待确认必须标明');
    },
  },
  {
    name: '318J-J07 总量/校验：180 条（process 49）；validate/qa_static/check_duplicates 通过；旧 3 案例/3 参考卡未变',
    fn: () => {
      assert(allDocs.length === 180, `总文档 ${allDocs.length}`);
      assert(DATA_INDEX.process.length === 49, `process ${DATA_INDEX.process.length}`);
      assert(allDocs.filter((d) => d._cat === 'cases').length === 3, 'cases 数量变化');
      for (const c of ['case_02_082', 'case_02_221', 'case_04_014']) {
        assert(byId.get(c).allowedUse === 'reference_only' && byId.get(c).evidenceStatus.includes('ENGINEERING_REVIEWED'), `${c} 状态变化`);
      }
      for (const r of ['reference_shrinkage', 'reference_density', 'reference_feeding_distance']) {
        assert(byId.get(r).evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED' && byId.get(r).allowedUse === 'reference_only', `${r} 状态被改动`);
      }
      const v = spawnSync(process.execPath, ['scripts/validate_data.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(v.status === 0 && /OK: 180 条知识全部通过/.test(v.stdout), `validate: ${v.status} ${v.stdout.slice(-120)}`);
      const q = spawnSync(process.execPath, ['scripts/qa_static.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(q.status === 0 && /180 条数据/.test(q.stdout), `qa_static: ${q.status}`);
      const d = spawnSync(process.execPath, ['scripts/check_duplicates.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(d.status === 0, `check_duplicates: ${d.status}`);
    },
  },
  {
    name: '318J-J08 计算器常量/注册表未变（15 工具；SHRINKAGE/gating/riser/1.2）',
    fn: () => {
      assert(CALCULATORS.length === 15, 'CALCULATORS 数量变化');
      assert(SHRINKAGE['灰铁(HT)'].free === 1.0 && SHRINKAGE['灰铁(HT)'].common === 0.85 && SHRINKAGE['灰铁(HT)'].restrained === 0.8, '灰铁收缩常量变化');
      assert(SHRINKAGE['球铁(QT)'].common === 0.8 && SHRINKAGE['铸钢(ZG)'].common === 1.8 && SHRINKAGE['铝合金(Al)'].common === 1.0, '收缩常量变化');
      assert(MATERIALS['灰铁(HT)'].rho === 7.0 && MATERIALS['球铁(QT)'].rho === 6.9 && MATERIALS['铸钢(ZG)'].rho === 7.5 && MATERIALS['铝合金(Al)'].rho === 2.6, 'gating rho 变化');
      assert(RISER_MATERIALS['灰铁'].rho === 7.0 && RISER_MATERIALS['球铁'].rho === 7.1 && RISER_MATERIALS['铸钢'].rho === 7.8 && RISER_MATERIALS['铝合金'].rho === 2.7, 'riser rho 变化');
      assert(RISER_MATERIALS['铸钢'].shrink === 0.045 && MODULUS_TARGET_RATIO === 1.2, 'riser shrink/1.2 变化');
      assert(TAXONOMY.length === 8, 'TAXONOMY 主题数变化');
    },
  },
];
