# Casting Toolbox · Third-Party Manifest

日期：2026-12-27（任务 360 更新；任务 359 版见 `CastingResearch/StepToV2_3_0_Release_Closeout_359/`）
本文件与 `THIRD_PARTY_NOTICES.md`、`third-party-notices.html`、`vendor/occt-wasm/`、`vendor/LICENSES/`、`third_party/`、`docs/THIRD_PARTY/` 一起随产品分发（Windows 包由 `scripts/pack_win.mjs` 复制说明/许可证文件；大体积源码归档不进入运行包，走独立源码包/链接）。

**状态词（统一三态，任务 360）：`已落实` / `不适用（原因）` / `尚缺技术处理`。**
本清单记录的是**许可证义务的技术落实**（许可证原文、版权声明、修改记录、通知可达性、对应源码、构建与替换说明），**不是法律意见，也不等于法律审查结论**；对条款适用范围的专业法律判断仍待法律确认（见 §4）。

## 1. 组件清单

| # | 组件 | 版本 / 提交 | 位置与分发 | 许可证 | 许可证文本 / 通知 | 版权声明 / 修改记录 | 对应源码 / 构建 / 替换 | 状态 |
|---|---|---|---|---|---|---|---|---|
| 1 | Casting Toolbox（产品自身代码） | 2.3.0（工作区候选） | 网页版 + Windows ZIP + 本仓库 | MIT | `LICENSE` 随包；README/关于页/通知列明 | `Copyright (c) 2026 感谢每一天的生活` | 本仓库 | **已落实** |
| 2 | occt-wasm（TS 包装 / C++ facade / xtask / 构建脚本） | 5.24.1 · tag `v5.24.1` = `12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3` | `vendor/occt-wasm/`（与 npm `occt-wasm@5.24.1` 逐字节一致；仅 STEP/STP Worker 按需加载） | MIT OR Apache-2.0 | `vendor/occt-wasm/LICENSE-MIT`、`LICENSE-APACHE`；`THIRD_PARTY_NOTICES.md`、`third-party-notices.html` | 未修改上游文件（`NOTICE.md` 为本地来源记录） | 源码归档 `third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808…tar.gz`；构建 `docs/THIRD_PARTY/OCCT_WASM_BUILD.md`；替换 `docs/THIRD_PARTY/OCCT_WASM_REPLACE.md` | **已落实** |
| 3 | Open CASCADE Technology (OCCT) | 8.0 · commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720`（`andymai/OCCT`；同 commit/tree 亦在 `Open-Cascade-SAS/OCCT`） | 编译进 `vendor/occt-wasm/occt-wasm.wasm`（21,459,831 B，SHA-256 `c668d71f…`） | LGPL-2.1-only WITH OCCT-exception-1.0 | `vendor/occt-wasm/LICENSE_LGPL_21.txt`、`OCCT_LGPL_EXCEPTION.txt`、`SOURCE.txt`；`third_party/occt/` 附同样原文副本 | 归档内 `Copyright (c) … OPEN CASCADE SAS` 原样保留；源码未修改（与上游同一 commit/tree） | 对应源码归档 `third_party/occt/occt-8.0-a9620f61…tar.gz` + `README.md`/`SHA256SUMS.txt`；构建/替换同上；产品内：关于页 OCCT 折叠区 + STEP/STP 首次成功导入轻量提示 | **已落实** |
| 4 | RapidJSON | 1.1.0（上游 `scripts/fetch-rapidjson.sh` 打 const-member 赋值补丁） | 编译进 `occt-wasm.wasm` | MIT | `vendor/occt-wasm/LICENSE_RAPIDJSON.txt`；通知页列明 | 版权行保留；补丁 diff 存档 `third_party/rapidjson/rapidjson-1.1.0-const-member.patch` | 上游源码归档 `third_party/rapidjson/rapidjson-v1.1.0.tar.gz`（SHA-256 `bf7ced29…`）+ `README.md`；构建说明 §5.1 | **已落实** |
| 5 | Emscripten（生成的胶水 `occt-wasm.js` 及运行时库） | 构建镜像 `emscripten/emsdk:5.0.3`（emsdk release hash `065bfade…`） | `vendor/occt-wasm/occt-wasm.js`（Emscripten 生成物，随 WASM 同目录加载） | Emscripten MIT（详见许可证文本） | `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`（取自 emsdk 5.0.3 Emscripten 树，SHA-256 `620a78084fc7ca97…`）；通知页列明 | 生成物未修改（除上游 xtask 的 bundler 补丁，见构建说明 §5.5） | 上游源码公开（emscripten-core/emscripten）；版本与构建参数见 `docs/THIRD_PARTY/OCCT_WASM_BUILD.md` §3 | **已落实** |
| 6 | three.js | r160（npm `three@0.160.0`） | `vendor/three.module.js`（SHA-256 `76dea815…`） | MIT | `vendor/LICENSES/THREE-LICENSE.txt`（= npm 包 LICENSE，`852e0e86…`）；文件头 `@license … SPDX-License-Identifier: MIT` | 版权行保留；与 npm 包逐字节一致（未修改） | 上游 `three.js` r160 | **已落实** |
| 7 | OrbitControls | r160（three examples） | `vendor/controls/OrbitControls.js`（`5a44a9e8…`） | MIT（three.js） | `vendor/LICENSES/THREE-LICENSE.txt` | 与 npm `three@0.160.0` 逐字节一致（未修改） | 上游 `three.js` r160 | **已落实** |
| 8 | STLLoader | r160（three examples） | `vendor/loaders/STLLoader.js`（`896d006a…`） | MIT（three.js） | `vendor/LICENSES/THREE-LICENSE.txt` | 与 npm `three@0.160.0` 逐字节一致（未修改） | 上游 `three.js` r160 | **已落实** |
| 9 | three-mesh-bvh | 0.9.13 | `vendor/mesh-bvh.module.js`（`c300ab68…`） | MIT（Copyright (c) 2018 Garrett Johnson） | `vendor/LICENSES/THREE-MESH-BVH-LICENSE.txt`（= npm 包 LICENSE，`b106ef61…`） | 与 npm `three-mesh-bvh@0.9.13` `build/index.module.js` 逐字节一致（未修改；纠正 317 旧记录） | 上游 npm 0.9.13 | **已落实** |
| 10 | Node.js SEA 运行时 | v24.18.0 | 内嵌于 `CastingToolbox.exe` | MIT（LICENSE 含捆绑依赖许可） | `vendor/LICENSES/NODE-LICENSE.txt`（`148eacf7…`，= nodejs/node v24.18.0 LICENSE）随 ZIP 分发 | 未修改 | https://github.com/nodejs/node v24.18.0 | **已落实** |
| 11 | postject | 未固定版本（npx 缓存） | 仅构建期注入 SEA blob | — | — | — | 不分发 | **不适用**（仅构建工具，不随产品分发） |
| 12 | rcedit | 未固定版本（npx 缓存） | 仅构建期写 EXE 图标/版本元数据 | — | — | — | 不分发 | **不适用**（仅构建工具，不随产品分发） |
| 13 | Compress-Archive / Windows PowerShell | Windows 内置 | 仅构建期压缩 ZIP | — | — | — | 不分发 | **不适用**（系统组件，仅构建期使用） |
| 14 | python（gen_icons.py） | 本机 Python；脚本在 gitignored `dist/apk` | 仅构建期生成图标（ico 已存在则跳过） | — | — | — | 不分发 | **不适用**（仅构建工具，不随产品分发） |
| 15 | 系统字体 / emoji | 操作系统提供（CSS 仅系统字体） | 界面显示 | — | — | — | 不打包字体文件 | **不适用**（不随产品分发字体/图标文件） |

## 2. 用户可见的 OCCT 许可信息（任务 360 约束：仅两处，不干扰功能）

1. **STEP/STP 首次成功导入后**：设计中心显示轻量浮动提示（`#ctOcctNotice`，`role=status`，12 秒自动消失、可手动关闭，不弹窗、不要求确认、不拦截操作）；同一浏览器仅首次提示一次（`localStorage` 键 `ct.occtNotice.v1`，隐私模式按页面会话去重）。提示含「查看许可与源码」按钮 → 打开关于页并展开 OCCT 折叠区。
2. **关于页**：`<details id="aboutOcct">` 折叠区（「Open CASCADE Technology（OCCT）许可与源码」）——OCCT 名称、版权声明、LGPL 2.1 + OCCT Exception 1.0 说明，以及许可证原文（`vendor/occt-wasm/LICENSE_LGPL_21.txt`、`OCCT_LGPL_EXCEPTION.txt`）、对应源码（`third_party/occt/README.md`、`third_party/occt-wasm/README.md`）、构建说明（`docs/THIRD_PARTY/OCCT_WASM_BUILD.md`）、替换说明（`docs/THIRD_PARTY/OCCT_WASM_REPLACE.md`）、全部第三方通知（`third-party-notices.html`）的入口。
3. 未在首页、顶栏、普通计算器页面加入任何许可证横幅/入口/常驻提示。

