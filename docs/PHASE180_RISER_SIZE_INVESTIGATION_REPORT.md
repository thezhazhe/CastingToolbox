# PHASE180 · Casting Toolbox 冒口尺寸偏小专项调查报告

> 调查命令：`D:\CDXProject\新建 文本文档 (181).txt`
> 调查性质：**严格只读**。本报告是本次唯一新增的项目文件；没有修改任何 JavaScript、HTML、CSS、配置、计算、测试、版本或发布文件。
> 调查日期：2026-10-30

---

## 1. 调查背景

用户反馈：工艺设计中心推荐的冒口尺寸偏小，主要涉及铸钢、球墨铸铁和铝合金。

项目负责人提出两个假设：

1. 热结位置或热结模数识别偏小，导致冒口偏小。
2. 当前 1.2 的冒口模数设计系数对部分材料/工艺/结构不够，需要更大比例。

本调查不预设原因，逐项核对当前代码、测试和历史记录；不修改算法。所有结论用以下标签区分：

- **【已确认】**：有直接代码或测试证据；
- **【高度怀疑】**：有较强证据，但未对真实生产件验证；
- **【待验证】**：目前只有假设；
- **【不支持】**：现有证据不支持该猜测。

---

## 2. 当前项目状态与安全检查

### 2.1 当前环境

| 项目 | 值 |
|---|---|
| 工作目录 | `D:\CDXProject\CCproject\CastingToolbox` |
| 分支 | `main` |
| HEAD | `09cd01a3447abbb6becdd3ea25fd0f5151118646`（post-release docs） |
| 当前应用版本 | `2.0.0`（`js/version.js`、`package.json`） |
| Release 记录 | V2.0.0 已发布；正式源码 commit `3d913cdd09b2129803edf3886f7a02c33c3ab200`、tag `v2.0.0`（见既有发布报告） |
| 本地 tag 引用 | `refs/tags/v2.0.0` 存在；本工作区 `git rev-parse` 未能解析出对象哈希，故本报告不把本地 tag 解析结果当作额外证据 |
| 工作区 | **存在未提交修改**：P1 产品体验修改 6 个正式文件 + 相关新文件、175–179 研究文件；全部原样保留，未清理、未覆盖 |

### 2.2 冻结文件指纹

```text
calcs/riser.js         5cfcfef3
calcs/riserDreq.js     efdc2301
calcs/calcManifest.js  3bfc3e16
```

以上为 SHA-256 前缀，调查期间未变化。

### 2.3 安全边界

- 未执行 `git reset`、`git checkout` 覆盖工作区、`git clean`、`git stash`。
- 未 commit / push / release。
- 未修改冻结文件、正式测试、版本号或发布产物。
- 调查中的临时计算全部使用命令行只读脚本，未写入项目临时文件；本报告是唯一新增项目文件。

---

## 3. 热结识别完整调用链

### 3.1 总链

```text
STL 文件
  → parseSTL
  → buildMesh（BVH）
  → analyzeGeometrySliced（全局几何/壁厚）
  → analyzeHotspotsV3Sliced
      → coarseSample（自适应采样/体素）
      → buildModulusField（局部 V/A 场 + modulusCeilRatio）
      → findPeaks（局部极大 + prominence + NMS）
      → multiscaleVerify / extractRegion / representativePoint
      → hotspots[].peakModulus（**封顶后的 M**）
  → toViewResult（mc = peakModulus）
  → writeHotspotsToProject（hotspots.items.mc、process.mcHotspot）
  → calcManifest riser.calculate
  → runRiser（Mr_target = 1.2 × Mc）
```

### 3.2 关键节点

