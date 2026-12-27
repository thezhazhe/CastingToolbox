# Casting Toolbox v2.3.0

**A lightweight, practical, open-source toolkit for casting process engineering.**
轻量、实用、开源的铸造工艺工程工具箱 —— 完全离线 · 免费 · MIT。

V2.3.0 release (previous release: v2.1.0; there was no separate v2.2 release). V2.3.0 正式版（上一版 v2.1.0；没有单独的 v2.2 正式发布）。

---

## English

### Highlights

- **Optional STEP/STP import (local, offline)** — STEP/STP solids are converted to STL in a browser Web Worker with `occt-wasm` 5.24.1 (WASM); normal/fine tessellation presets, progress stages, cancel, explicit errors (empty assembly / no valid solid / corrupt file) and old-model protection. STL import does not load the WASM converter. STEP assets are loaded only on demand and never uploaded.
- **Campbell simplified gating calculation — updated and integrated** — the standalone Campbell calculator and the Design Center Campbell mode share one core (`runCampbellGating`). The Design Center can run classic gating or Campbell mode; Campbell results are kept separate from classic results (not mixed into classic validity checks or yield ledgers). Total weight can be computed by Method A (designed riser weight) or Method B (product-weight share). Fixed target ratio 1:1:4; sprue default slot (internal 4:1 aspect, minimum thickness 5 mm, 1 mm ceiling bottom, top derived by √1.20); runner follows the sprue shape by default (trapezoid/circle); ingate thickness `max(3, 0.5 × local wall)`, length `max(5, ceil5(target area / thickness))`.
- **Riser design additions** — optional riser-volume feeding check `η·Vr ≥ ε·(Vc + Vr)` (information only; never changes the riser size); per-hotspot `Vc` for multi-hotspot projects (no copying/averaging across hotspots); riser weight helper for Campbell (`weightKg = Vr × ρ / 10⁶`); **NO_HOTSPOT blocking** (when no hotspot is detected and no manual Mc is entered, automatic riser sizing is blocked instead of using wall thickness ÷ 2).
- **Classic gating additions** — optional filter (fv − 0.1) and custom gating ratio presets, shown separately from the default 1:2:2 ratio.
- **Hotspot analysis & display** — display sizes of hotspot markers/labels adapt to model size and screen pixels (display layer only; calculation data unchanged); a uniform-wall plateau post-filter (G1) reduces spurious peaks on uniform wall plates.
- **Knowledge base & engineering cases** — 180 traceable knowledge cards (172 previous + 3 reference cards + 2 basic concept/design cards + 3 case records), with a type registry (`data/_schema/types.json`) and source registry (`data/_sources/sources.json`); source/evidence status fields added to cards; new Case Reference section under Calculators.
- **Design Center & UI** — Design Center result layout and parameter panel simplified; new Campbell results layout; shared UI readability/accessibility pass (contrast tokens, minimum functional text size 11.4 px, single-line status badge on mobile, larger fold hit areas, charge page mobile material selects, Design Center results readability).
- **Guide, About, Support** — a separate 24-chapter user guide (A–H core chapters + Design Center + 15 calculators, with formulas, limits and FAQ); About window now includes feedback channels (GitHub Issues, email, QQ group, WeChat official account); Support & Resources page shows both Alipay and the real WeChat donation QR code (240×240 boxes, click to zoom, fallback text on load failure).
- **Campbell reference diagrams** — two engineering reference figures added to the shared figure set (bottom-gating system overview; offset sprue cup structure), shown in Campbell results with a clear boundary statement.

### Important changes and disclosures (please read)

