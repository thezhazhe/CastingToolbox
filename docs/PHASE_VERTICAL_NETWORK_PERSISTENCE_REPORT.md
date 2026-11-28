# 自由结构第二阶段 · 第二批：本地保存、恢复与 JSON 数据交换报告

日期：2026-11-23  
范围：226.txt 第二批  
状态：本批完成，代码冻结；未 commit / push / release，未改版本号

---

## 1. 本批完成内容

- 自由结构编辑内容自动保存到当前浏览器本地草稿；
- 刷新/重新打开后恢复上次结构，并重新计算（不保存/不复用历史结果）；
- 真实 JSON 文件导出下载；
- JSON 文件导入：完整 schema/版本/类型/关系校验通过后才替换当前方案；
- 损坏草稿、写入失败、不支持版本、导入失败的明确提示与数据保护；
- 自由结构路由 `#/calculators/vertical_gating/network`，刷新后直接回到自由结构并恢复草稿；
- 原有计算引擎、固定面积公式、状态规则均未改变。

---

## 2. 本地保存机制

- 存储键：`castingToolbox.verticalNetwork.draft`
- 存储介质：浏览器 `localStorage`
- 保存内容：当前 Network 的**输入数据**：
  - `settings`：材料、浇注系统、引入位置、壁厚、t、造型速度、出品率、s、m、B/C；
  - `layers` / `runners` / `segments` / `branches` / `castings` / `ingates` / `fixedAreas`。
- **不保存**：H、G、Q、Fsingle、容量、状态、警告、图表、UI 临时状态等派生结果。
- 自动保存为 **350 ms 防抖**；结构增删和输入变化均触发。
- 离开自由结构（返回/返回默认模板）及 `pagehide` 时刷新保存，降低关闭/刷新丢失最后编辑的概率。
- 初次进入的示例结构在用户首次编辑前**不会**自动写入草稿。

### 保存失败

- `setItem` 失败（如配额不足）时：
  - 不删除旧草稿；
  - 状态栏显示“保存失败”；
  - 提示当前编辑仅在内存，建议导出 JSON；
  - 后续编辑会重试。
- 序列化/草稿校验失败时不写存储，旧草稿保持不变。
- 所有内容先完整序列化并校验，再单次 `setItem`。

---

## 3. 草稿恢复行为

- 有有效草稿：恢复 settings、结构、重量、固定面积等完整输入，并立即重新计算。
- 无草稿：正常显示现有示例/默认结构。
- 草稿损坏或版本不支持：
  - 保留原始 `localStorage` 字符串，不删除、不覆盖；
  - 明确提示当前显示的是示例/默认结构；
  - 提供“清除损坏草稿”按钮；
  - 清除后才允许重新自动保存。
- 离开自由结构再回来、直接刷新自由结构路由，均能恢复草稿。
- 恢复时输入有效值不变，但计算结果、H、容量、状态全部重新生成。

---

## 4. JSON schema 与版本

文档信封：

```json
{
  "schema": "casting-toolbox.vertical-network",
  "schemaVersion": 1,
  "savedAt": "ISO-8601",
  "data": {
    "settings": {},
    "layers": [],
    "runners": [],
    "segments": [],
    "branches": [],
    "castings": [],
    "ingates": [],
    "fixedAreas": []
  }
}
```

- `schema` 固定标识；不匹配明确拒绝。
- `schemaVersion` 当前为 1。
- 未来版本（大于当前）明确拒绝。
- 旧版本当前没有迁移规则，明确拒绝，不强行导入。
- 未知字段在任何层级都拒绝，不静默丢弃。
- 导出文件名：`垂直造型线自由结构_YYYYMMDD_HHmm.json`。

---

## 5. 导入校验

导入使用 `exchange` 模式，必须全部通过：

1. 合法 JSON、非空、≤5 MB（UI 限制）；
2. schema 标识、schemaVersion、顶层字段；
3. settings 字段类型、材料/系统/位置枚举；
4. 所有层/流道/段/分支/铸件/内浇口/固定面积字段类型与未知字段；
5. 全局唯一 ID；
6. 层号唯一、Segment 父级、Branch 父级、Casting 父级、Ingate 与 Casting 同 Branch；
7. 每个 Casting 恰好一个 Ingate；
8. 固定面积目标存在、targetKind 合法、designLimit 结构合法；
9. Engine `validateVerticalNetwork` 完整结构校验；
10. 通过后才用解析后的新 Network 替换内存数据，并重新计算。

