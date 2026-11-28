# PHASE V2.0-177 · 热结局部壁厚能力审计 + 免冒口经验阈值研究

> 命令：`D:\CDXProject\新建 文本文档 (177).txt`
> 日期：2026-10-28 ｜ 基线：本地 `main` @ `09cd01a`（V2.0.0 发布后）
> 性质：**只读调查 / 离线研究**。不修改正式算法、UI、测试断言、版本或发布产物；未提交 / 推送 / 发布。

---

## 0. 结论摘要

1. **当前产品没有可靠的“每个热结位置的局部壁厚”字段。**
   - V3 默认输出 `position / peakModulus / regionVolume / confidence / geometrySource`。
   - `position` 通常是热结区域**质心**（质心不在实体内时回退到区域采样点），不是峰值点；`geometrySource` 才记录峰值坐标。
   - V3 `hotspots` / `CastingProject.hotspots.items` 中没有局部壁厚；只有全局 `S`、`wallMax`、`wallAvg`、`wallMain`、`tP50`。
   - V2 开发路径（`?hsV2=1`）有 `localThickness = 2×dRefined`，但它只是“代表点到最近表面距离×2”，不是真实局部截面厚度，且默认 V3 不使用。

2. **引擎底层可以在 H 点算出几个候选量，但没有一个可直接称为“局部壁厚”。**
   - `dSurf(H)`：H 到最近表面的距离；`2d` 是以 H 为球心的最大内切球直径（下界）。
   - `tD2(H)=d+d2`：现有 `localThicknessStats` 的“局部完整厚度”，沿最近表面法线找远侧表面。
   - `chordMin/Median`：过 H 的多方向弦长（研究定义）。
   - 24 个真实热点都能返回数值；**能返回数值不等于能可靠识别局部厚度**。

3. **解析/生成几何验证表明现有测度有明显失效模式：**
   - 平板中心：`tD2` 可能为 **null**（对称中心，远侧命中被 `>d×1.02` 条件跳过）；`2d`/`chordMin` 可给出 20。
   - 圆筒壁中点：`tD2 = 89.87 mm`，真实壁厚 10 mm，**沿法线穿过了空腔**；`chordMin=10` 正确。
   - 立方体角点：`2d=10`、`chordMin=14.14`，真实局部特征 50；`tD2=50` 正确，但弦长法在角点失效。
   - 筋+凸台：平板点 `tD2=60`（真实板厚 10），`chordMin=21.21`；厚角节点 `tD2=330`（真实角块 60），`chordMin=80`。**在交汇/筋/角部，tD2 和弦长都可能沿臂或相邻结构跑偏。**
   - 结论：**没有单一现成测度可以同时覆盖板、杆、管、筋交汇、角部和近表面热点。**

4. **全局 `S` 对局部热节不具代表性：**
   - 24 个真实热点中，`tD2(H)/S` 范围 **0.49~5.30**；14/24 超出 0.8~1.2。
   - ALR2510_v1：S=3.587 mm，H1/H2 的 `tD2`=18.4/19.0 mm（约 5.1~5.3×S）；厚轨远厚于 S。
   - HR4012_print2：S=64.423 mm，H1/H2 的 `tD2`=31.7/35.3 mm，H5=95.4 mm；同一模型内局部差异很大。

5. **H 与峰值 P 不是同一个点。**
   - H 通常是区域质心（有回退），P 是 `geometrySource` 记录的峰值坐标。
   - H-P 距离中位 **15.98 mm**、最大 **101.04 mm**；24 个热点中 20 个 H-P > V3 的 `vs`。
   - 局部厚度必须在“热结代表点”和“峰值点”之间明确口径；当前 UI 显示的是 H，不是 P。

6. **免冒口阈值：有，但全部是条件性/工艺特定的；没有可直接套到 STL 的通用阈值。本样本 24 个 V3 `peakModulus` 范围为 1.29~10.16 mm，不能按 7.5/25 mm 阈值直接分类，因为材料/工艺未知且 Mc 定义不同。**
   - 灰铸铁（湿型，特定小件）：`Mc≤0.75 cm（7.5 mm）` 时可用**浇注系统当冒口**；这不是“完全不补缩”。
   - 球铁（刚性铸型，150 mm 立方体实验）：`Mc≥2.5 cm（25 mm）` 可无冒口；需过共晶、低浇温、刚性铸型。
   - 球铁（湿型薄小件）：`Mc≤0.48 cm（4.8 mm）` 可用浇注系统当冒口；和上面的 25 mm 不是同一路线。
   - 铝合金：没有找到可靠的临界 `Mc` 或通体壁厚阈值；薄壁 5~7 mm 的补缩通道案例只能说明“通道会堵”，不能给出通用界限。
   - **没有通用“通体壁厚”阈值。** 文献中的 0.75 cm / 25 mm 是模数，不是壁厚。