1. **NO_HOTSPOT behaviour (task 299):** when the hotspot analysis returns no hotspot and the user has not entered a manual Mc, the automatic riser recommendation is **blocked** (no silent fallback to `body wall ÷ 2`). Enter a manual Mc or adjust the model to proceed. The old `wallHot` automatic fallback is no longer used for sizing.
2. **Default design Mc selection (task 301 A1):** the default main-design Mc is now the **largest design modulus** among the accepted hotspots (0.1 mm), instead of the first peak in peak order. For some models the default Mc / riser D/H therefore become larger. Examples recorded in the task-301 report: T-shape 12.8 → 14.0, double boss 14.6 → 15.4, HR4012 14.8 → 17.2, ALR2510 2.7 → 3.0, ALR3050S D10/H10 → D11/H11 (volume about +33%). Please re-check existing projects when comparing with older versions.
3. **New-model cleanup (task 301 B2):** when a new STL is parsed successfully, the previous manual Mc (including legacy `wallHot` user values) is cleared before the old model is replaced, so a manual Mc from model A is not carried over to model B. Reopening/reloading a project does not clear manual Mc.
4. **Campbell calculation rewritten (tasks 343/344):** the old average-flow × 1.95 factor, velocity check and automatic enlargement were removed. `W_total` is computed by Method A or B; pouring time `t = calc_t(material, W_product, main wall)` always uses the product weight only; `G = K × W_total / t`; fixed target ratio 1:1:4; actual areas are recalculated from final geometry. **Aluminium default yield 65%** (product-weight share) is a project default adopted in this version and is **below** the material reference range (70–90%); treat it as an engineering default and override with plant data when needed. The classic gating material default `y_sug` values were also adjusted: grey iron 75→80, ductile iron 65→70, cast steel 58→63, aluminium 80→65, copper 62→67 (y_min/y_max reference ranges unchanged).
5. **Campbell boundary:** the Campbell calculation is a **simplified engineering quick calculation inspired by Campbell's rules**, not a complete reproduction of the original method and not a numerical simulation. The fixed 1:1:4 target ratio, sprue 4:1/5 mm/√1.20, ingate rules and other constants are project engineering defaults or references. Campbell results are displayed separately from classic gating results.
6. **Riser volume check:** `η·Vr ≥ ε·(Vc + Vr)` is an optional information check; failing it only shows a warning and does **not** change the riser dimensions or modulus result. `Vc` is the casting region volume entered by the user for that riser — not the automatically detected hotspot region volume. `η` values (15/15/20/15/67%) and `ε` values (grey iron 2%, ductile iron 3%, cast steel/Al/Cu 4.5%) are project parameters; 67% for insulated risers is a project empirical efficiency.
7. **Uniform-wall plateau filter (G1, task 350):** an empirical post-filter on the hotspot candidate list (thresholds 0.67/0.01/1.10/50 samples). It reduces false peaks on uniform walls; it does not change the detection modulus `M_detect = min(V/A, d/3)` or turn geometric hotspots into validated shrinkage predictions. G2 (region representative point) research is **not** enabled.
8. **Hotspot display scaling (task 348):** only the 3D display size/position/materials of hotspot markers and labels changed; calculation data is unchanged.
9. **Engineering estimates vs simulation:** the software is an engineering aid (not CAE) — it has no finite element solver, no CFD and no automatic process design. Empirical ranges, feeding efficiencies, yield defaults and processability values are engineering references, not standard-mandated constants; final decisions require engineering verification and plant trials.
10. **STEP/STP limitations:** conversion uses `occt-wasm` 5.24.1 compiled with WASM SIMD / tail calls / exception handling; use a recent Edge/Chromium class browser. First use loads about 21 MB of WASM. Large files need a lot of memory (a 53.6 MB STEP sample peaked around 2.7 GB in development tests); low-memory devices and Android were not systematically validated. Firefox/Safari are not systematically verified for STEP import.
11. **Donation QR codes:** the WeChat QR code is the author's real payment QR image; automated tests verified display/zoom/fallback, but scanning with a real phone has not been performed in the automated test environment.
12. **UI screenshots/labels:** simplified Campbell/Design Center copy per tasks 346/347; English UI re-rendering is provided for the core tools; some non-core tools remain Chinese-only in English mode (pre-existing behaviour).
13. **Windows EXE:** the release EXE is unsigned; SmartScreen/antivirus prompts are possible. There is no installer and no Android APK in this release.

### Downloads