| 节点 | 文件/函数 | 实际含义 |
|---|---|---|
| STL 输入 | `js/views/designCenter.js` `importFile` | 用户导入的 STL；本地解析 |
| 几何 | `js/engine/geometryAnalysis.js` `analyzeGeometrySliced` | 全局 `wallMax/wallAvg/wallMain/tP50/bodyRef`；不是局部 Mc |
| 热结入口 | `js/engine/v3/hotspotV3.js` `analyzeHotspotsV3Sliced` | V3 默认入口；`?hsV2=1` 才走旧 V2 |
| 粗采样 | `js/engine/v3/sampling.js` `coarseSampleSliced` | `adaptiveVs`、`voxelize`、到表面距离、局部厚度 |
| 模数场 | `js/engine/v3/modulusField.js` `buildModulusField[Sliced]` | 每采样点局部窗口 `V/A`，再乘/封顶 |
| 峰检测 | `js/engine/v3/peakRegion.js` `findPeaks` | 6 邻域局部极大、环带 prominence、NMS |
| 区域/代表点 | `peakRegion.js` `extractRegion` / `representativePoint` | 区域用原始 `V/A` 生长；代表点通常是区域质心 |
| 输出 | `hotspotV3.js:203-218` | `peakModulus: p.M`；按 `peakModulus` 排序 |
| Adapter | `js/engine/v3/v3ViewAdapter.js:33-44` | `mc: h.peakModulus`，无单位/比例变换 |
| 项目写入 | `js/views/designCenter.js:2451-2464` | `hotspots.items.mc = round(h.mc*10)/10`；`process.mcHotspot = round(hotspots[0].mc*10)/10` |
| 冒口选择 | `calcs/calcManifest.js:238-265` | 用户 Mc → 直接采用；`ok` → `process.mcHotspot`；无热点 → `wallHot`（主体壁厚 ÷ 2） |
| 冒口计算 | `calcs/riser.js:248-264` | `Mr_target = Mc × 1.2` → 整数 D/H |

### 3.3 关键代码位置与表达式

- `js/engine/v3/modulusField.js:64`：
  ```js
  let m = w.a > 1e-9 ? w.v / w.a : 0;
  ```
- `js/engine/v3/modulusField.js:83`：
  ```js
  if (d !== null && d > 0) m = Math.min(m, o.modulusCeilRatio * d);
  ```
- `js/engine/v3/configV3.js:45`：
  ```js
  modulusCeilRatio: 1 / 3,
  ```
- `js/engine/v3/hotspotV3.js:203-218`：
  ```js
  hotspots.push({ position: rep, peakModulus: p.M, ... });
  hotspots.sort((a, b) => b.peakModulus - a.peakModulus);
  ```
- `js/engine/v3/v3ViewAdapter.js:36`：
  ```js
  mc: h.peakModulus,   // peakModulus → mc（mm）
  ```
- `js/views/designCenter.js:2463`：
  ```js
  proj.set('process.mcHotspot', Math.round(hs.hotspots[0].mc * 10) / 10, ...);
  ```
- `calcs/calcManifest.js:247-255`：
  ```js
  } else if (hsStatus === 'ok' && hs.length) {
    mc = proj.getV('process.mcHotspot') || 0;
    ...
    note = AUTO_MC_NOTE;
  }
  ```
- `calcs/riser.js:248`：
  ```js
  const Mr_target = Mc * MODULUS_TARGET_RATIO;   // = 1.2 × Mc
  ```

### 3.4 数据含义和精度

- M 场单位 mm；`V` 是局部窗口内实体体素体积，`A` 是窗口内边界面积。
- `peakModulus` 是**封顶后的局部模数**，不是原始 `V/A`，也不是完整铸件的 `V/A`。
- 尺寸传递到项目时保留 0.1 mm；没有 0.01 或更细的工程精度意义。
- 没有发现 Mc 到冒口的隐藏缩放；1.2 是唯一的设计比例。

---

## 4. 热结模数是否可能偏小

### 4.1 【已确认】V3 的 `peakModulus` 有硬上限 `M ≤ (1/3)×d`

`configV3.js:45` 把 `modulusCeilRatio` 设为 `1/3`，`modulusField.js:83` 对每个候选点执行：

```text
M_reported = min(V/A, (1/3) × d)
```

- `d` 是候选点到最近表面距离（半壁厚尺度），不是局部厚度 `t`，也不是完整截面的 `V/A`。
- 对板状/肋状厚结构，中点 `d=t/2`，真实经典模数近似 `M_true=t/2`，封顶上限为 `t/6`，**约 1/3**。
- 代码注释自己写明：`modulusCeilRatio` 是“工程假设 UNKNOWN，待真实 STL 校准”，不是经过真实件验证的物理常数（`configV3.js:45-51`）。
- `peakRegion.js` 只用未封顶 `V/A` 来**提取区域**；报告给冒口的 `peakModulus` 仍是封顶值（`hotspotV3.js:203-218`）。区域修复不能把封顶 Mc 还原。

