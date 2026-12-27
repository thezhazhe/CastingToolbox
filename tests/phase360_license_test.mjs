// ============================================================
// PHASE 360 回归测试（任务 360：OCCT 开源交付 + 第三方许可证义务落实）
// 覆盖：OCCT/occt-wasm/RapidJSON 对应源码归档与校验；构建/替换文档；关于页 OCCT 折叠区；
//       STEP/STP 首次成功导入的轻量提示（仅首次、非阻断、入口到关于页）；替换机制前提；
//       Windows 打包/发布自检的许可证材料清单；第三方清单状态词。
// 用法: node tests/runner.mjs 或 node tests/phase360_license_test.mjs
// ============================================================
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const sha256 = (p) => createHash('sha256').update(readFileSync(join(ROOT, p))).digest('hex');

const OCCT_ARCHIVE = 'third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz';
const OCCTWASM_ARCHIVE = 'third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz';
const checksumLines = (p) => read(p).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
  const m = l.match(/^([0-9a-f]{64})\s+\*?(.+)$/);
  assert(m, `SHA256SUMS 行格式非法：${p} :: ${l}`);
  return { sha: m[1], file: m[2].trim() };
});

export const tests = [
  {
    name: '360-A1 OCCT 对应源码归档存在，SHA256SUMS 一致，许可证副本与随包文本一致',
    fn: () => {
      assert(existsSync(join(ROOT, OCCT_ARCHIVE)), '缺少 OCCT 对应源码归档 ' + OCCT_ARCHIVE);
      const st = statSync(join(ROOT, OCCT_ARCHIVE));
      assert(st.size > 20 * 1024 * 1024, `OCCT 归档过小（${st.size} B）`);
      const sums = checksumLines('third_party/occt/SHA256SUMS.txt');
      assert(sums.some(x => x.file === OCCT_ARCHIVE.split('/').pop()), 'SHA256SUMS 未列出 OCCT 归档');
      for (const s of sums) {
        const p = 'third_party/occt/' + s.file;
        assert(existsSync(join(ROOT, p)), 'SHA256SUMS 列出的文件缺失：' + p);
        assert(sha256(p) === s.sha, 'SHA256SUMS 哈希不符：' + p);
      }
      assert(read('third_party/occt/LICENSE_LGPL_21.txt') === read('vendor/occt-wasm/LICENSE_LGPL_21.txt'), 'LICENSE_LGPL_21.txt 与 vendor 副本不一致');
      assert(read('third_party/occt/OCCT_LGPL_EXCEPTION.txt') === read('vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt'), 'OCCT_LGPL_EXCEPTION.txt 与 vendor 副本不一致');
      const rd = read('third_party/occt/README.md');
      assert(rd.includes('a9620f61e167ebaef90a15d61d25ebe00a6a8720'), 'OCCT README 未写 commit');
      assert(/LGPL-2\.1-only WITH OCCT-exception-1\.0/.test(rd), 'OCCT README 未写许可证表达');
      assert(/Open-Cascade-SAS\/OCCT/.test(rd) && /andymai\/OCCT/.test(rd), 'OCCT README 未写上游仓库');
    },
  },
  {
    name: '360-A2 occt-wasm 5.24.1 / RapidJSON 1.1.0 源码归档、补丁记录与 SHA256SUMS 一致',
    fn: () => {
      assert(existsSync(join(ROOT, OCCTWASM_ARCHIVE)), '缺少 occt-wasm 源码归档');
      const sums2 = checksumLines('third_party/occt-wasm/SHA256SUMS.txt');
      for (const s of sums2) {
        const p = 'third_party/occt-wasm/' + s.file;
        assert(existsSync(join(ROOT, p)), '缺失：' + p);
        assert(sha256(p) === s.sha, 'SHA256SUMS 哈希不符：' + p);
      }
      assert(sums2.some(x => x.file === OCCTWASM_ARCHIVE.split('/').pop()), 'SHA256SUMS 未列出 occt-wasm 归档');
      const ow = read('third_party/occt-wasm/README.md');
      assert(ow.includes('12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3') && /MIT OR Apache-2\.0/.test(ow), 'occt-wasm README 关键信息缺失');
      assert(/occt\/.*空目录|空目录/.test(ow), 'occt-wasm README 应说明 occt/ 子模块为空目录');
      const rj = checksumLines('third_party/rapidjson/SHA256SUMS.txt');
      for (const s of rj) {
        const p = 'third_party/rapidjson/' + s.file;
        assert(existsSync(join(ROOT, p)), '缺失：' + p);
        assert(sha256(p) === s.sha, 'SHA256SUMS 哈希不符：' + p);
      }
      const patch = read('third_party/rapidjson/rapidjson-1.1.0-const-member.patch');
      assert(patch.includes('new (this) GenericStringRef(rhs)'), 'RapidJSON 补丁内容缺失');
      assert(read('third_party/rapidjson/README.md').includes('bf7ced29704a1e696fbccf2a2b4ea068e7774fa37f6d7dd4039d0787f8bed98e'), 'RapidJSON README 缺少 tarball 哈希');
    },
  },
  {
    name: '360-B1 构建说明 docs/THIRD_PARTY/OCCT_WASM_BUILD.md 与替换说明 OCCT_WASM_REPLACE.md 覆盖关键事实',
    fn: () => {
      const b = read('docs/THIRD_PARTY/OCCT_WASM_BUILD.md');
      for (const k of ['12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3', 'a9620f61e167ebaef90a15d61d25ebe00a6a8720', 'emsdk 5.0.3', 'Rust', '1.95', 'CMake', 'Ninja',
        '-fwasm-exceptions', '-msimd128', '-DOCCT_NO_PLUGINS', '-sSTACK_SIZE=8388608', '-sINITIAL_MEMORY=134217728', '-sEXPORT_NAME=createOcctWasm',
        'fetch-rapidjson.sh', 'GenericStringRef', 'webpackIgnore', 'wasm-opt', '-O4', '--gufa', 'libTKDEIGES.a', 'c668d71f913c16d2659262e477de5dc0e76129f78c7b610ac88e594a3fb9fb6b']) {
        assert(b.includes(k), '构建说明缺少关键内容：' + k);
      }
      assert(b.includes(OCCT_ARCHIVE.split('/').pop()) && b.includes(OCCTWASM_ARCHIVE.split('/').pop()), '构建说明未写归档文件名');
      assert(!/基本合规|应该没问题|已完全合规/.test(b), '构建说明不得出现模糊合规表述');
      const r = read('docs/THIRD_PARTY/OCCT_WASM_REPLACE.md');
      for (const k of ['vendor/occt-wasm/occt-wasm.wasm', 'vendor\\occt-wasm\\occt-wasm.wasm', 'stepWorker.js', 'no-store', 'verify_occt_wasm.mjs', 'browser_step310_test.mjs', 'GitHub Pages', '对 WASM 的哈希、签名或版本检查']) {
        assert(r.includes(k), '替换说明缺少关键内容：' + k);
      }
      assert(existsSync(join(ROOT, 'scripts/verify_occt_wasm.mjs')), '缺少 scripts/verify_occt_wasm.mjs');
    },
  },
  {
    name: '360-C1 关于页 OCCT 折叠区（静态 HTML + 中英文 about.body）含许可证原文/对应源码/构建/替换入口',
    fn: () => {
      const zh = read('index.html');
      const zhDict = read('js/i18n/zh-CN.js');
      const enDict = read('js/i18n/en-US.js');
      const getBody = (src) => (src.match(/'about\.body': `([\s\S]*?)`,\r?\n/) || [])[1] || '';
      const blocks = [zh.slice(zh.indexOf('id="aboutOcct"') - 200, zh.indexOf('id="aboutOcct"') + 3000), getBody(zhDict), getBody(enDict)];
      for (const [i, b] of blocks.entries()) {
        assert(b && b.includes('id="aboutOcct"') && b.includes('<details'), `aboutOcct 折叠区缺失（block ${i}）`);
        for (const k of ['Open CASCADE Technology', 'LGPL', 'OCCT', 'a9620f61e167ebaef90a15d61d25ebe00a6a8720', 'vendor/occt-wasm/LICENSE_LGPL_21.txt', 'vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt', 'third_party/occt/README.md', 'third_party/occt-wasm/README.md', 'docs/THIRD_PARTY/OCCT_WASM_BUILD.md', 'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md', 'third-party-notices.html']) {
          assert(b.includes(k), `aboutOcct（block ${i}）缺少：${k}`);
        }
        assert(/Open CASCADE Exception 1\.0/.test(b), `aboutOcct（block ${i}）缺少 OCCT Exception 1.0`);
        assert(/Copyright \(c\)/.test(b), `aboutOcct（block ${i}）缺少版权声明`);
        assert(/不构成法律意见|not a legal opinion/.test(b), `aboutOcct（block ${i}）缺少非法律意见声明`);
      }
      // 只在关于页出现 OCCT 许可提示：首页静态 HTML 不得有通知条元素；其它页面/顶栏不引入
      assert(!/ctOcctNotice|occt-notice/.test(zh), 'index.html 不应内嵌 OCCT 提示条（由设计中心动态生成）');
      assert(!/aboutOcct/.test(read('js/app.js')), 'app.js 不应额外加入 OCCT 入口（仅关于页内折叠区 + STEP 首次提示）');
    },
  },
  {
    name: '360-C2 STEP/STP 首次成功导入轻量提示：仅首次、非阻断、可关闭、入口到关于页；i18n 中英文齐全',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      for (const k of ["const OCCT_NOTICE_KEY = 'ct.occtNotice.v1'", 'function maybeShowOcctNotice()', "el.setAttribute('role', 'status')", 'data-occt-open-about', 'data-occt-notice-close', 'details.open = true', 'if (imported) maybeShowOcctNotice()', 'setTimeout(remove, 12000)']) {
        assert(dc.includes(k), 'designCenter.js 缺少：' + k);
      }
      assert(/if \(imported\) maybeShowOcctNotice\(\);/.test(dc), '仅在 importFile 返回成功（true）后才提示');
      assert(/showToast\(hsMsg \+ \(importNotices\.length \? '　' \+ importNotices\.join\('　'\) : ''\)\);\s*\r?\n\s*return true;/.test(dc), 'importFile 成功路径应 return true');
      assert(!/if \(imported\) maybeShowOcctNotice\(\);[\s\S]{0,80}(?:alert\(|confirm\()/.test(dc), '提示不得使用阻塞式 alert/confirm');
      const i18nKey = 'STEP/STP 转换使用 Open CASCADE Technology（OCCT，LGPL-2.1 + OCCT Exception）。';
      const zhDict = read('js/i18n/zh-CN.js'), enDict = read('js/i18n/en-US.js');
      assert(zhDict.includes(`'${i18nKey}'`), 'zh-CN 缺少 OCCT 提示词条');
      assert(enDict.includes(`'${i18nKey}': 'STEP/STP conversion uses Open CASCADE Technology (OCCT, LGPL-2.1 + OCCT Exception).'`), 'en-US 缺少 OCCT 提示词条');
      assert(zhDict.includes(`'查看许可与源码'`) && enDict.includes(`'查看许可与源码': 'View licence & source'`), '中英文缺少「查看许可与源码」标签');
      const css = read('css/app.css');
      assert(css.includes('.occt-notice {') && css.includes('.about-occt'), 'css/app.css 缺少 .occt-notice / .about-occt 样式');
    },
  },
  {
    name: '360-C3 替换机制：WASM 独立 URL 加载、无哈希/版本校验、serve.js 与 EXE 服务器 no-store',
    fn: () => {
      const w = read('js/step/stepWorker.js');
      assert(w.includes("new URL('../../vendor/occt-wasm/occt-wasm.wasm', import.meta.url).href"), 'stepWorker.js 的 WASM URL 被改动');
      assert(w.includes("OcctKernel.init({") && w.includes('wasm:'), 'stepWorker.js 应通过 OcctKernel.init({ wasm }) 加载');
      assert(!/sha256|integrity|SRI|expectedHash|checksum/i.test(w), 'stepWorker.js 不得含哈希/完整性校验（会阻止用户替换）');
      const serve = read('serve.js');
      assert(!serve.includes('max-age=31536000'), 'serve.js 不应再对 occt-wasm 使用 1 年 immutable 缓存');
      assert(serve.includes("const cacheControl = 'no-cache, no-store, must-revalidate'"), 'serve.js 应统一 no-store');
      const app = read('CastingToolboxApp.cjs');
      assert(app.includes('no-cache, no-store, must-revalidate'), 'EXE 服务器应保持 no-store');
      assert(!/occt-wasm\.wasm/.test(app), 'EXE 不应内嵌/硬编码 occt-wasm.wasm 字节（独立文件加载）');
    },
  },
  {
    name: '360-D1 Windows 打包与发布自检：含 OCCT 构建/替换/源码说明与 Emscripten/Node/three 许可证材料',
    fn: () => {
      const pack = read('scripts/pack_win.mjs');
      for (const k of ['WIN_NESTED_FILES', 'docs/THIRD_PARTY/OCCT_WASM_BUILD.md', 'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md', 'third_party/occt/README.md', 'third_party/occt/LICENSE_LGPL_21.txt', 'third_party/occt/OCCT_LGPL_EXCEPTION.txt', 'third_party/occt/SHA256SUMS.txt', 'third_party/occt-wasm/README.md', 'vendor/LICENSES/EMSCRIPTEN-LICENSE.txt']) {
        assert(pack.includes(k), 'pack_win.mjs 缺少：' + k);
      }
      assert(!/WIN_DIRS\s*=\s*\[[^\]]*third_party/.test(pack), 'WIN_DIRS 不应包含 third_party（避免把大源码归档打进运行包）');
      const audit = read('tools/audit_release.mjs');
      for (const k of ['EMSCRIPTEN-LICENSE.txt', 'OCCT_WASM_BUILD.md', 'OCCT_WASM_REPLACE.md', 'third_party/occt/SHA256SUMS.txt', "'Emscripten'", 'id="aboutOcct"', 'ct.occtNotice.v1']) {
        assert(audit.includes(k), 'audit_release.mjs 缺少：' + k);
      }
      for (const f of ['vendor/LICENSES/EMSCRIPTEN-LICENSE.txt', 'vendor/LICENSES/NODE-LICENSE.txt', 'vendor/LICENSES/THREE-LICENSE.txt', 'vendor/LICENSES/THREE-MESH-BVH-LICENSE.txt']) {
        assert(existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).size > 300, '缺少许可证文本：' + f);
      }
      assert(read('vendor/LICENSES/README.md').includes('EMSCRIPTEN-LICENSE.txt'), 'vendor/LICENSES/README.md 未登记 Emscripten 许可证');
    },
  },
  {
    name: '360-D2 第三方清单/通知：状态用词统一（已落实/不适用/尚缺技术处理），Emscripten 已列，源码获取入口存在',
    fn: () => {
      const mf = read('THIRD_PARTY_MANIFEST.md');
      for (const k of ['已落实', '不适用', 'Emscripten', 'EMSCRIPTEN-LICENSE.txt', 'third_party/occt/README.md', 'third_party/occt-wasm/README.md', 'docs/THIRD_PARTY/OCCT_WASM_BUILD.md', 'docs/THIRD_PARTY/OCCT_WASM_REPLACE.md', 'Open CASCADE', 'RapidJSON', 'three-mesh-bvh', 'Node.js']) {
        assert(mf.includes(k), 'THIRD_PARTY_MANIFEST.md 缺少：' + k);
      }
      assert(!/基本合规|应该没问题/.test(mf), '清单不得使用模糊表述');
      const notices = read('THIRD_PARTY_NOTICES.md');
      assert(notices.includes('third_party/occt/') && notices.includes('OCCT_WASM_BUILD.md') && notices.includes('OCCT_WASM_REPLACE.md'), 'THIRD_PARTY_NOTICES.md 未写源码/构建/替换位置');
      assert(notices.includes('EMSCRIPTEN-LICENSE.txt'), 'THIRD_PARTY_NOTICES.md 未写 Emscripten 许可证文本');
      const html = read('third-party-notices.html');
      assert(html.includes('third_party/occt/README.md') && html.includes('docs/THIRD_PARTY/OCCT_WASM_BUILD.md') && html.includes('docs/THIRD_PARTY/OCCT_WASM_REPLACE.md') && html.includes('EMSCRIPTEN-LICENSE.txt'), 'third-party-notices.html 未写源码/构建/替换/Emscripten 入口');
      const rd = read('README.md');
      assert(rd.includes('third_party/occt') && rd.includes('OCCT_WASM_BUILD.md') && rd.includes('OCCT_WASM_REPLACE.md') && rd.includes('EMSCRIPTEN-LICENSE.txt'), 'README 未写源码/构建/替换/Emscripten 入口');
    },
  },
];