| File | Platform | Notes |
|---|---|---|
| `CastingToolbox-v2.3.0-win64.zip` | Windows x64 | Portable — unzip anywhere and run `CastingToolbox.exe`; no installation or admin rights. This Release also attaches the standalone `CastingToolbox-v2.3.0-win64.exe` and the three corresponding-source archives (`occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`, `occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`, `rapidjson-v1.1.0.tar.gz`). |

No Android APK in this release. 本次未提供 Android APK。

### Licence and third-party status

The project's own code is MIT-licensed (see `LICENSE`). The optional STEP/STP import distributes `occt-wasm` 5.24.1 (wrapper/tooling MIT OR Apache-2.0) with Open CASCADE Technology (OCCT) 8.0 (source commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720`) and RapidJSON 1.1.0 (MIT, patched by the upstream build script) compiled into the WASM; the compiled WASM is provided under **LGPL-2.1-only WITH OCCT-exception-1.0** (inherits from OCCT). The Emscripten-generated glue (`vendor/occt-wasm/occt-wasm.js`, emsdk 5.0.3) is covered by `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`. Other distributed components: three.js r160 / OrbitControls / STLLoader / three-mesh-bvh 0.9.13 (MIT) and the Node.js v24.18.0 SEA runtime in the Windows EXE (MIT; `vendor/LICENSES/NODE-LICENSE.txt`). Licence texts: `vendor/occt-wasm/` and `vendor/LICENSES/`; summaries: `THIRD_PARTY_NOTICES.md`, `THIRD_PARTY_MANIFEST.md`, `third-party-notices.html`.

**Corresponding source, rebuild and replacement (this release):**

- **OCCT corresponding source (LGPL-2.1-only WITH OCCT-exception-1.0):** `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz` (45,204,102 B, 35,453 files, SHA-256 `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365`); it is also attached to this GitHub Release as a separate asset. The archive keeps the original OCCT licence texts and copyright notices; OCCT source is not MIT-licensed.
- **occt-wasm source:** `third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz` (SHA-256 `eaba4c02e9c17171c380c062b75aae42409a971bb605e0023cf64df2cac8f96e`; also attached to this Release). **RapidJSON source + patch:** `third_party/rapidjson/rapidjson-v1.1.0.tar.gz` (SHA-256 `bf7ced29704a1e696fbccf2a2b4ea068e7774fa37f6d7dd4039d0787f8bed98e`; also attached) and `third_party/rapidjson/rapidjson-1.1.0-const-member.patch` (SHA-256 `7c7f3b21040a8e3a5a266af994d5d8c62c18d8cb7e5b6157ffa628e7840adc97`). Checksums: `third_party/*/SHA256SUMS.txt`; notes: `third_party/*/README.md`.
- **Build instructions (OCCT WASM source / toolchain / parameters / patches):** `docs/THIRD_PARTY/OCCT_WASM_BUILD.md`. **Replacement instructions (using your own OCCT WASM build):** `docs/THIRD_PARTY/OCCT_WASM_REPLACE.md` — overwrite `vendor/occt-wasm/occt-wasm.wasm` (the Windows EXE does not embed the WASM; no hash/signature/version check; local servers send `no-store`); minimal self-check: `node scripts/verify_occt_wasm.mjs`.
- **In-app notice:** the About window ("关于" → "Open CASCADE Technology（OCCT）许可与源码" collapsible section) shows the OCCT name/copyright/licence and links to the licence texts, corresponding source, build and replacement instructions. After the **first successful STEP/STP import**, a one-time lightweight non-blocking notice (closable; auto-dismisses after 12 s) states that STEP/STP conversion uses OCCT and links to that About section. No other pages show licence prompts.
- **Legal status:** this is a provenance and technical-compliance record, **not a legal opinion or legal certification**. Professional legal review of the licence terms (including the scope of the OCCT exception and LGPL obligations) has not been completed and remains subject to confirmation by counsel.


---

## 中文

### 主要变化

