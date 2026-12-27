// ============================================================
// 318-H：知识库质量治理、案例修订与参考卡建设 测试
// 覆盖：三张案例修订（A1~A4）/ 现有卡片治理（B1~B4）/ 三张参考卡（C1~C4）/
//       既有计算器常量未变 / 旧卡未批量改动 / 检索命中
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_INDEX } from '../data/index.js';
import { taxonomyPrimaryIds } from '../data/taxonomy.js';
import { searchKnowledge } from '../js/search.js';
import { SHRINKAGE } from '../calcs/shrinkage.js';
import { MATERIALS } from '../calcs/gating.js';
import { RISER_MATERIALS, MODULUS_TARGET_RATIO } from '../calcs/riser.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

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
    name: '318H-H01 case_02_082：页码修正、两套废品率口径、CC 推断、P/S、限制完整',
    fn: () => {
      const c = readJson('data/cases/case_02_082.json');
      assert(c.failedAttempts[0].evidence === 'PDF p.161-162 / 印刷 p.151-152', 'evidence 页码未改对');
      assert(!c.failedAttempts[0].evidence.includes('151-152 / 印刷 p.151-152'), '旧页码仍在');
      assert(c.title.includes('15~25%') && c.title.includes('15~20%'), '标题需区分两套废品率口径');
      assert(c.summary.includes('25%') && c.summary.includes('50%') && c.summary.includes('15~20%'), '摘要需区分两套口径');
      assert(c.material.includes('CC 工程推断'), '材料需标 CC 工程推断');
      assert(c.material.includes('P<0.15%') && c.material.includes('S<0.15%'), '需补 P/S');
      assert(c.limitations.includes('严格对照试验') || c.limitations.includes('对照试验'), 'limitations 需说明无严格对照试验');
      assert(c.limitations.includes('单一因素'), 'limitations 需说明不能归因单一因素');
      assert(c.limitations.includes('APPROVE_WITH_LIMITS'), '需保留 APPROVE_WITH_LIMITS 限制');
      assert(!JSON.stringify(c).includes('33.93') && !JSON.stringify(c).includes('48.3 min'), '不得移入 C01-004 冷铁面积/凝固时间数据');
    },
  },
  {
    name: '318H-H02 case_02_221：三例失败+例3提问、CC 推断、编者经验归纳、无验证数据',
    fn: () => {
      const c = readJson('data/cases/case_02_221.json');
      assert(c.title.includes('三例') && c.title.includes('例') && !c.title.includes('四例'), '标题仍写四例');
      assert(c.summary.includes('例3') && c.summary.includes('仅提出问题') && !c.summary.includes('四个实例'), '摘要未区分例3');
      assert(c.material.includes('CC 工程推断'), '材料需标 CC 工程推断');
      assert(c.rootCause.authorExplanation.includes('编者') && c.rootCause.authorExplanation.includes('经验归纳'), '需说明编者经验归纳');
      assert(c.rootCause.authorExplanation.includes('不是经过独立试验验证'), '需说明非独立试验验证');
      assert(c.result.includes('未提供'), 'result 应写未提供验证');
      assert(c.limitations.includes('APPROVE_WITH_LIMITS'), '需保留 APPROVE_WITH_LIMITS 限制');
      assert(c.limitations.includes('没有提供验证数据'), 'limitations 需说明无验证数据');
      assert(c.failedAttempts.length === 3, '失败尝试应保留 3 条');
    },
  },
  {
    name: '318H-H03 case_04_014：A/C 分离、X 射线原文归属、CC 推断、不得推广、solution 对齐原文',
    fn: () => {
      const c = readJson('data/cases/case_04_014.json');
      const w = c.failedAttempts[0].whyFailed;
      assert(w.includes('原文（A）') && w.includes('CC 分析（C）'), 'whyFailed 需区分 A/C');
      assert(w.includes('原文 p.237') && w.includes('X 射线照片上难以发现'), 'X 射线难发现应归原文 A');
      assert(!w.startsWith('（CC 分析，非原文）'), 'X 射线难发现不得标成 CC 分析');
      assert(c.process.includes('CC 工程推断'), 'process 砂型铸造需标 CC 工程推断');
      assert(c.rootCause.engineeringAnalysis.includes('X 射线检测普遍不可靠'), '需明确不得推广为 X 射线普遍不可靠');
      assert(c.solution.includes('在型芯释放气体之前'), 'solution 措辞应对齐原文');
      assert(c.limitations.includes('APPROVE_WITH_LIMITS'), '需保留 APPROVE_WITH_LIMITS 限制');
    },
  },
  {
    name: '318H-H04 三张案例状态：ENGINEERING_REVIEWED、allowedUse=reference_only、revision=2',
    fn: () => {
      const cases = allDocs.filter((d) => d._cat === 'cases');
      assert(cases.length === 3, '案例数量');
      for (const c of cases) {
        assert(c.evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED,ENGINEERING_REVIEWED', `${c.id} evidenceStatus`);
        assert(c.allowedUse === 'reference_only', `${c.id} allowedUse`);
        assert(!c.evidenceStatus.includes('READY_FOR_KNOWLEDGE_BASE') && !c.evidenceStatus.includes('INDEPENDENTLY_CORROBORATED'), `${c.id} 不得宣称 READY/独立验证`);
        assert(c.revision === 2 && c.verificationDate === '2026-12-16', `${c.id} revision/date`);
        assert(c.links && Array.isArray(c.links.defects) && c.links.defects.length >= 1, `${c.id} links 应保持`);
      }
    },
  },
  {
    name: '318H-H05 shrinkage_table：原值未改，补口径/边界/尚未确认与来源页',
    fn: () => {
      const d = byId.get('shrinkage_table');
      assert(d.content['灰铁HT'] === '0.9~1.1%' && d.content['球铁QT'] === '0.5~0.8%' && d.content['铸钢ZG'] === '1.8~2.0%', '原数值被改');
      const notes = d.content.notes.join('\n');
      assert(notes.includes('不是体积收缩率') && notes.includes('自由线收缩') && notes.includes('受阻线收缩') && notes.includes('常用值'), '口径说明缺失');
      assert(notes.includes('0.85%') && notes.includes('不等同于资料典型范围'), 'common=0.85 说明缺失');
      assert(Array.isArray(d.content['适用边界']) && Array.isArray(d.content['尚未确认']), '缺边界/尚未确认');
      assert(d.sourceRefs[0].sourceId === 'SRC-BOOK-03' && d.sourceRefs[0].status === 'SOURCE_REGISTERED', '原来源登记条目丢失');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-01-V5' && r.pdfPage === '136' && r.status === 'SOURCE_VERIFIED'), '缺 01 V5 p.136 已核来源');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-03' && r.pdfPage === '540-541' && r.status === 'SOURCE_VERIFIED'), '缺 03 表6-34 来源');
    },
  },
  {
    name: '318H-H06 density_table：原值未改，分液/固/未注，05 p608 保持仅参考',
    fn: () => {
      const d = byId.get('density_table');
      assert(d.content['灰铁HT'] === '6.8~7.3 kg/dm³（取7.0）' && d.content['铸铁'] === undefined, '原值被改');
      assert(d.content['球铁QT'] === '6.9~7.2 kg/dm³（取7.0）' && d.content['铸钢ZG'] === '7.8 kg/dm³', '原值被改(2)');
      const notes = d.content.notes.join('\n');
      assert(notes.includes('状态未注明') && notes.includes('液态密度') && notes.includes('固态密度'), '状态口径缺失');
      assert(notes.includes('p.608') && notes.includes('禁止用于计算'), '05 p608 风险示例缺失');
      assert(notes.includes('p.124') && notes.includes('纯金属'), '05 p124 说明缺失');
      assert(notes.includes('7.05→6.75'), '03 表3-86 熔融态密度缺失');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-05' && r.pdfPage === '608' && r.status === 'SOURCE_VERIFIED'), '缺 p608 来源');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-05' && r.pdfPage === '124'), '缺 p124 来源');
      assert(d.sourceRefs[0].sourceId === 'SRC-BOOK-03' && d.sourceRefs[0].status === 'SOURCE_REGISTERED', '原来源登记条目丢失');
    },
  },
  {
    name: '318H-H07 feeding_distance：纠正 30√T、T 定义、三套体系、不混算',
    fn: () => {
      const d = byId.get('feeding_distance');
      assert(d.content['铸钢（板件）'].includes('4.5×T'), '板件应为 4.5×T');
      assert(d.content['铸钢（杆件）'].includes('30×√T') && !d.content['铸钢（杆件）'].includes('30×√截面积'), '杆件应为 30×√T 且不得写 30×√截面积');
      const notes = d.content.notes.join('\n');
      assert(notes.includes('T 为板厚或杆件边长') || notes.includes('T=板厚或杆件边长'), '需说明 T 含义');
      assert(notes.includes('三套体系') && notes.includes('不能直接混算或互换'), '需明确三套体系与不可互换');
      assert(notes.includes('07书') && notes.includes('08书') && notes.includes('公式 t 的单位原文未注明'), '需说明 07 单位 OPEN');
      assert(notes.includes('不能由“07书公式 × FD 因子”可靠复现') || notes.includes('不能由“07书公式'), '需说明 08 不可复现');
      assert(Array.isArray(d.content['适用条件（08书直查表）']), '缺 08 条件');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-07' && r.status === 'SOURCE_VERIFIED'), '缺 07 来源');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-08' && r.status === 'SOURCE_VERIFIED'), '缺 08 来源');
      assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-03' && r.pdfPage === '611' && r.status === 'SOURCE_VERIFIED'), '缺 03 图6-112 来源');
    },
  },
  {
    name: '318H-H08 四张铸钢材料卡：值未改，4.5% 标为冒口设计基准，第2卷 OPEN',
    fn: () => {
      for (const id of ['ZG230-450', 'ZG270-500', 'ZG310-570', 'ZG340-640']) {
        const d = byId.get(id);
        assert(String(d.content.physical.volumetric_shrinkage).startsWith('4.5~5%'), `${id} 体收缩值被改`);
        const notes = d.content.notes.join('\n');
        assert(notes.includes('冒口设计基准') && notes.includes('不是所有铸钢材料的固有体积收缩率'), `${id} 需说明 4.5% 设计基准口径`);
        assert(notes.includes('OPEN') && (notes.includes('该卷不在现有书库') || notes.includes('第2卷不在现有书库')), `${id} 需标第2卷 OPEN`);
        assert(d.sourceRefs[0].sourceId === 'SRC-BOOK-01' && d.sourceRefs[0].status === 'SOURCE_REGISTERED', `${id} 原第2卷引用登记丢失`);
        assert(d.sourceRefs.some((r) => r.sourceId === 'SRC-BOOK-01-V5' && r.pdfPage === '358-359' && r.status === 'SOURCE_VERIFIED'), `${id} 缺 01 V5 p.358-359 来源`);
      }
    },
  },
  {
    name: '318H-H09 三张参考卡：已入 process/DATA_INDEX/taxonomy，allowedUse=reference_only',
    fn: () => {
      const ids = ['reference_shrinkage', 'reference_density', 'reference_feeding_distance'];
      const primary = taxonomyPrimaryIds();
      for (const id of ids) {
        assert(DATA_INDEX.process.includes(id + '.json'), `${id} 未登记 DATA_INDEX`);
        const d = byId.get(id);
        assert(d && d.category === 'process' && d.id === id, `${id} 卡片缺失`);
        assert(d.allowedUse === 'reference_only', `${id} allowedUse 必须 reference_only`);
        assert(d.evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED', `${id} evidenceStatus`);
        assert(primary.includes(id), `${id} 未挂 taxonomy`);
        assert(d.sourceRefs.length >= 4, `${id} sourceRefs 过少`);
        assert(d.sourceRefs.every((r) => r.sourceId && r.chapter), `${id} sourceRefs 缺 sourceId/chapter`);
        assert(Object.values(d.content).some((v) => Array.isArray(v) && v.some((x) => String(x).includes('不能直接') || String(x).includes('不直接'))), `${id} 缺“不能直接用于计算”边界说明`);
        assert(d.content['一句话结论'], `${id} 缺一句话结论`);
      }
    },
  },
  {
    name: '318H-H10 总量与 sourceRefs 范围：180 条（318-J +2）；20 试点 + 3 张 ZG + 3 张参考卡 + 318-J 2 张 = 28 张有 sourceRefs',
    fn: () => {
      assert(allDocs.length === 180, `总文档 ${allDocs.length}`);
      assert(new Set(allDocs.map((d) => d.id)).size === 180, 'id 唯一');
      const actual = allDocs.filter((d) => Array.isArray(d.sourceRefs)).map((d) => d.id).sort();
      const expected = ['HT200', 'QT450', 'ZG230-450', 'ZG270-500', 'ZG310-570', 'ZG340-640', 'ZL101',
        'air_hole', 'burning_on', 'campbell_speed_critical', 'chill_use', 'density_table', 'disa_overview', 'feeding_distance',
        'gating_ratio', 'hot_crack', 'pouring_time', 'reference_density', 'reference_feeding_distance', 'reference_shrinkage',
        'riser_efficiency', 'riser_neck', 'rule_02_critical_velocity', 'rule_06_shrinkage', 'shrinkage_defect',
        'shrinkage_table', 'casting_modulus_basics', 'parting_core_design_basics'].sort();
      assert(actual.join() === expected.join(), `sourceRefs 文档集合不符: 多=[${actual.filter(x => !expected.includes(x)).join(',')}] 少=[${expected.filter(x => !actual.includes(x)).join(',')}]`);
      assert(!byId.get('HT150').sourceRefs, 'HT150 不应被改动（不批量推广 sourceRefs）');
    },
  },
  {
    name: '318H-H11 计算器常量未变（SHRINKAGE / gating rho / riser shrink / 1.2）',
    fn: () => {
      assert(SHRINKAGE['灰铁(HT)'].free === 1.0 && SHRINKAGE['灰铁(HT)'].common === 0.85 && SHRINKAGE['灰铁(HT)'].restrained === 0.8, '灰铁收缩常量变化');
      assert(SHRINKAGE['球铁(QT)'].common === 0.8 && SHRINKAGE['铸钢(ZG)'].common === 1.8 && SHRINKAGE['铝合金(Al)'].common === 1.0, '收缩常量变化');
      assert(MATERIALS['灰铁(HT)'].rho === 7.0 && MATERIALS['球铁(QT)'].rho === 6.9 && MATERIALS['铸钢(ZG)'].rho === 7.5 && MATERIALS['铝合金(Al)'].rho === 2.6, 'gating rho 变化');
      assert(RISER_MATERIALS['灰铁'].rho === 7.0 && RISER_MATERIALS['球铁'].rho === 7.1 && RISER_MATERIALS['铸钢'].rho === 7.8 && RISER_MATERIALS['铝合金'].rho === 2.7, 'riser rho 变化');
      assert(RISER_MATERIALS['铸钢'].shrink === 0.045 && MODULUS_TARGET_RATIO === 1.2, 'riser shrink/1.2 变化');
    },
  },
  {
    name: '318H-H12 检索：三张参考卡可按关键词/标题命中；三案例关键词仍命中',
    fn: () => {
      const hit = (q, id) => searchKnowledge(q, allDocs).some((r) => r.doc.id === id);
      assert(hit('铸造收缩率参考', 'reference_shrinkage'), '搜“铸造收缩率参考”未命中 reference_shrinkage');
      assert(hit('液态密度', 'reference_density'), '搜“液态密度”未命中 reference_density');
      assert(hit('补缩距离参考', 'reference_feeding_distance'), '搜“补缩距离参考”未命中 reference_feeding_distance');
      assert(hit('缸套', 'case_02_082') && hit('皮带轮', 'case_02_221') && hit('中空', 'case_04_014'), '案例关键词未命中');
      assert(hit('缩松', 'shrinkage_defect') && hit('QT450', 'QT450'), '旧知识检索回归');
    },
  },
];