7. **决策建议：**
   - **局部壁厚值得作为 PHASE 178 的首要研究目标**，但必须是离线原型：局部最大内切球/中轴尺度 + 空腔/筋臂约束 + 已知几何验证。
   - **不要把现有 `S`、`2d`、`tD2`、`chordMin` 单独当正式局部厚度。**
   - 免冒口规则只能作为**带来源的条件性候选**；默认输出“信息不足”，不能自动判“可免冒口”。
   - 下一阶段最值得做的一件事：做出可验证的局部厚度原型（不是先做免冒口 UI）。

---

## 1. 当前代码能力审计

### 1.1 实际调用链

设计中心默认 V3（`designCenter.js:79`，`USE_V2 = ?hsV2=1`）：

```text
importFile
  → parseSTL
  → buildMesh (BVH)
  → analyzeGeometrySliced
      → buildDistanceField (体素 + 距离)
      → 全局 wallMax / wallAvg / wallMain
  → analyzeHotspotsV3Sliced
      → coarseSample
          → adaptiveVs / voxelize
          → 每采样点 d = distanceToSurface
          → localThicknessStats: t = d + d2
          → thin = {tP10,tP50,thinFrac,tArr}
      → refineSample（每个候选区域）
          → 局部 pts / dists / tArr / thin
      → buildModulusField / findPeaks / extractRegion / representativePoint
      → hotspots: position=region centroid, peakModulus=M(peak)
  → toViewResult
      → hotspots + sampling + debug.v3
  → bodyRefOf(state.analysis, debug.v3.coarse.thin)
      → S = max(bodyWallOf, tP50)
  → writeGeometryToProject / writeHotspotsToProject
```

### 1.2 字段、定义、是否保留

| 字段 | 真实计算 | 作用域 | 当前产品是否保留/显示 |
|---|---|---|---|
| `wallMax` | 距离场内部点 `d` 的最大值，亚体素邻域精化后 ×2 | **全局** | `state.analysis` → `geometry.wallMax` |
| `wallAvg` | 内部采样点 `d` 的算术平均 ×2 | **全局**（按采样点，非体积加权） | `geometry.wallAvg` |
| `wallMain` | 全局 `d` 直方图峰值；可能再与 p95×2 取大 | **全局** | `geometry.wallMain` / `bodyWallOf` |
| `tP50` | 所有粗采样点的 `t=d+d2` 的中位数 | **全局** | `debug.v3.coarse.thin.tP50` |
| `S=bodyRef` | `max(bodyWallOf(geom), tP50)` | **全局** | UI “主体壁厚”、`process.wallUsed` |
| `hotspot.position` | 热结区域 `region.centroid`，经 `isInside` 验证 | **每热点** | `hotspots.items.x/y/z` |
| `hotspot.peakModulus` | 峰值点的局部 `V/A`（封顶前/后的 M 场） | **每热点** | `process.mcHotspot` / 结果 |
| `geometrySource` | 峰值点坐标字符串 | **每热点 debug** | `hotspots` 的 debug 原文，不参与项目字段 |
| `regionVolume` | 区域连通体积 | **每热点** | `hotspots.items.regionVolumeCm3` |
| `regionArea` | `volume / meanM` | **每热点** | V3 内部/显示辅助，不是厚度 |
| `confidence` | V3 检测置信度（模数、显著度、体积、尺度稳定性） | **每热点** | `hotspots` / 列表；**不是局部厚度置信度** |
| V2 `localThickness` | 代表点 `2×dRefined` | 每热点（仅 V2） | `?hsV2=1` 才有；默认 V3 无；项目字段也不保留 |
| `dSurf(H)` | `distanceToSurface(geometry,[H])` | 每点 | 未在产品中调用/显示 |
| `tD2(H)` | `localThicknessStats` 对单点求 `d+d2` | 每点 | 引擎可计算；V3 输出/项目字段不保留 |
| `chord` | 过 H 的多方向弦长（研究） | 每点 | 仅本实验 |