### 4.2 【已确认】历史和测试直接记录了这一偏差

- `docs/PHASE_V2.0-06A1_MC_PRODUCT_GUARD.md:12-13`：
  - V3 `Mc ≡ (1/3)×d(峰点)`；
  - 板 300×200×40：引擎 **6.667** vs 解析 **20.000**，**0.333×**；
  - 立方 100：1.000×；圆柱 ⌀80×120：0.889×。
- `docs/PHASE24_REPORT.md:54-55`：
  - `modulusCeilRatio=(1/3)×d` 把 ALR2510 厚大轨真实 `V/A≈4.7` 压到 **2.83**；
  - 注释明确：“板/肋状结构 M_true=t/2 被 (1/3)×d 压制 3×——上限按‘表面嵌入半球’校准，对板状结构错误”。
- `docs/PHASE_V2.0-05G_MC_DRIFT_DIAGNOSTIC.md:442`：
  - ceiling 在实验点几乎 100% 生效；
  - 报告建议对 `modulusCeilRatio` 的语义做独立裁决，不能把它当作已验证的物理上界。
- `calcs/calcManifest.js:56-60` 的 `AUTO_MC_NOTE`：
  - 自动 Mc “尚未验证适用于所有几何，板状/长条状热节可能偏低”。

### 4.3 只读合成样本复核（本次调查，不写入项目）

使用现有 `tests/tools/hotspotGeometryGenerator.mjs` 的 `steppedThickness`（20/60 mm）和 `lShape` 等模型，默认 `analyzeHotspotsV3`：

| 模型 | 默认 `peakModulus` | 经典平板/角块参考 M | 比例 |
|---|---:|---:|---:|
| steppedThickness（厚 60 mm 段） | **9.48 mm** | 约 30 mm（t/2） | **0.316×** |
| suddenTransition（厚 60 mm 段） | **9.48 mm** | 约 30 mm | **0.316×** |
| lShape（60 mm 角部） | **9.67 mm** | 约 30 mm | **0.322×** |
| ribBoss | **9.78 mm** | 受凸台/板共同影响，需真实截面判定 | — |
| thickCorner | **9.51 mm** | 受厚角/臂共同影响 | — |

只读把 `modulusCeilRatio` 临时放宽后，steppedThickness 出现 48.75/32.50/24.38 mm 等多个候选，说明**峰位置也会变化**；因此不能把某一个“未封顶值”当作唯一真值，但“默认值远低于经典厚板 M”这一方向是明确的。

### 4.4 【高度怀疑】这是用户反馈的第一主因

- 板状、长条状、厚薄过渡、十字/T 形、筋/凸台、厚角等结构，真实局部模数都有“板/肋”成分；`M ≤ d/3` 会系统性压低这些结构的 Mc。
- Mc 变小后：
  - `Mr_target=1.2Mc` 同比变小；
  - 冒口 D/H 同比变小；
  - 冒口颈 `d_neck=4×Mc×neck_k` 同比变小；
  - 冒口可补缩量 `Vr` 约按 D³ 缩小。
- 这会同时影响铸钢、球铁、铝，因此与“多材料反馈”相符；它**不依赖材料**，是几何层问题。
- 但用户真实件未提供；**不能据合成几何直接断言他们的件 100% 由 ceiling 造成**。这是“高度怀疑”，不是“已确认生产根因”。

### 4.5 其他可能影响热结识别的因素

#### 【已确认】V3 不是按“整体最大 V/A”工作

- 它找局部峰（`findPeaks`）并拒绝大面积均匀区/壳状伪峰；因此“整体最大模数”与热点 Mc 不是同一个量。
- 局部峰、窗口、prominence、NMS、region 体积阈值都会改变 Mc；这不是简单 bug，但会使 Mc 对结构敏感。

#### 【已确认】热结位置是区域代表点，不是峰点

