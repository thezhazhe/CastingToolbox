# PHASE 垂直造型线客户体验优化 A1–A7 · 小收尾报告

> 日期：2026-11-19  
> 范围：A1–A7 最终审查发现的小问题收尾；不进入第二阶段工程实现。  
> 基线：`main @ 09cd01a`；收尾前工作区 **68 项 = 29 已修改 + 39 未跟踪**。  
> 收尾后进入第二阶段前：**69 项 = 30 已修改 + 39 未跟踪**（新增修改 `scripts/browser_vertical_gating.mjs`）。  
> 本阶段未修改任何计算公式、系数、经验表、流道选型规则、`FACES_PER_MOLD` 或 n 输入。

---

## 1. 修改文件

| 文件 | 原因 |
|---|---|
| `js/views/verticalGatingView.js` | A4 隐藏字段提示、A7 重复阻断提示/空区块、统一阻断图标；额外修复手动 t 的运行时展示错误 |
| `calcs/verticalGating.js` | A6 引擎错误信息“产出率”改为“出品率” |
| `tests/vertical_gating_test.mjs` | 新增引擎 A6 文案断言 |
| `scripts/browser_vertical_gating.mjs` | 原有输入阻断断言从 `vg_head` 改到输入区 `vg_formError`（A7 去掉空结果卡第三份提示） |
| `scripts/browser_vertical_ux_a_test.mjs` | 新增 A4 改回/增删层/隐藏字段；A7 不重复/空区块断言 |
| `docs/PHASE_VERTICAL_GATING_CUSTOMER_UX_A_CLOSEOUT.md` | 本报告 |

---

## 2. A4：示例数据提示

### 2.1 处理

保留逐字段 `sampleState()`，不重写示例管理系统；新增 `hiddenSampleState()`：

- `引入方式=顶入` 时，C/B 是隐藏字段；
- `时间依据=以产品为主` 时，造型速度是隐藏字段；
- 隐藏字段仍保留示例值时，不把它们当成当前计算参数，但在提示中明确追加：
  > 另有未启用的示例值：C/B / 造型速度；启用对应输入后会重新检查。

完成态文字由：

```text
已替换示例数据
```

改为：

```text
当前启用的输入项已替换
```

避免用户把当前启用输入项的完成态误认为“所有示例值都已确认”。

### 2.2 状态逻辑

- 修改一个启用字段 → “示例数据已修改：当前启用的输入中仍有 N 项是示例值”；
- 改回原值 → 重新显示“当前为示例数据”；
- 增加层 → 进入已修改状态；
- 删除新增层 → 恢复示例状态；
- 切换为产品模式后，隐藏的造型速度仍保留示例值时，提示明确列出；
- 全部启用项替换、隐藏造型速度仍是示例值时，显示“当前启用的输入项已替换”，并继续提示隐藏造型速度。

### 2.3 测试

新增浏览器断言覆盖：

```text
初始示例提示
修改一个字段
改回原值
增加一层
删除新增层
隐藏 C/B 提示
隐藏造型速度提示
全部启用项替换 + 隐藏示例值提示
```

浏览器实测通过。

---

## 3. A7：重复错误提示

### 3.1 处理

- 保留输入区 `#vg_formError` 和对应字段 `vg-invalid` / `aria-invalid`；
- 保留结果区 `#vg_resultAlert` 错误摘要；
- 去掉空结果卡 `#vg_head` 中的第三份同文错误；
- 阻断时隐藏：
  - `vg_runTitle` / `vg_runners`
  - `vg_topTitle` / `vg_topRunner`
  - `vg_horizTitle` / `vg_horiz`
  不再留下空的 F5/F8 区块；
- 输入错误和结果阻断统一使用 `⛔`；
- 工程 warning 仍使用 `⚠️`，保留顶部摘要和逐条 warning 行；
- 正常结果恢复时重新显示 F5/F8 区块。

### 3.2 额外发现并修复的展示缺陷

在新增 A4“全部启用项替换”测试中手动输入 t=5，浏览器出现：

