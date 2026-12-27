# 测试夹具说明（哪些不入库、怎么补）

本仓库**不包含**下列两类测试夹具，这不是漏打包，是刻意的：

| 类别 | 文件 | 为什么不入库 |
|---|---|---|
| 程序生成的大件 STL | `tests/golden/largeThin.stl`(168MB) · `largeThinThick.stl`(141MB) · `thinShell.stl` · `adjacentSplit.stl` · `hollowThickRing.stl` · `mildThick.stl` · `adjacentMerge.stl` · `lShape.stl` · `twoThick.stl` · `thickOnThin.stl` · `longBar.stl` | 合计 1.4GB，单件超过 GitHub 单文件 100MB 硬上限；而且它们是**程序生成物**，可一条命令再生 |
| 真实产品模具模型 | `tests/real-stl/ALR2510*.stl` · `ALHR4510*.stl` · `HR4012*.stl` | 作者真实产品的几何，不适合公开 |
| 工程级生成模型 | `tests/engineering-generated/models/` · `phase15/data/`（858MB） | 同样是程序生成物（`gen_engineering.mjs`），体积过大 |

**行为**：缺失时，引用到它们的测试文件会被 `tests/runner.mjs` **跳过（不是失败）**，
输出一行 `⏭ … 跳过（缺 N 个夹具）`，汇总行会注明跳过数量。其余测试照常运行。

**补回来**：

```bash
node scripts/gen_v2_golden.mjs                          # 重新生成 tests/golden 下的全部大件（确定性）
node tests/engineering-generated/gen_engineering.mjs    # 重新生成工程级模型（models/ 与 phase15/data/）
# 真实件模型：把你自己的 STL 放进 tests/real-stl/，文件名对齐引用即可
node tests/runner.mjs                   # 再跑一次，跳过的文件会自动恢复执行
```

`tests/golden` 里的小件（`cube50.stl` / `plate20.stl` / `cylinder100.stl` / `tube_wall10.stl`，合计 <0.2MB）
**是入库的**，所以大部分测试开箱即可运行。

## 运行 npm test 的环境前置（任务 359 补齐）

- **Node 依赖**：`js/engine/*` 以裸说明符 `import 'three'` / `import 'three-mesh-bvh'` 引入渲染库（浏览器里由 `index.html` 的 importmap 指向 `./vendor/`；Node 里由 node_modules 解析）。这两个**仅测试用**的开发依赖已声明在 `package.json` 的 `devDependencies`（`three@0.160.0`、`three-mesh-bvh@0.9.13`，与 `vendor/` 下文件逐字节一致）并锁定在 `package-lock.json`。
  新克隆先执行 `npm ci`（需要 Node.js 18+；发布验证用 Node.js 24.18.0），再 `npm test`。不运行 Node 测试时不需要安装它们。
- **AndroidManifest**：`tests/phase73_test.mjs` / `tests/phase98_test.mjs` 读取的是**入库**的 `android/AndroidManifest.xml`（versionName 必须等于 `js/version.js` 的 VERSION）。本地 `dist/apk/project/AndroidManifest.xml` 被 `.gitignore` 忽略，仅供 APK 构建使用，修改版本时要保持同值。
- **浏览器测试**（`scripts/browser_*.mjs`，不进 `npm test`）：需要本机 Edge（`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`）与本地服务器（多数脚本会在 8090 不可达时自行启动 `serve.js`）；截图/profile 写到 `screenshots/`、`_edge_*/`（均被忽略）。`scripts/browser_step310_test.mjs`（STEP/STP 端到端，真实 occt-wasm 转换）**需要仓库外样本目录** `D:\CDXProject\CastingResearch\StepToStl309\samples`（`ALR3050S.STEP`、`boss-plate-generated.stp`、`s1-c5-214.stp`、`as1_pe_203.stp`、`corrupt.step`），并会把结果写入 `tests/experiments/out/browser_step310.json`（被忽略）；缺少样本时该脚本不能运行，不属于 `npm test` 的可复现范围。
- **已知会写文件的测试**：`tests/phase47_test.mjs` 会重写 `docs/_p47/pour_time_matrix.csv`（已入库、内容确定性）；其余 Node 测试只读。
- **历史独立脚本**：`tests/hotspot_v2_test.mjs` 为性能门禁（8 秒阈值），在 runner 中作为独立脚本自报结果、不计入功能通过/失败统计，详见测试报告。
