// ============================================================
// 272：三类 HTML 计算报告的轻量公共基础
// 只统一"报告长什么样"：纸张/屏幕排版、标题/元信息、表格、状态块、打印分页、
// 页脚和自包含图片；不统一三份报告的业务章节（业务仍由各自生成器组织）。
// 所有样式内嵌，不依赖外部 CSS、字体或图片。
// ============================================================

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const REPORT_CSS = `<style>
  .rpt-body{margin:0;padding:24px;background:#eef2f7;color:#1f2937;font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif;font-size:13px;line-height:1.62}
  .rpt-shell{max-width:980px;margin:0 auto;background:#fff;padding:38px 44px 30px;box-shadow:0 2px 18px rgba(15,23,42,.08);border-radius:6px}
  .rpt-inline{color:#1f2937;font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif;font-size:13px;line-height:1.62;background:#fff}
  .rpt-head{border-bottom:2px solid #1d4ed8;padding-bottom:14px;margin-bottom:22px}
  .rpt-head--image{display:grid;grid-template-columns:minmax(0,1fr) 160px;gap:18px;align-items:start}
  .rpt-head-main{min-width:0}
  .rpt-head-aside{width:160px;justify-self:end;text-align:center}
  .rpt-head-figure{margin:0;text-align:center;break-inside:avoid}
  .rpt-head-figure img{display:block;width:auto;max-width:100%;max-height:160px;margin:0 auto;background:#f8fafc;border:1px solid #e5e7eb;border-radius:3px}
  .rpt-eyebrow{color:#1d4ed8;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-bottom:6px}
  .rpt-head h1{font-size:23px;line-height:1.3;margin:0 0 4px;color:#111827;font-weight:700}
  .rpt-subtitle{font-size:14px;color:#374151;margin:2px 0 8px;font-weight:600;word-break:break-all}
  .rpt-meta{color:#6b7280;font-size:12px;line-height:1.7}
  .rpt-meta+.rpt-meta{margin-top:2px}
  .rpt-meta-inline{margin:0 0 16px;padding:8px 10px;background:#f8fafc;border:1px solid #e5e7eb;border-radius:4px}
  .rpt-section{margin:26px 0 0;break-inside:auto}
  .rpt-section>h2{font-size:16px;margin:0 0 10px;padding:0 0 6px 9px;border-left:4px solid #2563eb;border-bottom:1px solid #e5e7eb;color:#111827;break-after:avoid}
  .rpt-section>h3,.rpt-subhead{font-size:14px;margin:16px 0 6px;color:#1f2937;break-after:avoid}
  .rpt-keep{break-inside:avoid-page}
  .rpt-shell table,.rpt-inline table{width:100%;border-collapse:collapse;margin:8px 0 10px;font-size:12.5px}
  .rpt-shell th,.rpt-shell td,.rpt-inline th,.rpt-inline td{border:1px solid #d1d5db;padding:6px 9px;text-align:left;vertical-align:top}
  .rpt-shell th,.rpt-inline th{background:#f1f5f9;color:#374151;font-weight:700;white-space:nowrap}
  .rpt-shell h3,.rpt-inline h3{font-size:14px;margin:16px 0 6px;color:#1f2937;break-after:avoid}
  .rpt-shell .warn,.rpt-inline .warn{border:1px solid #f59e0b;background:#fffbeb;color:#92400e;border-radius:5px;padding:8px 12px;margin:8px 0;break-inside:avoid}
  .rpt-shell .meta,.rpt-inline .meta{color:#6b7280;font-size:11.5px;line-height:1.7}
  .rpt-shell .ok,.rpt-inline .ok{color:#047857;font-weight:600}
  .rpt-shell .bad,.rpt-inline .bad{color:#b91c1c;font-weight:600}
  .rpt-table{width:100%;border-collapse:collapse;margin:8px 0 10px;font-size:12.5px}
  .rpt-table th,.rpt-table td{border:1px solid #d1d5db;padding:6px 9px;text-align:left;vertical-align:top}
  .rpt-table th{background:#f1f5f9;color:#374151;font-weight:700;white-space:nowrap}
  .rpt-table tr:nth-child(even) td{background:#fbfdff}
  .rpt-table td:first-child{color:#4b5563}
  .rpt-table td b{color:#111827}
  .rpt-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:10px 0 12px}
  .rpt-kpi{border:1px solid #e5e7eb;background:#f8fafc;border-radius:5px;padding:9px 11px;break-inside:avoid}
  .rpt-kpi .k{font-size:11px;color:#6b7280;margin-bottom:2px}
  .rpt-kpi .v{font-size:16px;font-weight:700;color:#111827;line-height:1.35}
  .rpt-kpi .n{font-size:11px;color:#6b7280;margin-top:2px}
  .rpt-shell .lvl,.rpt-inline .lvl{border:1px solid #e5e7eb;background:#f9fafb;border-radius:5px;padding:6px 10px;margin:6px 0;font-weight:600}
  .rpt-shell .lvl-s,.rpt-inline .lvl-s{color:#047857;border-color:#a7f3d0;background:#ecfdf5}
  .rpt-shell .lvl-w,.rpt-inline .lvl-w{color:#b45309;border-color:#fde68a;background:#fffbeb}
  .rpt-shell .lvl-b,.rpt-inline .lvl-b{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
  .rpt-warning{border:1px solid #f59e0b;background:#fffbeb;color:#92400e;border-radius:5px;padding:8px 12px;margin:8px 0;break-inside:avoid}
  .rpt-warning.bad{border-color:#dc2626;background:#fef2f2;color:#991b1b}
  .rpt-warning.info{border-color:#93c5fd;background:#eff6ff;color:#1e40af}
  .rpt-ok{color:#047857;font-weight:600}
  .rpt-warn-text{color:#b45309;font-weight:600}
  .rpt-bad{color:#b91c1c;font-weight:600}
  .rpt-muted{color:#6b7280;font-size:11.5px;line-height:1.7}
  .rpt-small{font-size:11.5px;line-height:1.65;color:#4b5563}
  .rpt-hr{height:1px;background:#e5e7eb;border:0;margin:16px 0}
  .rpt-figure{margin:12px 0 4px;text-align:center;break-inside:avoid}
  .rpt-figure img{display:block;max-width:100%;max-height:430px;margin:0 auto;border:1px solid #e5e7eb;border-radius:4px;background:#f8fafc}
  .rpt-figure figcaption{font-size:11px;color:#6b7280;margin-top:4px;overflow-wrap:anywhere;word-break:break-word}
  @media (max-width:820px){
    .rpt-body{padding:8px}
    .rpt-shell{padding:18px 14px 22px}
    .rpt-shell table,.rpt-inline table{font-size:11px}
    .rpt-shell th,.rpt-inline th,.rpt-table th{white-space:normal}
    .rpt-shell td,.rpt-shell th,.rpt-inline td,.rpt-inline th{overflow-wrap:anywhere;word-break:break-word}
    .rpt-head--image{grid-template-columns:1fr;gap:8px}
    .rpt-head-aside{width:100%;max-width:180px;justify-self:center}
    .rpt-head-figure img{max-height:180px}
  }
  .rpt-quote{border-left:3px solid #cbd5e1;padding:2px 0 2px 10px;color:#4b5563;font-size:11.5px;line-height:1.7;margin:8px 0}
  .rpt-footer{margin-top:30px;padding-top:10px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:11px;line-height:1.65}
  .rpt-inline .rpt-section{margin-top:20px}
  .rpt-inline .rpt-section>h2{font-size:15px}
  .rpt-inline .rpt-table{font-size:12px}
  .rpt-inline .rpt-kpi .v{font-size:15px}
  .rpt-shell *,.rpt-inline *{box-sizing:border-box}
  @media print{
    @page{size:A4;margin:14mm 13mm 15mm}
    .rpt-body{background:#fff;padding:0;font-size:10.5pt;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .rpt-shell{max-width:none;margin:0;padding:0;box-shadow:none;border-radius:0}
    .rpt-head{margin-bottom:15px}
    .rpt-head h1{font-size:19pt}
    .rpt-section{margin-top:16px}
    .rpt-section>h2{font-size:12.5pt}
    .rpt-section>h3,.rpt-subhead{font-size:11pt}
    .rpt-shell table,.rpt-inline table,.rpt-table{font-size:9.5pt}
    .rpt-shell th,.rpt-shell td,.rpt-inline th,.rpt-inline td,.rpt-table th,.rpt-table td{padding:4px 6px}
    .rpt-shell thead,.rpt-inline thead,.rpt-table thead{display:table-header-group}
    .rpt-shell tr,.rpt-inline tr,.rpt-table tr{break-inside:avoid}
    .rpt-warning,.rpt-kpi,.rpt-figure,.rpt-quote{break-inside:avoid}
    .rpt-head--image{grid-template-columns:minmax(0,1fr) 150px;gap:12px}
    .rpt-head-aside{width:150px}
    .rpt-head-figure img{max-height:140px}
    .rpt-footer{margin-top:18px;font-size:9pt}
    .rpt-muted,.rpt-small,.rpt-figure figcaption{font-size:9pt}
    .rpt-figure img{max-height:340px}
    a{color:inherit;text-decoration:none}
  }
</style>`;

