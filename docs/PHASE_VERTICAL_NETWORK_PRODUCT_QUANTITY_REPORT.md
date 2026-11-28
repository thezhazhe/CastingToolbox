# 自由结构 P1 · 产品重量与 Branch 数量简化报告

日期：2026-11-24  
范围：垂直造型线自由结构（`#/calculators/vertical_gating/network`）  
状态：P1 开发完成；逐件删除固定面积保护补查完成；未 commit / push / release，未修改版本号

---

## 1. 工作区与安全边界

开始前实际检查：

- 分支：`main`
- HEAD：`09cd01a3447abbb6becdd3ea25fd0f5151118646`
- 工作区：**92 项未提交**（本次前）
- 本次涉及文件均处于未提交/未跟踪状态，已保留用户已有内容
- 未执行 reset / checkout / clean / stash，未覆盖既有修改

本次完成后工作区新增：

- `js/model/verticalGatingNetworkQuantity.js`
- `tests/vertical_network_quantity_test.mjs`
- `scripts/browser_vertical_network_quantity.mjs`
- 本报告

修改：

- `js/views/verticalNetworkView.js`
- `scripts/browser_vertical_network.mjs`
- `css/app.css`（仅追加 `.vgn-*` 作用域规则）

**未修改**：

- `calcs/verticalGating.js`
- `calcs/verticalGatingNetwork.js`
- `js/model/verticalGatingNetworkStore.js`
- `js/model/verticalGatingLegacyBridge.js`
- JSON schema、localStorage 草稿结构、其他铸造计算工具

---

## 2. 实现结果

### 2.1 统一产品重量

工艺与几何输入区新增“产品单件重量”：

- 统一/空结构模式下显示一个重量输入；
- 修改时批量更新当前全部 Casting；
- 重量必须为 >0 的有限数字；
- 非法输入不修改任何 Casting，并显示明确错误；
- 统一模式不再在普通主界面重复展示每个 Casting 的重量输入；
- 每个 Branch 的“逐件重量（高级）”默认折叠。

无 Casting 时：

- 产品重量为空；
- 用户可输入一个只用于本次编辑的临时重量，供新建分支使用；
- 该重量不单独写入 JSON 或 localStorage，不伪造工程数据。

### 2.2 Branch 数量

每个 Branch 标题行显示：

```text
B1 · 数量 [4] 件 · 4 × 0.7 kg = 2.8 kg
```

规则：

- 统一模式下新建 Branch 默认 1 件；
- 混合模式或没有有效单件重量时默认 0 件；
- 数量 0 不生成 Casting / Ingate，Branch 保留，现有引擎按缺少输入处理；
- 增加数量只追加缺少记录；
- 减少数量只删除目标 Branch 顺序末尾的记录；
- 不按全局数组下标删除；
- 其他 Branch / Runner 的 Casting、Ingate、固定面积目标均不受影响。

### 2.3 Casting / Ingate 同步

新增纯数据模块 `js/model/verticalGatingNetworkQuantity.js`，负责：

- 模式推导；
- Branch 数量读取与同步；
- 统一产品重量批量更新；
- 混合重量显式统一；
- 固定面积引用检查；
- ID 生成。

每个新增 Casting 仍使用原 `newId()` 同规则：

- 唯一 Casting ID；
- 正确 `branchId`；
- 同时创建一个唯一 Ingate；
- Ingate 的 `castingId` 正确；
- 保留既有记录的 ID、父子关系、固定面积目标。

### 2.4 固定面积保护

减少 Branch 数量前：

1. 找出目标 Branch 末尾将被删除的 Casting；
2. 找到对应 Ingate；
3. 检查 `fixedAreas` 中是否有 `targetKind === 'ingate'` 且指向这些 Ingate；
4. 如有引用，**整次数量操作拒绝**；
5. 返回并显示固定面积约束 ID 及其目标内浇口；
6. 数据、Casting、Ingate、固定面积约束全部保持不变；
7. 用户先删除或改绑这些约束后，再次调整数量即可正常执行。

如数量调整没有涉及被引用的 Ingate，正常执行，约束保留。

### 2.4a 逐件 ✕ 删除同样受保护

高级逐件编辑中的单个 Casting “✕”删除：

