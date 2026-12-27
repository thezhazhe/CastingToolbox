// ============================================================
// 318-F：重复检查（只提示，不自动合并；供入库前/CI 使用）
// 用法: node scripts/check_duplicates.mjs
// 检查：归一化标题重复 / id 与文件名不一致 / 同来源同页同问题 / 同类别关键词高度相似
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_INDEX } from '../data/index.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const norm = (s) => String(s || '').replace(/[\s（）()·、，,。.\-—_/：:;；"“”'']/g, '').toLowerCase();

let warnings = 0, errors = 0;
const warn = (m) => { warnings++; console.log('  WARN ' + m); };
const err = (m) => { errors++; console.log('  ERROR ' + m); };

const docs = [];
for (const [cat, files] of Object.entries(DATA_INDEX)) {
  for (const f of files) {
    const p = path.join(ROOT, 'data', cat, f);
    if (!fs.existsSync(p)) { err(`文件不存在: ${cat}/${f}`); continue; }
    try {
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      docs.push({ cat, file: f, d });
    } catch (e) { err(`JSON 解析失败 ${cat}/${f}: ${e.message}`); }
  }
}

// 1. 标题重复
const byTitle = new Map();
for (const { cat, file, d } of docs) {
  const k = norm(d.title);
  if (!k) continue;
  if (byTitle.has(k)) err(`标题重复: "${d.title}" → ${byTitle.get(k)} 与 ${cat}/${file}`);
  else byTitle.set(k, `${cat}/${file}`);
}

// 2. id 与文件名一致
for (const { cat, file, d } of docs) {
  if (d.id !== file.replace(/\.json$/, '')) warn(`id 与文件名不一致: ${cat}/${file} → id=${d.id}`);
}

// 3. 案例：同来源同页同问题
const bySrcPage = new Map();
for (const { cat, d } of docs) {
  if (cat !== 'cases') continue;
  const s = d.source || {};
  const k = `${s.sourceId || ''}|${s.pdfPage || ''}|${norm(d.problem).slice(0, 40)}`;
  if (bySrcPage.has(k)) warn(`疑似同一案例重复: ${bySrcPage.get(k)} 与 ${d.id}`);
  else bySrcPage.set(k, d.id);
}

// 4. 同类别关键词 Jaccard ≥ 0.85（同族牌号同构是设计使然，仅提示人工确认）
for (let i = 0; i < docs.length; i++) {
  for (let j = i + 1; j < docs.length; j++) {
    const A = docs[i], B = docs[j];
    if (A.cat !== B.cat) continue;
    const a = new Set(A.d.keywords || []), b = new Set(B.d.keywords || []);
    if (a.size < 4 || b.size < 4) continue;
    let inter = 0; for (const x of a) if (b.has(x)) inter++;
    const jac = inter / (a.size + b.size - inter);
    if (jac >= 0.85) warn(`同类别关键词高度相似 (${jac.toFixed(2)}): ${A.d.id} ↔ ${B.d.id}`);
  }
}

// 5. 案例 links 重复引用（仅统计，不报错）
console.log(`\n[duplicates] ${docs.length} 条文档 · ${errors} 错误 · ${warnings} 警告`);
process.exit(errors === 0 ? 0 : 1);
