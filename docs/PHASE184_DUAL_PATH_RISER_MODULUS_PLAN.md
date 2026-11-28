# PHASE184 — 冒口模数双路径问题调查与实现规划

> 命令文件：`D:\CDXProject\新建 文本文档 (184).txt`
> 调查日期：2026-11-13
> 性质：**只读调查与实现规划**。未修改正式算法、正式入口、测试、配置、UI、版本号。
> 唯一新增项目文件：本报告。
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`；
> 开始工作区 26 项（6 项已修改 + 20 项未跟踪），全部为既有 P1/175–183 内容，未覆盖、未清理。

---

## 1. 当前项目安全状态

### 1.1 Git 与工作区

| 项 | 值 |
|---|---|
| 分支 | `main` |
| HEAD | `09cd01a3447abbb6becdd3ea25fd0f5151118646` |
| 最近提交 | `09cd01a docs: add V2.0.0 official release report (post-release)` |
| 工作区开始 | 26 项（6 修改 + 20 未跟踪） |
| PHASE180 | 存在 |
| PHASE181 | 存在 |
| PHASE182 | 存在 |
| PHASE183 | 存在 |
| PHASE183 实验数据 | 临时影子脚本输出，未进入项目；报告使用同一代码路径复算 |

### 1.2 冻结指纹

```text
calcs/riser.js        5cfcfef3
calcs/riserDreq.js    efdc2301
calcs/calcManifest.js 3bfc3e16
```

解释：

- PHASE180–183 均记录这三个值；
- 本阶段重新读取当前文件，仍一致；
- 未修改 `js/engine/**`、`calcs/**` 或任何正式 UI/测试。

### 1.3 未做

- 未执行 reset / checkout / clean / stash；
- 未 commit / push / release；
- 未修改 PHASE180–183 报告；
- 未修改任何正式计算入口或默认参数。

---

## 2. A 路径：热点已识别，但设计模数可能偏小

### 2.1 当前完整代码链路

```text
STL
→ parseSTL / validateMesh / buildMesh
→ geometryAnalysis（体积、面积、bbox、壁厚）
→ coarseSample（自适应 versus、采样点、d、char=2d）
→ buildModulusField（窗口 V、A、M=min(V/A,d/3)）
→ findPeaks（局部极大、prominence、NMS）
→ refineRegion / refineSample
→ multiscaleVerify / extractRegion / confidence
→ hotspots[].peakModulus（封顶后 M）
→ toViewResult：hotspots[].mc = peakModulus
→ designCenter.writeHotspotsToProject：
     hotspots.items[].mc = round(mc×10)/10
     process.mcHotspot = round(hotspots[0].mc×10)/10
→ calcManifest.riser.calculate：
     process.mcHotspot → Mc
→ runRiser：
     Mr_target = 1.2 × Mc
     sizeAt → D/H
```

### 2.2 关键数据定义

| 量 | 代码位置 | 含义 |
|---|---|---|
| `V` | `js/engine/v3/windowV.js:93-104` | 窗口内实体体素数 × vs³ |
| `A` | `js/engine/v3/windowV.js:93-104` | 窗口内边界体素的 6 邻域接触面数 × vs² |
| `d` | `js/engine/mesh3d.js:45-55`，`sampling.js:192-194` | 采样点到最近三角面的距离 |
| `char` | `sampling.js:194` | 2×d |
| `R` | `js/engine/v3/modulusField.js:58-60` | k×char，主检测 k=1；上限 0.5×mdim |
| `M_detect` | `modulusField.js:82-84` | `min(V/A, (1/3)d)` |
| `peakModulus` | `hotspotV3.js:203-218` | 细化场峰值的封顶 M |
| `hotspots[].mc` | `v3ViewAdapter.js:33-45` | `peakModulus` 的视图字段 |
| `process.mcHotspot` | `designCenter.js:2455-2463` | 最大峰，0.1mm 存储 |
| `Mc` | `calcManifest.js:247-255` | 实际送入 `runRiser` 的值 |
| `Mr_target` | `calcs/riser.js:248` | `1.2×Mc` |

**重要：0.1mm 取整发生在 `designCenter.js:2457/2463`，不是在 V3 引擎里。** 因此影子比较必须同时使用：
- 未取整的 `peakModulus`（V3 原始结果）；
- 0.1mm 的产品 Mc（实际进入 riser 的值）。

### 2.3 为什么 A 路径会偏小

**【已确认】** 对板状/肋状/台阶/T/十字等结构：

```text
真实局部 M ≈ d（板） 或 d/2（圆柱/方棒）
M_detect = min(V/A, d/3) ≤ d/3
```

- 平板：真实约 20mm，`d/3≈6.67mm`；
- 台阶厚端：原始约 15.17mm，当前 9.48mm；
- T 形：原始约 8.57mm，当前 6.47mm；
- 十字：原始约 11.54mm，当前 4.42mm；
- 筋+凸台：原始约 11.67mm，当前 9.78mm；
- 厚角：原始约 10.68mm，当前 9.51mm。

同时，**原始 V/A 本身也不是无条件可靠**：

- 球体/圆柱曲面：局部 A 的体素 6 邻域面积高估，raw 低 17–33%；
- 近表面窗口：A 被切掉，raw 可高到约 2d。

所以 A 路径不能只靠“取消 d/3”或“直接采用 raw”解决。

### 2.4 多热点与峰点稳定性

当前：

- `hotspots` 按 `peakModulus` 降序；
- 默认设计中心只用 `hotspots[0]`；
- 用户可勾选多个热结（`process.hsPick`），逐热结计算，主结果取最大 Mc；
- `geometrySource` 记录细化场峰点，`position` 是代表点/质心，两者不是同一个点。

影子计算必须遵守：

1. `raw_peak` 必须取**正式检测的同一细化峰点**，不能取未封顶全局最大峰；
2. 不能混用代表点、相邻峰、粗场峰；
3. 多热点时逐个计算候选，不得把所有热点的 raw/d 混在一起；
4. 峰点切换时，候选字段必须跟随该热点 ID，而不是按位置猜。

### 2.5 伪影保护 `raw_peak > 1.5d` 的定位

PHASE183 观察：

- 已接受标准峰的 raw/d：0.374–0.870；
- 明显表面伪峰 raw/d：2.68–3.23；
- 严格 `raw>d` 会误判较细网格下的平板（raw/d≈1.055）；
- 1.5d 在本次标准集上能区分“明显伪峰”和“已接受峰”，但**不是工程标准**，只是诊断余量。

**结论：`1.5d` 只能作为显示/灰度保护条件，不能写成正式工程判据，也不能解决曲面 raw 偏低。**

---

## 3. B 路径：没有识别到热点，进入 NO_HOTSPOT 兜底

### 3.1 产生 NO_HOTSPOT 的实际条件

`js/engine/v3/hotspotV3.js`：

1. **均匀快路径**
   - `isUniformCoarse()` 为 true（`hotspotV3.js:433-448`）；
   - 返回 `status=NO_HOTSPOT, reason=NO_CANDIDATE`（`hotspotV3.js:75-80`）。
2. **粗场没有候选峰**
   - `!coarsePeaks.length`；
   - 同样返回 `NO_HOTSPOT / NO_CANDIDATE`。
3. **细化/过滤后没有通过的热点**
   - 可能是 `weak_peak`、`unstable_multiscale`、`tiny_region`、`central_region`、`global_vertex` 等 audit；
   - `status=NO_HOTSPOT, reason='rejected'`（`hotspotV3.js:231-240`）。
4. **LOW_CONFIDENCE 和 INSUFFICIENT_RESOLUTION 是其他状态**
   - `calcManifest` 对这两个状态直接阻断（`calcManifest.js:243-246`）；
   - 不走 wallHot 兜底。

### 3.2 真正均匀与漏检没有在项目层区分

**【已确认的语义缺口】**

- V3 内部有 `debug.coarse.uniform`，标准平板/立方体/圆柱/球体实测为 `true`；
- 但快路径把 `uniform` 和“无候选”都写成 `reason=NO_CANDIDATE`；
- `HS_REASON.UNIFORM='uniform'` 在 `js/engine/hotspot.js:33-36` 中定义，但 V3 从未返回它；
- `designCenter.js:2580` 和 `calcManifest.js:264` 都检查 `reason==='uniform'`，实际上走不到；
- 结果：当前产品无法区分：
  - 真正均匀，没有局部热点；
  - 有热点但被算法漏检/拒绝。

这直接导致 B 路径的兜底被错误地用于两种完全不同的情况。

### 3.3 `bodyRef` 和 `wallHot`

当前链路：

```text
geometryAnalysis：wallMain / wallAvg / wallMax
→ bodyWallOf(geom)：
     wallMain 可信 → wallMain
     否则 wallAvg
     否则 wallMax
→ bodyRefOf(geom, thin)：
     bodyRef = max(bodyWallOf, tP50)
→ designCenter.writeHotspotsToProject：
     无热点时 process.wallHot = bodyRef / 2（0.1mm）
→ calcManifest：
     NO_HOTSPOT → mc = process.wallHot
→ runRiser：1.2Mc → D/H
```

相关位置：

- `v3ViewAdapter.js:84-110`：`bodyWallOf` / `bodyRefOf`
- `designCenter.js:2475-2486`：bodyRef / wallHot 回写
- `calcManifest.js:256-264`：NO_HOTSPOT 兜底
- `calcs/riser.js:248`：1.2

历史依据：

- PHASE26 把 `bodyRefOf` 提取为“可信主体壁厚”，用于 UI 主体壁厚；
- `bodyRef/2` 的注释明确是“板件近似”（`designCenter.js:2482`）
- PHASE28.4 R1 已经记录过 B 路径的反向风险：
  - 热结漏检 → `wallHot` 兜底 → 冒口 Vr∝Mc³ 可能偏小；
  - 但同时，对均匀厚实件，`bodyRef/2` 又可能明显偏大；
- 所以 `bodyRef/2` 原本不是“整体模数”，只是“板状主体壁厚的一半”的工程兜底。

### 3.4 标准模型 B 路径数据

以下数值来自 PHASE183 同一代码路径；`cast_wt=0` 只影响体积诊断，不影响 D/H。

| 模型 | 是否有热点 | bodyRef (mm) | 当前兜底 Mc (mm) | 整体 V/A (mm) | 当前 D (mm) | 当前 Vr (mm³) | 铸件体积 (mm³) |
|---|---:|---:|---:|---:|---:|---:|---:|
| 平板 300×200×40 | 否（真均匀） | 40 | 20.0 | 14.938 | 144 | 2,345,186 | 2,399,057 |
| 立方体 100³ | 否（真均匀） | 100 | 50.0 | 16.730 | 360 | 36,643,537 | 999,607 |
| 圆柱 ⌀80×120 | 否（真均匀） | 79.99 | 40.0 | 15.049 | 288 | 18,761,491 | 602,946 |
| 球体 ⌀100 | 否（真均匀） | 99.99 | 50.0 | 16.665 | 360 | 36,643,537 | 523,510 |
| 长方棒 40×40×400 | 合成伪热点 | 40 | 20.0（假设兜底） | 9.578 | 144（假设） | 2,345,186 | 639,185 |
| T 形 | 是（6.5/47） | 40 | 20.0（假设兜底） | 7.925 | 144（假设） | 2,345,186 | 207,093 |
| 十字 | 是（4.4/32） | 20 | 10.0（假设兜底） | 7.724 | 72（假设） | 293,148 | 358,276 |
| 台阶厚度 | 是（9.5/69） | 60 | 30.0（假设兜底） | 12.635 | 216（假设） | 7,915,004 | 1,196,609 |

**关键事实：**

- 真均匀的立方体/圆柱/球体，`bodyRef/2` 分别为 50/40/50，而整体 V/A 为 16.73/15.05/16.67；
- 对这些紧凑均匀实体，当前兜底 Mc **大约高 2.7–3 倍**；
- 平板 `bodyRef/2=20` 与局部板近似 `t/2=20` 一致，但整体 V/A 只有 14.94；
- 对已检出热点的 T/十字/台阶，兜底只是假设对照，不是当前实际路径；但它们说明：
  - 一旦热点漏检，兜底值可能比漏掉的热点更大（T 20 vs 6.5；台阶 30 vs 9.5），
  - 漏检不一定导致偏小，可能反而偏大，具体取决于几何。

### 3.5 B 路径的“大”与“小”两个方向

**【已确认】**

- 对**真正均匀的紧凑实体**：`bodyRef/2` 是局部最大壁厚近似，不是整体模数 → 过大；
- 对**薄壁主体+局部厚大**：`bodyRef` 可能被主体薄壁拉低 → 漏检后 `wallHot` 可能偏小；
- 对**T/十字/台阶**：兜底与真实热点的关系不稳定，不能用一个固定值覆盖。

所以 B 路径不是单纯的“调大”或“调小”，而是**输入语义选错**：
当前用一个“主体壁厚/2”去承担“整体模数/局部热模数”两种不同角色。

---

## 4. A、B 路径的关系

### 4.1 当前是互斥分支

```text
V3 分析
├─ status = ok ─────────→ mcHotspot（A 路径）→ runRiser
├─ NO_HOTSPOT ──────────→ wallHot（B 路径）→ runRiser
├─ LOW_CONFIDENCE ──────→ blocked
└─ INSUFFICIENT_RESOLUTION → blocked
```

- 同一时刻只走 A 或 B；不会同时使用 `mcHotspot` 和 `wallHot`。
- 但同一模型在**重新分析、改分辨率、改 STL、算法版本变化**后，可能从 A 切到 B，或反过来。
- A/B 共享 `geometry`、`bodyRef`、`process.mcHotspot`、`process.wallHot` 和 `calcManifest` 选值逻辑。

### 4.2 互相影响

- **A 修复不会自动修好 B**：A 的候选取自热点，B 无热点。
- **B 修复不会自动修好 A**：B 修改 `wallHot` 不会让已检出的热点变得更准。
- **A 候选如果自动替换 `mcHotspot`**，会改变 A；B 不应因此被触发。
- **B 兜底如果改成整体 V/A**，可能让无热点的均匀件变小；不会直接改变 A，但可能让 A 漏检时从“大兜底”变成“小兜底”。
- **状态切换**：A 的“ok”和 B 的“NO_HOTSPOT”不是几何的永久属性，而是当前分析结果；必须保证切换时清空/重建对应候选，不能残留上一个状态的值。

### 4.3 建议的统一选择器

无论 A/B，最终只允许一个纯函数决定 `Mc`：

```text
McResolver({
  status, uniformFlag, userMc, pickedHotspots,
  mcHotspot, wallHot, candidateByHotspot, bodyV_A
})
→ { mc, source, candidate, warnings }
```

原则：

1. 用户显式覆盖优先；
2. `ok` 只读 A；
3. `NO_HOTSPOT + trueUniform` 只读 B；
4. `NO_HOTSPOT + no_candidate/rejected` 不伪装成均匀；
5. `LOW_CONFIDENCE/INSUFFICIENT` 继续阻断；
6. 候选值不自动替代正式值，除非后续阶段明确批准；
7. 所有分支共享同一处来源/提示。

---

## 5. 当前与建议流程图

### 5.1 当前

```text
STL
 ↓
V3 analyzeHotspotsV3
 ├─ ok → peakModulus → mcHotspot ───────────→ 1.2 × Mc → D/H
 ├─ NO_HOTSPOT → wallHot = bodyRef/2 ───────→ 1.2 × Mc → D/H
 ├─ LOW_CONFIDENCE ─────────────────────────→ blocked
 └─ INSUFFICIENT_RESOLUTION ────────────────→ blocked
```

问题：

- A 的 `peakModulus` 是封顶后的 M；
- B 不区分“真均匀”和“漏检”；
- `bodyRef/2` 同时承担两个物理角色；
- A/B 没有候选值/风险提示。

### 5.2 建议（分阶段）

```text
STL
 ↓
V3 analyzeHotspotsV3
 ├─ status=ok
 │    ├─ 当前正式 Mc（保持不变）
 │    ├─ 候选 Mc（raw peak，显式展示）
 │    └─ 风险标记：raw/d、候选 D/Vr、曲面/交汇
 │         → 用户确认后才可进入 runRiser
 │
 ├─ NO_HOTSPOT + trueUniform（新增真实均匀标志）
 │    ├─ 当前 wallHot（暂时保留）
 │    ├─ 整体 V/A 候选（whole-body，显式展示）
 │    └─ 后续验证后才允许自动替代
 │
 ├─ NO_HOTSPOT + no_candidate/rejected
 │    └─ 保留 wallHot + 明确“未检出/不冒充均匀”警告
 │
 ├─ LOW_CONFIDENCE ─────────────────────────→ blocked
 └─ INSUFFICIENT_RESOLUTION ────────────────→ blocked
```

---

## 6. A 路径候选方案对比

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| A0 | 保持现状 | 零风险 | 板/肋/台阶等仍可能低 | 不作为最终 |
| A1 | 直接取消 d/3，用 raw | 简单 | 表面伪峰、曲面 raw 低、均匀件误报 | 不支持 |
| A2 | 候选展示，不自动 | 保留现有结果；可观察 | 不能自动修复 | **推荐第一阶段** |
| A3 | 候选自动替换 | 立刻改善 | 十字/T/台阶过度放大；无真实件 | 暂不批准 |
| A4 | 形状分类修正 | 理论更准 | 复杂、难维护、交汇无唯一值 | 不推荐当前 |

### 6.1 推荐 A 实施方式

1. 保留当前 `process.mcHotspot` 作为正式值；
2. 为每个**已接受热点**计算并保存：
   - `peakRawVA`
   - `peakD`
   - `peakPos`
   - `candidateMc = clamp(raw, d/3, d)`
   - `raw/d`、候选/当前 D/Vr 比值；
3. 在 UI 显示：
   - “当前检测 Mc”
   - “候选设计 Mc（未确认）”
   - “候选冒口 D/H/Vr”
   - 若 `raw>1.5d`，标记“疑似表面伪影”；不自动采用；
   - 若候选相对当前异常放大（例如十字），标记风险，不自动采用；
4. 不写回 `process.mcHotspot`，不自动替换；
5. 多热点：每个热点独立候选，不混合；
6. 0.1mm 显示/写入统一按产品现有精度。

### 6.2 关于“过度放大”的风险指标

PHASE183 十字：D 32→83，Vr 25,736→449,081，候选 Vr 是铸件体积 125.3%。

PHASE184 **不把 50% 或任何固定比例写成工程阈值**。建议只显示以下相对指标：

- `candidate Vr / casting Vc`
- `candidate D / max model dimension`
- `candidate D / current D`
- `candidate Vr / current Vr`
- `raw / d`

它们用于**提示与人工确认**，不是自动判定“算法正确/错误”。具体阈值必须在标准件 + 真实件验证后再定，不能本阶段硬编码。

### 6.3 未来允许候选替代正式值的条件

至少同时满足：

- 标准件中板/台阶/T/十字/筋/厚角均无异常放大；
- 真实件 3–5 个以上有截面/实际冒口/缺陷对照；
- 候选值相对当前值的放大有工程解释；
- 多热点/峰点切换稳定；
- 全量回归通过；
- 项目负责人明确批准。

在此之前，A 候选只能是影子/确认值。

---

## 7. B 路径候选方案对比

| 方案 | 做法 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| B-A | 修复热点检测，让漏检热点进入 A | 根本解决漏检 | 需要改检测算法；当前冻结；不能解决真均匀兜底 | 长期 |
| B-B | 真均匀用整体 V/A | 对立方/圆柱/球合理；简单 | 平板/厚块用整体 V/A 可能低于局部板近似；不能 indiscriminately 用于所有 | **推荐作为候选值** |
| B-C | 按结构分别兜底 | 可能更准 | 需要形状分类；交汇/异形无唯一规则 | 不推荐当前 |
| B-D | 保留 wallHot + 明确警告 | 风险最低；不改数值 | 过大的兜底仍然存在 | 第一阶段必须做 |

### 7.1 推荐 B 主方案：真实均匀标志 + 整体 V/A 候选 + 人工确认

**第一步（无算法改动，优先）**

- 把 V3 的实际 `uniform` 信号保存下来；
- `NO_HOTSPOT` 至少分成：
  - `uniform`（真正均匀，快路径）；
  - `no_candidate`（粗场无候选）；
  - `rejected`（有候选但全被拒）；
- 这样 UI/计算不再把“漏检”说成“均匀”。

**第二步（候选展示，不自动）**

- 对 `uniform`：
  - 保留当前 `wallHot=bodyRef/2`；
  - 计算并显示 `M_body = mesh volume / mesh area`；
  - 显示 `M_body` 对应的 D/H/Vr，与当前兜底并列；
  - 用户确认后才可采用 `M_body`。

**第三步（经标准件/真实件验证后，才考虑自动）**

- 若验证表明 `M_body` 对紧凑均匀实体更合适，再考虑：
  - 仅在 `true uniform` 且条件明确时自动使用；
  - 对板/壳/厚块保留 `wallHot` 或人工确认；
  - 不引入复杂形状分类；可用一个简单、经测试的几何条件（例如整体 V/A 与 bodyRef/2 的相对关系）作为候选规则。
- 本阶段不把任何比例写成固定工程阈值。

### 7.2 为什么不是“全部均匀都用整体 V/A”

- 平板整体 V/A=14.94，而局部板近似=20；如果全盘替换，会把平板 Mc 降低约 25%；
- 厚块/板类结构整体 V/A 受边缘影响，未必等于局部热节模数；
- 用户明确要求：不能仅凭球/圆柱/立方体三个模型推广到所有均匀结构；
- 因此只能是**候选 + 人工确认**，不能 indiscriminate 自动替换。

### 7.3 对“漏检”的处理

- `no_candidate/rejected` 不能称为“真均匀”；
- 保留当前 `wallHot`，但必须显示“未检出/候选被拒”，提醒人工核对；
- 如果后续检测改进，使漏检热点进入 A，则自动走 A；
- 不能为了让 B 有值而人为制造热点，也不能用整体 V/A 掩盖漏检。

---

## 8. 推荐正式实现方案

### 8.1 A 路径最终形态

**保留当前正式 Mc；新增候选 Mc 影子字段和用户可见候选；不自动替换。**

最小改动范围（后续阶段，需批准）：

| 文件 | 目的 |
|---|---|
| `js/engine/v3/hotspotV3.js` | 在 hotspot 结果中附加 `peakRawVA`、`peakD`、`peakPos`（不改变检测/排序） |
| `js/engine/v3/v3ViewAdapter.js` | 把候选字段映射到视图，保留 `mc=peakModulus` |
| `js/views/designCenter.js` | 保存候选值/来源；只在无用户覆盖时展示；不写回正式 Mc |
| UI 结果区/参数区 | 当前 vs 候选、D/H/Vr、风险指标、人工确认 |
| i18n | 中英文提示 |
| 测试 | 候选同峰、多个热点、伪影、无热点、回归 |

不修改：

- `calcs/riser.js`
- `calcs/calcManifest.js` 的 Mc 选择公式（候选不自动进入）
- `1.2`
- 检测算法/阈值

### 8.2 B 路径最终形态

**先修语义，再给整体 V/A 候选；最终是否自动需另批。**

| 文件 | 目的 |
|---|---|
| `js/engine/v3/hotspotV3.js` | 均匀快路径返回 `UNIFORM`（或新增 uniform 标志）；无候选/拒绝保持独立原因 |
| `js/engine/v3/v3ViewAdapter.js` | 输出 uniform/reason，保留 `wallHot` 相关字段 |
| `js/views/designCenter.js` | 持久化 trueUniform/reason；显示 bodyRef、wallHot、整体 V/A |
| `js/views/designCenter.js` / `calcManifest.js` | 只在明确 trueUniform 时允许候选；默认保留 wallHot；不 indiscriminate 自动替换 |
| UI/i18n | 真均匀 vs 漏检 vs 分析失败文案分开 |
| 测试 | uniform 标志、fallback 值、无候选/拒绝、整体 V/A 候选、用户覆盖 |

不修改：

- 检测算法本身；
- `bodyRefOf` 的现有定义（先只作为参照；如后续要改，单独阶段）；
- 1.2；
- `runRiser` 公式。

---

## 9. 分阶段开发计划

### 阶段 1（建议先做）：B 语义修正 + 提示，不改数值

**目标**：

- 真均匀、无候选、被拒绝能区分；
- 不再把漏检说成“均匀”；
- 显示当前 `wallHot` 的语义风险。

**修改**：

- `hotspotV3.js` 返回值/原因；
- `v3ViewAdapter.js` 映射；
- `designCenter.js` 持久化/UI；
- i18n；
- 测试。

**风险**：低；只改状态/文案，不改 Mc 数值。  
**回滚**：恢复 reason/显示；不影响计算。  
**验收**：标准平板/立方体/圆柱/球体 `uniform=true`；无候选/拒绝案例不被标成均匀；原有 riser 数值逐位不变。

### 阶段 2：A 候选影子展示

**目标**：

- 已接受热点显示候选 Mc/D/H/Vr；
- 不自动替换正式 Mc；
- 同峰、多热点稳定。

**修改**：A 路径 §8.1 文件。  
**风险**：中；候选计算错误或峰点混用会误导。  
**回滚**：关闭候选 UI/字段；正式 Mc 不变。  
**验收**：标准 10 模型候选值可复算；多热点/勾选路径正确；现有测试不回归。

### 阶段 3：B 整体 V/A 候选展示

**目标**：

- 真均匀 NO_HOTSPOT 显示整体 V/A 候选；
- 与 wallHot 并列，人工确认；
- 不自动替换。

**修改**：B 路径 §8.2 文件。  
**风险**：中；平板/厚块整体 V/A 可能低于局部假设。  
**回滚**：不显示/不采用候选；当前 wallHot 不变。  
**验收**：立方体/圆柱/球体候选接近整体 V/A；平板仍保留 wallHot 或明确人工选择；无热点数值不变。

### 阶段 4：A/B 整合与统一选择器

**目标**：

- 单一 `McResolver`；
- A/B 状态切换不残留；
- 用户覆盖优先；
- 候选与正式值来源清晰。

**修改**：选择器/调用点/测试。  
**风险**：中–高；影响所有路径。  
**回滚**：保留旧分支/feature flag。  
**验收**：状态矩阵、用户覆盖、多热点、no_hotspot、candidate、UI 一致；全量回归在冻结后执行。

### 阶段 5（需单独批准）：数值自动替换

只有在真实件验证后，才考虑：
- A 候选自动用于部分结构；
- B 整体 V/A 自动用于真均匀；
- 任何自动替换都需要明确适用范围、回滚和用户确认机制。

---

## 10. 修改文件清单（后续阶段，非本阶段）

### A 路径

- `js/engine/v3/hotspotV3.js`（只附加字段）
- `js/engine/v3/v3ViewAdapter.js`
- `js/views/designCenter.js`
- `js/views/resultsCenter.js` / 参数面板（候选显示）
- `js/i18n/*`
- `tests/*`（新增影子/候选/回归）

### B 路径

- `js/engine/v3/hotspotV3.js`（uniform reason/flag）
- `js/engine/v3/v3ViewAdapter.js`
- `js/views/designCenter.js`
- `js/views/designCenter.js` / `calcs/calcManifest.js`（只在明确 uniform 时使用候选）
- `js/i18n/*`
- `tests/*`

### 明确不修改

- `calcs/riser.js`（1.2 和尺寸公式不变）
- `calcs/riserDreq.js`
- `calcs/calcManifest.js` 的公式/默认参数（只可能改选值分支，需单独批准）
- `js/engine/**` 的检测阈值/算法（只允许输出字段/原因）

---

## 11. 测试与验收

### 11.1 必须覆盖

- 标准几何：平板、立方体、圆柱、球体、T、十字、台阶、筋+凸台、厚角；
- 多热点：至少两个热点，验证候选按热点 ID 绑定；
- NO_HOTSPOT：真均匀 vs 无候选 vs rejected；
- 异常数据：薄壁/大件/欠采样/无效网格；
- 用户覆盖：用户 Mc、wallHot 优先级；
- A/B 状态切换：重新分析后不残留候选/兜底；
- 现有计算：`runRiser` D/H/Vr、1.2 不变；
- 全量 Node/浏览器在代码冻结后执行。

### 11.2 关键现有测试

- `tests/phase24_test.mjs` T4：均匀 cube/plate/cyl/tube NO_HOTSPOT；
- `tests/phase24_test.mjs` T5：ALHR4510 期望 5，实际 2（既有失败，必须如实保留）；
- `tests/phasev2006a1_test.mjs`：自动 Mc 提示/确认；
- `tests/phase29_test.mjs`：NO_HOTSPOT wallHot 兜底、LOW/INSUFFICIENT 阻断；
- `tests/phase716_test.mjs`：STL→Mc→runRiser 链路；
- `tests/phase283a/284`：wallHot/mcHotspot 选择；
- 新增 B uniform 标志测试；
- 新增 A 候选同峰/多热点/风险测试。

### 11.3 本阶段测试状态（如实记录）

- 本阶段**未修改代码，未新增运行测试**；
- PHASE183 已实际运行 `phase24,phasev2006a1`：**13 通过 / 1 失败**，唯一失败为既有 `phase24 T5`（ALHR4510 期望 5 个热结，实际 2 个）；
- 本阶段没有运行全量 Node、浏览器或真实 STL 全量测试；
- 报告未把未运行项写成通过。

### 11.4 验收条件

- A 候选不改变现有正式 Mc（阶段2/3前）；
- B 状态/文案修正不改变现有数值（阶段1）；
- 标准模型无新增伪热点；
- 十字/T/台阶候选若显示，必须明确风险，不自动采用；
- 无真实件时不能宣称工程验证通过；
- 全量测试结果、退出码、未运行项逐一记录。

---

## 12. 主要风险

1. **峰点混用**：把未封顶全局峰、代表点、其他热点当成同一峰，候选不可比；
2. **多热点**：默认只取最大峰，用户勾选后逐项，候选需要 ID 绑定；
3. **十字/T/台阶过度放大**：候选 Vr 可超过或接近铸件体积；
4. **曲面 raw 偏低**：C+floor 只加下限，不修复局部 A；
5. **B 兜底双向风险**：真均匀可能过大，漏检可能不准确；
6. **状态切换残留**：A/B 切换或重导入后旧候选/旧 wallHot 残留；
7. **阈值误用**：`1.5d`、`Vr/Vc` 等只能提示，不能未经真实验证写成工程标准；
8. **测试通过 ≠ 工艺验证**：没有真实缩孔/补缩数据；
9. **冻结区修改**：任何 engine/calcManifest 改动都需单独批准，不能以“影子”名义直接改生产；
10. **用户覆盖**：必须保持 `USER_OVERRIDE` 优先级，自动候选不得覆盖。

---

## 13. 必须明确回答的问题

### 13.1 A 应该怎么改？

**保留当前正式 Mc；新增候选字段和候选展示；不自动替换。**

- 候选取同一已接受峰的 raw V/A；
- `M_candidate = clamp(raw, d/3, d)`；
- `raw > 1.5d` 只作诊断标记，不自动采用；
- 多热点按 ID 绑定；
- 十字/T/台阶等异常放大必须显示风险，人工确认。

### 13.2 B 应该怎么改？

**先修“真均匀/漏检”语义，再给整体 V/A 候选；不 indiscriminate 自动改。**

- `uniform` 与 `no_candidate/rejected` 分开；
- 真均匀：当前 wallHot 保留，显示整体 V/A 候选；
- 漏检：保留 wallHot + 警告，不冒充均匀；
- 整体 V/A 自动替换必须等标准件/真实件验证后另批。

### 13.3 两者先后顺序？

建议：

1. **B 语义/状态修正**（低风险，先做）；
2. **A 候选影子展示**（不改正式 Mc）；
3. **B 整体 V/A 候选展示**；
4. **A/B 统一选择器**；
5. 真实件验证后，才讨论自动替换。

理由：先把“哪个路径、什么状态”说清楚，再增加候选，避免候选与兜底互相污染。

### 13.4 哪些先实现，哪些必须人工确认？

**先实现：**

- B 的 uniform/no_candidate/rejected 区分；
- A/B 候选只读字段；
- 当前/候选对照 UI；
- 风险和来源提示。

**必须人工确认：**

- A 候选替代正式 Mc；
- B 整体 V/A 替代 wallHot；
- 十字/T/台阶等候选异常放大；
- 真实件没有工艺数据时的任何自动采用。

### 13.5 是否建议进入 PHASE185 正式开发？

**建议进入 PHASE185，但只批准阶段 1 和阶段 2 的有限实现：**

- 阶段 1：B 语义/提示，不改数值；
- 阶段 2：A 候选影子展示，不改正式 Mc。

**不建议在 PHASE185 直接批准：**

- A 候选自动替换；
- B 整体 V/A 自动替换；
- 任何未经真实件验证的自动尺寸变更。

---

## 14. 最终结论

- A 路径：当前 `d/3` 对板/肋/台阶/T/十字等有明确低估；但原始 V/A 本身受曲面 A 和表面伪影影响，不能直接取消 `d/3`。推荐 **候选展示 + 人工确认**，保留当前正式 Mc。
- B 路径：`NO_HOTSPOT` 把“真均匀”和“漏检”混在一起，`bodyRef/2` 对真均匀紧凑实体明显偏大，对漏检时又可能不准确。推荐 **先修语义，再显示整体 V/A 候选**，不 blanket 自动替换。
- A/B 相互独立但共享选择链；需要统一 `McResolver`，避免分支互相覆盖。
- 推荐顺序：B 语义 → A 候选 → B 候选 → 统一选择 → 有真实件后再谈自动。
- **可以进入 PHASE185 的有限开发，但不能直接进入自动替换阶段。**

**本阶段到此停止，不修改正式算法，不开始 PHASE185。**
