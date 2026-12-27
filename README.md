# Casting Toolbox

**A lightweight, practical, open-source toolkit for casting process engineering.**
Lightweight open-source casting process engineering toolkit — fully offline, free, MIT licensed.

> 🔩 Works on Windows / Android / any modern browser · 🌐 Chinese & English UI · 📴 No network, no account, no data upload

**Version 2.3.0** (previous release: v2.1.0) · See [RELEASE_NOTES.md](RELEASE_NOTES.md) for the V2.3 changes and important disclosures.

---

# English

## What is Casting Toolbox?

Casting Toolbox is a lightweight, practical, and open-source toolkit for **casting process engineering**. It is built for the questions a foundry engineer answers every day: how long to pour, how big the choke area is, how large the riser must be, what yield to expect, how much shrinkage to allow, how much machining stock to leave, and whether the part is even castable.

It focuses on the **20% of problems that come up 80% of the time** (80/20 principle). It deliberately is **not** a CAE package — there is no finite element solver, no CFD, no AI auto-design.

**Privacy:** every calculation runs locally in your browser or on your machine. Nothing is uploaded, no account is required, and the app works with the network cable unplugged.

## Core Features

| Feature | What it does |
|---|---|
| **Casting Processability** | Minimum wall, critical wall, fillets, draft angle, minimum castable hole — by material / size / batch |
| **STL / STEP Import** | Import an **STL** for local geometry analysis (envelope, volume, surface area, weight, wall-thickness distribution, hotspot detection). Optionally import **STEP/STP** — converted to STL locally in a browser Worker with `occt-wasm` (WASM; normal/fine tessellation presets, cancellable, error messages; no upload) |
| **Riser Design** | Hotspot modulus Mc, riser shape library, feeding efficiency, riser neck; riser size solved from the target modulus Mr = 1.2 × Mc; optional **riser-volume feeding check** (η·Vr ≥ ε·(Vc+Vr), information only, per-hotspot Vc); if no hotspot is detected and no manual Mc is entered, automatic riser sizing is **blocked** instead of guessing |
| **Gating System Design** | Dietert pouring time, Osann choke area, sprue / runner / ingate sizing, vent area, velocity & venting checks; optional **filter** (fv −0.1) and **custom gating ratio**; Campbell simplified quick-calculation and vertical molding line (DISA) are separate calculators |
| **Casting Yield** | Estimated yield range by product / process / material, then measured yield → liquid metal weight per part and per mold |
| **Linear Shrinkage** | Per-direction shrinkage recommendation and pattern allowance |
| **Machining Allowance** | GB/T 42124.3-2025 allowance lookup (RMAG grades, superseding GB/T 6414), top-face grading |
| **Dimensional Tolerance** | GB/T 42124.3-2025 CT / DCTG 1–16 lookup |
| **Chill Calculation** | External / internal chill sizing, failure warnings, placement rules |
| **Charge Makeup** | Grade → automatic charge mix → live composition balance → makeup suggestions |
| **Shakeout Time** | In-mold cooling range and shakeout temperature target |
| **3D Sand Mold Clearance** | Clearance and minimum mold wall for 3D-printed sand molds |
| **Casting Principles · Campbell's Ten Rules** | The ten rules across metal quality → filling → solidification → cooling: mechanism · key parameters · consequences of violation · check points (reference) |
| **Defect Finder** | Find defects by name / alias / symptom — GB/T 5611 eight categories, features, causes, remedies, standards |
| **Case Reference** | Engineering case, failure, diagnostic and shop-floor tip records (reference only — not calculator input) |
| **Engineering Reference** | **180** traceable knowledge cards (materials, raw materials, process & charge, defects, equipment, plus reference cards and case records) with source/evidence status and confidence level |

15 calculators in total, grouped by the process design flow — plus a built-in knowledge base of **180 cards**, each with its source (book / chapter) and a confidence level.

## STL / STEP Process Design Center

The design center is the main work entry: import a casting and the tool walks the process chain with you.

```
STL or STEP/STP (optional local conversion → STL)
 ↓   Geometry analysis        envelope · volume · area · weight · wall thickness
 ↓   Casting processability   detected signals vs. engineering references
 ↓   Riser design             hotspot Mc → riser size → modulus & volume check (information only)
 ↓   Gating system design     classic method, or Campbell simplified mode (separate results)
 ↓   Yield / Shrinkage / Machining allowance
```