- **可选 STEP/STP 导入（本地离线）** — 在浏览器 Web Worker 中用 `occt-wasm` 5.24.1（WASM）把 STEP/STP 实体转换为 STL；标准/精细两档精度、转换阶段进度、可取消、错误信息明确（空装配 / 无有效实体 / 损坏文件）并保护旧模型。纯 STL 导入不加载该 WASM 转换器；STEP 资源按需加载，不上传任何数据。
- **Campbell 简化浇注系统计算（更新并接入设计中心）** — 独立 Campbell 工具与设计中心 Campbell 模式共用同一核心（`runCampbellGating`）。设计中心可选经典浇注系统或 Campbell 模式；Campbell 结果与经典结果隔离（不混入经典有效性判断与出品率账本）。总重支持方式 A（已设计冒口重量）与方式 B（产品重量占比）；固定目标比例 1:1:4；直浇道默认长条形（内部 4:1 宽厚比、最小厚 5 mm、底部 1 mm 向上取整、顶部按 √1.20 派生）；横浇道默认跟随直浇道形状（扁梯形/圆形）；内浇口厚度 `max(3, 0.5 × 局部壁厚)`、长度 `max(5, ceil5(单口目标面积 / 厚度))`。
- **冒口设计增强** — 可选冒口体积补缩校核 `η·Vr ≥ ε·(Vc + Vr)`（仅提示，不改变冒口尺寸）；多热节逐热节独立 `Vc`（不复制/不平摊）；Campbell 用冒口重量 helper（`weightKg = Vr × ρ / 10⁶`）；**NO_HOTSPOT 阻断**（无热结且未填人工 Mc 时阻断自动冒口，不再用主体壁厚÷2 兜底）。
- **经典浇注系统增强** — 可选过滤网（fv −0.1）与自定义浇注比例，与默认 1:2:2 比例分开展示。
- **热节分析与显示** — 热节标记/标签的 3D 显示尺寸自适应模型与屏幕像素（仅显示层，计算数据不变）；均匀壁厚平台后处理过滤（G1）减少均匀壁上的伪峰。
- **知识库与工程案例** — 180 张可追溯知识卡（原 172 + 3 张参考卡 + 2 张基础概念/设计卡 + 3 条案例记录），新增类型注册表 `data/_schema/types.json` 与来源登记 `data/_sources/sources.json`；卡片补充来源/证据状态字段；计算工具下新增「案例参考」。
- **设计中心与 UI** — 设计中心结果布局与参数面板精简；Campbell 结果新版布局；共享 UI 可读性/可用性修复（对比度令牌、功能文字最小 11.4px、移动端页头徽章单行、折叠热区增大、熔炼加料移动端炉料下拉、设计中心结果区可读性）。
- **使用说明、关于、支持页** — 独立 24 章使用说明（A–H 核心章节 + 设计中心 + 15 计算器，含公式、适用条件与 FAQ）；「关于」窗口整合反馈渠道（GitHub Issues、邮箱、QQ 群、微信公众号）；支持与资源页同时展示支付宝与真实微信收款二维码（240×240 框、点击放大、加载失败降级提示）。
- **Campbell 参考图** — 共享图集新增两张工程参考图（底浇/顶浇浇注系统整体参考；偏置式浇口杯结构），在 Campbell 结果中显示并附边界说明。

### 重要变化与披露（请务必阅读）