- `representativePoint()` 通常返回 region centroid；`geometrySource` 才记录峰坐标。
- 冒口尺寸只用 Mc，不用位置；位置差异主要影响显示/人工核对，不直接改 D/H。

#### 【已确认】存在真实的遗漏/不稳定案例

- `tests/phase24_test.mjs:85-90` 期望 ALHR4510 **5 个热结**；当前只得到 **2 个**；测试仍失败（历史遗留）。
- 这说明热结识别在某些真实件上不是“稳定到可以无条件信任”；但 2 vs 5 不直接等于“Mc 偏小”，需要逐点核对。

#### 【待验证】`NO_HOTSPOT` 兜底可能偏小

- `calcManifest.js:256-264`：无热点时 `mc=process.wallHot`，而 `wallHot` 来自“主体壁厚 ÷ 2”（`writeHotspotsToProject`；无热结时设置）。
- 如果厚大区因 ceiling/prominence 被判为“均匀/无候选”，全局主体壁厚可能小于真实局部厚度，导致兜底 Mc 偏小。
- 本次没有足够真实件证明这一路径命中用户反馈。

#### 【待验证】采样/网格/多热点

- `coarseMaxRes=128`、`coarseMaxPoints=20000`、`refineMaxPoints=8000`；薄壁/大件/复杂结构可能欠采样。
- 多热点只逐点设计，`primary` 取最大 Mc；没有 feed-zone 合并。若控制补缩的热点未被检出或被 cap 压平，主结果会偏小。
- 这些是“可能放大误差”的因素，不是已确认的第一主因。

---

## 5. 冒口尺寸完整计算链

### 5.1 从 Mc 到 D/H

默认设计中心：`shape='cyl'`、`hd_ratio=1.0`（`CastingProject.js:102-104`；`calcManifest.js:277-285`）。

圆柱模数：

```text
M(D,H) = D·H / (2D + 4H)
```

由 `DfromM(Mr, hd) = Mr·(2+4hd)/hd`；当 `hd=1.0`：

```text
D = 6·Mr = 7.2·Mc
H = round(D) = D
```

所以默认圆柱、H/D=1 下，**D 与 Mc 线性**；Mc 小 3 倍，D 小 3 倍，Vr 小约 27 倍（D²H）。

其他形状（`calcs/riser.js:58-94`）：

- 球顶圆柱：`M=V/A`，`DfromM` 迭代；效率默认 25%。
- 球形：`M=D/6`，`D=6Mr`；效率默认 20%。
- 正方柱：`M=aH/(2a+4H)`；效率默认 14%。

### 5.2 1.2 在哪里

`calcs/riser.js:29-32`：

```js
export const MODULUS_TARGET_RATIO = 1.2;
```

`calcs/riser.js:248`：

```js
const Mr_target = Mc * MODULUS_TARGET_RATIO;
```

### 5.3 尺寸取整与二次缩小

- `sizeAt` 从连续 `DfromM` 取整，向上最多 8 次、向下最多 8 次，寻找**最小可行整数 D**（`riser.js:217-238`）。
- `H=round(D*hd)`；球顶柱 `H≥D/2`；球形 `H=D`。
- 取整通常带来 ±1 mm 级差异，远小于 3 倍；不是主因。
- 没有按材料 shrink/volume 二次缩小尺寸；`Vr/effV/volOk` 只作诊断（`riser.js:296-306`）。

### 5.4 冒口颈

```text
M_neck = Mc × neck_k
d_neck = round(4 × M_neck)
```

`neck_k`：灰铁 0.75、球铁 1.0、铸钢 1.1、铝/铜 1.0（`riser.js:10-15`）。Mc 偏小时，冒口颈同比偏小；但冒口颈不是尺寸主因。

### 5.5 概念区分

| 概念 | 当前值/来源 |
|---|---|
| 目标模数 `Mr_target` | `1.2 × Mc`，决定尺寸 |
| 实际几何模数 `Mr_act` | 由整数 D/H 重算，构造上 ≥ target |
| 冒口尺寸 D/H | 由 `sizeAt` 整数反求 |
| 有效补缩容量 `effV` | `Vr × eff`（eff 由形状/用户选择） |
| 旧体积诊断 `volOk` | `effV ≥ Vc × shrink`，**不参与尺寸** |