/** 生成时间/版本等元信息（转义后以 ｜ 分隔） */
export function reportMeta(items = []) {
  const vals = (Array.isArray(items) ? items : [items]).filter(v => v != null && String(v) !== '');
  if (!vals.length) return '';
  return `<div class="rpt-meta">${vals.map(v => esc(v)).join(' ｜ ')}</div>`;
}

/** 完整独立 HTML（下载/打印用） */
export function reportDocument({ title, subtitle = '', meta = [], body = '', footer = '', headerImage = '' }) {
  const t = esc(title || 'Casting Toolbox 计算报告');
  const foot = footer || '本报告由 Casting Toolbox 生成。计算结果为设计参考，须由有资质的工程人员结合材料、工艺与生产条件复核；不替代铸造模拟或首件验证。';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}${subtitle ? ' · ' + esc(subtitle) : ''}</title>
${REPORT_CSS}
</head>
<body class="rpt-body">
<main class="rpt-shell">
  <header class="rpt-head${headerImage ? ' rpt-head--image' : ''}">
    <div class="rpt-head-main">
      <div class="rpt-eyebrow">Casting Toolbox · 工程计算报告</div>
      <h1>${t}</h1>
      ${subtitle ? `<div class="rpt-subtitle">${esc(subtitle)}</div>` : ''}
      ${reportMeta(meta)}
    </div>
    ${headerImage ? `<div class="rpt-head-aside">${headerImage}</div>` : ''}
  </header>
  ${body}
  <footer class="rpt-footer">${foot}</footer>