```text
TypeError: Cannot read properties of undefined (reading 'note')
```

原因：`r.tSource === 'user'` 时引擎不返回 `r.tRec`，但 `verticalGatingView.js` 的 else 分支仍访问 `r.tRec.note`。

处理：仅调整展示分支：

```js
const recNotes = r.tRec && Array.isArray(r.tRec.note) ? r.tRec.note : [];
```

无公式、数值或默认值变化。该修复是本次测试要求“浏览器 JS 无异常”的必要收尾。

### 3.3 测试

```text
输入错误仍在输入区可见 + 字段高亮
结果区仍有错误摘要
空结果卡不重复同一错误
F5/F8 空区块隐藏
阻断图标统一为 ⛔
恢复后 F5/F8 区块正常显示
工程 warning 不被隐藏
```

浏览器实测通过。

---

## 4. A6：引擎旧术语

`calcs/verticalGating.js`：

```text
产出率需在 (0,1]
→
出品率需在 (0,1]
```

新增静态测试直接调用 `runVerticalGating({ yieldRate: 0 })`，确认返回“出品率”且不含“产出率”。

没有修改其他计算器；独立“出品率与铁水重量”工具不属于本工具，未扩大修改。

---

## 5. 计算结果是否变化

### 5.1 数值快照

同一组 15 个输入，在 A1–A7 实施后与本次收尾后分别运行 `runVerticalGating()`：

```text
排除 mixed basis.recommendations（A2 预期文本变化）
所有结果字段差异 = 0
```

新增修改仅影响：

- 示例提示文字；
- 阻断显示结构；
- 手动 t 的提示分支；
- 引擎错误文本。

没有影响有效输入下的 gates / runnerSegs / horiz / cup / t / summary。

### 5.2 公式边界

```text
F、k、m、H、t、s 公式        未改
流道选型 / 取整 / 经验表      未改
FACES_PER_MOLD=2             未改
n 输入                       未新增
F5 数值 / U7                 未实现
```

---

## 6. 测试结果

### 6.1 静态

```text
node tests/runner.mjs vertical_gating
→ 50 通过 / 0 失败
   （原 47 项全部保留 + M11 + A6 两项新增）

node tests/runner.mjs phase78
→ 7 通过 / 0 失败
```

### 6.2 浏览器

```text
node scripts/browser_vertical_gating.mjs
→ 56 通过 / 0 失败
→ JS 异常 / console.error：0

node scripts/browser_vertical_ux_a_test.mjs
→ 32 通过 / 0 失败
→ JS 异常 / console.error：0
```

新增 UX-A 覆盖包括 A4 的改回/增删/隐藏字段，以及 A7 的不重复/空区块/图标一致/恢复显示。

### 6.3 说明

原浏览器脚本中 4 处输入阻断断言已从 `vg_head` 改到 `vg_formError`，原因不是放宽测试，而是 A7 按任务书移除了空结果卡第三份同文错误；字段高亮、结果摘要和阻断语义仍被断言。

---

## 7. 当前工作区

进入第二阶段前：

```text
分支：main
HEAD：09cd01a
工作区：69 项 = 30 已修改 + 39 未跟踪
```

相对收尾前 68 项，新增 1 个已跟踪文件修改：

```text
scripts/browser_vertical_gating.mjs
```

第二阶段的工程研究报告写入后，工作区将再新增 1 个未跟踪文档。

未执行 reset / checkout / clean / stash / commit / push / release；历史未提交内容保留。

---

## 8. 遗留问题

1. 360px 全页仍有约 7px 的全局 `.topbar-actions` / `.sidebar` 横向溢出；按任务书不处理全局导航。
2. 深色主题下结果 SVG 原有浅色背景未重构。
3. F5 正式尺寸、U7、实际排布、n 输入、FACES_PER_MOLD 参数化均未在本阶段实现。
4. 第二阶段调查不修改代码，只输出 `docs/VERTICAL_GATING_ENGINEERING_RESEARCH.md`。