不能把 `Mr_target`、`Mr_act`、`D/H`、`effV`、`volOk` 混为一个“冒口够不够”的结论。

---

## 6. 1.2 系数的来源与适用性

### 6.1 来源

- `riser.js:29` 注释明确：1.2 是“当前讨论中的暂定设计比例（137.txt §一.1），**不是已验证的通用工程常数**”。
- `docs/PHASE_V2.0-22_MODULUS_TARGET.md:257`：1.2 不是已验证常数；
- `docs/PHASE_V2.0-22_ACCEPTANCE.md:170`：1.2 仍是暂定比例，**Mc 的全部误差（系统性 0.828× / 板状 0.33× / 旋转漂移）原样继承**。
- Campbell 的 10.6.3.2 给出 `m_f > 1.2 m_c` 作为凝固时间安全系数；它说明 **1.2 是模数安全比例**，不是材料系数，也不是体积/补缩容量保证。
- `MODULUS_RATIO_MIN=1.2` 在 `processInspection.js` 是事后校核阈值，与设计侧 1.2 **数值相同、职责不同**（`riser.js:30-31` 已注明）。

### 6.2 是否可能“1.2 偏小”？

【待验证】
- 没有真实件数据证明 1.2 对所有材料/结构不足。
- 1.2→1.3 只把 D 增大 8.3% 左右；**不能补偿 ceiling 造成的约 3× 偏差**。如果用户的件确实是板/肋结构被 cap 到 1/3，改 1.2 只是掩盖症状，不是修复。
- 1.2 是热模数比例；它不直接保证体积补缩。对高收缩材料，可能“模数够但容量不够”；这是独立问题，不能用简单提高 1.2 解决。
- 因此：**不支持“先把 1.2 改成更大值”作为首选修复**。

---

## 7. 不同材料的适用性

### 7.1 【已确认】尺寸 D/H 不随材料改变

`calcManifest.js:283-286` 把同一个 `mcVal`、`shape`、`hd_ratio` 传给 `runRiser`；`runRiser` 的 `sizeAt` 只用 `Mc/shape/hd`。材料只影响：

- `md.shrink`：旧体积诊断 `needVol`；
- `md.rho`：`Vc` 换算；
- `md.neck_k`：冒口颈；
- 默认 `eff` 由**形状**选，不由材料选。

只读复核（Mc=10、100 kg、cyl/hd1）：

| 材料 | D | H | Vr | effV | d_neck | shrink | volOk |
|---|---:|---:|---:|---:|---:|---:|---|
| 灰铁 | 72 | 72 | 293148.3 | 41040.8 | 30 | 2% | false |
| 球铁 | 72 | 72 | 293148.3 | 41040.8 | 40 | 3% | false |
| 铸钢 | 72 | 72 | 293148.3 | 41040.8 | 44 | 4.5% | false |
| 铝合金 | 72 | 72 | 293148.3 | 41040.8 | 40 | 4.5% | false |

⇒ 铸钢/球铁/铝的反馈不能用“材料专用 D/H 系数”解释；当前**没有材料专用尺寸系数**。 
⇒ 但高收缩材料的**体积/补缩能力**可能不足；旧整件体积校核已不参与尺寸（`riser.js:296-306`），所以这是一个合理的【高度怀疑】第二因素。不能据此直接恢复旧整件体积模型（旧模型假设一个冒口承担整件收缩，本身未验证）。

### 7.2 形状、H/D、工艺

- 默认 `cyl`、H/D=1.0；用户可在结果页改形状/H/D。形状改变会改 D/H 和效率；不是隐藏系数。
- 砂型/金属型、保温/发热冒口：当前只通过 `shape` 的 `eff` 或用户效率体现；**没有材料+铸型+保温的组合修正**。
- 因此“同一 Mc 对所有材料同一尺寸”是当前设计事实；是否足够要由真实补缩验证，而不是换一个材料系数。

---

## 8. 已有测试与历史案例

### 8.1 测试能证明什么

