# 垂直造型线自由结构基础版 · 实施报告

日期：2026-11-23  
范围：223.txt 第一、二、三批（基础模型 → 结构 UI/图 → p/d/m 安全兼容）  
状态：全部批次完成，代码冻结；**未 commit、未 push、未 release、未改版本号**

---

## 1. 最终结果

本次建立了一个独立于旧 DISA 默认模板的“自由结构”基础层：

- Runner / Segment / Branch / Casting / Ingate 使用真实唯一 ID；
- 每个 Casting 独立重量；
- 统一浇注时间 t；
- 几何输入 A + B/C → 派生有效压头 H，不重复录入 H；
- 下游重量 G 与平均需求流量 Q=G/t 逐级汇总；
- 单个内浇口按自身条件正式计算；
- 固定截面区分几何面积、设计限制、理论容量、下游需求，不自动改截面；
- 结构树编辑器 + 从当前 Network 实时生成的 SVG 结构图；
- 点击结构图节点可定位对应输入与结果；
- 旧 DISA 默认视图与原 `runVerticalGating` 计算链保持独立、逐值兼容。

---

## 2. 修改文件

### 新增

| 文件 | 作用 |
|---|---|
| `calcs/verticalGatingNetwork.js` | 独立 Network 数据模型、校验、需求汇总、单内浇口、固定容量、旧模板适配器 |
| `js/views/verticalNetworkView.js` | 自由结构编辑器与结果界面 |
| `js/views/verticalNetworkDiagram.js` | 从真实 Network 生成的只读 SVG 结构图 |
| `tests/vertical_network_test.mjs` | 16 项静态回归 |
| `scripts/browser_vertical_network.mjs` | 30 项浏览器验收（含移动端、暗色、语言切换） |
| `docs/PHASE_VERTICAL_NETWORK_FOUNDATION_REPORT.md` | 本报告 |

### 修改

| 文件 | 修改内容 |
|---|---|
| `calcs/registry.js` | 垂直工具说明/关键字补充“自由结构”，不改计算注册 |
| `css/app.css` | 追加 `.vgn-*` 自由结构样式与响应式规则，未改旧 `.vg-*` 规则 |
| `js/views/verticalGatingView.js` | 增加“自由结构（基础版）→”入口；修复视图切换时旧语言监听器误触发；未改任何计算逻辑 |

### 未修改

- `calcs/verticalGating.js`：旧引擎计算链一字未改。
- `calcs/riser.js`、`calcs/gating.js`、`calcs/campbellGating.js` 等无关模块：未修改。
- 旧 DISA 默认输入、F 编号、结果对象、自动优化和测试契约：保持原状。

工作区：`main @ 09cd01a`；初始 77 项未提交内容全部保留，本次新增 6 个文件（5 个实现/测试文件 + 本报告），未 commit / push / release，未执行 reset、checkout、clean、stash。

---

## 3. 新数据模型

```text
Network
├─ settings: material / system / position / wall / t / s / m / yield
├─ layers[]        L1..L8（全结构共享 A）
├─ runners[]       R1..Rn
├─ segments[]      每 Runner × 每 Layer 一条
├─ branches[]      每条 Segment 可挂 0..n 个分支
├─ castings[]      每个分支可挂 0..n 件，各自重量
├─ ingates[]       每个 Casting 恰好 1 个 Ingate（第一阶段）
└─ fixedAreas[]    targetKind: runner | branch | ingate
```

- 所有对象 ID 全局唯一。
- 父子关系使用强类型单键：`runnerId` / `segmentId` / `branchId` / `castingId`。
- 因而树中不存在任意连边，循环连接在本模型中不可构造；自指、重复 ID、错误父级、孤立子对象均会被拒绝。
- 第一阶段不引入 DAG / 多父 / 汇合。
- F1–F9 不进入内部 ID；自由结构界面只使用 R/L/B/C 结构短名。

---

## 4. 计算链与状态

### 正式计算