* **3D view** — solid / wireframe / transparent, view presets, model auto-centred; hotspots are marked in 3D with size-adaptive display markers and linked both ways with the hotspot list.
* **Every automatic value is traceable** — each parameter carries a source badge (🟢 STL-derived · 🟡 user input/default · 🔵 calculated · 🟠 user override). Overriding an automatic value keeps the original and offers one-click restore (↺).
* **Every standalone calculator works without an STL** — open any calculator directly; the 3D Design Center is the guided STL workflow.
* **Campbell mode is an engineering simplification** — the Campbell calculation is a simplified quick-calculation inspired by Campbell's rules (fixed target ratio 1:1:4; sprue/runner/ingate engineering defaults), **not** a full reproduction of Campbell's method and not a numerical simulation. Campbell results are kept separate from classic gating results and are not mixed into classic checks.
* **Nothing is hidden** — when the analysis cannot produce a reliable result the tool says so and blocks the automatic recommendation instead of guessing.

## Platforms

| Platform | How | Notes |
|---|---|---|
| **Windows** | Portable `CastingToolbox.exe` (Node SEA) + static files, in a portable ZIP | No installation, no admin rights; double-click to start and the browser opens |
| **Android** | Modern browser | No APK in this release; the current web UI runs locally in a modern Android browser |
| **Web / source** | Plain static files + a local Node server (`start.bat` / `node serve.js`) | Any modern browser; no build step required |

**Browser notes for STEP/STP import:** the optional converter is a WebAssembly Worker (`occt-wasm` 5.24.1). It requires a recent browser with WebAssembly SIMD, tail calls and exception handling (developed and tested on Microsoft Edge / Chromium in headless automated tests). The WASM is only loaded when a STEP/STP file is chosen; first use loads about 21 MB of WASM from local files. Large STEP files need substantial memory (a 53.6 MB STEP sample peaked at roughly 2.7 GB during development tests); low-memory devices and Android were not systematically validated. Plain STL import does not use the WASM converter.

## Engineering Philosophy

> **Simple enough to use, practical enough for engineering work.**

Casting Toolbox is designed as an **engineering aid**, not a replacement for professional CAE simulation software. It gives you a defensible starting number and shows where that number came from, so you can review it against your own process instead of starting from a blank page.

Where public data is uncertain, the tool says so. Where a standard gives a range, the tool prints the range instead of pretending to a single exact value.

## Reliability & Disclaimer

Please read this before using the numbers in production:

* **Some results are empirical engineering references.** Yield ranges, feeding efficiencies, neck coefficients and several processability values are industry experience values, not standard-mandated numbers. They are labelled as such in the UI.
  * **Aluminium default yield 65% (Campbell product-weight share):** this is a project default adopted in V2.3 for the simplified Campbell mode. It is **below** the material reference range shown for aluminium (70–90%) and is not a universal material constant — review and override it with plant data where needed. See `RELEASE_NOTES.md`.
  * **Campbell engineering defaults:** fixed target ratio 1:1:4, sprue slot internal 4:1 aspect / minimum thickness 5 mm / top ×√1.20, ingestion thickness max(3, 0.5 × local wall) are project defaults or engineering references, not universal rules of the original Campbell method.
* **STL analysis has limitations.** Wall-thickness and hotspot detection are mesh-sampling based. Thin features, complex structures or large models may fall outside the sampling resolution — the tool reports this rather than hiding it, but the limits are real. A uniform-wall plateau filter (V2.3) reduces spurious peaks on uniform walls; it is an empirical post-filter and does not turn geometric hotspots into validated shrinkage predictions.
* **STEP/STP conversion has limitations.** It converts solid geometry to a triangulated STL with a chosen tessellation preset (normal/fine); it is not a CAD repair tool. Conversion accuracy and memory use depend on file size and geometry.
* **Final process decisions require engineering verification.** Always review the recommended riser, gating and allowance values against your own pattern design, melting practice and production data. The software is not a substitute for a professional casting simulation or a full process design review.
* **Validate against production data where appropriate.** First-article trials and your plant's measured yield should always override the built-in reference values.
* The tool is provided **"as is"**; the author accepts no liability for its correctness or for any consequence of its use.

## Installation

**Windows (portable)** — download `CastingToolbox-v2.3.0-win64.zip`, unzip anywhere, run `CastingToolbox.exe`. The browser opens automatically. To stop the server, close its console window.