- 删除前检查其所有 Ingate 的固定面积引用；
- 有引用时在确认框之前直接阻止；
- 明确显示固定截面 ID 与 Ingate ID；
- 不修改 Casting、Ingate 或任何固定面积约束；
- 没有引用时维持正常单件删除；
- 删除不再连带清理任何其他固定面积约束（修正此前可能误删无关约束的旧过滤逻辑）。

### 2.5 混合重量兼容

模式只由现有 Casting 重量推导，不使用近似容差：

| 状态 | 判定 | 界面 |
|---|---|---|
| 无 Casting | 空 | 产品重量空，可临时输入 |
| 所有重量严格相等 | 统一 | 一个产品重量输入 |
| 存在不同重量 | 混合 | 隐藏统一重量，显示混合提示 |

- 混合 JSON 导入保留每个 Casting 原始重量；
- 刷新、保存、导出、再导入不自动统一；
- 统一产品重量输入不会覆盖混合数据；
- 混合模式保留逐件重量编辑；
- 用户主动点击“统一为产品重量”并输入目标重量后，弹出明确确认：
  “即将把当前 N 个铸件的重量统一修改为 X kg，是否继续？”
- 只有确认后才修改全部重量并重新计算。

### 2.6 旧模板与持久化

- 旧模板载入后所有 Casting 重量等于旧 `Gc`，自然识别为统一模式；
- 各 Branch 数量直接来自旧 `n` 生成的记录；
- 旧模板适配器、旧计算链、历史结果均未修改；
- JSON 仍是独立 Casting；
- 未新增 `productWeightKg`、`weightMode` 等字段；
- 刷新/导入后由 Casting 重量重新推导模式。

---

## 3. 计算一致性对照

新建 4 / 2 / 6 三个 Branch：

- 产品单件重量 0.7 kg；
- B1：4 件，2.8 kg；
- B2：2 件，1.4 kg；
- B3：6 件，4.2 kg；
- 合计：12 件，8.4 kg。

验证结果：

- Casting 总数 12；
- Casting 总重 8.4 kg；
- 各 Branch 重量 2.8 / 1.4 / 4.2 kg 独立汇总；
- 各层汇总与 Segment/Runner/Source 汇总正确；
- Q 汇总正确；
- 相同单件重量/同一层的单口面积一致；
- 固定面积容量仍使用正确下游 G；
- 计算状态不变；
- 结构图 12 个 Casting 节点、逐件输入 12 条、结果表 12 行一致。

相同的 12 件结构在数量生成前后使用同一 `runVerticalNetwork()`，未修改公式或容差。

---

## 4. 测试结果

### 4.1 新增 Node 模块测试

`node tests/runner.mjs vertical_network_quantity`

**17 通过 / 0 失败**

覆盖：模式推导、单/多 Branch 数量、增加/减少、ID 稳定、数量 0、固定面积阻断与未阻断、统一重量、混合保护、显式统一、非法输入、旧模板、JSON 往返、计算结果对照、无孤儿 Ingate。

### 4.2 既有自由结构 Node 测试

`node tests/runner.mjs vertical_network_test.mjs,vertical_network_store_test.mjs`

**36 通过 / 0 失败**

### 4.3 全量 Node

`npm test`

**998 通过 / 1 失败**

唯一失败为既有历史基线：

- `tests/phase24_test.mjs :: T5`
- `ALHR4510塑料模具v2-2.1.stl 热结数应=5，实际 2`
- 与本次任务无关；未修改该逻辑或基准。

### 4.4 浏览器专项

| 脚本 | 结果 |
|---|---|
| `scripts/browser_vertical_network.mjs` | **35 / 0** |
| `scripts/browser_vertical_network_quantity.mjs` | **23 / 0** |
| `scripts/browser_vertical_network_store.mjs` | **15 / 0** |
| `scripts/browser_vertical_legacy_load.mjs` | **17 / 0** |
| `scripts/browser_vertical_gating.mjs` | **56 / 0** |
| `scripts/browser_vertical_ux_a_test.mjs` | **32 / 0** |
| `scripts/browser_vertical_m_auto_test.mjs` | **26 / 0** |
| `scripts/browser_test.mjs`（通用 UI/其他工具） | **全部通过** |

新数量专项实际覆盖：