### 1.3 关键事实：局部厚度没有被“算出来并留下”

- `sampling.js:196` 的 `coarseSample` 确实计算了 `thin.tArr`（每个采样点的 `t=d+d2`）。
- 但 `hotspotV3.js` 只把 `coarse.thin` 的**汇总统计**（`tP10/tP50/thinFrac`）放进 `debug`；`tArr` 不进入返回对象。
- `refineSample` 同样有局部 `thin.tArr`，但 `debug.refine` 只保留 `region / gs / vs / pts数量 / maxM / peaks`，没有点级 `dists`/`tArr`。
- `toViewResult` 不添加局部厚度。
- `CastingProject.hotspots.items` 只写 `id/x/y/z/mc/regionVolumeCm3/peaks`，没有 `localThickness`。
- `state.geometry` / `state.mesh` 仍在内存中（3D 视图使用），因此未来可以**重新查询**；但当前没有查询、没有字段、没有 UI、没有测试。

### 1.4 V2 的 `localThickness` 是什么

`js/engine/hotspot.js:569`：

```text
localThickness = 2 × dRefined
```

`dRefined` 是在 V2 代表点附近亚体素细化的最大到表面距离。它仍然是“2×最近表面距离”，不是“沿局部截面测量的壁厚”；只是 V2 把它命名为 `localThickness`。默认 V3 未使用这个字段，项目也不保存它。

### 1.5 现有验证覆盖

- `tests/phase23_test.mjs`：`localThicknessStats` 在 40 mm 平板、3 mm 薄板上验证 `tP50`；测试的是**表面/均匀薄板**，不是任意热结点。
- `tests/phase26_test.mjs`：`bodyRefOf` 在 ALR2510、cube50 上验证；验证的是**全局主体壁厚链**。
- `tests/geometry_test.mjs`：`wallMain/wallMax` 与 golden 期望；全局。
- **没有测试**验证“热结点 H 的局部厚度”与人工截面/图纸的一致性。

---

## 2. 局部厚度定义必须分开

### 2.1 六个概念

| 概念 | 定义 | 适用/偏差 |
|---|---|---|
| **S：全局主体壁厚参考** | `max(bodyWallOf, tP50)` | 用于主体参数/异常提示；**不能代表热点局部** |
| **全局最大厚度** | `wallMax = 2×max d` | 最大内切球直径的全局近似；不是局部厚度 |
| **H 点最近表面距离** | `dSurf(H)` | 到最近表面的距离；近表面热点很小，不代表截面厚度 |
| **H 点最大内切球直径** | `2×dSurf(H)` | 以 H 为球心的最大球；是局部厚度的**下界**，不是中轴厚度 |
| **H 点局部完整厚度** | `tD2=d+d2`（现有 `localThicknessStats`） | 在表面/简单板近表面有效；对称中心会 null；可穿空腔/沿臂 |
| **热结周边代表性厚度** | 目前没有正式定义/字段 | 需要区域统计/局部中轴，不能拿球体积或 `S` 代替 |
| **Mc** | 局部 `V/A`（模数，mm） | 不是厚度；仅在已知形状下可换算（板 2Mc、圆柱 4Mc、球 6Mc） |

### 2.2 结构偏差

- **平板**：`2d` 在中心附近接近厚度；近表面会低估；`tD2` 在对称中心可能 null，但在近表面可给出板厚。
- **杆/圆柱**：中心对称时 `tD2` 可能 null；`2d` 在中心接近半径×2，近表面低估；`chordMin` 在中心接近直径。
- **管/空腔**：`tD2` 可能沿法线穿过空腔，得到“外径”而不是壁厚；必须在局部球/连通性上排除空腔。
- **筋/凸台/交汇**：`tD2` 可沿筋臂跑到远端；`chordMin` 可在凸角/交汇处截出短对角线；两者都不可单独作为局部厚度。
- **近表面热点**：`2d` 系统性低估；H 与 P 不一致时更明显。
- **全局壁厚不一致**：S 可能远小于或远大于热点局部，不能用一个全局数替代。

**结论：** 当前能算的是“若干局部几何量”，不是一个已验证的 `localThickness(H)`。

---

## 3. 只读验证结果

### 3.1 解析/生成几何（已知真值）

完整数据：`tests/experiments/out/phase177_local_hotspot_thickness.json` / `.csv`。

