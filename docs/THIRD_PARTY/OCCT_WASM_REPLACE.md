# 替换 OCCT WASM（使用你自行构建 / 修改的版本）

> 适用：Casting Toolbox V2.3.0 的可选 STEP/STP 转换引擎（`vendor/occt-wasm/`）。
> 对应源码、工具链与构建步骤见 [OCCT_WASM_BUILD.md](OCCT_WASM_BUILD.md)。本文是技术操作说明，不是法律意见。

**最短路径**：把你自己构建的 `occt-wasm.wasm` 覆盖到 `vendor/occt-wasm/occt-wasm.wasm`（Windows 便携版：`CastingToolbox.exe` 同目录的 `vendor\occt-wasm\occt-wasm.wasm`），刷新/重启应用即可。不需要改产品代码、不需要重新打包 EXE、不需要重新签名。

## 1. 当前加载方式（代码事实）

| 环节 | 实现 |
|---|---|
| Worker 创建 | `js/step/stepImport.js`：`new Worker(new URL('./stepWorker.js', import.meta.url), { type: 'module' })`（每次 STEP/STP 转换新建，结束或取消即 `terminate()`） |
| 包装导入 | `js/step/stepWorker.js`：`import { OcctKernel } from '../../vendor/occt-wasm/index.js'` |
| WASM 地址 | `stepWorker.js`：`OcctKernel.init({ wasm: new URL('../../vendor/occt-wasm/occt-wasm.wasm', import.meta.url).href })` → 固定为站点/EXE 同目录下的 `vendor/occt-wasm/occt-wasm.wasm` |
| 实际取文件 | `vendor/occt-wasm/index.js` 把 `wasm` 选项交给 Emscripten 的 `locateFile`，由 `occt-wasm.js`（同目录动态 import）通过 HTTP GET 取 `.wasm` 并实例化 |
| 是否有内嵌 | **没有**。`CastingToolbox.exe`（Node SEA）内只有本地 HTTP 服务器；WASM 是 EXE 同目录 `vendor/occt-wasm/` 的独立文件（ZIP 内亦然） |
| 校验 | 代码中**没有**对 WASM 的哈希、签名或版本检查；只有 `js/step/stepImport.js` 对转换结果做结构校验（solid 数、三角形数、二进制 STL 长度） |
| 缓存 | EXE 内置服务器：全部响应 `no-cache, no-store, must-revalidate`；`serve.js`（本地 Node 服务器）：自任务 360 起全部响应 `no-store`（此前 `/vendor/occt-wasm/` 为 1 年 `immutable`，会挡住替换，已改掉）；GitHub Pages：由平台控制（通常 `Cache-Control: max-age=600`），替换后需等待缓存过期或强制刷新 |

因此：**替换 `vendor/occt-wasm/occt-wasm.wasm` 后，下一次导入 STEP/STP（或刷新页面后）就会加载新文件**。普通 STL 导入不加载该 WASM；本工具其它计算器不加载它。

## 2. 哪些文件必须来自同一次构建

- `occt-wasm.wasm`、`occt-wasm.js`（Emscripten glue）和 `index.js`（TypeScript 包装）之间是**接口绑定**关系（Embind 导出名/签名）。
- **只改 OCCT 的 C++ 源码**（不改 `occt-wasm` 的 `facade/`、`xtask/src/codegen`、`ts/`）：facade 导出接口不变 → 只需替换 `occt-wasm.wasm`。若你的环境让 Emscripten 重新生成了 `occt-wasm.js`，建议把同一 `dist/` 里的 `occt-wasm.js` 也一起替换（两者配套更稳妥）。
- **改了 facade / 代码生成 / 升级了 occt-wasm 版本**：请用同一次 `cargo xtask build --release` + `cd ts && npm run build` 产出的 `ts/dist/` 整套替换：`index.js`、`types.js`、`xcaf-document.js`、`svg.js`、`png.js`、`views.js`、`font5x7.js`、`occt-wasm.js`、`occt-wasm.wasm`。
- 若 OCCT 主版本/occt-wasm 大版本的 API 变化（如 `importStep` / `tessellate` / `exportStl` 签名改变），则需要同步修改 `js/step/stepWorker.js` 的产品代码——这已超出“仅替换 WASM”的范围。
- `vendor/occt-wasm/` 里的许可证与来源文件（`LICENSE_LGPL_21.txt`、`OCCT_LGPL_EXCEPTION.txt`、`LICENSE_RAPIDJSON.txt`、`LICENSE-MIT`、`LICENSE-APACHE`、`SOURCE.txt`）保持不动；若你换了版本，请同时更新来源记录与许可证文本。
- 不要修改 `js/step/stepWorker.js` 中的 WASM 路径（本产品固定为 `vendor/occt-wasm/occt-wasm.wasm`）。

## 3. 步骤 A —— 只替换 `occt-wasm.wasm`（推荐，多数情况）

