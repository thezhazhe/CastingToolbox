// ============================================================
// 318-I：工程师用户视角评估与界面精简 测试
// 覆盖：导航入口收归（计算工具 → 方法与缺陷诊断 → 案例参考）/ 旧路由兼容 /
//       返回按钮与限制标签 CSS/结构 / 案例图片引用清理 / 参考卡审阅修订与仅参考徽章 /
//       计算器常量与数据总量不变
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DATA_INDEX } from '../data/index.js';
import { CALCULATORS } from '../calcs/registry.js';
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
    name: '318I-I01 导航：工程案例不再占左侧一级导航（可见导航 4），旧 cases 导航项不存在',
    fn: () => {
      const html = read('index.html');
      assert(!/class="nav-item"[^>]*data-view="cases"/.test(html), 'index.html 仍有 cases 一级导航');
      assert(!/data-view="cases"/.test(html), 'index.html 仍引用 data-view="cases"');
      const navBlock = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
      const views = [...navBlock.matchAll(/data-view="([^"]+)"/g)].map((m) => m[1]);
      assert(views.join(',') === 'home,calculators,knowledge,designCenter,inspection,donate', `nav 项: ${views.join(',')}`);
      // 可见项（knowledge/inspection 默认 hidden）＝ home/calculators/designCenter/donate = 4
      const visible = ['home', 'calculators', 'designCenter', 'donate'];
      assert(visible.every((v) => views.includes(v)), '缺少应有一级导航');
    },
  },
  {
    // 318-J（P0）：案例参考改为与「铸造原则」「缺陷查找」完全一致的同级 tool-card（复用 toolCardHtml/同一网格）；CALCULATORS 仍 15
    name: '318I-I02 案例入口：计算工具 → 方法与缺陷诊断 → 案例参考（318-J 同级 tool-card，不改变 15 个计算器）',
    fn: () => {
      const src = read('js/views/calculators.js');
      assert(src.includes('CASE_REF_TOOL'), 'calculators.js 缺案例参考卡片定义');
      assert(src.includes("g.key === 'method' ? [...g.items, CASE_REF_TOOL] : g.items"), '案例参考未与 method 分类的工具卡同网格渲染');
      assert(src.includes('items.map(toolCardHtml)'), '案例参考未复用 toolCardHtml 组件');
      assert(!/class="[^"]*(calc-subbranch|case-ref-card)/.test(src), '不应再使用 318-I 的单独长条分支布局');
      assert(CALCULATORS.length === 15, `CALCULATORS 数量变化: ${CALCULATORS.length}`);
      const app = read('js/app.js');
      assert(app.includes('cases: caseLibraryView'), 'cases 路由被移除');
      assert(/view === 'cases' \? 'calculators'/.test(app), 'cases 路由未点亮“计算工具”');
    },
  },
  {
    name: '318I-I03 旧路由兼容：#/cases 与 #/cases/<id> 仍可用；列表页复用方法页头部（318-J）',
    fn: () => {
      const lib = read('js/views/caseLibrary.js');
      assert(lib.includes("params.id"), 'caseLibrary 不再受理案例详情 id 参数');
      assert(lib.includes("location.hash = '#/cases/'"), '案例卡片→详情路由缺失');
      assert(lib.includes('data-back-calc'), '列表页缺返回计算工具');
      assert(lib.includes('案例参考') && lib.includes('tool-icon') && lib.includes('badge-status badge-ready'), '列表页未复用方法页头部结构');
      const view = read('js/views/caseView.js');
      assert(view.includes("location.hash = '#/cases'"), '详情返回 #/cases 兼容丢失');
      assert(view.includes('data-open-calc') && view.includes('data-open-doc'), '案例↔知识/计算关联缺失');
      assert(view.includes('calc-single') && view.includes('tool-icon') && view.includes('badge-status badge-ready'), '详情页未复用方法页布局');
    },
  },
  {
    name: '318I-I04 返回按钮与限制标签：结构类 + CSS 防挤压（不固定宽度；318-J 同步类名）',
    fn: () => {
      const view = read('js/views/caseView.js');
      assert(view.includes('class="btn btn-ghost case-back" data-back'), '返回按钮缺 case-back 类');
      assert(view.includes('case-badge-row'), '徽章容器类缺失');
      assert(view.includes('caseUsageBadgesHtml'), '缺使用限制徽章渲染函数');
      const css = read('css/app.css');
      assert(/\.case-back\s*\{[^}]*white-space:\s*nowrap/.test(css), 'case-back 缺 nowrap');
      assert(/\.case-back\s*\{[^}]*flex:\s*0 0 auto/.test(css), 'case-back 缺 flex-shrink 保护');
      assert(/\.case-badge-row\s*\{[^}]*flex-wrap:\s*wrap/.test(css), '徽章容器缺 flex-wrap');
      assert(/\.case-badge-row \.kb-conf[^{]*\{[^}]*white-space:\s*nowrap/.test(css), '徽章缺 nowrap');
      assert(!/\.case-back\s*\{[^}]*\bwidth:\s*\d/.test(css), 'case-back 不应使用固定宽度');
      assert(/\.case-head\s*\{[^}]*flex-wrap:\s*wrap/.test(css), '318-J 案例头部缺换行保护');
      assert(/\.case-head \.badge-status\s*\{[^}]*white-space:\s*nowrap/.test(css), '318-J 案例头部状态徽章缺 nowrap');
      // 318-I 参考卡审阅：知识详情头部徽章同样防挤压（318-J 保留）
      const ks = read('js/views/knowledge.js');
      assert(ks.includes('kb-detail-head') && ks.includes('kb-detail-badges'), 'knowledge.js 详情头部缺徽章容器');
      assert(/\.kb-detail-badges \.kb-conf[^{]*\{[^}]*white-space:\s*nowrap/.test(css), '知识详情徽章缺 nowrap');
      assert(/\.kb-back\s*\{[^}]*white-space:\s*nowrap/.test(css), '知识详情返回按钮缺 nowrap');
    },
  },
  {
    name: '318I-I05 图片引用清理：案例正文无图号/表号引用；事实保留；详情不再展示 images 登记',
    fn: () => {
      const view = read('js/views/caseView.js');
      assert(!view.includes('imgsHtml') && !view.includes('仅登记原书图号与页码'), '详情仍在渲染原书图号登记');
      const FIG = /图\s*\d+\s*[-–—.．]\s*\d+|图\s*\d+\s*[-–—.．]\s*\d+\s*[~～]\s*\d+|表\s*\d+\s*[-–—.．]\s*\d+/;
      for (const f of ['data/cases/case_02_082.json', 'data/cases/case_02_221.json', 'data/cases/case_04_014.json']) {
        const c = readJson(f);
        const texts = [];
        const walk = (o, key = '') => {
          if (o && typeof o === 'object') {
            for (const [k, v] of Object.entries(o)) { if (k === 'images') continue; walk(v, k); }
          } else if (typeof o === 'string') texts.push([key, o]);
        };
        walk(c);
        for (const [k, t] of texts) assert(!FIG.test(t), `${c.id}.${k} 仍含图/表号引用: ${t.slice(0, 60)}`);
        assert(Array.isArray(c.images), `${c.id} images 元数据被删（应仅保留为内部定位）`);
      }
      const c82 = readJson('data/cases/case_02_082.json');
      assert(c82.solution.includes('拔塞浇口') && c82.solution.includes('集渣包') && c82.solution.includes('锥度内浇口') && c82.solution.includes('铸铁套筒'), '082 解决措施事实丢失');
      assert(c82.investigation.includes('拔塞浇口') && c82.investigation.includes('铸铁套筒'), '082 调查段改写丢事实');
      const c221 = readJson('data/cases/case_02_221.json');
      assert(!c221.quantitativeData.includes('图 5-1~5-7') && c221.quantitativeData.includes('Mn 0.6%'), '221 quantitativeData 改写不完整');
      assert(!c221.missingInformation.includes('图5-3'), '221 missingInformation 仍含图号');
      const c14 = readJson('data/cases/case_04_014.json');
      assert(c14.limitations.includes('通用示意图') && !/6\.20|6\.21/.test(c14.limitations), '014 limitations 图号未清理');
      assert(c14.limitations.includes('APPROVE_WITH_LIMITS') && c14.limitations.includes('X 射线检测普遍不可靠'), '014 限制句丢失');
    },
  },
  {
    name: '318I-I06 参考卡审阅：仅语气修订，不改状态（仍 SR+SV / reference_only），正文无内部字段名',
    fn: () => {
      for (const id of ['reference_shrinkage', 'reference_density', 'reference_feeding_distance']) {
        const d = byId.get(id);
        assert(d, `缺参考卡 ${id}`);
        assert(d.allowedUse === 'reference_only', `${id} allowedUse 变化`);
        assert(d.evidenceStatus.join() === 'SOURCE_REGISTERED,SOURCE_VERIFIED', `${id} 状态被擅自升级`);
        const txt = JSON.stringify(d.content);
        assert(!txt.includes('sourceRefs'), `${id} 正文仍出现内部字段 sourceRefs`);
        assert(!txt.includes('reference_only'), `${id} 正文仍出现内部枚举 reference_only`);
        assert(!txt.includes('OPEN'), `${id} 正文仍出现 OPEN`);
        assert(!txt.includes('已批准的企业经验参数'), `${id} 仍写“已批准”`);
        assert(txt.includes('只作参考'), `${id} 缺“只作参考”明确标记`);
      }
      const ks = read('js/views/knowledge.js');
      assert(ks.includes('使用限制徽章') && ks.includes("doc.allowedUse === 'reference_only'"), 'knowledge.js 缺仅参考徽章');
      assert(ks.includes('仅供工程参考，不直接用于计算'), '仅参考徽章文案缺失');
    },
  },
  {
    name: '318I-I07 数据总量/结构与计算器常量未变（318-J 补充后 180 / 3 cases / 常量）',
    fn: () => {
      assert(allDocs.length === 180, `总文档 ${allDocs.length}`);
      assert(allDocs.filter((d) => d._cat === 'cases').length === 3, '案例数量变化');
      assert(SHRINKAGE['灰铁(HT)'].free === 1.0 && SHRINKAGE['灰铁(HT)'].common === 0.85 && SHRINKAGE['灰铁(HT)'].restrained === 0.8, '灰铁收缩常量变化');
      assert(SHRINKAGE['球铁(QT)'].common === 0.8 && SHRINKAGE['铸钢(ZG)'].common === 1.8 && SHRINKAGE['铝合金(Al)'].common === 1.0, '收缩常量变化');
      assert(MATERIALS['灰铁(HT)'].rho === 7.0 && MATERIALS['球铁(QT)'].rho === 6.9 && MATERIALS['铸钢(ZG)'].rho === 7.5 && MATERIALS['铝合金(Al)'].rho === 2.6, 'gating rho 变化');
      assert(RISER_MATERIALS['灰铁'].rho === 7.0 && RISER_MATERIALS['球铁'].rho === 7.1 && RISER_MATERIALS['铸钢'].rho === 7.8 && RISER_MATERIALS['铝合金'].rho === 2.7, 'riser rho 变化');
      assert(RISER_MATERIALS['铸钢'].shrink === 0.045 && MODULUS_TARGET_RATIO === 1.2, 'riser shrink/1.2 变化');
    },
  },
  {
    name: '318I-I08 校验器与重复检查：validate 180 / qa_static 180 / check_duplicates 0 错误',
    fn: () => {
      const v = spawnSync(process.execPath, ['scripts/validate_data.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(v.status === 0, `validate_data 退出码 ${v.status}\n${v.stdout}\n${v.stderr}`);
      assert(/OK: 180 条知识全部通过/.test(v.stdout), 'validate 未通过 180 条');
      const q = spawnSync(process.execPath, ['scripts/qa_static.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(q.status === 0 && /180 条数据/.test(q.stdout), 'qa_static 未通过 180 条');
      const d = spawnSync(process.execPath, ['scripts/check_duplicates.mjs'], { cwd: ROOT, encoding: 'utf8' });
      assert(d.status === 0, 'check_duplicates 退出码非 0');
    },
  },
];