| 几何/点 | 已知厚度 | `2d` | `tD2` | `chordMin` | 说明 |
|---|---:|---:|---:|---:|---|
| plate20 中心 | 20 | 20 | null | 20 | tD2 在对称中心无远侧命中 |
| plate20 近表面（y=8） | 20 | 4 | 20 | 20 | 2d 低估；tD2/chord 正确 |
| cube50 中心 | 50 | 50 | null | 50 | 对称中心，tD2 null |
| cube50 角点 (20,20,20) | 50 | 10 | 50 | **14.14** | 2d 低估；chordMin 被凸角短对角线击穿；tD2 正确 |
| cylinder100 中心 | 50/100* | 50 | null | 50 | 短圆柱，最近面是端面；局部尺度取 50 |
| cylinder100 近侧面 | 50/100* | 35.96 | **99.88** | 50 | tD2 沿径向得到直径，不是最小截面 |
| tube_wall10 壁中点 | 10 | 9.99 | **89.87** | 10 | tD2 穿过空腔（外径），严重失效 |
| longBar 中心 | 40 | 40 | null | 40 | tD2 对称中心 null |
| ribBoss 凸台中心 | 50 | 50 | 60 | 60 | tD2/chord 把下方板一并算入，+20% |
| ribBoss 平板点 | 10 | 10 | **60** | **21.21** | tD2 沿筋臂/凸台；chord 被交汇截短 |
| thickCorner 角块中心 | 60 | 60 | **330** | **80** | tD2 沿长臂；chord 也不等于角块厚度 |
| thickCorner 臂 | 20 | 20 | null | 20 | tD2 对称中心 null；chord 正确 |

`*` 短圆柱有高度 50 与直径 100 两个尺度；这里把“最小截面尺度”写作 50，说明“局部厚度”本身需要先定义。

**结论：**
- `2d` 始终是“以 H 为球心的内切球直径”，不是中轴厚度；在近表面/角点会低估。
- `tD2` 在简单板的近表面有效，但在对称中心、管壁、筋/凸台、厚角节点会失效（null、穿空腔、沿臂）。
- `chordMin` 对板/杆/管壁有效，但在凸角/交汇处会被短对角线或相邻截面击穿。
- 没有一个现成量通过全部已知几何。

### 3.2 真实 STL（24 个 V3 热点）

样本：176 的 7 个案例；完整表在 JSON/CSV。

| 案例 | S | `tD2(H)` 范围 | `tD2/S` 范围 | H-P 距离（中位/最大） | 备注 |
|---|---:|---|---:|---|---|
| ALHR4510 | 24.09 | 24.15~24.16 | 1.00 | 52.0 / 53.4 | tD2 与 S 接近；H 与 P 相差很大 |
| ALR2510_v1 | 3.59 | 6.51~19.02 | 1.82~5.30 | 5.7 / 15.4 | S 严重低估厚轨；H1/H2 局部约 18~19 |
| ALR2510_v1_1 | 56.74 | 56.62~67.02 | 1.00~1.18 | 21.4 / 37.0 | 局部/主体相近 |
| HR4012_print2 | 64.42 | 31.74~95.42 | 0.49~1.48 | 33.5 / 101.0 | 同一大板内差异极大 |
| ALHR4520A_v1 | 21.66 | 25.62~66.39 | 1.18~3.07 | 20.8 / 20.9 | S 小于局部；带网格警告 |
| ALHR4520A_v3 | 15.06 | 15.00~35.00 | 1.00~2.32 | 8.7 / 16.0 | 杆状，局部有厚区 |
| ALHR4530_v2 | 20.01 | 15.00~43.45 | 0.75~2.17 | 28.5 / 58.2 | 薄板/多热点差异大 |

- `tD2(H)/S` 在 24 个热点中 **14/24 超出 0.8~1.2**；S 不能作为局部厚度。
- `tD2` 与 `chordMin` 有 21/24 在 ±20% 内一致，但 3 个不一致（HR4012 H5、ALHR4520A_v1 H1、ALHR4520A_v3 H1），且一致也不等于真值；合成几何已证明两者都会失效。
- **H 是区域质心，不是峰值 P**：H-P 中位 15.98 mm、最大 101.04 mm；20/24 超过 V3 `vs`。`geometrySource` 的峰值点局部量有时更离谱（例如 HR4012 H1 的 `tD2(P)=70` vs `tD2(H)=31.7`；ALHR4520A H2 的 `tD2(P)=276.9`），说明不能简单把 P 当成“更真实的局部厚度点”。