- 默认统一模式与数量输入；
- 修改产品重量后全部 Casting 更新；
- 非法产品重量不覆盖；
- 1 个 Branch 多件；
- 4 / 2 / 6 多 Branch；
- 增加数量保留原 ID；
- 减少数量保留剩余 ID；
- 新 Branch 默认 1 件；
- 结构图、逐件输入、结果表数量一致；
- 自动保存、刷新恢复；
- JSON 导出/导入；
- 等重 JSON → 统一模式；
- 混合 JSON → 混合模式；
- 混合刷新后仍不自动统一；
- 主动统一确认包含 N 与目标重量；
- 固定面积引用待删 Ingate 时阻止数量减少；
- 逐件 ✕ 删除被固定面积引用的 Casting 时阻止，Casting / Ingate / 约束全部不变，且不触发确认；
- 改绑固定面积后，原 Casting 可正常逐件删除，约束保留；
- 改绑后数量调整仍正常；
- 数量 0；
- 全部 Casting 删除后产品重量不虚构；
- 无未捕获异常。

浏览器人工检查另做了 1366px 桌面截图，确认产品重量、数量、汇总、混合提示和折叠逐件输入布局正常；既有移动端/暗色主题回归继续通过。

---

## 5. 未解决问题与风险

1. **无 Casting 时的产品重量是会话值**：刷新后为空，这是不增加 JSON 字段的有意取舍；不会伪造持久化重量。
2. **混合模式增加数量**：新 Casting 沿用该 Branch 末件重量；空 Branch 沿用最近一件已有铸件重量。界面已明确说明；不修改既有逐件重量。
3. **混合模式操作仍比统一模式重**：这是少数场景的保护策略，不进入普通主流程。
4. **逐件删除已与数量调整统一保护**：引用待删 Ingate 时阻止；没有引用时正常删除，且不会连带删除任何固定面积约束。
5. **固定面积阻断提示**使用固定面积 ID 和内浇口 ID；满足“明确指出哪些约束”，但没有自动跳转到对应固定面积行。
6. **没有新增模式元数据**：统一/混合完全由 Casting 重量严格相等/不等推导；如果人为导入浮点尾差，会按混合处理，不会误统一。

---

## 6. 验收结论

本次 P1 满足既定验收条件：

- 统一产品重量输入可用；
- Branch 数量可直观输入并自动生成 Casting / Ingate；
- 既有 Casting ID 保持稳定；
- 固定面积约束不会被数量调整静默删除；
- 混合重量保留且不会被自动统一；
- JSON schema 未变；
- 本地草稿格式未变；
- 旧模板适配器未变；
- `runVerticalNetwork()` 未变；
- 旧 `runVerticalGating()` 未变；
- 其他铸造计算工具未修改；
- 相同输入结构下计算结果一致；
- 历史已知失败仅 `phase24 T5`，本次未新增失败。

**P1 完成，暂停，等待验收指示；未自动进入下一阶段。**

---

## 7. 收尾补查：逐件删除的固定面积约束保护

补查只改：

- `js/views/verticalNetworkView.js`
- `scripts/browser_vertical_network_quantity.mjs`

行为结果：

- 单个 Casting 的“✕”删除会先检查其 Ingate 是否被固定面积约束引用；
- 被引用时在确认框之前阻止，显示固定截面 ID 和 Ingate ID；
- Casting、Ingate、固定面积约束全部保持不变；
- 未引用时正常删除；
- 删除不再连带清理任何无关固定面积约束（修正原过滤逻辑可能误删其他 Ingate 约束的问题）；
- 其他 Branch / Casting / Ingate 不受影响。

补查浏览器专项：

- `scripts/browser_vertical_network_quantity.mjs`：**23 / 0**
- 新增覆盖：逐件删除阻断、阻断后三类数据不变、不触发确认、改绑后原 Casting 可正常删除、固定约束保留、其他 Branch 不变、改绑后数量调整仍正常。

补查后的回归：

- 自由结构主验收：**35 / 0**
- 本地保存/JSON：**15 / 0**
- 旧模板载入：**17 / 0**
- 最终专项 Node：**53 / 0**
- 全量 Node：**998 / 1**（唯一失败仍为历史 `phase24 T5`）
- 通用页面/其他工具浏览器：**全部通过**

未修改计算引擎、旧计算链、JSON schema、旧模板适配器或其他铸造工具。
