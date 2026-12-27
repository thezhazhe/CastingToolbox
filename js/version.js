// ============================================================
// PHASE 73（81.txt §十九）：版本号**唯一来源**。
//   以前散落在 5 处（侧栏 / 关于弹窗 / 报告 / package.json / AndroidManifest），
//   出现过「应用显示 v0.17、报告写 v0.3.0」的不一致——现在统一从这里取。
// 约定：应用内显示一律带 v 前缀（v2.3.0）；package.json / AndroidManifest 用纯数字（2.3.0）。
// 修改版本号时必须同步：js/version.js、package.json、android/AndroidManifest.xml（本地 dist/apk 副本）、
//   index.html（#appVersion 与关于静态回退）、js/i18n/zh-CN.js 与 en-US.js（about.body 版本）、
//   build_exe.bat（EXE 版本元数据）、README 下载名、RELEASE_NOTES；tests/phase73_test.mjs 会断言它们一致（防漂移）。
// ============================================================
export const VERSION = '2.3.0';
export const VERSION_LABEL = 'v' + VERSION;

export default { VERSION, VERSION_LABEL };