1. 构建或取得新的 `occt-wasm.wasm`（见 [OCCT_WASM_BUILD.md](OCCT_WASM_BUILD.md)；修改 OCCT 时请改你**自行解压的 `occt/` 副本**，不要改 `third_party/occt/` 里归档的对应源码）。
2. 备份原文件，然后覆盖替换：
   - 网页 / 源码本地运行：`vendor/occt-wasm/occt-wasm.wasm`
   - Windows 便携版：解压目录 `vendor\occt-wasm\occt-wasm.wasm`
3. 自检（Node，只读，不需要浏览器）：
   ```bash
   node scripts/verify_occt_wasm.mjs vendor/occt-wasm/occt-wasm.wasm
   # 可选：再跑一个真实 STEP/STP
   node scripts/verify_occt_wasm.mjs vendor/occt-wasm/occt-wasm.wasm --step D:/path/to/model.stp
   ```
4. 启动 / 强制刷新应用 → 进入「设计中心」→ 导入 STEP/STP 文件 → 转换并完成分析即生效。
   - 网页端说明：网页版（GitHub Pages 原站）用户不能修改服务器文件；“可替换”适用于**你本机的副本或你自己的部署**。应用从 URL 加载独立的 `.wasm` 文件（不是内嵌），把重新构建的 `.wasm` 放到你的服务器/本地副本同一路径即可；GitHub Pages 原站有约 10 分钟缓存，需等待或强制刷新。
5. 若想确认“确实加载了替换文件”：`vendor/occt-wasm/occt-wasm.wasm` 的 SHA-256 在替换前后不同；浏览器开发者工具的 Network 面板中，导入 STEP/STP 时会出现新的 `vendor/occt-wasm/occt-wasm.wasm` 请求（200，`application/wasm`），响应大小/内容等于你的新文件。

## 4. 步骤 B —— 替换整套运行时（改了 facade / 绑定 / 版本）

1. 按 [OCCT_WASM_BUILD.md](OCCT_WASM_BUILD.md) 构建；`cargo xtask build --release` 产出 `dist/occt-wasm.{js,wasm}`，`cd ts && npm run build` 产出 `ts/dist/`。
2. 用 `ts/dist/` 中的 `index.js`、`types.js`、`xcaf-document.js`、`svg.js`、`png.js`、`views.js`、`font5x7.js`、`occt-wasm.js`、`occt-wasm.wasm` 覆盖 `vendor/occt-wasm/` 对应文件（许可证/来源文件保留并按新版本更新）。
3. 同步骤 A 的 3–5 自检。

## 5. 最小验证流程

- **Node 级**（默认官方 wasm 的固定结果：1 个实体 / 12 个三角形 / 684 B 二进制 STL / 包围盒 10×20×30）：
  ```bash
  node scripts/verify_occt_wasm.mjs
  ```
- **浏览器端 STEP/STP 端到端**（需要仓库外真实样本，见 `tests/FIXTURES.md`）：
  ```bash
  node scripts/browser_step310_test.mjs
  ```
  覆盖：normal / fine 两档、STP 后缀、空装配、损坏文件、取消、失败后旧模型保护、重新转换、STL 不加载 WASM。
- **手工最小检查**：设计中心导入一个 STEP/STP；成功即说明替换后的 WASM 可被 Worker 加载并完成转换。失败时界面给出“STEP 转换失败：…”提示，且当前模型保持不变（不会被清空）。

## 6. 故障排查

| 现象 | 可能原因 | 处理 |
|---|---|---|
| 导入 STEP 时提示“STEP 转换失败：当前浏览器不支持 STEP 转换（需要新版…）” | 新 wasm 与现有 `occt-wasm.js` 不匹配 / 文件损坏 / 浏览器不支持 WASM SIMD+tail-call+异常处理 | 用官方文件对照：`node scripts/verify_occt_wasm.mjs <你的.wasm>` 看能否加载；同时替换配套 `occt-wasm.js`；或换回官方文件 |
| 提示其它转换错误 | 构建时改了 OCCT 行为/几何结果 | 看浏览器控制台 `STEP 转换失败:` 的详细 error；用 `node scripts/verify_occt_wasm.mjs <wasm> --step <样本>` 复现 |
| 替换后还是旧行为 | 替换了错误目录（另有副本/端口/旧解压目录）；HTTP 缓存（GitHub Pages ≤10 分钟，或自建服务器设了长缓存） | 确认路径；强制刷新（Ctrl+F5）；本地用 `node serve.js` 或 EXE 时均为 `no-store`，刷新即生效 |
| STL 导入/其它计算器是否受影响 | 不受影响（不加载 WASM） | — |

## 7. 相关文件

- 构建说明：[OCCT_WASM_BUILD.md](OCCT_WASM_BUILD.md)
- 对应源码归档与校验：[`third_party/occt/README.md`](../../third_party/occt/README.md)、[`third_party/occt-wasm/README.md`](../../third_party/occt-wasm/README.md)
- 许可证与第三方声明：[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)、[THIRD_PARTY_MANIFEST.md](../../THIRD_PARTY_MANIFEST.md)、[third-party-notices.html](../../third-party-notices.html)
- 自检脚本：[`scripts/verify_occt_wasm.mjs`](../../scripts/verify_occt_wasm.mjs)