**Android (APK)** — V2.3.0 is not distributed as an Android APK. The last published APK is v1.0.0 and does not include the V2.x UI and features; the current web UI can be used in a modern Android browser.

**Source / development** — requires Node.js 18+ (release verification used Node.js 24.18.0):

```bash
npm ci                    # install the two dev-only test dependencies from package-lock.json
npm start                 # start the local server → http://localhost:8090/
npm test                  # Node regression suite (see tests/FIXTURES.md: large/real fixtures are
                          # not in the repo — affected tests skip, not fail)
npm run validate          # knowledge base JSON validation
npm run audit:release     # read-only release readiness check (source tree)
npm run qa                # static cross-reference + browser sweep
node scripts/browser_step310_test.mjs # STEP/STP end-to-end (needs external sample files; see tests/FIXTURES.md)
node scripts/verify_occt_wasm.mjs     # minimal OCCT WASM self-check (default: vendor/occt-wasm/occt-wasm.wasm; or pass a wasm path)
```

## License

MIT License (see [LICENSE](LICENSE)). The MIT licence permits use, copy, modify, merge, publish, distribute, sublicense and sale. If you distribute the software or a modified version, keep the copyright notice and this permission notice in copies or substantial portions (do not remove or alter the copyright and author notice). There are no additional restrictions beyond the MIT licence.

## Third-party components

The project's own source code is MIT-licensed. The product also distributes third-party
components under their own terms:

* **Optional STEP/STP import:** `occt-wasm` 5.24.1, Open CASCADE Technology (OCCT) and RapidJSON.
  The compiled WASM is distributed under LGPL-2.1-only WITH OCCT-exception-1.0; the
  wrapper/tooling is MIT OR Apache-2.0.
* **Existing rendering libraries:** three.js r160, OrbitControls, STLLoader and
  three-mesh-bvh 0.9.13 — all MIT (unmodified upstream files, verified byte-identical).
* **Windows EXE runtime:** Node.js v24.18.0 SEA runtime (MIT; its LICENSE file includes
  bundled-dependency notices).
* **Emscripten-generated glue:** `vendor/occt-wasm/occt-wasm.js` (emsdk 5.0.3) — licence text
  in `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`.

**Corresponding source, rebuild and replacement:**

* OCCT 8.0 corresponding source (commit `a9620f61…`) is archived at
  `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`
  (45,204,102 B, 35,453 files, SHA-256 `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365`; see `third_party/occt/README.md` and
  `third_party/occt/SHA256SUMS.txt`); occt-wasm 5.24.1 source is archived at
  `third_party/occt-wasm/` and RapidJSON 1.1.0 + the upstream patch at
  `third_party/rapidjson/`. The large OCCT source archive is kept out of the Windows runtime ZIP.
* Build from source: [docs/THIRD_PARTY/OCCT_WASM_BUILD.md](docs/THIRD_PARTY/OCCT_WASM_BUILD.md).
* **Replacing the OCCT WASM with your own build:**
  [docs/THIRD_PARTY/OCCT_WASM_REPLACE.md](docs/THIRD_PARTY/OCCT_WASM_REPLACE.md) — overwrite
  `vendor/occt-wasm/occt-wasm.wasm` (the EXE does not embed the WASM; there is no
  hash/signature/version check; local servers send `no-store`) and run
  `node scripts/verify_occt_wasm.mjs`. The About page (collapsible OCCT section) and a
  one-time lightweight notice after the first successful STEP/STP import link to these documents.

Exact versions, source locations and licence texts: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md),
[THIRD_PARTY_MANIFEST.md](THIRD_PARTY_MANIFEST.md), the readable
[third-party-notices.html](third-party-notices.html) page, `vendor/occt-wasm/`, `vendor/LICENSES/`,
`third_party/` and `docs/THIRD_PARTY/`. **This is a provenance record, not a legal conclusion.
Professional legal review of the licence terms (in particular the scope of the OCCT exception
and LGPL obligations) is still pending; the maintainer must complete that review before a
public release.**

## Author

**感谢每一天的生活** · 320451242@QQ.COM · THEZHAZHE@gmail.com · QQ group 1106396422
Bug reports and data corrections are welcome — please open a GitHub Issue or send an email.

---
---

# 中文

## 项目介绍

Casting Toolbox 是一个**轻量、实用、开源的铸造工艺工程工具箱**。它面向铸造工程师每天都要回答的问题：浇多长时间、阻流截面多大、冒口要做多大、出品率大概多少、放多少缩尺、留多少加工余量、这个件到底能不能铸出来。

