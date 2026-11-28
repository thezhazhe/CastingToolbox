// ============================================================
// 垂直造型线 · H 计算位置标注图
// 从旧默认垂直造型线视图提取，供旧模板与自由结构共用。
// 只复用原有图示，不改变 H 的几何定义或计算公式。
// ============================================================

function gDefs(mid) {
  return `<defs><marker id="${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" fill="#0f172a"/></marker></defs>
    <style>.cap{font-size:10px;fill:#475569;stroke:#ffffff;stroke-width:2.5;paint-order:stroke}.lab{font-size:11px;font-weight:700}</style>`;
}
function dDim(x, y1, y2, label, mid, tx) {
  return `<line x1="${x - 5}" y1="${y1}" x2="${x + 5}" y2="${y1}" stroke="#64748b" stroke-width="1"/>
  <line x1="${x - 5}" y1="${y2}" x2="${x + 5}" y2="${y2}" stroke="#64748b" stroke-width="1"/>
  <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#0f172a" stroke-width="1.2" marker-start="url(#${mid})" marker-end="url(#${mid})"/>
  <text x="${tx ?? x - 8}" y="${(y1 + y2) / 2 + 4}" font-size="13" font-weight="700" fill="#c92a2a" text-anchor="end">${label}</text>`;
}
const guideTop = () => `<svg viewBox="0 0 620 350" width="100%" style="background:#fafafa;border:1px solid #e2e8f0;border-radius:8px" role="img" aria-label="顶入标注图">
  ${gDefs('gvT')}
  <line x1="70" y1="40" x2="360" y2="40" stroke="#0f766e" stroke-width="1.6"/><text x="76" y="34" class="lab" fill="#0f766e">浇口杯液面</text>
  <polygon points="150,14 190,14 182,40 158,40" fill="#ffe8cc" stroke="#e8590c" stroke-width="1.2"/><text x="146" y="27" class="cap" text-anchor="end">浇口杯</text>
  <polygon points="158,40 182,40 176,176 164,176" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.2"/><text x="198" y="100" class="cap">直浇道</text>
  <rect x="176" y="146" width="78" height="8" fill="#ffd43b" stroke="#e67700" stroke-width="1"/><text x="184" y="172" class="cap">内浇口（顶部进入）</text>
  <rect x="254" y="146" width="120" height="120" fill="#ced4da" stroke="#495057" stroke-width="1.4"/><text x="292" y="212" class="cap" font-size="12">铸件</text>
  ${dDim(400, 40, 150, 'A', 'gvT')}<text x="392" y="62" font-size="9" fill="#475569" text-anchor="end">A = 浇口杯液面 → 内浇口</text>
  <text x="70" y="292" font-size="14" font-weight="700" fill="#0b7285">H = A</text>
  <text x="70" y="314" font-size="10" fill="#495057">顶入：口在铸件（含冒口）顶部进入，全程自由表面不变 → 平均有效静压头 H = A</text>
  <text x="70" y="334" font-size="9" fill="#94a3b8">依据：DISA 230 手册 6.9.2.3（p6.65）</text></svg>`;
const guideSide = () => `<svg viewBox="0 0 620 400" width="100%" style="background:#fafafa;border:1px solid #e2e8f0;border-radius:8px" role="img" aria-label="中入标注图">
  ${gDefs('gvS')}
  <line x1="70" y1="40" x2="360" y2="40" stroke="#0f766e" stroke-width="1.6"/><text x="76" y="34" class="lab" fill="#0f766e">浇口杯液面</text>
  <polygon points="150,14 190,14 182,40 158,40" fill="#ffe8cc" stroke="#e8590c" stroke-width="1.2"/><text x="146" y="27" class="cap" text-anchor="end">浇口杯</text>
  <polygon points="158,40 182,40 176,212 164,212" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.2"/><text x="198" y="120" class="cap">直浇道</text>
  <rect x="268" y="126" width="92" height="34" fill="#ffe066" stroke="#e67700" stroke-width="1"/><text x="292" y="148" class="cap">冒口</text>
  <rect x="254" y="160" width="120" height="100" fill="#ced4da" stroke="#495057" stroke-width="1.4"/><text x="292" y="216" class="cap" font-size="12">铸件</text>
  <rect x="176" y="206" width="82" height="8" fill="#ffd43b" stroke="#e67700" stroke-width="1"/><text x="180" y="232" class="cap">内浇口（侧面中部进入）</text>
  ${dDim(406, 40, 210, 'A', 'gvS', 398)}<text x="392" y="120" font-size="9" fill="#475569" text-anchor="end">A = 液面 → 内浇口</text>
  ${dDim(452, 210, 126, 'B', 'gvS', 444)}<text x="438" y="172" font-size="9" fill="#475569" text-anchor="end">B = 入水口 → 产品+冒口最高点</text>
  <text x="70" y="330" font-size="14" font-weight="700" fill="#0b7285">H = A − B/2</text>
  <text x="70" y="352" font-size="10" fill="#495057">中入：金属先顶注到口位、后自下而上充满口以上高度 B 的部分 → 平均 H = A − B/2</text>
  <text x="70" y="372" font-size="9" fill="#94a3b8">依据：DISA 230 手册 6.9.2.3 公式 4（p6.67）</text></svg>`;
const guideBottom = () => `<svg viewBox="0 0 620 400" width="100%" style="background:#fafafa;border:1px solid #e2e8f0;border-radius:8px" role="img" aria-label="底入标注图">
  ${gDefs('gvB')}
  <line x1="70" y1="40" x2="360" y2="40" stroke="#0f766e" stroke-width="1.6"/><text x="76" y="34" class="lab" fill="#0f766e">浇口杯液面</text>
  <polygon points="150,14 190,14 182,40 158,40" fill="#ffe8cc" stroke="#e8590c" stroke-width="1.2"/><text x="146" y="27" class="cap" text-anchor="end">浇口杯</text>
  <polygon points="158,40 182,40 176,262 164,262" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.2"/><text x="198" y="150" class="cap">直浇道</text>
  <rect x="268" y="128" width="92" height="34" fill="#ffe066" stroke="#e67700" stroke-width="1"/><text x="292" y="150" class="cap">冒口</text>
  <rect x="254" y="162" width="120" height="100" fill="#ced4da" stroke="#495057" stroke-width="1.4"/><text x="292" y="218" class="cap" font-size="12">铸件</text>
  <rect x="176" y="256" width="82" height="8" fill="#ffd43b" stroke="#e67700" stroke-width="1"/><text x="182" y="282" class="cap">内浇口（底部进入）</text>
  ${dDim(406, 262, 128, 'C', 'gvB', 398)}<text x="392" y="202" font-size="9" fill="#475569" text-anchor="end">C = 产品+冒口总高</text>
  ${dDim(452, 40, 260, 'A', 'gvB', 444)}<text x="440" y="150" font-size="9" fill="#475569" text-anchor="end">A = 液面 → 内浇口</text>
  <text x="70" y="330" font-size="14" font-weight="700" fill="#0b7285">H = A − C/2</text>
  <text x="70" y="352" font-size="10" fill="#495057">底入：开始口处静压 A，充满高度 C 后降至 A−C → 平均 H = A − C/2</text>
  <text x="70" y="372" font-size="9" fill="#94a3b8">依据：DISA 230 手册 6.9.2.3 公式 3（p6.65）</text></svg>`;

export function verticalHGuideSvg(mode) {
  return mode === 'side' ? guideSide() : mode === 'bottom' ? guideBottom() : guideTop();
}