- 能证明：V3 输出稳定、公式/取整/边界、材料参数接线、旧字段兼容、UI 不泄漏 `undefined/NaN`。
- 不能证明：热结 Mc 是真实热模数；不能证明冒口在实际生产中足够。
- `data/riser-benchmark/cases.csv` 当前只有 **1 行表头、0 条数据**（文件 488 B）。没有真实生产基准。
- `tests/real-stl/README.md` 仍要求用户提供人工标注（实际尺寸/壁厚/期望热结），说明真实几何基准未完成。

### 8.2 已知历史问题

- `tests/phase24_test.mjs:85-90`：ALHR4510 期望 5 个热结，当前实际 2 个；本次 `node tests/runner.mjs phase24` 实测 **5 通过 / 1 失败**，失败就是 T5。不是本次调查引入。
- `docs/PHASE_V2.0-06A1_MC_PRODUCT_GUARD.md`：已将自动 Mc 从“可直接采用”降级为“未经确认的估计值”，但**算法仍偏小 3 倍量级**；它明确没有修改 `modulusCeilRatio`。
- `docs/PHASE_V2.0-22_ACCEPTANCE.md`：P0-22 冻结时已写明 1.2 暂定、Mc 误差原样继承；`cases.csv` 0 行。
- `docs/PHASE_V2.0-05G`：ceiling 在所有测试点几乎 100% 生效，建议独立裁决其语义；当前仍是 `1/3` 且被当作产品输入。

### 8.3 结论

【已确认】现有测试主要验证“程序输出稳定/公式一致”，**没有验证热结识别工程准确性和真实冒口是否足够**。 
【已确认】真实生产基准为空，不能从测试证明“冒口偏小”或“冒口正确”。

---

## 9. 可能导致冒口偏小的原因排序

### 1）【高度怀疑】V3 `modulusCeilRatio=1/3` 压低板/肋结构 Mc

证据最强，影响最大。板状/长条/厚薄过渡/十字/T/筋/厚角的真实 M 与 `(1/3)d` 封顶存在系统性差距；历史 06A1 实测板 **0.333×**，本次 stepped/lShape 只读复核约 **0.32×**。 
后果：Mc↓ → `Mr=1.2Mc`↓ → D/H↓ → Vr↓ → 冒口可能明显偏小。 
但用户真实件未提供，不能断言每件都由此造成。

### 2）【高度怀疑】尺寸只由模数决定，高收缩材料的体积/补缩容量被忽略

`runRiser` 已删除旧 `f` 体积迭代；`volOk` 只是诊断。铸钢/球铁/铝 shrink 较高（4.5/3/4.5%），可能“模数够、体积不够”。 
这与“反馈集中在铸钢、球铁、铝”相符；但旧整件体积模型本身没有生产依据，不能直接恢复。 
需要局部补缩区/容量验证，而不是简单提高 1.2。

### 3）【待验证】无热点/低置信度时用 `wallHot=bodyRef/2` 兜底

如果厚大区因 cap/prominence/采样被判为 NO_HOTSPOT，兜底只取主体壁厚/2，可能小于局部厚大区。 
需要逐件确认用户件是否走了该分支。

### 4）【待验证】热结选择/多热点/采样

- 只取最大 Mc 的主热点；不合并相邻热点，不按 feed-zone 分区。
- V3 的局部峰可能偏在表面/局部特征；ALHR4510 5→2 说明检测不稳定。
- 采样分辨率对大件/薄壁/复杂结构有限。
- 这些会放大误差，但目前没有证据说明是第一主因。

### 5）【不支持】单靠 1.2 系数偏小

1.2 是暂定的热模数安全比例，不是材料系数；没有生产证据说明 1.2 单独造成 3× 偏小；1.2→1.3 只能 +8% 左右，不能补偿 ceiling 的 3× 量级。 
1.2 可以作为待验证的第二因素，但不应先改数值。

### 6）【已确认但不是“偏小 bug”】形状/H/D/效率

默认 `cyl`、H/D=1.0；用户可改。形状和 H/D 会显著改变尺寸；如果用户实际使用保温/发热冒口或不同 H/D，结果本来就会不同。 
这些是设计输入，不是隐藏缩小因子。

---

## 10. 已确认的问题

