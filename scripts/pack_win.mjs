// ============================================================
// Windows 便携版打包（沿用 v0.15/v0.16 既有形态：文件夹 + zip）
//
// 产物：
//   dist/CastingToolbox-v<版本>-win64/        单文件 EXE + 全部静态资源 + LICENSE + 第三方通知
//   dist/CastingToolbox-v<版本>-win64.zip
//
// 为什么要有这个脚本：v0.16 的发布目录是手工拼的，会漏文件——
//   PHASE 73 审计发现旧 APK 就漏了 vendor/（设计中心 3D 依赖 three.js）。
//   这里把"EXE 运行真正需要的文件"写成显式清单，并有测试断言清单完整性。
//
// 任务 359（发布收尾）加固：
//   · EXE 版本防错配：打包前读取 CastingToolbox.exe 的 ProductVersion，必须等于 js/version.js；
//     根目录旧 EXE（如 v1.1.0）不会再被静默打进新版本包（以前会产出"新静态 + 旧 EXE"）。
//   · 排除未引用的旧目录 js/engine/v3/legacy（317 发布治理建议；不在运行路径中）。
//   · 第三方许可证材料（vendor/LICENSES、vendor/occt-wasm、THIRD_PARTY_NOTICES/MANIFEST）随包核对。
//   · 支持 CT_PACK_ROOT 环境变量：可在隔离副本里构建/打包验证，不碰仓库根旧 EXE 与 dist。
//
// 用法：node scripts/pack_win.mjs    （先在隔离副本跑 build_exe.bat 生成与版本匹配的 CastingToolbox.exe）
// ============================================================
import { existsSync, mkdirSync, copyFileSync, cpSync, rmSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../js/version.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CT_PACK_ROOT ? path.resolve(process.env.CT_PACK_ROOT) : path.dirname(HERE);
const NAME = `CastingToolbox-v${VERSION}-win64`;
const OUT = path.join(ROOT, 'dist', NAME);
const ZIP = path.join(ROOT, 'dist', NAME + '.zip');

/* EXE 运行（本地 HTTP 服务）真正需要的东西 —— 少一个就会在用户机器上白屏 */
export const WIN_FILES = ['CastingToolbox.exe', 'index.html', 'favicon.svg', 'LICENSE', 'README.md', 'RELEASE_NOTES.md', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_MANIFEST.md', 'third-party-notices.html'];
export const WIN_DIRS = ['assets', 'calcs', 'css', 'data', 'js', 'vendor'];
/* 任务 360：子目录中的第三方许可证/通知/源码说明（随包分发；不含大体积源码归档本身） */
export const WIN_NESTED_FILES = [
  'docs/THIRD_PARTY/OCCT_WASM_BUILD.md',
  'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md',
  'third_party/occt/README.md',
  'third_party/occt/LICENSE_LGPL_21.txt',
  'third_party/occt/OCCT_LGPL_EXCEPTION.txt',
  'third_party/occt/SHA256SUMS.txt',
  'third_party/occt-wasm/README.md',
  'third_party/occt-wasm/SHA256SUMS.txt',
];
/* 不会进入运行路径的旧文件/目录（不随包分发） */
export const WIN_EXCLUDE = ['js/engine/v3/legacy'];
/* 随包必须存在的第三方许可证材料（缺失即失败——防止"打包成功但通知缺失"） */
export const WIN_LICENSE_REQUIRED = [
  'vendor/LICENSES/NODE-LICENSE.txt',
  'vendor/LICENSES/THREE-LICENSE.txt',
  'vendor/LICENSES/THREE-MESH-BVH-LICENSE.txt',
  'vendor/LICENSES/EMSCRIPTEN-LICENSE.txt',
  'vendor/LICENSES/README.md',
  'docs/THIRD_PARTY/OCCT_WASM_BUILD.md',
  'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md',
  'third_party/occt/README.md',
  'third_party/occt/LICENSE_LGPL_21.txt',
  'third_party/occt/OCCT_LGPL_EXCEPTION.txt',
  'third_party/occt/SHA256SUMS.txt',
  'third_party/occt-wasm/README.md',
  'third_party/occt-wasm/SHA256SUMS.txt',
  'vendor/occt-wasm/LICENSE-MIT',
  'vendor/occt-wasm/LICENSE-APACHE',
  'vendor/occt-wasm/LICENSE_LGPL_21.txt',
  'vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt',
  'vendor/occt-wasm/LICENSE_RAPIDJSON.txt',
  'vendor/occt-wasm/SOURCE.txt',
  'vendor/occt-wasm/NOTICE.md',
];

const relNorm = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const excluded = (p) => { const r = relNorm(p); return WIN_EXCLUDE.some(ex => r === ex || r.startsWith(ex + '/')); };

const exe = path.join(ROOT, 'CastingToolbox.exe');
if (!existsSync(exe)) { console.error('[pack_win] 缺少 CastingToolbox.exe —— 请先运行 build_exe.bat'); process.exit(1); }

/* ---- 0) 防错配：EXE 版本元数据必须等于当前源码版本 ---- */
function exeVersionInfo(file) {
  try {
    const q = file.replace(/'/g, "''");
    const ps = `$v=(Get-Item -LiteralPath '${q}').VersionInfo; Write-Output ($v.ProductVersion + '|' + $v.FileVersion)`;
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 30000 }).trim();
    const [productVersion, fileVersion] = out.split('|').map(s => (s || '').trim());
    return { productVersion, fileVersion };
  } catch (e) { return { productVersion: '', fileVersion: '', error: String(e.message || e).slice(0, 160) }; }
}
const exeVer = exeVersionInfo(exe);
if (exeVer.productVersion !== VERSION) {
  console.error(`[pack_win] 拒绝打包：CastingToolbox.exe 的 ProductVersion = "${exeVer.productVersion || '(读取失败)'}"（FileVersion "${exeVer.fileVersion || '?'}"），与源码版本 ${VERSION} 不一致。`);
  console.error('           根目录旧 EXE 可能来自更早版本；请先在隔离副本用 build_exe.bat 重新构建（不要覆盖/分发旧 EXE）。');
  process.exit(1);
}
console.log(`[0/3] EXE 版本核对通过：ProductVersion=${exeVer.productVersion} FileVersion=${exeVer.fileVersion}`);

/* ---- 0b) 第三方许可证材料必须齐备 ---- */
for (const f of WIN_LICENSE_REQUIRED) {
  if (!existsSync(path.join(ROOT, f))) { console.error('[pack_win] 缺少第三方许可证/通知材料：' + f + '（补齐后再打包；不得以"打包成功"代替许可证审查）'); process.exit(1); }
}

console.log('[1/3] 准备目录 ' + path.relative(ROOT, OUT));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

console.log('[2/3] 拷贝运行所需文件');
for (const f of [...WIN_FILES, ...WIN_NESTED_FILES]) {
  const src = path.join(ROOT, f);
  if (!existsSync(src)) { console.error('  缺少 ' + f); process.exit(1); }
  mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
  copyFileSync(src, path.join(OUT, f));
  console.log('  + ' + f);
}
for (const d of WIN_DIRS) {
  const src = path.join(ROOT, d);
  if (!existsSync(src)) { console.error('  缺少目录 ' + d); process.exit(1); }
  cpSync(src, path.join(OUT, d), { recursive: true, filter: (s) => !excluded(s) });
  console.log('  + ' + d + '/');
}
for (const ex of WIN_EXCLUDE) {
  if (existsSync(path.join(OUT, ex))) { console.error('[pack_win] 排除项仍在输出中：' + ex); process.exit(1); }
}

console.log('[3/3] 压缩 ' + path.basename(ZIP));
rmSync(ZIP, { force: true });
execFileSync('powershell', ['-NoProfile', '-Command',
  `Compress-Archive -Path '${OUT}\\*' -DestinationPath '${ZIP}' -CompressionLevel Optimal -Force`], { stdio: 'inherit' });

const size = (p) => (statSync(p).size / 1048576).toFixed(1) + ' MB';
console.log(`\n完成：\n  ${path.relative(ROOT, OUT)}  (${readdirSync(OUT).length} 个条目)\n  ${path.relative(ROOT, ZIP)}  (${size(ZIP)})`);
console.log('提示：打包成功 ≠ 法律意义上的合规结论；本包已随附第三方许可证/通知/源码获取与构建替换说明（见 THIRD_PARTY_MANIFEST.md）。');