### 3.3 STL 质量与采样

- `ALR2510_v1`：V3 sampling `resolution`（S=3.59，1.79 层），但 H1/H2 厚轨的 `tD2`/chord 一致，约 18~19 mm；局部值比 S 更接近厚轨尺寸，但仍受 H 定位和 vs≈2 mm 影响。
- `ALHR4520A_v1`：2 非流形边 + 5 绕向冲突；局部数值只能作警告，不能作为正式结论。
- `HR4012_print2`、`ALHR4510`、`ALR2510_v1_1`、`ALHR4520A_v3`、`ALHR4530_v2` 主实验网格干净；但**没有图纸/人工截面**，真实尺寸只能做相对核对，不能宣称“已验证”。
- 合成几何验证了测度的失效模式；真实件只验证了“能算、量级有时合理”，没有验证“就是局部厚度”。

---

## 4. 免冒口经验阈值检索

### 4.1 证据表（完整 CSV：`tests/experiments/out/phase177_riserless_threshold_evidence.csv`）

分类：
- **1**：明确原始来源 + 实验支持，且范围较可定义；
- **2**：来源可靠，但只在特定工艺/几何下成立；
- **3**：行业经验/二手资料，尚缺充分验证；
- **4**：没有找到可靠数值。

| ID | 材料/工艺 | 原始规则/数值 | 关键条件 | 分类 | 软件可用性 |
|---|---|---|---|---|---|
| G1 | 灰铸铁 / 湿型 | **Mc≤0.75 cm（7.5 mm）可用浇注系统当冒口**（不是完全不补缩） | 湿型、小件、内浇道按冒口颈设计；文中飞轮 Mc=1.2 cm 也通过工艺实现无独立冒口 | **3** | 仅条件性候选；需 CE/铸型/浇注系统 |
| G2 | 灰铸铁 / 湿型 | Mc<2.5 cm 应放冒口；Mc 0.75~2.0 cm 控制压力冒口（二次资料） | 常规湿型；与 G1 的“浇注系统当冒口”不是同一路线 | **3** | 不可直接用；与 G1 有口径冲突 |
| G3 | 灰铁/球铁 | CE 3.6~4.0% 净补缩趋近零；但时序差可能仍需小冒口；CE>4.3% 有利 | 孕育、刚性、浇注、局部热节 | **2** | 只能条件性提示 |
| D1 | 球铁 / 刚性铸型 | **Mc≥2.5 cm（25 mm）可无冒口**（150 mm 立方体实验） | 过共晶、低浇温、刚性铸型、型腔不胀大 | **2** | 条件性候选；需完整过程输入 |
| D2 | 球铁 / 非常刚性铸型 | 最小显著模数 1.0 in（25 mm）；浇温 1,270~1,350°C；快浇、排气、锁紧 | 高冶金质量、刚性铸型；必要时约 2% 体积小暗冒口 | **3** | 仅条件性候选；原文未逐页核验 |
| D3 | 球铁 / 湿型薄小件 | **Mc≤0.48 cm（4.8 mm）可用浇注系统当冒口** | 湿型、薄小、浇注系统设计；和 D1 不是同一路线 | **3** | 仅条件性候选；需浇注系统 |
| A1 | 铝合金 / 砂型 | 没有找到临界 Mc/壁厚；案例中 5~7 mm 薄壁补缩通道堵塞，增到 8 mm + 保温冒口才改善 | 补缩通道、局部热节、氧化膜/压力 | **4**（阈值） | 不可自动判定；只能提示风险 |
| A2 | 铝合金 / 砂型 | 补缩距离算例 L≈4~4.5T；不是免冒口阈值 | 合金/铸型/浇注系统；背景不完全明确 | **3** | 可作补缩距离参考，不能当免冒口规则 |
| S1 | 铸钢 / 湿型 | Pellini `Ld=4.5T=2.5T 边缘 + 2.0T 冒口侧`；W/T≥3，约 1~4 in | 低碳钢、湿型；不是目标材料 | **1**（但不适用） | 不可移植到灰铁/球铁/铝 |
| U1 | 全部目标材料 | **没有找到可直接用于 STL 几何 + 材料大类 → 自动免冒口的通用阈值** | 需材料/CE、铸型、孕育、浇注、通道、缺陷结果 | **4** | 默认“信息不足” |

### 4.2 材料分别判断

