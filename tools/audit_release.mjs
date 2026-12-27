#!/usr/bin/env node
// ============================================================
// Casting Toolbox · 轻量发布检查（只读，无第三方依赖）
//
// 用途：在真正发布前检查源码树、版本字段、STEP/WASM 资源、MIME、
//       许可证材料、打包清单和（可选）ZIP 内容。
//
// 用法：
//   node tools/audit_release.mjs
//   node tools/audit_release.mjs --root D:/path/to/CastingToolbox
//   node tools/audit_release.mjs --zip D:/path/to/CastingToolbox-v2.2.0-win64.zip
//   node tools/audit_release.mjs --manifest D:/path/to/THIRD_PARTY_MANIFEST.md
//   node tools/audit_release.mjs --strict --json
//
// 退出码：
//   0 = 无 FAIL（可有 WARN）
//   1 = 有 FAIL
//   2 = --strict 且有 WARN（用于正式发布门禁）
//
// 边界：不构建、不修改文件、不访问网络。ZIP 深检依赖 Windows PowerShell
//       System.IO.Compression；没有 PowerShell 时标记为人工检查。
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const has = (name) => args.includes(name);
const ROOT = path.resolve(arg('--root', process.cwd()));
const ZIP = arg('--zip', '');
const MANIFEST = path.resolve(arg('--manifest', path.join(ROOT, 'THIRD_PARTY_MANIFEST.md')));
const STRICT = has('--strict');
const JSON_OUT = has('--json');

const checks = [];
function add(level, area, name, detail = '') {
  checks.push({ level, area, name, detail: String(detail).slice(0, 500) });
}
const pass = (a, n, d) => add('PASS', a, n, d);
const warn = (a, n, d) => add('WARN', a, n, d);
const fail = (a, n, d) => add('FAIL', a, n, d);
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const read = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch { return ''; } };
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const size = (rel) => { try { return fs.statSync(path.join(ROOT, rel)).size; } catch { return -1; } };

