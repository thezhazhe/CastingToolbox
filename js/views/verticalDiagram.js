// ============================================================
// 垂直造型线小件浇注系统 · 结构示意图（V2.1，216 §B）
// ------------------------------------------------------------
// 仅表达手册结构关系和 F 编号，不声称是实际型板排布。
// 图中编号与下方尺寸卡片共用 data-mark：
//   加压：F3/F2/F1 = 顶/中/底层内浇口，F4 = 垂直流道，F5 = 上部水平
//   减压/混合：F1/F2/F3 = 垂直流道段，F4-TOP = 顶部78mm段，
//              F5/F6/F7 = 上部水平/重叠，F8 = 层横浇道，
//              F9（减压）/F9,F10,F11（混合）= 内浇口
// 纯函数：非法输入返回空字符串；不修改任何计算结果。
// ============================================================

const f1 = (v) => (Number.isFinite(v) ? String(parseFloat(v.toFixed(1))) : String(v));
const f0 = (v) => (Number.isFinite(v) ? String(parseFloat(v.toFixed(0))) : String(v));

const gateId = (sys, i, L) => {
  if (L !== 3) return `G${i + 1}`;
  if (sys === 'pressurized') return ['F3', 'F2', 'F1'][i] || `G${i + 1}`;
  if (sys === 'mixed') return ['F11', 'F10', 'F9'][i] || `G${i + 1}`;
  return 'F9';
};
const segIdAtLayer = (i, L) => {
  if (L === 3) return ['F3', 'F2', 'F1'][i] || `S${i + 1}`;
  return `S${L - i}`;
};