1. **NO_HOTSPOT 行为（任务 299）**：热节分析未检出热节且未填人工 Mc 时，自动冒口建议**被阻断**（不再静默回退到「主体壁厚 ÷ 2」）。请填写人工 Mc 或调整模型后继续；旧的 `wallHot` 自动兜底不再用于定尺寸。
2. **默认主设计 Mc 的选取（任务 301 A1）**：默认主设计 Mc 改为已接受热节中的**最大 design 模数**（0.1 mm），不再取 peak 排序第一项。部分模型默认 Mc 与冒口 D/H 因此变大。任务 301 报告记录的示例：T 形 12.8→14.0、双凸台 14.6→15.4、HR4012 14.8→17.2、ALR2510 2.7→3.0、ALR3050S D10/H10→D11/H11（体积约 +33%）。与旧版本对比时请复核既有项目。
3. **换新模型清理（任务 301 B2）**：新 STL 解析成功、替换旧模型前会清除上一个模型的人工 Mc（含旧版 `wallHot` 用户值），避免模型 A 的人工 Mc 沿用到模型 B；项目重开/刷新不会误删人工 Mc。
4. **Campbell 计算重写（任务 343/344）**：移除旧的「平均流量 × 1.95」、速度校验与自动放大。总重按方式 A 或 B 计算；浇注时间 `t = calc_t(材料, W_product, 主体壁厚)` 始终只传产品总重；`G = K × W_total / t`；固定目标比例 1:1:4；实际面积按最终几何回算。**铝合金默认出品率 65%**（产品重量占比口径）是本版采用的项目默认值，**低于**材料参考区间（70~90%）；请按工程默认对待，必要时用本厂数据覆盖。经典浇注系统材料默认 `y_sug` 同步调整：灰铁 75→80、球铁 65→70、铸钢 58→63、铝合金 80→65、铜合金 62→67（`y_min/y_max` 参考区间未改）。
5. **Campbell 定位边界**：Campbell 计算是**受 Campbell 思想启发的简化工程速算**，不是原著完整方法的复现，也不是数值模拟；固定 1:1:4 目标比例、直浇道 4:1/5 mm/√1.20、内浇口规则等为项目工程默认或参考。Campbell 结果与经典浇注系统结果分开显示。
6. **冒口体积补缩校核**：`η·Vr ≥ ε·(Vc + Vr)` 是可选信息性校核；不通过只显示警告，**不改变**冒口尺寸或模数法结果。`Vc` 是用户为该冒口填写的铸件区域体积，**不是**自动识别的热节区域体积。`η`（15/15/20/15/67%）与 `ε`（灰铁 2%、球铁 3%、铸钢/铝/铜 4.5%）为项目参数；发热保温冒口的 67% 是项目经验效率。
7. **均匀壁厚平台过滤（G1，任务 350）**：对热节候选峰的经验性后处理过滤（阈值 0.67/0.01/1.10/50 样本），减少均匀壁上的伪峰；不改变检测模数 `M_detect = min(V/A, d/3)`，也不把几何热结变成经过验证的缩松预测。G2（区域代表点）研究**未上线**。
8. **热节显示缩放（任务 348）**：仅改变热节标记/标签的 3D 显示尺寸/位置/材质，计算数据不变。
9. **工程估算与数值模拟的区别**：本软件是工程辅助工具（不是 CAE）——没有有限元、CFD 和自动工艺设计。经验区间、补缩效率、出品率默认值与结构工艺性数值是工程参考，不是标准强制常数；最终决定须经工程校核与试制验证。
10. **STEP/STP 局限**：转换使用以 WASM SIMD / 尾调用 / 异常处理编译的 `occt-wasm` 5.24.1，请使用较新的 Edge/Chromium 类浏览器。首次使用加载约 21 MB WASM；大文件需要较多内存（开发测试中 53.6 MB STEP 样本峰值约 2.7 GB）；低内存设备与 Android 未系统验证；Firefox/Safari 的 STEP 导入未系统验证。
11. **收款二维码**：微信收款码为作者真实收款码；自动化测试验证了显示/放大/失败降级，但未在自动化环境中用真实手机完成扫码验证。
12. **界面文案/截图**：按任务 346/347 精简了 Campbell/设计中心文案；英文界面重渲染覆盖核心工具，部分非核心工具在英文模式下仍为中文界面（既有行为）。
13. **Windows EXE**：发行 EXE 未签名，可能出现 SmartScreen/杀毒提示；本版无安装包，也无 Android APK。

### 下载

| 文件 | 平台 | 说明 |
|---|---|---|
| `CastingToolbox-v2.3.0-win64.zip` | Windows x64 | 便携版——解压到任意目录，运行 `CastingToolbox.exe`；免安装、免管理员权限。本 Release 同时附独立 `CastingToolbox-v2.3.0-win64.exe` 及三个对应源码归档（`occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`、`occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`、`rapidjson-v1.1.0.tar.gz`）。 |

本次未提供 Android APK。

### 许可与第三方组件状态