</main>
</body>
</html>`;
}

/** 应用内报告模态预览：只注入 scoped 样式与 meta，不污染应用页面样式 */
export function reportInline({ meta = [], body = '' }) {
  return `${REPORT_CSS}<div class="rpt-inline">${reportMeta(meta)}${body}</div>`;
}

/** 报告章节标题 */
export function reportSection(title, body, { keep = false } = {}) {
  return `<section class="rpt-section${keep ? ' rpt-keep' : ''}"><h2>${title}</h2>${body}</section>`;
}

/** 可选的自包含模型图；只接受 data:image，失败/空值自动不输出 */
export function reportFigure(dataUrl, alt = 'STL 模型等轴测图') {
  if (typeof dataUrl !== 'string' || !/^data:image\//.test(dataUrl)) return '';
  return `<figure class="rpt-figure"><img src="${esc(dataUrl)}" alt="${esc(alt)}"><figcaption>${esc(alt)} · 由当前三维视图生成，仅用于报告识别</figcaption></figure>`;
}

/** 报告表头右上角 STL 缩略图：不参与正文表格，不显示长文件名图注 */
export function reportHeaderFigure(dataUrl, alt = 'STL 模型预览') {
  if (typeof dataUrl !== 'string' || !/^data:image\//.test(dataUrl)) return '';
  return `<figure class="rpt-head-figure"><img src="${esc(dataUrl)}" alt="${esc(alt)}"></figure>`;
}

/** 在新窗口打开完整报告并调用打印（打印与下载共用同一份 HTML） */
export function printReportDocument(html) {
  const w = window.open('', '_blank');
  if (!w) return false;
  try {
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* 用户取消/浏览器限制 */ } }, 300);
    return true;
  } catch (e) {
    try { w.close(); } catch (e2) { /* ignore */ }
    return false;
  }
}