1. **V3 `peakModulus` 被 `min(V/A, (1/3)d)` 封顶**，且该封顶值直接成为冒口 Mc。
2. **峰位置/区域/代表点分离**：区域可用 raw V/A，但报告/冒口只用封顶 peak M。
3. **`calcManifest` 使用 `process.mcHotspot`**；自动 Mc 的提示只是警告，不会纠正数值。
4. **默认 D/H 与 Mc 线性**：`cyl`/H/D=1 → D=7.2Mc；Mc 偏小会等比缩小 D，Vr 约立方缩小。
5. **尺寸与材料无关**；材料只影响 neck、rho、shrink 诊断，不改变 D/H。
6. **旧体积校核不参与尺寸**；`volOk` 为诊断，不能靠它自动放大。
7. **1.2 是暂定比例**，不是已验证的通用常数；`Mc` 的误差原样继承。
8. **没有真实生产基准**：`cases.csv` 0 数据；现有测试不能证明实际冒口足够。
9. **ALHR4510 热结数历史测试仍失败**（期望 5，实际 2）。
10. **无热点时使用主体壁厚/2 兜底**，可能不适用于局部厚大区。

---

## 11. 尚未证实的假设

- 假设 A：用户反馈的冒口偏小主要由 `modulusCeilRatio` 引起。**【高度怀疑】**，需真实件逐件复核。
- 假设 B：1.2 对这些材料/结构普遍偏小。**【待验证】**，无生产数据。
- 假设 C：高收缩材料的体积不足是第二主因。**【高度怀疑】**，但旧整件体积模型不能直接作为修复。
- 假设 D：NO_HOTSPOT 兜底命中了部分用户件。**【待验证】**。
- 假设 E：形状/H/D/保温条件与用户实际不一致，导致主观“偏小”。**【待验证】**。
- 假设 F：多热点/feed-zone 未合并导致局部冒口偏小。**【待验证】**。

**【不支持】**：仅凭“1.2”一个数字就能解释全部反馈；或把 1.2 直接改成 1.3/1.4 就能修复。

---

## 12. 下一阶段验证方案

### A. 热结识别验证

必须收集：

- 有明确局部厚度的板、杆、厚薄过渡、十字/T、筋/凸台、厚角、多热点模型；
- 每个模型的人工截面厚度/模数、热点位置、期望热点数量；
- 现有 `steppedThickness`/`lShape`/`ribBoss` 等合成件作为解析对照（不写入正式基准）；
- 真实件至少 3~5 个，提供图纸/截面/人工标注。

对照：

1. 原始 `V/A`、`(1/3)d`、经典形状模数（板 t/2、圆柱 D/4、球 D/6）三者并列；
2. 默认封顶 Mc 与未封顶诊断值并列；
3. 位置/区域/峰点分别记录；
4. 只读脚本可复用，不修改生产代码。

### B. 冒口系数验证

在不改正式算法的前提下：

- 对同一 Mc、同一形状/H/D，离线比较 1.2/其他候选比例（只做数学对照，不写产品默认值）；
- 同时比较 `Mr_target`、`Mr_act`、D/H、Vr、effV；
- 先固定 Mc（人工确认）再比较系数，否则无法分离“Mc 误差”与“系数误差”。

### C. 材料差异验证

- 同几何、同 Mc 下，分别用灰铁/球铁/铸钢/铝的 shrink、neck、工艺条件计算容量；
- 必须区分 D/H 尺寸、冒口颈、有效容量、真实补缩效果，不能把“尺寸相同”当作“效果相同”；
- 高收缩材料需独立验证体积/补缩区，而不是直接改 1.2。

### D. 真实生产验证

**必须数据：**

- STL/图纸、材料牌号、铸造工艺/铸型、实际冒口 D/H/位置/类型；
- 实际缩孔/缩松结果（X射线、解剖、探伤或加工后检查）；
- 实际补缩效果/缺陷位置；
- 铸件重量/壁厚/局部热节尺寸。

**辅助数据：** 浇注温度、孕育/球化、砂型强度、保温/发热套、浇注时间、生产批次。

没有这些，不能判断“冒口偏小”是算法还是工艺。

### E. 修改决策标准

只有满足以下证据才考虑改算法：

