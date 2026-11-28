# 自由结构第二阶段 · 第三批：旧默认模板载入自由结构报告

日期：2026-11-23  
范围：227.txt 第三批  
状态：本批完成，代码冻结；未 commit / push / release，未改版本号

---

## 1. 适配器原有能力与发现的问题

原有 `adaptLegacyVerticalNetwork()`：

- 支持旧输入的 `H`、`n`、`Gc`、`wallMm`、`t`、`moldSpeed`、`sIngate`、`sPerLayer`、`mIngate`、`mRunner`、`yieldRate`；
- 把旧默认模板两面映射为 R1/R2 两条 Runner；
- 每 Runner × 每层生成 Segment/Branch，每分支按旧 `n` 生成 Casting/Ingate；
- 加压/减压/混合均可转换；
- 旧固定面积没有输入来源，生成 `fixedAreas: []`；
- 不调用 `runVerticalGating()`，不修改旧引擎。

发现并修正的最小问题：

1. **缺 n 时静默补 2**：已改为要求 `n` 与层数一致；缺失/非法/越界则拒绝转换。
2. **只有 H 时把 A 设为 H 并伪装成真实几何**：保留兼容，但明确返回 `meta.geometrySource='historical-h-snapshot'`，界面显示“仅历史 H 快照，A 为回放值”。
3. **实际 A/B/C 几何未映射**：新增可选 `aPerLayer`、`position`、`cbMm`；有真实几何时必须验证 `A/B/C → H` 与旧 H 一致，不一致拒绝转换。
4. **减压也应用旧 sPerLayer**：修正为仅加压/混合应用；减压模板仍保持旧 F9 语义限制。
5. **来源信息缺失**：增加 `meta.sourceLabel` / `geometrySource`，供界面显示来源与几何可信度。
6. **旧 UI 当前输入无法被自由结构读取**：新增会话桥，旧视图成功计算后发布当前有效输入，不发布结果。

旧 `calcs/verticalGating.js` 仍保持不变。

---

## 2. 用户入口

自由结构界面增加：

```text
↩️ 从旧默认模板载入
```

数据来源：

- 旧默认模板视图在每次有效计算后，把当前输入 + 真实 A/C/B/位置 + n + t 等发布到当前标签页 `sessionStorage`；
- 自由结构读取该快照，调用 `adaptLegacyVerticalNetwork()`；
- 转换成功后先提示：
  “载入旧模板将替换当前自由结构方案；当前本地草稿也会被覆盖。请先确认已保存/导出当前编辑。”
- 用户确认后才替换；取消不改变当前方案；
- 转换失败、无可用旧输入都显示提示，不替换；
- 载入后显示来源：
  - 真实几何：`来源：旧默认垂直造型线模板（A/B/C 几何与 H 已验证一致）`
  - 只有 H：`来源：旧默认模板（仅历史 H 快照；A 为回放值，不是原始几何）`
- 来源提示在当前标签页刷新后保留（sessionStorage），不进入工程 JSON，不成为新主键体系。

---

## 3. 三种模式转换结果

| 模式 | 新结构结果 | 状态处理 |
|---|---|---|
| 加压 | 2 Runner、每层 Segment/Branch、按 n 生成 Casting/Ingate；单口 F 与旧引擎逐层一致 | gate `CALCULATED`；自由上游仍 `UNVERIFIED` |
| 减压 | 件数/总重/t 与旧一致；不复制旧 F9/F8 为自由正式值 | gate `UNVERIFIED`；不生成自由 F8/F9 |
| 混合 | 件数/总重/t 一致；gate 逐层结果按旧有效 s 保留 | gate 可 `CALCULATED`；自由 F4/F8 整体联动仍 `UNVERIFIED` |

旧 F4 168.75 不复制到新结构为正式 F4；旧历史结果仍由 `runVerticalGating()` 保留。

---

## 4. 不均匀 n 与不同重量

- 不均匀 n：完整保留。测试使用 `n=[1,2,3]`，转换后为 2 条 Runner、6 个 Branch、12 个 Gate，总重 8.4 kg，t=4 s。
- 每层每面件数、Casting/Ingate 对应关系、重量 Gc 均正确。
- **不同层重量不同**：旧默认模板本身只有一个 `Gc`，没有逐层重量输入；适配器没有为它编造逐层重量。载入后用户可在自由结构逐个修改 Casting 重量，但不能用旧引擎产生该差异的历史基准。
- **旧模板固定面积**：旧 UI 没有固定面积输入，因此转换后 `fixedAreas=[]`，没有凭空生成。

---

## 5. 关键字段与父子关系验证