只解决**每天最常遇到的 20% 问题**（80/20 原则），**不做**有限元、不做 CFD、不做 AI 自动设计。

**隐私承诺**：所有计算都在本机完成，不经过任何服务器，无需联网，数据不出本机，也不需要注册账号。

**当前版本 2.3.0**（上一正式版 v2.1.0）· V2.3 的变化与重要披露见 [RELEASE_NOTES.md](RELEASE_NOTES.md)。

## 核心功能

| 功能 | 说明 |
|---|---|
| **铸件结构工艺性** | 最小壁厚 · 临界壁厚 · 铸造圆角 · 拔模斜度 · 最小铸孔（按材质/尺寸/批量） |
| **STL / STEP 导入** | 导入 **STL**：本地解析外形尺寸 · 体积 · 表面积 · 重量 · 壁厚分布 · 热节检测。可选导入 **STEP/STP**：在浏览器 Worker 内用 `occt-wasm`（WASM）本地转换为 STL（标准/精细两档精度、可取消、错误提示明确；不上传） |
| **冒口设计** | 热节模数 Mc · 冒口形状库 · 补缩效率 · 冒口颈 · 按目标模数 Mr = 1.2 × Mc 反求尺寸；可选**冒口体积补缩校核**（η·Vr ≥ ε·(Vc+Vr)，仅提示，逐热节独立 Vc）；无热结且未填人工 Mc 时**阻断**自动冒口，不再用主体壁厚÷2 兜底 |
| **浇注系统设计** | Dietert 浇注时间 · 奥赞阻流截面 · 直/横/内浇道 · 排气面积 · 流速与排气校核；可选**过滤网**（fv −0.1）与**自定义浇注比例**；Campbell 简化速算、垂直造型线（DISA）为独立计算器 |
| **出品率** | 按 产品/工艺/材质 给预估区间 → 现场实测出品率 → 单件与一模铁液重量 |
| **线收缩率** | 按方向推荐收缩率与放尺量 |
| **加工余量** | GB/T 42124.3-2025（RMAG 等级，代替 GB/T 6414）· 顶面分级 |
| **尺寸公差** | GB/T 42124.3-2025 CT / DCTG 1~16 查询 |
| **冷铁计算** | 外冷铁/内冷铁尺寸 · 失效提醒 · 布置规则 |
| **熔炼加料** | 选牌号 → 自动配比 → 实时成分平衡 → 补料建议 |
| **开箱时间** | 型内冷却时间范围与开箱温度目标 |
| **3D 砂型吃砂量** | 3D 打印砂型吃砂量与砂型最小壁厚 |
| **铸造原则 · Campbell 十规则** | 金属液质量 → 充型 → 凝固 → 冷却 四阶段十规则全景：机理 · 关键参数 · 违反后果 · 检查要点（展示型） |
| **缺陷查找** | 按缺陷名/俗称/症状查：GB/T 5611 八大类 · 特征 · 原因 · 对策 · 标准 |
| **案例参考** | 工程案例 / 失败经验 / 诊断过程 / 现场技巧记录（仅作参考，不作为计算器输入） |
| **工程参考** | **180 张**可追溯知识卡片（材料/原辅材料/工艺与配料/缺陷/设备 + 参考卡与案例），每条带来源/证据状态与置信度 |

共 **15 个计算器**，按工艺设计流程分组；内置 **180 张知识卡片**，每条保留出处（书/章）与置信度。

## STL / STEP 工艺设计中心

设计中心是主要工作入口：导入铸件，工具陪你走完整条工艺链。

```
STL 或 STEP/STP（可选，本地转换 → STL）
 ↓   几何分析        外形尺寸 · 体积 · 表面积 · 重量 · 壁厚
 ↓   铸件结构工艺性   检测信号 与 工程参考 分开给
 ↓   冒口设计        热节 Mc → 按目标模数 Mr = 1.2 × Mc 反求冒口尺寸 → 体积补缩校核（仅提示）
 ↓   浇注系统设计     经典方法，或 Campbell 简化速算模式（结果与经典隔离）
 ↓   出品率 / 线收缩率 / 加工余量
```