export function verticalDiagramSvg({ res, layers, mode = 'top', C = 0, B = 0, lang = 'zh' }) {
  if (!res || !res.ok || !Array.isArray(layers) || layers.length === 0) return '';
  const L = layers.length;
  const sys = res.system;
  const deco = sys === 'decompressed' || sys === 'mixed';
  const T = (zh, en) => (lang === 'en' ? en : zh);
  const modeName = mode === 'bottom' ? T('底入', 'Bottom entry') : mode === 'side' ? T('中入', 'Side entry') : T('顶入', 'Top entry');
  const extra = mode === 'bottom' ? C : mode === 'side' ? B : 0;
  const gatesByH = new Map(res.gates.map((g) => [Math.round(g.H), g]));
  const hOf = (i) => (mode === 'bottom' || mode === 'side' ? Number(layers[i].a) - Number(extra) / 2 : Number(layers[i].a));

  const W = 1000;
  const topY = 95;
  const layerY = (i) => 165 + i * 120;
  const H = layerY(L - 1) + 245;
  const cupX = 460;
  const leftRunner = 300;
  const rightRunner = 620;
  const leftCav = [100, 170];
  const rightCav = [700, 760];
  const bw = 48;
  const bh = 42;
  const parts = [];
  const P = (s) => parts.push(s);
  const mark = (id, x, y, label) => `<g class="vg-mark" data-mark="${id}"><circle cx="${x}" cy="${y}" r="10" fill="#fff" stroke="#2f6be0" stroke-width="1.6"/><text x="${x}" y="${y + 3.2}" text-anchor="middle" font-size="7.2" font-weight="700" fill="#2f6be0">${label}</text></g>`;
  const txt = (x, y, s, o = '') => `<text x="${x}" y="${y}" font-size="9" fill="#475569" ${o}>${s}</text>`;

  P(`<svg class="vg-diagram-svg" viewBox="-24 0 ${W + 48} ${H}" width="100%" role="img" aria-label="垂直造型线浇注系统结构示意图" xmlns="http://www.w3.org/2000/svg">
  <style>.muted{fill:#64748b}.label{font-size:10px;fill:#1e293b;font-weight:700}.small{font-size:8px;fill:#64748b}</style>
  <rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);

  // 浇口杯 / 直浇道 / 上部水平流道
  P(`<polygon points="${cupX - 42},35 ${cupX + 42},35 ${cupX + 28},66 ${cupX - 28},66" fill="#ffe8cc" stroke="#e8590c" stroke-width="1.2"/>
     <text x="${cupX - 50}" y="48" text-anchor="end" class="small">${T('浇口杯', 'Pouring cup')}</text>
     <rect x="${leftRunner - 7}" y="${topY}" width="${rightRunner - leftRunner + 14}" height="13" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.1"/>
     <rect x="${cupX - 7}" y="66" width="14" height="${topY - 66}" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.1"/>`);
  P(mark('F5', cupX + 95, topY + 6, 'F5'));
  P(`<text x="${cupX + 112}" y="${topY + 10}" class="small">${T('上部水平流道', 'Upper horizontal runner')}</text>`);

  // 两条垂直流道
  P(`<rect x="${leftRunner - 6}" y="${topY + 13}" width="12" height="${layerY(L - 1) + 58 - topY - 13}" fill="#ffe3bf" stroke="#e8590c" stroke-width="1"/>
     <rect x="${rightRunner - 6}" y="${topY + 13}" width="12" height="${layerY(L - 1) + 58 - topY - 13}" fill="#ffe3bf" stroke="#e8590c" stroke-width="1"/>`);
  if (sys === 'pressurized') {
    P(mark('F4', leftRunner - 24, topY + 30, 'F4'));
    P(txt(leftRunner - 38, topY + 33, T('垂直流道', 'Vertical runner'), 'text-anchor="end" class="small"'));
  } else {
    P(mark('F4-TOP', rightRunner + 26, topY + 30, 'F4'));
    P(txt(rightRunner + 42, topY + 33, T('顶部78mm段', 'Top 78 mm section'), 'class="small"'));
    P(mark('F6', leftRunner - 86, 78, 'F6'));
    P(mark('F7', leftRunner - 42, 108, 'F7'));
    P(txt(leftRunner - 108, 60, T('F6/F7 顶部方案', 'F6/F7 top scheme'), 'class="small"'));
  }

  for (let i = 0; i < L; i++) {
    const y = layerY(i);
    const g = gatesByH.get(Math.round(hOf(i)));
    const gate = gateId(sys, i, L);
    const n = Number(layers[i].n) || 2;
    // 左右各两个代表型腔；n 的实际数量在左侧文字显示，不伪造几何排列
    [...leftCav, ...rightCav].forEach((x) => {
      P(`<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="5" fill="#e2e8f0" stroke="#64748b" stroke-width="1"/>`);
      P(`<text x="${x + bw / 2}" y="${y + bh / 2 + 3}" text-anchor="middle" class="small">${T('型腔', 'Casting')}</text>`);
    });
    P(txt(20, y + 18, T(`层 ${i + 1} · n=${n} 件/面`, `Layer ${i + 1} · n=${n} pcs/face`)));
    if (mode !== 'top') {
      P(txt(20, y + 31, `A=${f0(layers[i].a)}${mode === 'bottom' ? ` C=${f0(extra)}` : ` B=${f0(extra)}`}`, 'class="small"'));
    }

    if (sys === 'pressurized') {
      // 每组型腔一根短横浇道，内浇口从流道进入
      P(`<line x1="${leftRunner}" y1="${y + 22}" x2="${leftCav[1] + bw}" y2="${y + 22}" stroke="#e8590c" stroke-width="4"/>`);
      P(`<line x1="${rightRunner}" y1="${y + 22}" x2="${rightCav[0]}" y2="${y + 22}" stroke="#e8590c" stroke-width="4"/>`);
      P(`<rect x="${leftCav[1] + bw}" y="${y + 18}" width="18" height="8" fill="#ffd43b" stroke="#c2410c" stroke-width=".6"/>`);
      P(`<rect x="${rightCav[0] - 18}" y="${y + 18}" width="18" height="8" fill="#ffd43b" stroke="#c2410c" stroke-width=".6"/>`);
      P(mark(gate, 850, y + 26, gate));
    } else {
      // 层横浇道 + 内浇口；减压/混合的 F1-F3 是竖浇道段
      P(`<line x1="${leftRunner - 70}" y1="${y + 62}" x2="${leftRunner + 70}" y2="${y + 62}" stroke="#e8590c" stroke-width="4"/>`);
      P(`<line x1="${rightRunner - 70}" y1="${y + 62}" x2="${rightRunner + 70}" y2="${y + 62}" stroke="#e8590c" stroke-width="4"/>`);
      P(`<line x1="${leftRunner - 45}" y1="${y + 62}" x2="${leftCav[0] + bw / 2}" y2="${y + bh}" stroke="#e8590c" stroke-width="2"/>`);
      P(`<line x1="${rightRunner + 45}" y1="${y + 62}" x2="${rightCav[1] + bw / 2}" y2="${y + bh}" stroke="#e8590c" stroke-width="2"/>`);
      P(mark(segIdAtLayer(i, L), 800, y + 40, segIdAtLayer(i, L)));
      const gateMark = sys === 'mixed' ? gate : 'F9';
      P(mark(gateMark, 850, y + 62, gateMark));
      if (i === Math.floor((L - 1) / 2)) {
        P(mark('F8', 680, y + 82, 'F8'));
        P(txt(696, y + 86, T('层横浇道', 'Layer runner'), 'class="small"'));
      }
    }
  }

  P(`<text x="20" y="${H - 64}" class="muted small">${T('结构示意：左右各两个代表型腔；实际每层每面件数见分层表 n_i，不代表真实型板排列。', 'Schematic: two representative cavities per side; actual n_i is shown in the layer table and does not represent the real pattern layout.')}</text>
     <text x="20" y="${H - 50}" class="muted small">${deco ? T('F1/F2/F3 = 垂直流道段（下/中/上） · F4 = 顶部78mm段 · F5/F6/F7 = 上部水平/重叠 · F8 = 层横浇道 · F9/F10/F11 = 内浇口', 'F1/F2/F3 = vertical runner sections (bottom/middle/top) · F4 = top 78 mm section · F5/F6/F7 = upper horizontal/overlap · F8 = layer runner · F9/F10/F11 = ingates') : T('F1/F2/F3 = 顶/中/底层内浇口 · F4 = 垂直流道 · F5 = 上部水平流道', 'F1/F2/F3 = top/middle/bottom ingates · F4 = vertical runner · F5 = upper horizontal runner')}</text>
     <text x="20" y="${H - 36}" class="muted small">${modeName}${T('；图中编号与下方卡片对应；示意结构，不是实际型板尺寸。', '; figure IDs match the cards below; schematic, not actual pattern dimensions.')}</text>
     <text x="20" y="${H - 22}" class="muted small">${T('DISA 230 §6.8~6.12；灰色块=型腔，橙色=流道/内浇口。', 'DISA 230 §6.8–6.12; grey = casting, orange = runner/ingate.')}</text>`);

  P('</svg>');
  return parts.join('');
}
