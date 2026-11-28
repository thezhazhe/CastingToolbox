// ============================================================
// 垂直造型线自由结构 · 二维工程示意结构图（只读展示）
// ------------------------------------------------------------
// 唯一数据源：Network（Runners → Segments → Branches → Castings / Ingates）。
// 本文件不计算 H、G、Q、面积或状态；结果只用于在节点旁显示已成形的值。
//
// 视觉规则：
//   · 同一 Segment 的每个 Branch 都从分配段独立 T 接，不画成 B1→B2→B3；
//   · bottom：Casting 在上，Branch 横向浇道在下，Ingate 向上进入铸件；
//   · top：Casting 在下，Branch 横向浇道在上，Ingate 向下；
//   · side：Branch 纵向供液，Ingate 横向进入铸件；
//   · 分配点、T 接和箭头都是示意，不进入 Network，不参与计算；
//   · 数据没有真实型板坐标，因此本图是连接/工艺示意，不是 CAD 排布图。
// ============================================================

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const f1 = (v) => (Number.isFinite(Number(v)) ? String(parseFloat(Number(v).toFixed(1))) : '—');
const f2 = (v) => (Number.isFinite(Number(v)) ? String(parseFloat(Number(v).toFixed(2))) : '—');

/**
 * @param {object} p
 * @param {object} p.network 真实 Network
 * @param {object|null} p.result 已计算的结果；可为空
 * @param {'zh'|'en'} p.lang
 */