**灰铸铁**
- 有 **0.75 cm（7.5 mm）** 的湿型小件“浇注系统当冒口”经验阈值；这是“无独立冒口”，不是“零补缩”。
- 另一份教学资料给出“Mc<2.5 cm 应放冒口”，与 0.75 cm 不属同一工艺路线，不能合并成一个阈值。
- CE 3.6~4.0% 净补缩趋近零，但石墨膨胀时序、孕育、铸型刚性和局部热节仍决定是否需要小冒口；**没有可靠的通体壁厚阈值**。

**球墨铸铁**
- 1982 年 150 mm 立方体实验：`Mc≥2.5 cm（25 mm）`，配过共晶、低浇温、刚性铸型，可无冒口；这是**特定几何/工艺**的实验结论。
- 湿型薄小件另有 `Mc≤0.48 cm（4.8 mm）`“浇注系统当冒口”经验；25 mm 与 4.8 mm 是**不同路线**，不是矛盾数字可以互相替代。
- 没有证据支持“任意球铁件 Mc≥25 mm 就自动无冒口”；仍需 CE、球化/孕育、铸型刚性、浇注/补缩时间差。

**铝合金**
- 没有找到可靠的临界 Mc 或通体壁厚阈值。
- 5~7 mm 薄壁储油柜案例说明薄壁可能先凝固、截断补缩通道；8 mm 是案例修正，不是通用界限。
- 补缩距离 L≈4~4.5T 是**距离**，不是“可不设冒口”的阈值；且铝合金的固态补缩/双氧化膜/压力条件不能忽略。

### 4.3 不能混用的概念

- **最小可铸壁厚**（造型能力）≠ 免冒口壁厚。
- **冒口模数设计规则**（如 `Mf≥1.2Mc`）≠ 免冒口阈值。
- **补缩距离**（L=2.0T/4.5T/…）≠ 球径，也≠ 局部厚度。
- **整体铸件模数** ≠ V3 的局部 `peakModulus`。
- **壁厚** ≠ 模数；0.75 cm / 25 mm 是模数，不是壁厚。

---

## 5. 必须回答的问题

### 5.1 当前能否可靠识别热结位置局部壁厚？

**不能。**
- 引擎可以计算 `dSurf`、`2d`、`tD2`、`chord`，24/24 热点都能返回值。
- 但现有产品没有保存/显示这些字段；且合成验证表明 `2d`/`tD2`/`chord` 各自在近表面、管腔、角点、筋交汇处失效。
- 不能把 `S`、`wallMax`、`wallAvg`、`wallMain` 或 V2 `localThickness` 直接当作局部壁厚。

### 5.2 如果不能，最小可行研究方向是什么？

**局部最大内切球/中轴尺度**：
1. 在 H/P 周围定义一个**局部搜索区**（不能直接用全局 S；建议基于 V3 region / 局部 R / 局部采样尺度）。
2. 在局部距离场中找局部极大点（中轴），取包含/最接近 H 的局部最大内切球半径 `R_local`。
3. 局部厚度候选 `2R_local`；同时报告球心、半径、置信度，并检查球是否穿过空腔/是否在目标连通域。
4. 在 plate/rod/tube/ribBoss/thickCorner 等已知几何上验证，再与真实剖面对照。
5. 先做离线原型，不接入正式 UI/算法。

### 5.3 现有字段各自适合什么用途？

| 字段 | 适合 | 不适合 |
|---|---|---|
| `S=bodyRef` | 全局主体壁厚参考、浇注时间/主体参数兜底、异常提示 | 热结局部厚度、局部补缩判定 |
| `wallMax` | 全局最大厚度/厚薄突变提示 | 局部最大厚度、热点厚度 |
| `wallAvg` | 全局平均参考、`bodyWallOf` fallback | 真实平均壁厚、局部厚度 |
| `wallMain` | 全局主体厚度候选（需可信区间校验） | 局部热点厚度 |
| `tP50` | 全局“主体常见厚度”参考 | 单个热点的局部厚度 |
| `Mc` | 模数设计、尺寸反求 | 直接当厚度（只能按已知形状换算） |
| `regionVolume/area` | 热结区域规模 | 厚度/补缩体积 |
| V2 `localThickness` | 旧的“2×最近表面距离”参考 | 真实局部截面厚度 |
| `2d(H)` | 内切球半径下界 | 近表面/角点的厚度 |
| `tD2(H)` | 简单板近表面局部完整厚度 | 对称中心、管腔、筋/角节点 |
| `chordMin` | 简单板/杆/管壁的局部尺度 | 凸角/交汇处（短对角线） |