// ---------- 1. 版本一致性 ----------
const versionSrc = read('js/version.js');
const version = (versionSrc.match(/VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '';
if (!version) fail('版本', 'js/version.js 可解析', '找不到 VERSION');
else pass('版本', 'js/version.js', version);

const versions = [];
try {
  const pkg = JSON.parse(read('package.json') || '{}');
  versions.push(['package.json', pkg.version]);
} catch { fail('版本', 'package.json 可解析', 'JSON 解析失败'); }
// 任务359：优先读入库的 android/AndroidManifest.xml（干净克隆也可用）；否则回退本地 dist/apk。
const manifestXml = read('android/AndroidManifest.xml') || read('dist/apk/project/AndroidManifest.xml');
if (manifestXml) {
  const m = manifestXml.match(/android:versionName="([^"]+)"/);
  versions.push(['AndroidManifest.xml', m ? m[1] : '']);
} else {
  warn('版本', 'AndroidManifest.xml', '文件不存在（未跟踪的 dist/apk；若本版不发 APK 可接受）');
}
const bat = read('build_exe.bat');
const batVer = (bat.match(/set_exe_icon\.cjs[^\r\n]*?"(\d+\.\d+\.\d+)"/) || [])[1] || '';
if (!bat) fail('版本', 'build_exe.bat 存在', '缺失');
else if (!batVer) fail('版本', 'build_exe.bat 版本参数', '未找到传给 set_exe_icon.cjs 的语义化版本');
else versions.push(['build_exe.bat', batVer]);
for (const [file, v] of versions) {
  if (!v) fail('版本', `${file} 版本字段`, '缺失');
  else if (version && v !== version) fail('版本', `${file} = ${v}`, `与 version.js ${version} 不一致`);
  else pass('版本', `${file} = ${v}`);
}

// ---------- 2. 必需文件 ----------
const REQUIRED = [
  'index.html', 'favicon.svg', 'LICENSE', 'README.md',
  'THIRD_PARTY_NOTICES.md', 'third-party-notices.html',
  'CastingToolboxApp.cjs', 'sea-config.json',
  'scripts/pack_win.mjs', 'scripts/set_exe_icon.cjs',
  'js/step/stepImport.js', 'js/step/stepWorker.js',
  'vendor/occt-wasm/occt-wasm.wasm',
  'vendor/occt-wasm/occt-wasm.js',
  'vendor/occt-wasm/index.js',
  'vendor/occt-wasm/LICENSE-MIT',
  'vendor/occt-wasm/LICENSE-APACHE',
  'vendor/occt-wasm/LICENSE_LGPL_21.txt',
  'vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt',
  'vendor/occt-wasm/LICENSE_RAPIDJSON.txt',
  'vendor/occt-wasm/SOURCE.txt',
  'vendor/occt-wasm/NOTICE.md',
  'vendor/LICENSES/NODE-LICENSE.txt',
  'vendor/LICENSES/THREE-LICENSE.txt',
  'vendor/LICENSES/THREE-MESH-BVH-LICENSE.txt',
  'vendor/LICENSES/EMSCRIPTEN-LICENSE.txt',
  'docs/THIRD_PARTY/OCCT_WASM_BUILD.md',
  'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md',
  'third_party/occt/README.md',
  'third_party/occt/SHA256SUMS.txt',
  'third_party/occt-wasm/README.md',
  'third_party/occt-wasm/SHA256SUMS.txt',
  'scripts/verify_occt_wasm.mjs',
  'RELEASE_NOTES.md', 'THIRD_PARTY_MANIFEST.md',
];
for (const f of REQUIRED) {
  if (exists(f)) pass('文件', f);
  else fail('文件', f, '缺少必需文件');
}

// ---------- 3. WASM / Worker / 路径 ----------
const wasmSize = size('vendor/occt-wasm/occt-wasm.wasm');
const WASM_EXPECTED_SIZE = 21459831;
const WASM_EXPECTED_SHA = 'c668d71f913c16d2659262e477de5dc0e76129f78c7b610ac88e594a3fb9fb6b';
if (wasmSize > 0) {
  if (wasmSize === WASM_EXPECTED_SIZE) pass('STEP', 'WASM 大小', `${wasmSize} B`);
  else warn('STEP', 'WASM 大小与当前登记不同', `${wasmSize} B（登记 ${WASM_EXPECTED_SIZE}）——版本可能已变化，必须重查许可证/清单`);
  try {
    const h = sha256(path.join(ROOT, 'vendor/occt-wasm/occt-wasm.wasm'));
    if (h === WASM_EXPECTED_SHA) pass('STEP', 'WASM SHA-256', h.slice(0, 16) + '…');
    else warn('STEP', 'WASM SHA-256 与登记不同', `${h.slice(0, 16)}…（登记 ${WASM_EXPECTED_SHA.slice(0, 16)}…）——需更新清单并复查许可证`);
  } catch { warn('STEP', 'WASM SHA-256', '读取失败'); }
}

const stepImport = read('js/step/stepImport.js');
const stepWorker = read('js/step/stepWorker.js');
if (stepImport.includes("new URL('./stepWorker.js', import.meta.url)")) pass('STEP', 'Worker 相对 URL');
else fail('STEP', 'Worker 相对 URL', 'stepImport.js 未使用 ./stepWorker.js 相对 URL');
if (stepWorker.includes("new URL('../../vendor/occt-wasm/occt-wasm.wasm', import.meta.url)")) pass('STEP', 'WASM 相对 URL');
else fail('STEP', 'WASM 相对 URL', 'stepWorker.js 未使用../../vendor/occt-wasm/occt-wasm.wasm');
if (/new URL\(\s*['"]\//.test(stepImport + stepWorker)) fail('STEP', '无根绝对 new URL', 'STEP 代码含根绝对路径，Pages 子路径会失效');
else pass('STEP', '无根绝对 new URL');

// ---------- 4. MIME / 缓存 ----------
const app = read('CastingToolboxApp.cjs');
const serve = read('serve.js');
if (/['"]\.wasm['"]\s*:\s*['"]application\/wasm['"]/.test(app)) pass('MIME', 'CastingToolboxApp.cjs .wasm');
else fail('MIME', 'CastingToolboxApp.cjs .wasm', '缺少 application/wasm');
if (/['"]\.wasm['"]\s*:\s*['"]application\/wasm['"]/.test(serve)) pass('MIME', 'serve.js .wasm');
else fail('MIME', 'serve.js .wasm', '缺少 application/wasm');
if (app.includes('no-cache, no-store, must-revalidate')) pass('MIME', 'EXE 服务器 no-store');
else warn('MIME', 'EXE 服务器缓存头', '未检测到 no-store；升级后可能复用旧 WASM');
if (serve.includes('max-age=31536000') && serve.includes('vendor/occt-wasm/')) {
  warn('MIME', 'serve.js vendor 长缓存', '1 年 immutable 只适合版本化 URL；升级后可能旧缓存（EXE 不受影响）');
} else if (/no-cache, no-store, must-revalidate/.test(serve)) {
  pass('MIME', 'serve.js no-store（替换 occt-wasm.wasm 后刷新即生效）');
} else {
  warn('MIME', 'serve.js 缓存头', '未检测到 no-store；用户替换 wasm 后可能被浏览器旧缓存挡住');
}

// ---------- 5. 打包清单 ----------
const pack = read('scripts/pack_win.mjs');
if (pack.includes('WIN_NESTED_FILES') && pack.includes('OCCT_WASM_BUILD.md') && pack.includes('OCCT_WASM_REPLACE.md') && pack.includes('third_party/occt/README.md')) pass('打包', 'pack_win 含 OCCT 构建/替换/源码说明（WIN_NESTED_FILES）');
else fail('打包', 'pack_win 含 OCCT 构建/替换/源码说明', 'WIN_NESTED_FILES 缺少 docs/THIRD_PARTY 或 third_party 说明');
if (pack.includes('THIRD_PARTY_NOTICES.md') && pack.includes('third-party-notices.html')) pass('打包', 'pack_win WIN_FILES 含 notice');
else fail('打包', 'pack_win WIN_FILES 含 notice', 'notices 未进入 Windows 包');
if (/'js'/.test(pack) && /'vendor'/.test(pack)) pass('打包', 'pack_win WIN_DIRS 含 js/vendor');
else fail('打包', 'pack_win WIN_DIRS 含 js/vendor', '缺少 js 或 vendor');
if (exists('js/engine/v3/legacy')) {
  if (/WIN_EXCLUDE[^\n]*js\/engine\/v3\/legacy/.test(pack) && pack.includes('filter: (s) => !excluded(s)')) pass('打包', 'pack_win 已排除 js/engine/v3/legacy');
  else warn('打包', 'js/engine/v3/legacy 会被递归复制', 'pack_win 拷贝整个 js/；该目录无 import，建议发布前移出/排除');
}
for (const bad of ['tests', 'docs', 'node_modules']) {
  if (new RegExp(`WIN_DIRS[^\\n]*['"]${bad}['"]`).test(pack)) fail('打包', `WIN_DIRS 含 ${bad}`, '研究/依赖目录不应进入发布包');
}
if (exists('tests/experiments')) pass('打包', '研究实验目录未列入 WIN_DIRS', '源码树存在，但未打包；保持');

// ---------- 6. 第三方清单与通知 ----------
if (fs.existsSync(MANIFEST)) {
  const mf = fs.readFileSync(MANIFEST, 'utf8');
  const required = ['occt-wasm', 'Open CASCADE', 'RapidJSON', 'Emscripten', 'three.js', 'three-mesh-bvh', 'OrbitControls', 'STLLoader', 'Node.js'];
  const missing = required.filter(k => !new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(mf));
  if (missing.length) warn('许可证', 'THIRD_PARTY_MANIFEST 组件覆盖', `缺：${missing.join(', ')}`);
  else pass('许可证', 'THIRD_PARTY_MANIFEST 组件覆盖');
  if (/未法律审查|待法律|法律审查未完成|未确认/.test(mf)) warn('许可证', '法律审查状态', '清单标记为未完成/待审查，不能宣称合规');
  else warn('许可证', '法律审查状态标记', '未找到明确的“未法律审查/待审查”标记；请人工确认是否被误写成已合规');
} else {
  warn('许可证', 'THIRD_PARTY_MANIFEST.md', '不存在；建议先纳入清单再正式发布');
}
const notices = read('THIRD_PARTY_NOTICES.md');
if (notices) {
  if (/Node(\.js)?/i.test(notices)) pass('许可证', 'NOTICE 提及 Node.js');
  else warn('许可证', 'NOTICE 未提 Node.js SEA 运行时', 'Windows EXE 内嵌 Node，需补 LICENSE/NOTICE');
  if (/three(\.js)?/i.test(notices)) pass('许可证', 'NOTICE 提及 three.js');
  else warn('许可证', 'NOTICE 未提 three.js', '现有 3D 依赖未完整通知');
} else fail('许可证', 'THIRD_PARTY_NOTICES.md', '缺失');

// 固定第三方哈希：变化即触发复核
const known = [
  ['vendor/three.module.js', '76dea8151bc9352aef3528b4262e249b2604f62543828328db978d060d61a495', 'three.js r160'],
  ['vendor/controls/OrbitControls.js', '5a44a9e86a2a0fb11933eed69bc2cd33c76a496854c1aed6ed776efa87d7b064', 'OrbitControls r160'],
  ['vendor/loaders/STLLoader.js', '896d006a48b8f125385a485ccae154dadee801a953f0b45ceffe7ddd8a29ca93', 'STLLoader r160'],
  ['vendor/mesh-bvh.module.js', 'c300ab68b6b72133b6530d92c89caa17082c862c0171426dec56a6491bf8327c', 'three-mesh-bvh（已登记 hash）'],
];
for (const [f, expected, label] of known) {
  if (!exists(f)) { fail('第三方', f, '缺失'); continue; }
  const h = sha256(path.join(ROOT, f));
  if (h === expected) pass('第三方', `${label} hash`, h.slice(0, 16) + '…');
  else warn('第三方', `${label} hash 变化`, `${h.slice(0, 16)}…（登记 ${expected.slice(0, 16)}…）——必须复核版本/许可证/修改来源`);
}

// ---------- 6b. 对应源码归档（SHA256SUMS 逐项核验，任务 360） ----------
for (const dir of ['third_party/occt', 'third_party/occt-wasm']) {
  const sums = read(dir + '/SHA256SUMS.txt').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!sums.length) { fail('源码', dir + '/SHA256SUMS.txt', '缺失或为空'); continue; }
  let bad = 0;
  for (const line of sums) {
    const m = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/);
    if (!m) { bad++; continue; }
    const f = dir + '/' + m[2].trim();
    if (!exists(f) || sha256(path.join(ROOT, f)) !== m[1]) bad++;
  }
  if (bad) fail('源码', dir + ' 归档校验', sums.length + ' 项中 ' + bad + ' 项缺失/哈希不符');
  else pass('源码', dir + ' 归档校验', sums.length + ' 项 SHA-256 一致');
}
const srcArchive = exists('third_party/occt') ? fs.readdirSync(path.join(ROOT, 'third_party/occt')).filter(f => /^occt-.*\.tar\.gz$/.test(f)) : [];
if (srcArchive.length === 1) pass('源码', 'OCCT 对应源码归档存在', srcArchive[0] + ' (' + (size('third_party/occt/' + srcArchive[0]) / 1048576).toFixed(1) + ' MB)');
else fail('源码', 'OCCT 对应源码归档', '期望 1 个 occt-*.tar.gz，实际 ' + srcArchive.length);

// ---------- 6c. 用户可见声明（任务 360：仅 STEP 首次成功提示 + 关于页 OCCT 折叠区） ----------
const htmlDecl = read('index.html');
if (htmlDecl.includes('id="aboutOcct"') && htmlDecl.includes('vendor/occt-wasm/LICENSE_LGPL_21.txt') && htmlDecl.includes('docs/THIRD_PARTY/OCCT_WASM_BUILD.md') && htmlDecl.includes('third_party/occt/README.md') && htmlDecl.includes('docs/THIRD_PARTY/OCCT_WASM_REPLACE.md')) pass('声明', '关于页 OCCT 折叠区含许可证/源码/构建/替换入口');
else fail('声明', '关于页 OCCT 折叠区', 'index.html 缺少 aboutOcct 或许可证/源码/构建/替换链接');
const zhDict = read('js/i18n/zh-CN.js'), enDict = read('js/i18n/en-US.js');
if (zhDict.includes('id="aboutOcct"') && enDict.includes('id="aboutOcct"')) pass('声明', '关于页 OCCT 区中英文词条');
else fail('声明', '关于页 OCCT 区中英文词条', 'zh-CN/en-US about.body 未同步 aboutOcct');
const dcSrc = read('js/views/designCenter.js');
if (dcSrc.includes('ct.occtNotice.v1') && dcSrc.includes('maybeShowOcctNotice') && dcSrc.includes('data-occt-open-about') && dcSrc.includes('if (imported) maybeShowOcctNotice()')) pass('声明', 'STEP/STP 首次成功导入轻量 OCCT 提示');
else fail('声明', 'STEP/STP 首次成功导入轻量 OCCT 提示', 'designCenter.js 缺少首次提示/关于入口');
const tl = read('vendor/LICENSES/EMSCRIPTEN-LICENSE.txt');
if (tl.length > 500) pass('许可证', 'EMSCRIPTEN-LICENSE.txt 文本', tl.length + ' B');
else fail('许可证', 'EMSCRIPTEN-LICENSE.txt', '缺失或过短');

// ---------- 7. 页面路径 ----------
const html = read('index.html');
if (html.includes('"./vendor/three.module.js"')) pass('Pages', 'importmap 使用相对 vendor 路径');
else fail('Pages', 'importmap 相对路径', '未找到 ./vendor/three.module.js');
const rootAbs = [...(stepImport + stepWorker + html).matchAll(/(?:src|href)\s*=\s*["']\/(?!\/)[^"']*/g)].map(m => m[0]);
if (rootAbs.length) warn('Pages', '发现根绝对资源引用', rootAbs.slice(0, 3).join(' | '));
else pass('Pages', '未发现根绝对 src/href');
if (exists('.nojekyll')) pass('Pages', '.nojekyll 存在');
else warn('Pages', '.nojekyll 不存在', 'GitHub Pages legacy 当前可构建；可选，不作为失败项');

// ---------- 8. ZIP（可选，Windows PowerShell） ----------
if (ZIP) {
  const zp = path.resolve(ZIP);
  if (!fs.existsSync(zp)) fail('ZIP', '文件存在', zp);
  else {
    const zsize = fs.statSync(zp).size;
    const zh = sha256(zp);
    pass('ZIP', '文件', `${(zsize / 1048576).toFixed(1)} MB · sha256 ${zh}`);
    const ps = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${zp.replace(/'/g, "''")}'); $z.Entries | ForEach-Object { $_.FullName }; $z.Dispose()`;
    const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) {
      warn('ZIP', 'ZIP 深检不可用', 'PowerShell 读取失败；按人工检查处理');
    } else {
      const entries = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => s.replace(/\\/g, '/'));
      const set = new Set(entries);
      const req = [
        'CastingToolbox.exe', 'index.html', 'favicon.svg', 'LICENSE', 'README.md',
        'RELEASE_NOTES.md', 'THIRD_PARTY_MANIFEST.md',
        'THIRD_PARTY_NOTICES.md', 'third-party-notices.html',
        'js/step/stepImport.js', 'js/step/stepWorker.js',
        'vendor/occt-wasm/occt-wasm.wasm', 'vendor/occt-wasm/occt-wasm.js', 'vendor/occt-wasm/index.js',
        'vendor/occt-wasm/LICENSE-MIT', 'vendor/occt-wasm/LICENSE-APACHE',
        'vendor/occt-wasm/LICENSE_LGPL_21.txt', 'vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt',
        'vendor/occt-wasm/LICENSE_RAPIDJSON.txt', 'vendor/occt-wasm/SOURCE.txt', 'vendor/occt-wasm/NOTICE.md',
        'vendor/LICENSES/NODE-LICENSE.txt', 'vendor/LICENSES/THREE-LICENSE.txt',
        'vendor/LICENSES/THREE-MESH-BVH-LICENSE.txt', 'vendor/LICENSES/EMSCRIPTEN-LICENSE.txt',
        'docs/THIRD_PARTY/OCCT_WASM_BUILD.md', 'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md',
        'third_party/occt/README.md', 'third_party/occt/LICENSE_LGPL_21.txt',
        'third_party/occt/OCCT_LGPL_EXCEPTION.txt', 'third_party/occt/SHA256SUMS.txt',
        'third_party/occt-wasm/README.md', 'third_party/occt-wasm/SHA256SUMS.txt',
      ];
      const missing = req.filter(f => !set.has(f));
      if (missing.length) fail('ZIP', 'ZIP 必需资源', `缺 ${missing.length}：${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`);
      else pass('ZIP', 'ZIP 必需资源', `${req.length} 项齐全`);
      const forbidden = entries.filter(e => /(^|\/)(tests|node_modules|\.git)\//.test(e) || (/^docs\//.test(e) && !/^docs\/THIRD_PARTY\/[^/]+$/.test(e)) || /(^|\/)(sea-prep\.blob|\.ct-server\.json)$/.test(e) || /\.log$/.test(e) || /(^|\/)_(edge|profile|probe|shot)/.test(e));
      if (forbidden.length) fail('ZIP', 'ZIP 混入研究/临时文件', forbidden.slice(0, 8).join(', '));
      else pass('ZIP', '无 tests/docs(除 docs/THIRD_PARTY)/node_modules/临时文件');
      const occtSrcInZip = entries.filter(e => /^third_party\/occt\/.*\.tar\.gz$/.test(e));
      if (occtSrcInZip.length) fail('ZIP', 'ZIP 含 OCCT 源码归档大文件', occtSrcInZip.join(', ') + '（应走独立源码包/链接）');
      else pass('ZIP', '未把 OCCT 源码归档塞进运行包');
      const legacy = entries.filter(e => e.startsWith('js/engine/v3/legacy/'));
      if (legacy.length) warn('ZIP', 'ZIP 含 js/engine/v3/legacy', `${legacy.length} 个未引用旧文件；建议发布前排除`);
      else pass('ZIP', '无 js/engine/v3/legacy');
      const nodeLic = entries.some(e => /(^|\/)(NODE-LICENSE|LICENSE-NODE|LICENSE-node)/i.test(e));
      if (nodeLic) pass('ZIP', 'ZIP 含 Node LICENSE');
      else warn('ZIP', 'ZIP 未含 Node LICENSE', 'EXE 内嵌 Node SEA；正式发布前需补');
      const fileEntries = entries.filter(e => !e.endsWith('/'));
      if (fileEntries.length > 400) warn('ZIP', 'ZIP 文件数偏多', `${fileEntries.length}；检查是否混入研究/旧文件`);
      else pass('ZIP', 'ZIP 文件数', `${fileEntries.length} 文件 + ${entries.length - fileEntries.length} 目录条目`);
    }
  }
} else {
  warn('ZIP', '未提供 --zip', '仅检查源码树；发布前必须检查真实 ZIP');
}

// ---------- 汇总 ----------
const counts = checks.reduce((a, c) => (a[c.level]++, a), { PASS: 0, WARN: 0, FAIL: 0 });
for (const c of checks) {
  const mark = c.level === 'PASS' ? '✓' : c.level === 'WARN' ? '⚠' : '✗';
  console.log(`${mark} [${c.level}] ${c.area} · ${c.name}${c.detail ? ' — ' + c.detail : ''}`);
}
console.log(`\n结果：${counts.PASS} PASS / ${counts.WARN} WARN / ${counts.FAIL} FAIL`);
if (JSON_OUT) console.log(JSON.stringify({ root: ROOT, zip: ZIP || null, manifest: MANIFEST, strict: STRICT, counts, checks }, null, 2));
let code = counts.FAIL > 0 ? 1 : (STRICT && counts.WARN > 0 ? 2 : 0);
console.log(`退出码：${code}${STRICT ? '（strict：WARN 即失败）' : ''}`);
process.exitCode = code;