1. 至少多个真实件复现用户反馈；
2. 独立人工/截面/其他软件对照显示 Mc 或容量确实偏低；
3. 差异方向与 `modulusCeilRatio`/体积/材料假设一致；
4. 改动后能解释并改善缺陷，而不是仅让数字变大；
5. 有回归样本（正向+反向）避免把正常件改坏。

单凭用户主观“偏小”或单个案例，不应直接修改冻结算法或 1.2。

---

## 13. 是否建议修改算法

**本阶段不建议直接修改。**

优先顺序：

1. **先做真实件/截面 Mc 对照**，确认 ceiling 是否是用户件的主因；
2. 再决定 `modulusCeilRatio` 的语义（物理上界 vs 经验压缩系数）——这是产品决策，不是本调查能单独裁决的；
3. 对高收缩材料，先验证体积/补缩容量，再考虑是否引入局部补缩区；
4. **不要把 1.2 直接改成 1.3/1.4**；它不能修复 3× 量级，且会掩盖输入误差；
5. 在数据足够前，保持冻结算法不变，保留现有“自动 Mc 未确认”提示。

---

## 14. 执行摘要（对应命令最终 5 问）

1. **是否找到了热结识别可能偏小的证据？**
   **是，强证据。** V3 的 `peakModulus` 被 `(1/3)d` 封顶；历史 06A1 实测板 0.333×；本次只读 stepped/lShape 复核约 0.32×。但尚未对用户真实件逐件确认。**【高度怀疑】**，不是已确认生产根因。

2. **是否找到了 1.2 系数可能不适用的证据？**
   **没有直接证据。** 1.2 是暂定热模数安全比例；1.2→1.3 只有约 +8% 尺寸，不能解释 3× 偏小。**【暂不支持先改 1.2】**；需要真实容量/缺陷数据。

3. **是否发现其他可能导致冒口偏小的环节？**
   **有：** 尺寸只由模数决定，高收缩材料的体积/补缩容量被忽略；NO_HOTSPOT 用主体壁厚/2 兜底；多热点不合并；采样/检测不稳定。均为【高度怀疑/待验证】。

4. **当前最值得优先验证的三个问题：**
   1. 用户真实件的 V3 Mc 与人工截面/经典模数差多少？是否正好落在 1/3 封顶？
   2. 高收缩材料在现有模数冒口下，体积/补缩容量是否确实不足？
   3. 用户件是否走了 NO_HOTSPOT 兜底或多热点选择错误？

5. **下一阶段建议：**
   做一次**只读真实件对照**：收集 3~5 个有截面/缺陷结果的钢板/长条/厚薄过渡件，比较 `V/A`、`(1/3)d`、人工模数、冒口实际尺寸和缺陷；在此之前不改生产算法、不改 1.2。

---

## 15. 证据索引

- 冻结/版本：`js/version.js`、`package.json`、`calcs/riser.js:29-32`
- 热结入口：`js/engine/v3/hotspotV3.js`、`js/engine/v3/modulusField.js`、`js/engine/v3/configV3.js:45`
- 封顶：`modulusField.js:83`、`configV3.js:45-51`、`peakRegion.js:123`
- 输出：`hotspotV3.js:203-218`、`v3ViewAdapter.js:36`
- 项目写入：`designCenter.js:2451-2464`
- 选择/兜底：`calcManifest.js:238-265`
- 冒口：`calcs/riser.js:58-94, 217-264, 296-306`
- 历史证据：`docs/PHASE_V2.0-06A1_MC_PRODUCT_GUARD.md:12-22`、`docs/PHASE24_REPORT.md:54-55`、`docs/PHASE_V2.0-05G_MC_DRIFT_DIAGNOSTIC.md:442`、`docs/PHASE_V2.0-22_ACCEPTANCE.md:170`
- 测试：`tests/phase24_test.mjs:85-90`；`data/riser-benchmark/cases.csv`（0 数据）
- 只读复核：本次命令行脚本使用 `tests/tools/hotspotGeometryGenerator.mjs` 生成 stepped/lShape 等；未写入项目文件。

---

**调查结束。未修改任何生产代码或测试；只新增本报告。**