* **3D 视图**：实体/线框/透明，视角预设，模型自动居中；热结在 3D 中以自适应尺寸标记，与热结列表双向联动。
* **每一个自动值都可追溯**：参数带来源徽章（🟢 STL 自动 · 🟡 用户输入/默认 · 🔵 自动计算 · 🟠 用户修改）；覆盖自动值时保留原值，可一键恢复（↺）。
* **独立计算器无需 STL**：可直接打开任意计算器；工艺设计中心是导入 STL 的完整工作流。
* **Campbell 模式是工程简化速算**：受 Campbell 思想启发的简化速算（固定目标比例 1:1:4；直/横/内浇道采用项目工程默认值），**不是**原著完整方法的复现，也不是数值模拟；Campbell 结果与经典浇注系统结果隔离，不混用。
* **不猜、不装**：分析给不出可靠结果时如实说明并阻止自动建议，而不是编一个数。

## 平台

| 平台 | 形式 | 说明 |
|---|---|---|
| **Windows** | 便携版 `CastingToolbox.exe`（Node SEA）+ 静态资源，打包为便携 ZIP | 免安装、免管理员权限；双击启动并自动打开浏览器 |
| **Android** | 现代浏览器 | 本版不提供 APK；当前网页版可在现代 Android 浏览器中本地运行 |
| **Web / 源码** | 静态文件 + 本地 Node 服务器（`start.bat` / `node serve.js`） | 任意现代浏览器，无需构建 |

**STEP/STP 导入的浏览器要求**：可选转换器是 WebAssembly Worker（`occt-wasm` 5.24.1），需要支持 WebAssembly SIMD、尾调用与异常处理的较新浏览器（开发与自动化测试使用 Microsoft Edge / Chromium 无头环境）。只有选择 STEP/STP 文件时才会加载 WASM；首次使用会从本地文件加载约 21 MB 的 WASM。大文件需要较多内存（开发测试中 53.6 MB 的 STEP 样本峰值约 2.7 GB）；低内存设备与 Android 未系统验证。纯 STL 导入不使用该 WASM 转换器。

## 工程理念

> **简单到能用，实用到能干工程。**

Casting Toolbox 的定位是**工程辅助工具**，不是专业 CAE 仿真软件的替代品。它给你一个有依据的起点数字，并告诉你这个数字是怎么来的，让你能结合本厂工艺复核，而不是从一张白纸开始。

公开数据不确定的地方，工具会明说；标准给的是区间，工具就打印区间，不假装成一个精确值。

## 可靠性说明

在生产中使用这些数字之前，请先读这一段：

* **部分结果是工程经验参考值**：出品率区间、补缩效率、冒口颈系数以及若干结构工艺性数值属于行业经验值，不是标准强制条文——界面上都按"工程参考"标注。
  * **铝合金默认出品率 65%（Campbell 产品重量占比口径）**：这是 V2.3 简化 Campbell 模式采用的项目默认值，**低于**材料表给出的铝合金参考区间（70~90%），不是通用材料常数；请结合本厂数据复核并在需要时覆盖。详见 `RELEASE_NOTES.md`。
  * **Campbell 工程默认值**：固定目标比例 1:1:4、直浇道长条形内部 4:1 宽厚比 / 最小厚 5 mm / 顶部 ×√1.20、内浇口厚度 max(3, 局部壁厚×0.5) 等为项目工程默认或参考，不是 Campbell 原著的统一规定。
* **STL 分析有局限**：壁厚与热结检测基于网格采样，薄特征、复杂结构或大模型可能超出采样分辨率。工具会如实报告这种情况，但局限本身是真实存在的。V2.3 的均匀壁厚平台过滤是经验性后处理，用于减少均匀壁上的伪峰，不把几何热结变成经过验证的缩松预测。
* **STEP/STP 转换有局限**：它只把实体几何三角化为 STL（标准/精细档），不是 CAD 修复工具；转换精度与内存取决于文件大小与几何形状。
* **最终工艺决定必须经工程校核**：推荐的冒口/浇注/余量数值，请结合本厂模具设计、熔炼工艺与生产数据复核。本软件不能替代专业铸造数值模拟或完整工艺设计评审。
* **能用实测数据就用实测数据**：首件试制与本厂实测出品率，永远优先于软件内置的参考值。
* 本工具按**"现状"**提供，作者不对其正确性或任何使用后果承担责任。

## 安装

**Windows（便携版）**——下载 `CastingToolbox-v2.3.0-win64.zip`，解压到任意目录，双击 `CastingToolbox.exe`，浏览器会自动打开。关闭它弹出的控制台窗口即停止服务。