项目自身代码采用 MIT 许可（见 `LICENSE`）。可选 STEP/STP 导入分发 `occt-wasm` 5.24.1（包装/工具 MIT OR Apache-2.0）；其编译出的 WASM 内含 Open CASCADE Technology（OCCT）8.0（源码提交 `a9620f61e167ebaef90a15d61d25ebe00a6a8720`）与 RapidJSON 1.1.0（MIT，上游构建脚本打一处补丁）；该 WASM 以 **LGPL-2.1-only WITH OCCT-exception-1.0** 提供（继承自 OCCT）。Emscripten 生成的胶水 `vendor/occt-wasm/occt-wasm.js`（emsdk 5.0.3）适用 `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`。其他随产品分发组件：three.js r160 / OrbitControls / STLLoader / three-mesh-bvh 0.9.13（MIT）、Windows EXE 内嵌的 Node.js v24.18.0 SEA 运行时（MIT，`vendor/LICENSES/NODE-LICENSE.txt`）。许可证原文见 `vendor/occt-wasm/` 与 `vendor/LICENSES/`；汇总与状态见 `THIRD_PARTY_NOTICES.md`、`THIRD_PARTY_MANIFEST.md`、`third-party-notices.html`。

**对应源码、构建与替换（本版本）：**

- **OCCT 对应源码（LGPL-2.1-only WITH OCCT-exception-1.0）：** `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（45,204,102 B，35,453 个文件，SHA-256 `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365`）；同时作为独立附件随本 GitHub Release 提供。归档保留 OCCT 原始许可证文本与版权声明；OCCT 源码不是 MIT 许可。
- **occt-wasm 源码：** `third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`（SHA-256 `eaba4c02e9c17171c380c062b75aae42409a971bb605e0023cf64df2cac8f96e`；亦随本 Release 附件）。**RapidJSON 源码与补丁：** `third_party/rapidjson/rapidjson-v1.1.0.tar.gz`（SHA-256 `bf7ced29704a1e696fbccf2a2b4ea068e7774fa37f6d7dd4039d0787f8bed98e`；亦随本 Release 附件）与 `third_party/rapidjson/rapidjson-1.1.0-const-member.patch`（SHA-256 `7c7f3b21040a8e3a5a266af994d5d8c62c18d8cb7e5b6157ffa628e7840adc97`）。校验值见 `third_party/*/SHA256SUMS.txt`，说明见 `third_party/*/README.md`。
- **构建说明（OCCT WASM 源码 / 工具链 / 参数 / 补丁）：** `docs/THIRD_PARTY/OCCT_WASM_BUILD.md`。**替换说明（使用自行构建的 OCCT WASM）：** `docs/THIRD_PARTY/OCCT_WASM_REPLACE.md` —— 覆盖 `vendor/occt-wasm/occt-wasm.wasm`（Windows EXE 不内嵌 WASM；无哈希/签名/版本校验；本地服务器 `no-store`）；最小自检：`node scripts/verify_occt_wasm.mjs`。
- **产品内提示：** 「关于」窗口的「Open CASCADE Technology（OCCT）许可与源码」折叠区展示 OCCT 名称/版权/许可证，并提供许可证原文、对应源码、构建说明与替换说明入口；STEP/STP **首次成功导入**后显示一次轻量、非阻断提示（可关闭、12 秒自动消失），说明 STEP/STP 转换使用 OCCT 并链接到该关于页折叠区；其他页面不显示许可证提示。
- **法律状态：** 以上为来源与技术落实记录，**不构成法律意见或法律认证**；许可证条款适用的专业法律审查尚未完成，仍待专业法律确认（涉及 OCCT exception 适用范围、LGPL 义务等）。

### 验证说明

本版本经全量自动化测试与发布门禁验证（Node 全量、静态 QA、数据校验、许可证/源码归档检查、浏览器 STEP/STP 端到端与隔离 EXE 验收）。自动化验证仅使用 Edge 无头浏览器/CDP 模拟；未在实体手机、真实 GPU、Firefox/Safari 或干净 Windows 机器上人工验收。已知历史测试基线（独立性能脚本的 8 秒阈值等）不构成本次回归。