- Settings：材料、系统、position、A/C/B、t、wall、moldSpeed、yield、s、m、runner m 均保留；H 从几何派生。
- Layers 实际 A 保留；真实几何时 H 与旧 H 一致；H-only 快照明确标记。
- Runner/Segment/Branch/Casting/Ingate ID 唯一；父子关系通过现有 Engine 校验。
- 每个 Casting 恰好一个 Ingate；每个分支的 n 不强制统一。
- F1–F9 未作为内部 ID；来源仅为旧模板历史说明。
- 旧适配器不再默认 `n=2`；缺 n/几何矛盾/长度不符明确拒绝。

---

## 6. 新旧计算对照

历史基准（旧 `runVerticalGating()`）：

- 总件数 12；
- 总铸件重 8.4 kg；
- t 4 s；
- 单口面积 31.20763914077354 / 22.48749738102349 / 18.479807161528303 mm²；
- 旧 F4 168.75 mm²。

对照结论：

- 加压且相同 H/t/m 条件：单口面积逐层一致；件数/总重/t 一致。
- 混合：单口逐层一致；管道/F4/F8 整体不冒充正式。
- 减压：件数/总重/t 一致；旧 F9/F8 不作为自由正式结果，新 gate 为 `UNVERIFIED`。
- 不均匀 n：件数/总重/各层 Gate 数一致。
- 不同材料/浇注时间：加压单口逐层一致。
- 不同层重量：旧模板不能表达，无法形成旧历史基准。
- 所有结果均在现有自由结构边界内，不通过修改旧公式迎合新结果。

---

## 7. 一致 / 参考 / 不生成

**一致**：总件数、总重量、t、单口面积（适用条件）、每层 n、Branch/Casting/Ingate 数量。

**只能参考**：自由上游分配与容量理论值；固定面积实际分流；混合系统整体联动。

**不能生成**：自由正式 F4/Branch；自由减压/混合正式 F8/F9；实际分支流量分配；不同 t_i；DAG；自动优化。

---

## 8. 保存、刷新与 JSON

- 旧模板载入后自动写入本地草稿；
- 刷新 `/calculators/vertical_gating/network` 可恢复；
- 导出 JSON 不含结果字段；
- JSON 重新导入后件数/结构/关键输入保持一致，重新计算；
- 进入旧模板载入时，若有当前自由编辑/草稿，先确认；取消不改；导入失败不替换；
- 本地草稿损坏/不支持版本时，旧模板可载入内存但不会覆盖损坏草稿，UI 明确提示。

---

## 9. 修改文件

**新增**

- `js/model/verticalGatingLegacyBridge.js`
- `scripts/browser_vertical_legacy_load.mjs`
- `docs/PHASE_VERTICAL_NETWORK_LEGACY_LOAD_REPORT.md`

**修改**

- `calcs/verticalGatingNetwork.js`：适配器真实几何、H 校验、n 要求、快照 meta、来源
- `js/views/verticalGatingView.js`：发布当前旧模板有效输入、进入自由前同步
- `js/views/verticalNetworkView.js`：载入入口、确认、来源提示、source label、与草稿保护
- `css/app.css`：来源提示样式
- `tests/vertical_network_test.mjs`：旧适配器几何/不均匀 n/三模式/材料测试

旧 `calcs/verticalGating.js` 未修改。

---

## 10. Node 测试

- 全量 Node：**981 通过 / 1 失败**
  - 唯一失败仍为历史基线 `phase24_test.mjs :: T5`；
  - `ALHR4510塑料模具v2-2.1.stl 热结数应=5，实际 2`；
  - 与本批无关。

## 11. 浏览器测试

- 旧模板载入专项：**17 / 0**，JS 异常 0
- 自由结构主验收：**34 / 0**
- 本地保存/JSON 专项：**15 / 0**
- 旧垂直主验收：**56 / 0**
- 旧 UX-A：**32 / 0**
- 旧 M/自动优化：**26 / 0**

## 12. 旧模板回归

旧默认模板指标保持：

- 12 件；
- 8.4 kg；
- t 4 s；
- 单口面积三值不变；
- 旧 F4 168.75 mm²；
- 旧引擎未改。

## 13. 尚未解决

1. 旧模板没有逐层重量/固定面积输入，不能映射为旧历史基准；载入后可在自由结构编辑，但没有旧对照。
2. H-only 兼容快照不能恢复真实 A/B/C；界面已明确警告。
3. 自由 F4/Branch 正式定尺寸、自由 F8/F9、实际分流、不同 t_i、DAG、Source、自动优化仍未开发。
4. 来源提示是当前标签页会话信息，不写入工程 JSON；跨设备/新标签页来源提示可能丢失。
5. 旧模板载入时的当前草稿覆盖只通过明确确认保护，没有自动备份；损坏草稿则暂停覆盖。

## 14. 第二阶段整体验收

本批完成后，自由结构已具备：

- 自由建模；
- 旧默认模板载入；
- 计算与状态隔离；
- 本地保存/恢复；
- JSON 导出/导入；
- 旧结果逐值保护。

**满足第二阶段整体验收条件。** 本批结束暂停，不自动进入后续阶段。
