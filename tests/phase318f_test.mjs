// ============================================================
// 318-F：B+ 架构实施与首批试点 测试
// 覆盖：172 旧卡兼容 / 类型注册 / 来源登记 / 案例数据 / 双向关联 / 搜索 /
//       pour_temp 修复 / 展示统一 / 校验器 / 重复检查 / 计算器常量不回归
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DATA_INDEX } from '../data/index.js';
import { TAXONOMY, taxonomyPrimaryIds } from '../data/taxonomy.js';
import { TAGS } from '../data/tags.js';
import { searchKnowledge } from '../js/search.js';
import { relatedCasesFor, caseCardHtml, EVIDENCE_PLAIN } from '../js/views/caseView.js';
import { SHRINKAGE } from '../calcs/shrinkage.js';
import { MATERIALS } from '../calcs/gating.js';
import { RISER_MATERIALS, MODULUS_TARGET_RATIO } from '../calcs/riser.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const PILOT = [
  'HT200', 'QT450', 'ZG270-500', 'ZL101',
  'shrinkage_defect', 'air_hole', 'hot_crack', 'burning_on',
  'feeding_distance', 'shrinkage_table', 'density_table', 'riser_efficiency',
  'riser_neck', 'pouring_time', 'gating_ratio', 'chill_use',
  'rule_06_shrinkage', 'rule_02_critical_velocity', 'disa_overview', 'campbell_speed_critical',
];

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
    name: '318F-T01 DATA_INDEX 180 项（旧 172 + 案例 3 + 318-H 参考卡 3 + 318-J 2 卡）；旧分类数量不变',
    fn: () => {
      const counts = Object.fromEntries(Object.keys(DATA_INDEX).map((k) => [k, DATA_INDEX[k].length]));
      // 318-H：process 44 → 47（新增 3 张 reference_* 参考卡）；318-J：process 47 → 49（新增 2 张基础概念/设计要点卡）；其余旧分类数量不变
      assert(counts.materials === 26 && counts.defects === 30 && counts.process === 49 && counts.rawmaterials === 25, '旧分类数量变化');
      assert(counts.equipment === 15 && counts.rules === 10 && counts.campbell === 8 && counts.disa === 14, '旧分类数量变化(2)');
      assert(counts.cases === 3, `cases 应为 3，实际 ${counts.cases}`);
      assert(allDocs.length === 180, `总文档 ${allDocs.length}`);
      assert(new Set(allDocs.map((d) => d.id)).size === 180, 'id 唯一性');
    },
  },
  {
    name: '318F-T02 类型注册表：9 类与 DATA_INDEX 完全对应；campbell 纳入必填校验',
    fn: () => {
      const types = readJson('data/_schema/types.json').types;
      assert(Object.keys(types).length === 9, `注册类型 ${Object.keys(types).length}`);
      for (const k of Object.keys(DATA_INDEX)) assert(types[k], `DATA_INDEX 分类 ${k} 未注册`);
      for (const k of Object.keys(types)) assert(DATA_INDEX[k], `注册类型 ${k} 未在 DATA_INDEX`);
      assert(types.campbell.required.includes('evidence'), 'campbell 必填应含 evidence');
      assert(types.cases.required.includes('source') && types.cases.required.includes('links'), 'cases 必填字段');
      // campbell 8 卡全有 evidence
      for (const f of DATA_INDEX.campbell) {
        const j = readJson('data/campbell/' + f);
        assert(j.evidence, `campbell/${f} 缺 evidence`);
      }
    },
  },
  {
    name: '318F-T03 校验器：180 条全部通过、覆盖 9 类型、campbell 8 卡在范围内',
    fn: () => {
      const r = spawnSync(process.execPath, ['scripts/validate_data.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(r.status === 0, `validate_data 退出码 ${r.status}\n${r.stdout}\n${r.stderr}`);
      assert(/OK: 180 条知识全部通过/.test(r.stdout), '校验器未通过 180 条');
      assert(/\[campbell\] 8 file\(s\)/.test(r.stdout), 'campbell 未进入校验');
      assert(/\[cases\] 3 file\(s\)/.test(r.stdout), 'cases 未进入校验');
      const src = fs.readFileSync(path.join(ROOT, 'scripts/validate_data.mjs'), 'utf8');
      assert(!/const CATS = \[/.test(src), '校验器仍有硬编码 CATS');
    },
  },
  {
    name: '318F-T04 旧卡兼容：20 张试点卡保留原有字段，仅新增可选字段',
    fn: () => {
      for (const id of PILOT) {
        const d = byId.get(id);
        assert(d, `缺试点卡 ${id}`);
        for (const k of ['id', 'title', 'keywords', 'content', 'reference']) assert(d[k] !== undefined, `${id} 缺 ${k}`);
        if (id !== 'campbell_speed_critical') assert(d.confidence, `${id} 缺 confidence`);
        assert(Array.isArray(d.sourceRefs) && d.sourceRefs.length >= 1, `${id} 缺 sourceRefs`);
        assert(Array.isArray(d.evidenceStatus) && d.evidenceStatus[0] === 'SOURCE_REGISTERED', `${id} evidenceStatus`);
        // 318-H：shrinkage_table / density_table / feeding_distance / ZG270-500 经质量治理补充了 SOURCE_VERIFIED 的来源条目；
        //   原 SOURCE_REGISTERED 登记条目必须保留（保留原始来源与新增来源的区别）。
        const VALID_REF_STATUS = ['SOURCE_REGISTERED', 'SOURCE_VERIFIED', 'ENGINEERING_REVIEWED', 'INDEPENDENTLY_CORROBORATED', 'READY_FOR_KNOWLEDGE_BASE'];
        for (const r of d.sourceRefs) assert(VALID_REF_STATUS.includes(r.status), `${id} sourceRefs.status=${r.status}`);
        assert(d.sourceRefs.some((r) => r.status === 'SOURCE_REGISTERED'), `${id} 原 SOURCE_REGISTERED 来源条目丢失`);
      }
      // 旧卡未被整体重写：非试点卡没有 sourceRefs 也照常存在
      assert(byId.get('HT150') && !byId.get('HT150').sourceRefs, 'HT150 不应被改动');
    },
  },
  {
    name: '318F-T05 来源登记：32 条字段齐全；legacyBookMap 覆盖全部 172 卡 reference.book',
    fn: () => {
      const sd = readJson('data/_sources/sources.json');
      assert(sd.schemaVersion === 1 && Object.keys(sd.sources).length === 32, `sources ${Object.keys(sd.sources).length}`);
      for (const [k, s] of Object.entries(sd.sources)) {
        assert(s.id === k, `source id 不一致 ${k}`);
        for (const f of ['name', 'type', 'author', 'edition', 'language', 'locator', 'rights', 'notes']) assert(f in s, `${k} 缺 ${f}`);
      }
      const books = new Set();
      for (const d of allDocs) if (d._cat !== 'cases' && d.reference?.book) books.add(d.reference.book);
      for (const b of books) assert(sd.legacyBookMap[b], `reference.book 未映射: ${b}`);
    },
  },
  {
    name: '318F-T06 多来源引用：shrinkage_defect 双来源；同一来源被多张卡引用',
    fn: () => {
      const d = byId.get('shrinkage_defect');
      assert(d.sourceRefs.length === 2, 'shrinkage_defect 应有 2 个 sourceRefs');
      const ids = d.sourceRefs.map((r) => r.sourceId).sort().join(',');
      assert(ids === 'SRC-BOOK-AFS,SRC-BOOK-CCH', `双来源: ${ids}`);
      const cchUsers = allDocs.filter((x) => (x.sourceRefs || []).some((r) => r.sourceId === 'SRC-BOOK-CCH')).map((x) => x.id);
      assert(cchUsers.length >= 4, `SRC-BOOK-CCH 应被多卡引用，实际 ${cchUsers.length}`);
    },
  },
  {
    name: '318F-T07 案例模型：3 条案例必填字段齐全、枚举合法、allowedUse=reference_only',
    fn: () => {
      const cases = allDocs.filter((d) => d._cat === 'cases');
      assert(cases.length === 3, '案例数量');
      const rts = new Set(['case', 'failure', 'diagnostic', 'tip', 'improvement']);
      for (const c of cases) {
        assert(c.category === 'case', `${c.id} category`);
        assert(rts.has(c.recordType), `${c.id} recordType`);
        for (const k of ['id', 'title', 'summary', 'problem', 'solution', 'source', 'links', 'evidenceStatus', 'allowedUse']) assert(c[k] !== undefined, `${c.id} 缺 ${k}`);
        assert(c.allowedUse === 'reference_only', `${c.id} allowedUse`);
        assert(c.evidenceStatus.includes('SOURCE_REGISTERED') && c.evidenceStatus.includes('SOURCE_VERIFIED'), `${c.id} evidenceStatus`);
        assert(c.source.sourceId && c.source.pdfPage && c.source.printedPage, `${c.id} source 页码`);
      }
      const types = new Set(cases.map((c) => c.recordType));
      assert(types.has('improvement') && types.has('failure') && types.has('diagnostic'), '三种试点 recordType');
    },
  },
  {
    name: '318F-T08 双向关联：links 目标存在；relatedCasesFor 知识→案例正确',
    fn: () => {
      const typeIds = {};
      for (const d of allDocs) (typeIds[d._cat] ||= new Set()).add(d.id);
      for (const c of allDocs.filter((d) => d._cat === 'cases')) {
        for (const [k, arr] of Object.entries(c.links || {})) {
          for (const id of arr) {
            if (k === 'calcs') assert(['gating', 'riser', 'campbell_gating', 'vertical_gating', 'shrinkage', 'machining', 'yield', 'chill', 'sandbox', 'castability', 'principles', 'ct', 'defect_finder', 'charge', 'shakeout'].includes(id), `calc link 无效 ${c.id}→${id}`);
            else {
              const targetCat = { defects: 'defects', materials: 'materials', processes: 'process', equipment: 'equipment', rules: 'rules', cases: 'cases' }[k];
              assert(typeIds[targetCat]?.has(id), `link 无效 ${c.id} ${k}:${id}`);
            }
          }
        }
      }
      assert(relatedCasesFor('slag_inclusion', allDocs).some((c) => c.id === 'case_02_082'), '缸套案例应链到夹渣');
      assert(relatedCasesFor('shrinkage_defect', allDocs).some((c) => c.id === 'case_02_221'), '皮带轮案例应链到缩孔缩松');
      assert(relatedCasesFor('air_hole', allDocs).some((c) => c.id === 'case_04_014'), '缸体中空案例应链到气孔');
      assert(relatedCasesFor('nonexistent_id', allDocs).length === 0, '无关联时不应返回');
    },
  },
  {
    name: '318F-T09 搜索：案例可按关键词命中；旧知识关键词仍命中',
    fn: () => {
      const hit = (q, id) => searchKnowledge(q, allDocs).some((r) => r.doc.id === id);
      assert(hit('缸套', 'case_02_082'), '搜“缸套”应命中 case_02_082');
      assert(hit('中空', 'case_04_014'), '搜“中空”应命中 case_04_014');
      assert(hit('皮带轮', 'case_02_221'), '搜“皮带轮”应命中 case_02_221');
      assert(hit('缩松', 'shrinkage_defect'), '旧知识“缩松”仍应命中');
      assert(hit('QT450', 'QT450'), '旧知识 QT450 仍应命中');
      assert(searchKnowledge('水平浇注', allDocs).some((r) => r.doc._cat === 'cases'), '搜索应覆盖案例');
    },
  },
  {
    name: '318F-T10 证据状态诚实：无任何文档宣称 READY_FOR_KNOWLEDGE_BASE；案例未宣称独立验证',
    fn: () => {
      for (const d of allDocs) {
        const st = d.evidenceStatus || [];
        assert(!st.includes('READY_FOR_KNOWLEDGE_BASE'), `${d.id} 不应宣称 READY`);
        assert(!st.includes('INDEPENDENTLY_CORROBORATED'), `${d.id} 不应宣称独立验证`);
      }
      for (const p of PILOT) assert(byId.get(p).evidenceStatus.join() === 'SOURCE_REGISTERED', `${p} 只应登记来源`);
      // 318-H：三张案例已完成工程评审（APPROVE_WITH_LIMITS），证据状态追加 ENGINEERING_REVIEWED；
      //   仍不得宣称独立验证/READY，allowedUse 必须保持 reference_only。
      for (const c of allDocs.filter((d) => d._cat === 'cases')) {
        assert(c.evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED,ENGINEERING_REVIEWED', `${c.id} 证据状态应含工程评审`);
        assert(c.allowedUse === 'reference_only', `${c.id} allowedUse 必须保持 reference_only`);
      }
      assert(EVIDENCE_PLAIN.SOURCE_VERIFIED === '已核对原始资料', '通俗中文标签');
    },
  },
  {
    name: '318F-T11 pour_temp 修复：文件/ID/taxonomy/tags 一致，旧键不存在',
    fn: () => {
      assert(DATA_INDEX.process.includes('pour_temp_ranges.json'), 'DATA_INDEX 未更新');
      assert(!DATA_INDEX.process.includes('pour_temp.json'), '旧文件名仍在 index');
      const d = readJson('data/process/pour_temp_ranges.json');
      assert(d.id === 'pour_temp_ranges', `卡 id ${d.id}`);
      const tax = taxonomyPrimaryIds();
      assert(tax.includes('pour_temp_ranges') && !tax.includes('pour_temp'), 'taxonomy 未同步');
      assert(TAGS.pour_temp_ranges && !TAGS.pour_temp, 'tags 未同步');
      assert(searchKnowledge('浇注温度', allDocs).some((r) => r.doc.id === 'pour_temp_ranges'), '搜索应能找到修复后的卡');
    },
  },
  {
    name: '318F-T12 类型识别/加载：types.json 覆盖全部 DATA_INDEX 分类；未注册类型会被拒绝',
    fn: () => {
      const types = readJson('data/_schema/types.json').types;
      const idxKeys = Object.keys(DATA_INDEX).sort().join(',');
      assert(Object.keys(types).sort().join(',') === idxKeys, 'types 与 DATA_INDEX 不对应');
      const src = fs.readFileSync(path.join(ROOT, 'js/search.js'), 'utf8');
      assert(src.includes('未注册的知识类型'), 'loadKnowledge 应有未注册类型拦截');
      assert(src.includes("data/_schema/types.json"), 'loadKnowledge 应读取类型注册表');
      const src2 = fs.readFileSync(path.join(ROOT, 'scripts/validate_data.mjs'), 'utf8');
      assert(src2.includes('types.json'), 'validator 应读取类型注册表');
      assert(src2.includes('未注册类型'), 'validator 应有未注册类型检查');
    },
  },
  {
    name: '318F-T13 展示统一：knowledge.js 使用 trustBadges，不再并列 confidence + reliability 徽章',
    fn: () => {
      const src = fs.readFileSync(path.join(ROOT, 'js/views/knowledge.js'), 'utf8');
      assert(src.includes('function trustBadges'), '缺 trustBadges');
      assert(!/\$\{confText\(doc\.confidence\)\}\$\{relText\(doc\)\}/.test(src), '仍并列渲染 confidence+reliability');
      assert(!/\$\{confText\(doc\.confidence\)\}\$\{evidText\(doc\)\}/.test(src), '旧卡片仍并列 confidence+evidence');
      assert(src.includes('relatedCasesFor'), '知识详情未接入相关案例');
    },
  },
  {
    name: '318F-T14 案例卡片/详情文案：通俗中文；不显示内部 ID 给用户（卡片文本）',
    fn: () => {
      const c = byId.get('case_02_082');
      const html = caseCardHtml(c);
      assert(html.includes('缸套立浇改水平浇注'), '卡片含标题');
      assert(html.includes('生产改善'), '卡片含记录类型中文');
      assert(html.includes('已核对原始资料'), '卡片含通俗状态');
      assert(html.includes('仅供工程参考，不直接用于计算'), '卡片含使用声明');
      const view = fs.readFileSync(path.join(ROOT, 'js/views/caseView.js'), 'utf8');
      assert(view.includes('原文未提供'), '缺失信息应显示原文未提供');
      assert(view.includes('后续工程分析（非原文）'), '应区分后续工程分析');
    },
  },
  {
    name: '318F-T15 qa_static 与 check_duplicates：180 条通过、0 重复',
    fn: () => {
      const qa = spawnSync(process.execPath, ['scripts/qa_static.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(qa.status === 0, `qa_static 退出码 ${qa.status}\n${qa.stdout}\n${qa.stderr}`);
      assert(/180 条数据/.test(qa.stdout), 'qa_static 未覆盖 180 条');
      const dup = spawnSync(process.execPath, ['scripts/check_duplicates.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(dup.status === 0, `check_duplicates 退出码 ${dup.status}`);
    },
  },
  {
    name: '318F-T16 计算器常量未变（318-F 不改任何计算数值）',
    fn: () => {
      assert(SHRINKAGE['灰铁(HT)'].common === 0.85, '灰铁收缩常量变化');
      assert(SHRINKAGE['球铁(QT)'].common === 0.8, '球铁收缩常量变化');
      assert(MATERIALS['铸钢(ZG)'].rho === 7.5, 'gating 铸钢 rho 变化');
      assert(RISER_MATERIALS['铸钢'].shrink === 0.045, 'riser 铸钢 shrink 变化');
      assert(MODULUS_TARGET_RATIO === 1.2, 'MODULUS_TARGET_RATIO 变化');
      assert(TAXONOMY.length === 8, `TAXONOMY 主题数 ${TAXONOMY.length}`);
    },
  },
];