### 5.4 局部壁厚是否值得作为 PHASE 178 的首要研究目标？

**值得，但仅作为离线/研究原型。**
- 它是局部体积、局部补缩、免冒口候选规则的共同前提。
- 当前 `S` 的 0.49~5.30× 偏差已经证明：没有可靠局部厚度，继续做局部体积/免冒口只会把错误放大。
- 但不能直接做生产字段；先完成已知几何验证、真实剖面/图纸核对、误差和失效模式定义。

### 5.5 是否找到能直接引用的免冒口模数阈值？

**有，但都带条件，不能直接用于本工具：**
- 灰铸铁湿型小件：Mc≤0.75 cm（7.5 mm）→ 浇注系统当冒口（不是零补缩）。
- 球铁刚性铸型：Mc≥2.5 cm（25 mm）→ 在 150 mm 立方体、过共晶、低浇温、刚性铸型条件下可无冒口。
- 球铁湿型薄小件：Mc≤0.48 cm（4.8 mm）→ 浇注系统当冒口。
- **没有**一个可仅凭 `V3 peakModulus + 材料大类` 自动判定的通用阈值；上述 Mc 的定义、整体/局部口径与 V3 不同，必须校准。

### 5.6 是否找到能直接引用的免冒口通体壁厚阈值？

**没有。**
- 0.75 cm / 25 mm / 4.8 mm 都是模数，不是壁厚。
- 铝合金案例的 5~7 mm / 8 mm 是特定补缩通道修正，不是通用界限。
- 最小可铸壁厚（如消失模 4~5 mm）不是免冒口阈值。
- 不应把任一材料的壁厚阈值移植到其他材料。

### 5.7 如果缺乏通用阈值，如何建立“初始启发式”而不包装成标准？

建议建立一个**显式证据表**，每条规则至少带：
- 材料/牌号/CE、工艺/铸型/刚性、结构类型；
- 原始数值/公式、`Mc` 定义（整体 V/A/显著模数/局部 V/A）、单位；
- 壁厚/模数/补缩距离的定义；
- 适用几何/厚度范围、实验或案例证据；
- 来源、年份、DOI/URL、是否实验验证；
- 软件状态：`INFO_INSUFFICIENT` / `CONDITIONAL_CANDIDATE` / `NOT_APPLICABLE`。

软件输出建议：
- 默认 `INFO_INSUFFICIENT`；
- 仅当所有条件字段齐全且来源明确时，显示“研究候选/需工艺验证”，不自动改尺寸、不自动判“可免冒口”；
- UI 必须显示来源、适用条件、缺失字段和“不是标准”的标签；
- 不把 0.75 cm / 25 mm 直接写进产品默认值。

### 5.8 下一阶段最值得投入的一项工作？

**做可验证的局部厚度原型**：局部最大内切球/中轴尺度 + 空腔/筋臂约束 + 已知几何验证。  
它比继续搜索阈值更基础：没有局部厚度，任何“局部补缩/免冒口”阈值都无法可靠落地。

---

## 6. 下一阶段建议（按优先级）

1. **PHASE 178 先做局部厚度原型（研究目录）**
   - 目标：输出 `localThickness(H)` 或 `localThickness(region)`，并附定义、置信度、失效标志。
   - 方法：局部最大内切球/中轴；不要只用 `2d` 或 `d+d2`。
   - 验证：plate/rod/tube/ribBoss/thickCorner + 至少 2 个真实件剖面/图纸。
2. **建立局部厚度字段的误差模型**
   - H/P 口径；vs、采样、网格质量、空腔、筋臂对结果的影响。
   - 失败时输出“不可用”，不要给一个看似正常的数。
3. **建立免冒口证据表**
   - 只做条件性候选；默认“信息不足”；不自动尺寸。
   - 先选灰铸铁湿型小件/球铁刚性铸型两条路线做受控案例，不扩展到所有材料。
4. **暂不进入正式算法/UI**
   - 不把 G1/D1/D3 阈值写死；
   - 不恢复旧体积校核作为尺寸判据；
   - 不在结果页显示“可免冒口”。

---

## 7. 变更记录与保护

### 7.1 新增文件