**Android（APK）**——V2.3.0 本次不发布 Android APK；最后一个 APK 为 v1.0.0，不包含 V2.x 界面与功能。当前网页版可在现代 Android 浏览器中使用。

**源码 / 开发**——需要 Node.js 18+（发布验证使用 Node.js 24.18.0）：

```bash
npm ci                    # 按 package-lock.json 安装两个仅测试用的开发依赖
npm start                 # 启动本地服务器 → http://localhost:8090/
npm test                  # Node 回归测试（大件/真实夹具不在仓库里，见 tests/FIXTURES.md：
                          #   引用到它们的测试会**跳过而不是失败**）
npm run validate          # 知识库 JSON 领域校验
npm run audit:release     # 只读发布自检（源码树）
npm run qa                # 静态交叉引用 + 浏览器全巡检
node scripts/browser_step310_test.mjs # STEP/STP 端到端（需要仓库外样本，见 tests/FIXTURES.md）
node scripts/verify_occt_wasm.mjs     # OCCT WASM 最小自检（默认 vendor/occt-wasm/occt-wasm.wasm；也可传入自定义 wasm）
```

## 许可

MIT License（见 [LICENSE](LICENSE)）。MIT 许可允许使用、复制、修改、合并、发布、分发、再许可及销售。分发本软件或其修改版本时，请在副本或实质部分中保留版权声明与本许可声明（禁止删除或篡改版权与作者署名）。除 MIT 许可外无额外限制。

## 第三方组件

项目自身代码采用 MIT 许可。产品中还分发以下第三方组件（各自保留原有许可证）：

* **可选 STEP/STP 导入**：`occt-wasm` 5.24.1、Open CASCADE Technology（OCCT）和 RapidJSON；其中编译出的 WASM 采用 LGPL-2.1-only WITH OCCT-exception-1.0，包装/工具采用 MIT OR Apache-2.0。
* **既有渲染依赖**：three.js r160、OrbitControls、STLLoader、three-mesh-bvh 0.9.13 —— 均为 MIT（与上游 npm 包逐字节一致，无修改）。
* **Windows EXE 运行时**：Node.js v24.18.0 SEA 运行时（MIT；其 LICENSE 文件含捆绑依赖通知）。
* **Emscripten 生成的胶水**：`vendor/occt-wasm/occt-wasm.js`（emsdk 5.0.3）——许可证文本见 `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`。

**对应源码、重建与替换：**

* OCCT 8.0 对应源码（commit `a9620f61…`）归档在 `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（45,204,102 B，35,453 个文件，SHA-256 `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365`；说明与校验见 `third_party/occt/README.md`、`third_party/occt/SHA256SUMS.txt`）；occt-wasm 5.24.1 源码归档在 `third_party/occt-wasm/`；RapidJSON 1.1.0 上游 tarball 与补丁在 `third_party/rapidjson/`。大体积 OCCT 源码归档不放入 Windows 运行 ZIP。
* 构建说明：[docs/THIRD_PARTY/OCCT_WASM_BUILD.md](docs/THIRD_PARTY/OCCT_WASM_BUILD.md)。
* **替换为自行构建的 OCCT WASM：** [docs/THIRD_PARTY/OCCT_WASM_REPLACE.md](docs/THIRD_PARTY/OCCT_WASM_REPLACE.md) —— 覆盖 `vendor/occt-wasm/occt-wasm.wasm`（EXE 不内嵌 WASM；无哈希/签名/版本校验；本地服务器 `no-store`），并用 `node scripts/verify_occt_wasm.mjs` 自检。关于页（OCCT 折叠区）与 STEP/STP 首次成功导入后的轻量提示提供上述文档入口。

准确版本、源码位置和许可证文本见
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)、
[THIRD_PARTY_MANIFEST.md](THIRD_PARTY_MANIFEST.md)、可读的
[third-party-notices.html](third-party-notices.html)、`vendor/occt-wasm/`、`vendor/LICENSES/`、
`third_party/` 与 `docs/THIRD_PARTY/`。**本声明是来源记录，不构成法律结论；许可证条款适用的专业法律审查
（尤其是 OCCT exception 的适用范围与 LGPL 义务）仍待法律确认，正式公开发布前仍需由维护者取得专业法律意见。**

## 作者

**感谢每一天的生活** · 320451242@QQ.COM · THEZHAZHE@gmail.com · QQ 群 1106396422
发现 bug 或数据问题，欢迎提 GitHub Issue 或发邮件。
