# PHASE187 — C+floor 正式实施与 NO_HOTSPOT 语义修复报告

> 命令文件：`D:\CDXProject\新建 文本文档 (190).txt`
> 实施日期：2026-11-13
> 目标版本：Casting Toolbox V2.1（本次不修改版本号）
> 性质：经项目负责人明确授权的正式算法调整；未 commit / push / release。
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`

---

## 1. 修改前项目状态

- 分支：`main`
- HEAD：`09cd01a3447abbb6becdd3ea25fd0f5151118646`
- 工作区：30 项（6 修改 + 24 未跟踪），均保留
- PHASE180–186 报告均存在，未改写
- 冻结文件原指纹：

```text
calcs/riser.js        5cfcfef3
calcs/riserDreq.js    efdc2301
calcs/calcManifest.js 3bfc3e16
js/engine/v3/hotspotV3.js  d774532a
js/engine/v3/v3ViewAdapter.js 1e3d96cc
```

本次授权修改 `js/engine/**` 中与 A/B 直接相关的两个文件；`calcs/riser.js`、`calcs/riserDreq.js`、`calcs/calcManifest.js` 未修改。

---

## 2. 当前代码调用链（修改后）

```text
STL
→ parseSTL / validateMesh / buildMesh
→ geometryAnalysis
→ coarseSample
     d = 到最近表面距离
     char = 2d
→ buildModulusField
     V/A_voxel
     M_detect = min(V/A_voxel, d/3)          // 检测/排序仍用
→ findPeaks / NMS / region / confidence
→ 已接受热点 push：
     peakModulus = M_detect（检测值）
     rawPeakModulus = 同一细化峰的原始 V/A
     peakDistance = 同一峰的 d
     designModulus = clamp(rawPeakModulus, d/3, d)
→ 排序仍按 peakModulus（C+floor 不改变检测阶段排序）
→ toViewResult:
     hotspots[].mc = designModulus（缺省时回落 peakModulus）
     peaks[].score = designModulus
→ designCenter.writeHotspotsToProject:
     hotspots.items[].mc = round(designMc×10)/10
     process.mcHotspot = round(hotspots[0].mc×10)/10
→ calcManifest: Mc = mcHotspot / 用户值 / NO_HOTSPOT wallHot
→ runRiser: Mr=1.2Mc → D/H
```

### 2.1 热点检测与设计 Mc 的职责

| 用途 | 字段/阶段 |
|---|---|
| 热点检测/排序/接受 | `peakModulus`、`findPeaks`、NMS、region、confidence |
| 内部原始值 | `rawPeakModulus`、`peakDistance` |
| 最终设计 Mc | `designModulus` → view `mc` → `mcHotspot` |
| 冒口计算 | `runRiser` 读取 `Mc` |

本次没有重新排序，没有新增热点接受条件，也没有把 raw 放回检测场。

---

## 3. A 项：C+floor 正式实施

### 3.1 公式

```text
M_design = clamp(raw_peak, d/3, d)
```

- `raw_peak`：与当前已接受热点同一细化峰的 `V/A`；
- `d`：同一峰的最近表面距离；
- `d/3`：原有限下限；
- `d`：本次批准的上限。

### 3.2 实现位置

`js/engine/v3/hotspotV3.js`：

- 新增并导出纯函数 `cFloorDesign(raw,d,fallback)`；
- 新增 `designModulusAt(field, sample, pt, fallback)`；
- sync `analyzeHotspotsV3` 与 sliced `analyzeHotspotsV3Sliced` 的已接受热点 push 都加入：
  - `rawPeakModulus`
  - `peakDistance`
  - `designModulus`
- 排序仍使用 `peakModulus`；region 仍使用原始 V/A 生长，检测逻辑不变。

`js/engine/v3/v3ViewAdapter.js`：

- `hotspots[].mc` 改为 `designModulus`；
- `score`、`peaks[].score` 同步使用最终设计 Mc；
- 没有增加用户可见的第二套 Mc。

### 3.3 边界处理

`cFloorDesign`：

```js
if (!Number.isFinite(raw) || !Number.isFinite(d) || d <= 0) return fallback;
return Math.min(d, Math.max(raw, d / 3));
```

覆盖：

- `raw < d/3` → `d/3`；
- `raw = d/3` → `d/3`；
- `d/3 < raw < d` → `raw`；
- `raw = d` → `d`；
- `raw > d` → `d`；
- `d = 0` / `d < 0` / raw null / NaN / Infinity → fallback（当前热点为原 `peakModulus`）。

没有引入 `1.5d`、面积校正或额外经验系数。

### 3.4 多热点

- 每个已接受热点独立保存 raw/d/design；
- 热点 ID、原始排序、数量不变；
- 默认主 Mc 仍取 `hotspots[0]`（检测顺序第一），不因 C+floor 重新排序；
- 多热点勾选/逐项计算继续走现有路径。

---

## 4. B 项：NO_HOTSPOT 状态语义

### 4.1 修改前的问题

V3 快路径把：

- 真正均匀；
- 粗场没有候选峰；

都返回 `status=NO_HOTSPOT, reason=NO_CANDIDATE`。  
`HS_REASON.UNIFORM` 虽然已定义，但 V3 不返回；`designCenter` 和 `calcManifest` 中 `reason==='uniform'` 分支不可达。

### 4.2 修改后

`js/engine/v3/hotspotV3.js` 快路径：

```js
reason = uniform ? HS_REASON.UNIFORM : HS_REASON.NO_CANDIDATE
debug.coarse.uniform = !!uniform
debug.coarse.noCandidates = !coarsePeaks.length
```

保留：

- `uniform=false` 且 `!coarsePeaks.length` → `NO_CANDIDATE`；
- 细化后全部候选被拒 → `NO_HOTSPOT + reason='rejected'`（原有逻辑，不变）；
- `LOW_CONFIDENCE` / `INSUFFICIENT_RESOLUTION` 原有处理不变。

下游：

- `designCenter` 持久化 `hotspots.reason`，`hsReasonText` 的 `UNIFORM` 文案恢复可达；
- `calcManifest` 的 `hsReason==='uniform'` 分支恢复可达；
- `wallHot = bodyRef/2` 兜底数值**未改变**；
- 整体 V/A 没有替换正式兜底。

### 4.3 状态结果

| 情况 | 状态 | reason | 兜底 |
|---|---|---|---|
| 真正均匀 | NO_HOTSPOT | `uniform` | wallHot 不变 |
| 无候选 | NO_HOTSPOT | `no_candidate` | wallHot 不变 |
| 候选被拒 | NO_HOTSPOT | `rejected` | wallHot 不变 |
| 有效热点 | OK | null | mcHotspot（design Mc） |
| 置信度不足 | LOW_CONFIDENCE | 原值 | blocked |
| 数据不足 | INSUFFICIENT_RESOLUTION | 原值 | blocked |

---

## 5. A、B 集成

- 正常热点路径：使用 `designModulus` 作为最终 Mc；
- NO_HOTSPOT 所有分支：继续 `wallHot=bodyRef/2`；
- 真均匀/无候选/rejected 不再合并为同一文案；
- 正常热点不会因为 B 改动进入兜底；
- B 改动不会把真实均匀结构重新送上热点路径；
- 原有 `LOW_CONFIDENCE` / `INSUFFICIENT_RESOLUTION` 阻断未被绕过；
- 用户显式 Mc 仍优先；
- 单位/0.1mm 取整仍在原位置（`designCenter.js`）。

---

## 6. 标准几何修改前后对照

以下为当前标准几何对照（同一代码路径；D/H 使用球铁、cyl、H/D=1、1.2）：

| 模型 | 修改前 Mc/路径 | 修改后 Mc/路径 | 修改前 D | 修改后 D | 说明 |
|---|---:|---:|---:|---:|---|
| 平板 300×200×40 | 20.0（NO_HOTSPOT 兜底；若热点6.67） | 20.0（兜底不变；热点设计值约18.75） | 144 | 144（兜底）/135（若热点） | 兜底路径不变 |
| 立方体 100³ | 50.0（兜底） | 50.0（UNIFORM 兜底） | 360 | 360 | 仅状态文案变化 |
| 圆柱 ⌀80×120 | 40.0（兜底） | 40.0（UNIFORM 兜底） | 288 | 288 | 仅状态文案变化 |
| 球体 ⌀100 | 50.0（兜底） | 50.0（UNIFORM 兜底） | 360 | 360 | 仅状态文案变化 |
| 台阶厚度 | 9.5（热点） | 约15.17 | 69 | 110 | C+floor |
| T 形 | 6.5（热点） | 约8.57 | 47 | 62 | C+floor |
| 十字 | 4.4（热点） | 11.5（产品0.1mm取整；未取整11.538） | 32 | 83（产品取整；未取整84） | C+floor；需人工复核 |
| 筋+凸台 | 9.8（热点） | 约11.67 | 71 | 85 | C+floor |
| 厚角 | 9.5（热点） | 约10.68 | 69 | 78 | C+floor |

注意：

- 平板/立方/圆柱/球体实际无热点，仍走 `wallHot=bodyRef/2`；本次**没有**改兜底数值；
- 十字未取整设计值为 11.538、D84；产品实际保存 11.5、D83。两者都来自同一 C+floor，仅取整时点不同；
- 这些是程序化标准几何，不是生产件验证。

---

## 7. 多热点与 NO_HOTSPOT 测试

### 7.1 新增测试 `tests/phase187_modulus_decision_test.mjs`

覆盖：

- C+floor 五种区间/边界；
- d=0、d<0、raw null/NaN/Infinity 回落；
- 已接受热点 raw/d/design 同峰；
- adapter `mc=designModulus`；
- 真均匀 `uniform` 可达；
- NO_CANDIDATE / REJECTED 透传；
- 正常热点路径不受影响。

结果：**6 通过 / 0 失败**。

### 7.2 既有契约

- `tests/v3_adapter_test.mjs`：8 通过 / 0 失败；已更新为 `designModulus→mc`，并保留检测排序检查；
- `tests/phase716_test.mjs`：8 通过 / 0 失败；
- `tests/phase93_test.mjs`：20 通过 / 0 失败；
- `tests/phase29_test.mjs`：9 通过 / 0 失败；
- `tests/phasev20s1_test.mjs`：13 通过 / 0 失败；
- `tests/phase26_test.mjs`：5 通过 / 0 失败；
- `tests/phasev2006a1_test.mjs`：8 通过 / 0 失败；
- `tests/phasev2021_test.mjs`：17 通过 / 0 失败（指纹已按授权更新）；
- `tests/phase24_test.mjs`：5 通过 / 1 失败；唯一失败为既有 T5（ALHR4510 期望5，实际2）。

### 7.3 NO_HOTSPOT

- 立方/圆柱/平板：`reason=uniform`，状态仍 NO_HOTSPOT；
- 无候选/拒绝：adapter 保留 `no_candidate`/`rejected`，不合并成 uniform；
- 兜底 wallHot 数值由既有 phase716/phase29 路径保持；
- `LOW_CONFIDENCE` / `INSUFFICIENT_RESOLUTION` 仍阻断。

---

## 8. 全量测试结果

### 8.1 第一次全量

实际执行：

```text
node tests/runner.mjs
```

结果：

```text
926 通过 / 2 失败
```

失败：

1. `phase24 T5`：ALHR4510 期望5个热结，实际2个——**历史遗留失败**，与本次 A/B 无关；
2. `phasev2021 E2`：`hotspotV3.js` 指纹仍期望旧值 `d774532a`，实际本次授权修改后 `7fc72799`；已更新该指纹契约并定向重跑通过。

### 8.2 指纹修正后

- `node tests/runner.mjs phasev2021`：17/17 通过；
- `node tests/runner.mjs phase187`：6/6 通过；
- `node tests/runner.mjs v3_adapter`：8/8 通过；
- 其余定向测试见 §7.2。

### 8.3 性能子测试（更正：属于 V2.1 旧引擎测试，不是 V3）

两条 8s 门槛超时实际来自 `tests/hotspot_v2_test.mjs`（V2.1 旧引擎 `js/engine/hotspot.js`），**不是** `tests/hotspot_v3_test.mjs`。该文件是独立自跑脚本，内部 `check` 失败不计入 `tests/runner.mjs` 的 927/1 汇总；`tests/hotspot_v3_test.mjs` 本身没有 8s 性能门槛（只有 cube 的 120s 上限）。

- `large thin shell`: 10,632ms（门槛<8s）；
- `large thin + local thick`: 9,196ms（门槛<8s）；
- 其余 40 项通过（状态、位置、Mc 等断言均通过）。

该性能问题在 PHASE187 之前已经存在，历史记录包括：

- `docs/PHASE73_REPORT.md:117`：18,184ms / 15,274ms；
- `docs/PHASE94_REPORT.md:329-334`：9.0–9.9s；
- `docs/PHASE96_REPORT.md:389-390`：10.5s / 8.5s；
- `docs/PHASE98_REPORT.md:197-198`：11.6s / 9.1s；
- `docs/PHASE_V2.0-14_RISER_AUDIT.md:586-602`：12.8s / 9.1s（并记录随负载在 40/2 ↔ 41/1 间摆动）。

PHASE187 未修改 `tests/hotspot_v2_test.mjs` 或 `js/engine/hotspot.js`，该路径不经过本次 A/B 改动。本次单独复跑 `node tests/hotspot_v2_test.mjs`：`large thin shell` 21,545ms、`large thin + local thick` 15,384ms；除 8s 性能门槛外，状态、位置、Mc 断言均通过。**因此这两项超时不计入 PHASE187 的功能回归失败**，也不冒充为通过。

### 8.4 第二次全量与浏览器结果

- 第二次全量（代码/指纹修正后）：**927 通过 / 1 失败**；唯一失败为既有 `phase24 T5`。
- `tests/hotspot_v2_test.mjs`（V2.1 旧引擎，非 V3）内部自报 2 条 8s 性能门槛超时（与 §8.3 为同一问题）；不计入 runner 的 927/1，也不计入 PHASE187 的功能回归失败。
- `node scripts/browser_test.mjs`：**全部通过**，无 JS 异常。
- `node scripts/browser_p1_experience_test.mjs`：**25 项全部通过**，无运行时异常。
- EXE 未构建（本次未改版本号，也未授权打包）。

---

## 9. 冻结文件与指纹

本次授权修改：

```text
js/engine/v3/hotspotV3.js    d774532a -> 7fc72799
js/engine/v3/v3ViewAdapter.js 1e3d96cc -> 7ab9fe6f
```

未修改：

```text
calcs/riser.js        5cfcfef3
calcs/riserDreq.js    efdc2301
calcs/calcManifest.js 3bfc3e16
```

测试指纹 `tests/phasev2021_test.mjs` 已按授权更新，**不是**为了掩盖算法错误，而是记录本次获准的引擎变更。

---

## 10. 工程局限

- C+floor 对十字/T/薄臂交汇可能显著放大；本次未增加特殊系数；
- 球/圆柱原始 V/A 的曲面面积偏差未修复（按授权暂缓）；
- 1.2、D/H 规则、材料、冒口颈、补缩容量均未改；
- 无真实件/MAGMA 验证；
- NO_HOTSPOT 兜底数值未改，`bodyRef/2` 的均匀紧凑件偏大问题仍在；
- 全量测试有历史 T5 和 V2.1 旧引擎 `hotspot_v2_test.mjs` 的 8s 性能门槛失败；二者均非 PHASE187 引入，不能宣称全绿。

---

## 11. 下一步

1. 第二次全量 Node **已完成：927 通过 / 1 失败（唯一为历史 T5）**；浏览器 smoke 与 P1 已通过；
2. 用真实模型/真实冒口验证，重点十字/T/薄臂交汇；
3. 在真实件基础上再评估曲面面积校正和 1.2；
4. 不自动更新版本、不发布。

### 12. 交付边界

- 修改 UI：**否**；热结列表/Mc 仍沿用现有显示，只把内部 Mc 语义切到 C+floor。
- 修改测试基线：**是，必要且有限**：`tests/v3_adapter_test.mjs` 的 `mc=peakModulus` 契约改为 `mc=designModulus`；`tests/phasev2021_test.mjs` 的授权引擎指纹更新；新增 `tests/phase187_modulus_decision_test.mjs`。没有修改断言来掩盖算法错误。
- 新增依赖：**否**。
- 修改版本号：**否**。
- 生成 EXE：**否**。
- 修改其他无关模块：**否**。
- 未 commit / push / release。

**本次完成经授权的 A/B 代码与测试；未提交、未推送、未发布。**