本地草稿使用 `draft` 模式：允许多个数值为空/null，以便恢复编辑中的未完成状态；但 ID、父子关系、目标引用、字段类型仍必须合法。

---

## 6. 失败保护

- 导入失败：不修改当前 Network、不执行 `mount()`、不写本地草稿；显示失败原因，当前输入和结果保持不变。
- 导入成功：替换 Network 后立即重算，并写入新草稿。
- 本地草稿损坏：不删除原始字符串；自动保存暂停。
- 不支持版本：不覆盖原始字符串；自动保存暂停。
- 保存失败：旧草稿保留；当前编辑留在内存并明确警告。
- 清除损坏草稿：明确用户操作后才删除。

---

## 7. 修改文件

### 新增

- `js/model/verticalGatingNetworkStore.js`：schema/版本、序列化、草稿、导入/导出、完整校验；
- `tests/vertical_network_store_test.mjs`：9 项持久化静态回归；
- `scripts/browser_vertical_network_store.mjs`：15 项真实浏览器持久化验收；
- `docs/PHASE_VERTICAL_NETWORK_PERSISTENCE_REPORT.md`：本报告。

### 修改

- `js/views/verticalNetworkView.js`：保存栏、自动保存、恢复、导入/导出、失败提示；
- `css/app.css`：草稿/导入导出状态样式；
- `js/app.js`：支持 `#/calculators/vertical_gating/network` 子路由；
- `js/views/calculators.js`：把路由参数传给专用视图；
- `js/views/verticalGatingView.js`：自由结构入口改为路由跳转，支持刷新直达；
- `scripts/browser_vertical_network.mjs`：测试前清理本工具草稿，避免前次测试污染。

旧计算引擎 `calcs/verticalGating.js`、固定面积公式和状态规则未修改；未开发旧模板载入入口、Source、自由 F4/F8/F9、实际分流等。

---

## 8. Node 测试

- 新增持久化模块：**9 / 0**
- 全量 Node：**975 通过 / 1 失败**
  - 唯一失败仍为历史基线 `phase24_test.mjs :: T5`：
    `ALHR4510塑料模具v2-2.1.stl 热结数应=5，实际 2`；
  - 与本批无关。

## 9. 浏览器测试

- 持久化专项：**15 / 0**，JS 异常 0
  - 自动保存、刷新恢复、真实下载导出、成功/失败导入、失败保护、损坏草稿、版本拒绝、保存失败、清除。
- 自由结构主验收：**34 / 0**
- 旧垂直主验收：**56 / 0**
- 旧 UX-A：**32 / 0**
- 旧 M/自动优化：**26 / 0**

---

## 10. 旧模板逐值回归

旧默认模板结果保持：

- 总件数 12；
- 总铸件重 8.4 kg；
- t 4 s；
- 单口面积 `31.20763914077354 / 22.48749738102349 / 18.479807161528303 mm²`；
- 旧 F4 `168.75 mm²`；
- `runVerticalGating()` 计算链未修改。

---

## 11. 未解决问题

1. 旧版本迁移规则尚未实现（本批只建立版本拒绝机制，符合任务要求）。
2. 跨标签页同时编辑同一草稿没有锁/合并策略。
3. 草稿写入是 350 ms 防抖；极端情况下非常快速地关闭浏览器仍可能丢失最后一次按键（`pagehide` 已尽力补保存）。
4. 结构 Schema 非法仍作为导入失败/输入错误处理，不生成 Node 级状态。
5. 自由结构旧模板载入、Source、自由工程计算仍未开发。
6. 本地草稿是浏览器级，不是用户账户/云同步。

## 12. 是否进入第三批

满足。保存、恢复、JSON 交换和失败保护已通过 Node 与真实浏览器验收，且未改变计算与状态含义。下一批可进入“旧默认模板载入自由结构”的入口工作。