- `tests/experiments/phase177_local_hotspot_thickness.mjs`
- `tests/experiments/out/phase177_local_hotspot_thickness.json`
- `tests/experiments/out/phase177_local_hotspot_thickness.csv`
- `tests/experiments/out/phase177_riserless_threshold_evidence.csv`
- `docs/PHASE_V2.0-177_LOCAL_HOTSPOT_THICKNESS_AND_RISERLESS_THRESHOLDS.md`

### 7.2 未修改

- `js/engine/**`、`calcs/riser.js`、`calcs/riserDreq.js`、`calcs/calcManifest.js`
- 正式 UI、测试断言、版本号、发布产物
- 未执行 reset/checkout/clean/stash；未 commit/push/release

### 7.3 复现

```bash
node tests/experiments/phase177_local_hotspot_thickness.mjs
node tests/experiments/phase176_riser_local_volume_scale.mjs --run --n=40000
```

（176 命令用于复用/核对热结样本；177 自身会重跑 V3。）

---

## 8. 参考资料

### 8.1 本地代码/文档

- `js/engine/geometryAnalysis.js`：全局 `wallMax/wallAvg/wallMain`。
- `js/engine/v3/sampling.js:29`：`localThicknessStats`（`t=d+d2`）。
- `js/engine/v3/hotspotV3.js`：V3 热结、`debug.coarse.thin` 汇总。
- `js/engine/v3/peakRegion.js:118`：`extractRegion`；`:185`：`representativePoint`（H=region centroid）。
- `js/engine/v3/v3ViewAdapter.js:84-109`：`bodyWallOf` / `bodyRefOf`。
- `js/views/designCenter.js:2291-2311`：V3 默认链；`:2439-2480`：项目字段写入。
- `js/engine/hotspot.js:569`：V2 `localThickness=2*dRefined`。
- `tests/phase23_test.mjs`、`tests/phase26_test.mjs`：全局厚度链验证。

### 8.2 外部文献/线索

- 宋波、曹恒成、张富彬. 发动机飞轮无冒口铸造工艺设计. 金属加工(热加工), 2019(8). DOI:10.3969/j.issn.1674-165X.2019.08.027.  
  URL: <https://mf.mw1950.com/cn/article/pdf/preview/10.3969/j.issn.1674-165X.2019.08.027.pdf>（本地网络拦截，未逐页核验）
- Bang, H.-J.; Lee, Y.-S.; Kim, D.-O. A Study on the Improving the Casting Yield of the Ductile Iron Castings. *Journal of Korea Foundry Society*, 2(2):18–30, 1982.  
  URL: <https://www.semanticscholar.org/paper/A-Study-on-the-Improving-the-Casting-Yield-of-the-Bang-Lee/774b0fcf63f14ee7c7f833507a0f6ac53607b58e>
- Campbell, *Complete Casting Handbook* 中文译本：10.6.3.1、10.6.3.3、10.6.3.5、10.6.3.7；7.1.4/10.6.6/10.6.9。
- Bishop & Pellini, AFS Transactions 58 (1950)；Pellini 补缩距离资料：<https://digital.library.unt.edu/ark:/67531/metadc734571/m2/1/high_res_d/793381.pdf>（未逐页核验）。
- 球铁/铸铁无冒口设计指南（Foundrygate PDF，未逐页核验）：<https://old.foundrygate.com/upload/artigos/vUgBHMV8uxq2SlRSMTAo6kq751y2.pdf>。
- TALAT Lecture 3206（铝合金补缩培训资料）：<https://aluminium-guide.com/wp-content/uploads/2019/11/3206.pdf>。
- 铸造工艺学（第2版）课件/行业二手资料（Mc<2.5cm 应放冒口；仅作冲突记录，未取得原文）。

> 外部链接只作为下一阶段原文核验入口；本报告不把检索摘要当作已验证的通用标准。

---

## 9. 完成度自检

- [x] 追踪 `geometryAnalysis.js`、`hotspotV3.js`、`v3ViewAdapter`、`designCenter`、V2 `hotspot.js`
- [x] 区分 S / wallMax / wallAvg / wallMain / tP50 / dSurf / 2d / tD2 / chord / Mc
- [x] 确认 V3 输出/项目字段没有局部厚度；V2 有 2d 语义字段但不默认
- [x] 解析几何验证（板/立方/圆筒/管/杆/筋+凸台/厚角）
- [x] 7 个真实 STL、24 个热点局部量 + H/P 对比
- [x] 免冒口证据表及四类可信度
- [x] 8 个必答问题
- [x] 未修改冻结代码；未提交/推送/发布
