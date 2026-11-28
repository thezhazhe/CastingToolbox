// ============================================================
// 通用文件保存：EXE/桌面走浏览器 blob 下载；安卓 APK（WebView）走
// 原生 AndroidBridge（HttpServer + JS 桥），保存到系统"下载"目录。
// 用法：import { saveFile } from '../download.js';
//       saveFile('浇注系统计算记录_xxx.html', '<html>...</html>');
// ============================================================

/* ============================================================
   272：报告文件命名（只供三类计算报告使用）
   - 不改变 saveFile() 原有默认行为，其他工具的下载名不受影响；
   - 统一处理：STL 原始名去路径/去 .stl、Windows 非法字符、保留设备名、
     中文/Unicode、长度限制、同一会话同秒重名序号。
   ============================================================ */
const cleanNameChars = (s) => Array.from(String(s ?? '')).map(ch => { const c = ch.charCodeAt(0); return (c < 32 || c === 92 || ch === '/' || '<>:"|?*'.includes(ch)) ? '_' : ch; }).join('');
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const REPORT_NAME_SEEN = new Set();

/** 产品名清洗：保留中英文/常用 Unicode，去掉路径、.stl、非法字符和首尾点/空格。 */
export function cleanReportBase(value, fallback = 'CastingToolbox') {
  let s = String(value ?? '').trim().replace(/^.*[\\/]/, '').replace(/\.stl$/i, '');
  s = cleanNameChars(s).replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');
  s = Array.from(s).slice(0, 72).join('').replace(/^[_\s]+|[_\s.]+$/g, '');
  if (!s) s = fallback;
  if (RESERVED_NAME.test(s)) s = '_' + s;
  return s || fallback;
}

/** 本地时间戳：YYYYMMDD_HHmmss */
export function reportStamp(date = new Date()) {
  const d = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 统一报告名：产品名_报告类型_YYYYMMDD_HHmmss.html；同会话同秒自动 _2/_3。 */
export function reportFileName(base, type = '计算报告', date = new Date()) {
  const b = cleanReportBase(base);
  const ty = cleanNameChars(String(type || '计算报告')).replace(/^[.\s]+|[.\s]+$/g, '') || '计算报告';
  const stem = `${b}_${ty}_${reportStamp(date)}`;
  let name = `${stem}.html`;
  let n = 1;
  while (REPORT_NAME_SEEN.has(name)) name = `${stem}_${++n}.html`;
  REPORT_NAME_SEEN.add(name);
  return name;
}

export function saveFile(filename, content, mime = 'text/html') {
  // 安卓 APK：优先走原生桥（blob URL 在 WebView 里无法触发系统下载）
  const bridge = window.AndroidBridge;
  if (bridge && typeof bridge.saveFile === 'function') {
    try {
      bridge.saveFile(filename, content);
      return;
    } catch (e) { /* 桥异常 → 退回浏览器下载 */ }
  }
  // 桌面 / EXE / 普通浏览器
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