- 单内浇口：`F = k·G_casting/(m·t·√H)`，G 为该内浇口对应的铸件重量；H 由层 A 与共同 B/C 派生。
- 每个 Casting 只计一次；Branch、Segment、Runner、Source 分别汇总自己的下游 Casting 集、重量与 Q。
- 加压式与混合式的单内浇口为 `CALCULATED`。
- 自由减压式的单内浇口保留数值，但标为 `UNVERIFIED`，不作为正式 F9。

### 明确不生成正式结果

- 自由结构上游 F4 / Branch 正式定尺寸：`UNVERIFIED`；
- 自由减压/混合 F8/F9：不生成；不套用默认对称结构 1/2；
- F5/F6/F7：保持参考/未计算；
- 实际分支流量分配、同时充满：不证明；
- 不同 t_i、DAG、多父、自由结构自动优化：未实现。

### 状态

`CALCULATED / REFERENCE / UNVERIFIED / BLOCKED / MISSING_INPUT`

- 单内浇口正式：`CALCULATED`
- 固定截面理论容量：`REFERENCE`，分流始终 `UNVERIFIED`
- 上游定尺寸：`UNVERIFIED`
- 缺 H/t/m：`MISSING_INPUT`，面积留空，不伪造数值

固定容量公式：`容量 = A_fixed × m × t × √H / k`（理论值）。固定面积不自动修改。

---

## 5. 旧默认模板兼容

新增 `adaptLegacyVerticalNetwork(input)`，只做结构适配，不调用、不改写旧引擎。

验证结果（旧加压基准）：

- 旧/新总件数：12 = 12；
- 旧/新总铸件重：8.4 kg = 8.4 kg；
- 旧/新 t：4 s = 4 s；
- 逐层单口面积逐值一致：31.20763914077354 / 22.48749738102349 / 18.479807161528303 mm²；
- 旧 F4 基线 168.75 mm² 未被新模型改写；新模型只输出下游需求与未验证的上游参考，不冒充正式 F4；
- 旧默认减压/混合的 t、总重、件数一致；新模型不生成 F8/F9 正式值。

---

## 6. 测试结果

### Node

- 新增自由结构：**16 / 0**
- 新旧垂直静态合并：**74 / 0**
- 全量：**961 通过 / 1 失败**
  - 唯一失败为历史基线 `phase24_test.mjs :: T5`；
  - 断言与既有记录一致：`ALHR4510塑料模具v2-2.1.stl 热结数应=5，实际 2`；
  - 本任务未改该模块或该夹具，属于既有失败。

### 浏览器

- 自由结构：**30 / 0**，JS 异常 0
- 旧垂直主验收：**56 / 0**
- 旧 UX-A：**32 / 0**
- 旧 M/自动优化：**26 / 0**

自由结构截图（`D:/CDXProject/_disa_tmp/shots/`）：

- `01_vgn_default.png`
- `02_vgn_edited.png`
- `03_vgn_decomp_mixed.png`
- `04_vgn_mobile.png`
- `05_vgn_dark.png`

---

## 7. 已知边界与风险

1. 自由结构上游 F4/Branch 的正式规则仍未确认；当前只有需求汇总和未验证参考面积。
2. 固定容量是理论值；容量足够不等于实际分支流量合理分配或同时充满。
3. 第一阶段共同 A、B/C、引入位置、t；不同铸件几何差异/不同 t_i 不处理。
4. 自由减压 F8/F9 无通用依据，未生成正式值。
5. 自由结构树为单亲强类型树；若未来引入 DAG/多父，需整体替换父子校验。
6. 自由结构界面状态不持久化；刷新/离开页面会回到示例结构（本批未要求保存）。
7. 030-B 原文仍未取得，所有依据仍仅限本地 230-B 与现有程序确认范围。
8. UI 英文模式下引擎错误文案回退仍可能显示中文；不影响计算。

---

## 8. 最终自检

本次已建立可扩展的自由结构基础，而不是只添加几个字段：

- 结构 ID 与计算对象分离；
- 需求汇总与上游正式定尺寸分离；
- 固定几何、设计限制、理论容量、实际分流分离；
- 旧默认链路独立并逐值兼容；
- 图只读且由真实结构生成；
- 未确认规则保持空值/未验证，不由 UI 包装成合格。

**三批任务完成，暂停等待下一阶段指示。**