export function verticalNetworkDiagramSvg({ network, result = null, lang = 'zh' }) {
  if (!network || !Array.isArray(network.runners) || !Array.isArray(network.layers)) return '';
  const T = (zh, en) => (lang === 'en' ? en : zh);
  const runners = [...network.runners];
  const layers = [...network.layers].sort((a, b) => a.index - b.index);
  if (!runners.length || !layers.length) {
    return `<div class="vgn-diagram-empty">${T('尚未形成可绘制的结构：至少需要一条垂直流道和一个层。', 'Nothing to draw yet: add at least one runner and one layer.')}</div>`;
  }
  const segments = Array.isArray(network.segments) ? network.segments : [];
  const branches = Array.isArray(network.branches) ? network.branches : [];
  const castings = Array.isArray(network.castings) ? network.castings : [];
  const ingates = Array.isArray(network.ingates) ? network.ingates : [];
  const fixedNodes = new Set((network.fixedAreas || []).map((f) => f.targetId));
  const position = network.settings?.position === 'bottom' ? 'bottom'
    : network.settings?.position === 'side' ? 'side' : 'top';

  const runnerNo = new Map(runners.map((r, i) => [r.id, i + 1]));
  const runnerLabel = (id) => `R${runnerNo.get(id) ?? '?'}`;
  const segAt = new Map();
  for (const sg of segments) segAt.set(`${sg.runnerId}|${sg.layerId}`, sg);
  const branchesBySegment = new Map(segments.map((sg) => [sg.id, []]));
  for (const b of branches) branchesBySegment.get(b.segmentId)?.push(b);
  const castingsByBranch = new Map(branches.map((b) => [b.id, []]));
  for (const c of castings) castingsByBranch.get(c.branchId)?.push(c);
  const ingateByCasting = new Map(ingates.map((ig) => [ig.castingId, ig]));
  const segResult = new Map((result?.segments || []).map((x) => [x.id, x]));
  const branchResult = new Map((result?.branches || []).map((x) => [x.id, x]));
  const runnerResult = new Map((result?.runners || []).map((x) => [x.id, x]));
  const gateResult = new Map((result?.gates || []).map((g) => [g.castingId, g]));

  const LEFT = 34, TOP = 126;
  const CAST_W = 86, CAST_H = 32, CAST_GAP_X = 10, CAST_GAP_Y = 10;
  const LABEL_W = 50, CELL_PAD = 9, CELL_GAP = 18;
  const RUNNER_PAD = 176, GATE_LEN = 34;
  const BAND_BOTTOM = 184, BAND_TOP = 166, SIDE_TOP = 72;

  const cellFor = (b) => {
    const cs = castingsByBranch.get(b.id) || [];
    const n = cs.length;
    const groupW = n ? n * CAST_W + (n - 1) * CAST_GAP_X : 60;
    const cellW = position === 'side'
      ? LABEL_W + GATE_LEN + CAST_W + CELL_PAD * 2
      : LABEL_W + groupW + CELL_PAD * 2;
    const cellH = position === 'side'
      ? Math.max(CAST_H, n * CAST_H + Math.max(0, n - 1) * CAST_GAP_Y)
      : CAST_H;
    return { b, cs, groupW, cellW, cellH };
  };

  const layerGeometry = layers.map((layer) => {
    const perRunner = runners.map((r, ri) => {
      const sg = segAt.get(`${r.id}|${layer.id}`);
      const cells = sg ? (branchesBySegment.get(sg.id) || []).map(cellFor) : [];
      return { r, ri, sg, cells };
    });
    const maxCellH = Math.max(CAST_H, ...perRunner.flatMap((x) => x.cells.map((c) => c.cellH)));
    const h = position === 'side'
      ? Math.max(140, SIDE_TOP + maxCellH + 30)
      : (position === 'bottom' ? BAND_BOTTOM : BAND_TOP);
    return { layer, perRunner, h };
  });

  const runnerWidths = new Map(runners.map((r, ri) => {
    let maxW = RUNNER_PAD + 24;
    for (const g of layerGeometry) {
      const cells = g.perRunner[ri]?.cells || [];
      const w = RUNNER_PAD + cells.reduce((a, c) => a + c.cellW, 0) + CELL_GAP * Math.max(0, cells.length - 1) + 34;
      maxW = Math.max(maxW, w);
    }
    return [r.id, maxW];
  }));

  const runnerX = new Map();
  {
    let x = LEFT + 140;
    for (const r of runners) {
      runnerX.set(r.id, x);
      x += (runnerWidths.get(r.id) || RUNNER_PAD + 24) + 40;
    }
  }
  const lastRunner = runners[runners.length - 1];
  const W = Math.max(1000, (runnerX.get(lastRunner.id) || LEFT + 140)
    + (runnerWidths.get(lastRunner.id) || RUNNER_PAD + 24) + 40);
  const H = TOP + layerGeometry.reduce((a, x) => a + x.h + 40, 0) + 64;

  const parts = [];
  const P = (s) => parts.push(s);
  const nodeOpen = (fullId, cls = '') => `<g class="vgn-node ${cls}" data-node="${esc(fullId)}" tabindex="0" role="button" aria-label="${esc(fullId)}">`;
  const statusClass = (st) => `is-${String(st || '').toLowerCase()}`;

  P(`<svg class="vgn-diagram-svg" viewBox="0 0 ${W} ${H}" width="${W}" role="group" aria-label="${T('自由结构动态图', 'Free-structure network diagram')}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="vgn-flow-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 10 5 L 0 10 z" class="vgn-flow-arrow-head"/>
    </marker>
  </defs>
  <rect class="vgn-canvas" x="0" y="0" width="${W}" height="${H}" rx="8"/>`);

  const firstX = runnerX.get(runners[0].id);
  const lastX = runnerX.get(lastRunner.id);
  const sourceMid = (firstX + lastX) / 2;
  P(`<g class="vgn-source">
    <polygon points="${sourceMid - 36},24 ${sourceMid + 36},24 ${sourceMid + 24},52 ${sourceMid - 24},52" class="vgn-cup"/>
    <text x="${sourceMid}" y="17" text-anchor="middle" class="vgn-caption">${T('浇口杯 / 共同供液', 'Pouring cup / common supply')}</text>
    <text x="${sourceMid}" y="70" text-anchor="middle" class="vgn-source-label">${T('共同供液', 'Common supply')}</text>
  </g>`);
  P(`<line x1="${firstX}" y1="88" x2="${lastX}" y2="88" class="vgn-main-runner"/>`);
  P(`<line x1="${sourceMid}" y1="52" x2="${sourceMid}" y2="88" class="vgn-main-runner"/>`);
  if (result?.source) {
    P(`<text x="${sourceMid}" y="84" text-anchor="middle" class="vgn-value">${T('总需求', 'Total demand')} ${f1(result.source.weightKg)} kg · Q=${f2(result.source.demandFlowKgS)} kg/s</text>`);
  }

  for (let ri = 0; ri < runners.length; ri++) {
    const r = runners[ri];
    const x = runnerX.get(r.id);
    const rr = runnerResult.get(r.id);
    P(nodeOpen(r.id, 'vgn-runner-node'));
    P(`<line x1="${x}" y1="88" x2="${x}" y2="${H - 46}" class="vgn-runner-line"/>`);
    P(`<circle cx="${x}" cy="100" r="14" class="vgn-runner-head"/>`);
    P(`<text x="${x}" y="105" text-anchor="middle" class="vgn-node-label">${runnerLabel(r.id)}</text>`);
    P(`<text x="${x + 18}" y="99" class="vgn-node-title">${T('垂直流道', 'Vertical runner')}</text>`);
    P(`<text x="${x + 18}" y="112" class="vgn-muted">${rr ? `${T('下游', 'Downstream')} ${f1(rr.weightKg)} kg` : T('点击定位', 'Click to locate')}</text>`);
    P('</g>');
    if (fixedNodes.has(r.id)) P(`<text x="${x - 12}" y="126" class="vgn-fixed">${T('固定', 'FIXED')}</text>`);
  }

  let y = TOP;
  for (const geom of layerGeometry) {
    const { layer, h, perRunner } = geom;
    const y0 = y + 8;
    const railY = position === 'bottom' ? y0 + 120
      : position === 'top' ? y0 + 72
        : y0 + 52;
    const distY = position === 'bottom' ? railY + 36
      : position === 'top' ? railY - 28
        : y0 + 52;
    const railTop = position === 'side' ? y0 + SIDE_TOP : railY;

    P(`<text x="18" y="${y0 + 13}" class="vgn-layer-label">L${layer.index}</text>`);
    P(`<text x="18" y="${y0 + 27}" class="vgn-muted">A=${f1(layer.aMm)}${result ? ` · H=${f1(result.layers?.find((x) => x.id === layer.id)?.H)}` : ''}</text>`);
    P(`<line x1="14" y1="${y0 + 8}" x2="${W - 14}" y2="${y0 + 8}" class="vgn-layer-guide"/>`);

    for (const info of perRunner) {
      const x = runnerX.get(info.r.id);
      const sr = info.sg ? segResult.get(info.sg.id) : null;
      if (!info.sg) {
        P(`<text x="${x + 12}" y="${y0 + 16}" class="vgn-muted">${T('该流道无此层', 'No segment on this layer')}</text>`);
        continue;
      }
      P(nodeOpen(info.sg.id, 'vgn-seg-node'));
      P(`<circle cx="${x}" cy="${y0 + 15}" r="10" class="vgn-seg-dot"/>`);
      P(`<text x="${x + 14}" y="${y0 + 12}" class="vgn-seg-title">${runnerLabel(info.sg.runnerId)}·L${layer.index}</text>`);
      P(`<text x="${x + 14}" y="${y0 + 24}" class="vgn-muted">${sr ? `${f1(sr.weightKg)} kg · ${T('需求', 'demand')} ${f2(sr.demandFlowKgS)} kg/s` : T('点击定位', 'Click to locate')}</text>`);
      P('</g>');
      if (fixedNodes.has(info.sg.id)) P(`<text x="${x + 76}" y="${y0 + 24}" class="vgn-fixed">${T('固定', 'FIXED')}</text>`);

      if (!info.cells.length) {
        P(`<text x="${x + 24}" y="${Math.max(railY + 6, y0 + 48)}" class="vgn-muted">${T('暂无分支', 'No branch')}</text>`);
        continue;
      }

      let cellLeft = x + RUNNER_PAD;
      const feeds = [];
      for (let bi = 0; bi < info.cells.length; bi++) {
        const cell = info.cells[bi];
        const b = cell.b;
        const br = branchResult.get(b.id);
        const short = `B${bi + 1}`;
        const railStart = position === 'side'
          ? cellLeft + LABEL_W + 8
          : cellLeft + LABEL_W;
        const feedX = position === 'side' ? railStart : railStart + 12;
        feeds.push(feedX);
        const labelY = position === 'side' ? railTop - 2 : railY - 24;
        const railEnd = position === 'side'
          ? railTop + cell.cellH
          : railStart + cell.groupW;

        // Branch 标签独立放在左边，绝不被分配线穿过。
        P(nodeOpen(b.id, 'vgn-branch-node'));
        P(`<rect x="${cellLeft}" y="${labelY}" width="48" height="20" rx="4" class="vgn-branch-box"/>`);
        P(`<text x="${cellLeft + 24}" y="${labelY + 14}" text-anchor="middle" class="vgn-node-label">${short}</text>`);
        P(`<text x="${cellLeft + 54}" y="${labelY + 9}" class="vgn-muted">${br ? `${T('下游', 'down')} ${f1(br.weightKg)} kg` : ''}</text>`);
        if (fixedNodes.has(b.id)) P(`<text x="${cellLeft + 54}" y="${labelY + 19}" class="vgn-fixed">${T('固定', 'FIXED')}</text>`);
        P('</g>');

        // 每个 Branch 自己的一条横向/纵向浇道。
        if (position === 'side') {
          P(`<line x1="${railStart}" y1="${railTop}" x2="${railStart}" y2="${railEnd}" class="vgn-branch-rail" data-branch-rail="${esc(b.id)}"/>`);
          P(`<line x1="${feedX}" y1="${distY}" x2="${feedX}" y2="${railTop}" class="vgn-branch-feed" data-branch-feed="${esc(b.id)}"/>`);
        } else {
          P(`<line x1="${railStart}" y1="${railY}" x2="${railEnd}" y2="${railY}" class="vgn-branch-rail" data-branch-rail="${esc(b.id)}"/>`);
          P(`<line x1="${feedX}" y1="${distY}" x2="${feedX}" y2="${railY}" class="vgn-branch-feed" data-branch-feed="${esc(b.id)}"/>`);
        }
        P(`<circle cx="${feedX}" cy="${position === 'side' ? railTop : railY}" r="3.2" class="vgn-dist-tee"/>`);
        P(`<circle cx="${feedX}" cy="${distY}" r="3.2" class="vgn-dist-tee"/>`);

        for (let ci = 0; ci < cell.cs.length; ci++) {
          const c = cell.cs[ci];
          const g = gateResult.get(c.id);
          const ig = ingateByCasting.get(c.id);
          const gateCls = g ? statusClass(g.status) : '';
          let bx, byy, gateX1, gateY1, gateX2, gateY2, gateDir;
          if (position === 'side') {
            bx = railStart + GATE_LEN;
            byy = railTop + ci * (CAST_H + CAST_GAP_Y);
            gateX1 = railStart;
            gateY1 = byy + CAST_H / 2;
            gateX2 = bx;
            gateY2 = gateY1;
            gateDir = 'right';
          } else {
            const castCenterX = railStart + ci * (CAST_W + CAST_GAP_X) + CAST_W / 2;
            bx = castCenterX - CAST_W / 2;
            byy = position === 'bottom'
              ? railY - GATE_LEN - CAST_H
              : railY + GATE_LEN;
            gateX1 = castCenterX;
            gateY1 = railY;
            gateX2 = castCenterX;
            gateY2 = position === 'bottom' ? byy + CAST_H : byy;
            gateDir = position === 'bottom' ? 'up' : 'down';
          }
          P(nodeOpen(ig?.id || `I-${c.id}`, 'vgn-ingate-node'));
          P(`<line x1="${gateX1}" y1="${gateY1}" x2="${gateX2}" y2="${gateY2}" class="vgn-gate-line vgn-flow-line" marker-end="url(#vgn-flow-arrow)" data-flow-dir="${gateDir}"/>`);
          const ix = position === 'side' ? (gateX1 + gateX2) / 2 - 5 : gateX1 - 5;
          const iy = position === 'side' ? gateY1 - 7 : (gateY1 + gateY2) / 2 - 7;
          P(`<rect x="${ix}" y="${iy}" width="10" height="14" rx="2" class="vgn-ingate ${gateCls}"><title>${esc(ig?.id || '')}</title></rect>`);
          P('</g>');

          P(nodeOpen(c.id, 'vgn-casting-node'));
          P(`<rect x="${bx}" y="${byy}" width="${CAST_W}" height="${CAST_H}" rx="5" class="vgn-casting"/>`);
          P(`<text x="${bx + CAST_W / 2}" y="${byy + 13}" text-anchor="middle" class="vgn-cast-title">C${ci + 1}</text>`);
          P(`<text x="${bx + CAST_W / 2}" y="${byy + 26}" text-anchor="middle" class="vgn-muted">${f1(c.weightKg)} kg${g?.Fsingle != null ? ` · ${f1(g.Fsingle)}mm²` : ''}</text>`);
          P(`<title>${esc(c.id)}${g?.status ? ` · ${esc(g.status)}` : ''}</title>`);
          P('</g>');
          if (fixedNodes.has(ig?.id)) P(`<text x="${bx + CAST_W - 2}" y="${byy - 3}" class="vgn-fixed">${T('固定', 'FIXED')}</text>`);
        }
        cellLeft += cell.cellW + CELL_GAP;
      }

      // 分配段：一个共享的分配横梁，每个 Branch 从它独立 T 接。
      if (feeds.length) {
        const lastFeed = feeds[feeds.length - 1];
        P(`<line x1="${x}" y1="${distY}" x2="${lastFeed}" y2="${distY}" class="vgn-dist-rail" data-distribution="${esc(info.sg.id)}"/>`);
        P(`<circle cx="${x}" cy="${distY}" r="3.2" class="vgn-dist-tee"/>`);
      }
    }
    y += h + 40;
  }

  const fixedCount = (network.fixedAreas || []).length;
  P(`<text x="18" y="${H - 30}" class="vgn-footer">${T(
    '图形由当前结构生成；R=垂直流道、L=层、B=分支、C=铸件、黄色小口=内浇口。箭头表示金属液进入铸件的方向；分配点和 T 接只是示意，不代表真实型板坐标。',
    'Generated from the current structure; R=runner, L=layer, B=branch, C=casting, small yellow mark=ingate. Arrows show metal entering castings; distribution points and tees are schematic, not real pattern coordinates.',
  )}${fixedCount ? ` ${T('带“固定”标记的节点设有固定截面。', 'Nodes marked FIXED have a fixed area.')}` : ''}</text>`);
  P('</svg>');
  return parts.join('');
}