## 3. 核对依据（2026-12-27 实测；详见 `CastingResearch/StepToV2_3_0_License_Compliance_360/`）

- **occt-wasm 5.24.1**：`vendor/occt-wasm/` 15 个上游文件与 npm tarball 逐字节一致（tarball integrity `sha512-1i0waZSlsYxZQbUwjkRJfz/…`）。
- **OCCT 源码**：commit `a9620f61…` 在 `andymai/OCCT` 与 `Open-Cascade-SAS/OCCT` 的 tree SHA 均为 `0dbdc4b77f916f7d4d4de4297e96dc6207f60e12`；归档 tarball 来自 GitHub 该 commit；归档内 `LICENSE_LGPL_21.txt`（`e237fa56…`）、`OCCT_LGPL_EXCEPTION.txt`（`04580a88…`）与 `vendor/occt-wasm/` 副本一致。
- **occt-wasm 源码归档**：tag `v5.24.1` → commit `12d2e808…`；归档内 `occt/` 为空目录（子模块），其 `.gitmodules` 指向 `https://github.com/andymai/OCCT.git`。
- **RapidJSON**：`scripts/fetch-rapidjson.sh` 固定拉取 Tencent/rapidjson `v1.1.0` 并打一处 const-member 补丁；上游 tarball 与补丁 diff 已归档并记录 SHA-256。
- **Emscripten**：`Dockerfile.builder` `FROM emscripten/emsdk:5.0.3`；`emscripten-releases-tags.json` 中 5.0.3 的 release hash 为 `065bfade0ee2c02138b83cb10049d8be95e146b6`；`EMSCRIPTEN-LICENSE.txt` 取自该版本 Emscripten 目录。
- **three.js / three-mesh-bvh / Node.js**：与官方 npm / nodejs/node 文件逐字节一致（见任务 359 核对日志）。

## 4. 法律审查说明（不属于三态技术状态）

本清单的 `已落实` 表示**技术材料与履行动作已落实并经测试**（文本、版权、通知、源码归档、构建说明、替换能力），不表示对法律条款适用范围的法律结论。以下事项仍属专业法律判断，建议在公开发布前取得专业意见：OCCT exception 1.0 对“编译进 WASM”的适用范围、LGPL 2.1 在网页 URL 加载 / Windows 同目录分发形态下的完整义务清单、对应源码以“仓库归档 + 链接”方式随发布提供的充分性、Emscripten 生成物通知的形式、已有公开预览站（V2.1 旧构建）的处置。→ **待法律确认**（不阻断本任务的技术落实；正式公开发布前仍需处理）。

## 5. 复核触发

新增依赖/升级版本、替换 vendor 文件（哈希变化）、修改构建/分发方式、修改打包清单、正式发布前——重新核对本清单与 `docs/THIRD_PARTY/OCCT_WASM_BUILD.md` 并更新。
