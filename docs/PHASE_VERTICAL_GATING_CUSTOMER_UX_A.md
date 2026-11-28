# PHASE · 垂直造型线工具客户体验优化 A1–A7 实施报告

> 日期：2026-11-19  
> 范围：Casting Toolbox · `vertical_gating`（垂直造型线小件浇注系统）  
> 性质：既有客户体验问题的修复；不修改计算公式、系数、算法、流道选型规则和版本号。  
> 基线：`main` @ `09cd01a`；实施前工作区 60 项（23 已修改 + 37 未跟踪）。  
> 前置确认：每层每面件数 `n` 独立任务尚未实施；本轮未新增 n 输入，未修改 `FACES_PER_MOLD=2`。  
> 结论：A1–A7 全部完成；原 47 项静态测试仍全部通过（加 2 项新断言后为 49/0）；原浏览器验收 56/0；新增 UX-A 浏览器验收 21/0。

---

## 1. 前置状态与边界

### 1.1 工作区

实施前：

```text
分支：main
HEAD：09cd01a
工作区：60 项 = 23 已修改 + 37 未跟踪
```

垂直工具当时没有 n 输入：

```text
js/views/verticalGatingView.js:368
  n: layers.map(() => 2)
```

引擎已支持逐层 n 数组，但本轮按任务书不接入；`FACES_PER_MOLD=2` 未改。

### 1.2 未改变的内容

```text
calcs/verticalGating.js       仅增加混合式 recommendations 文本透传
F、k、m、H、t、s 公式          未改
流道选型、取整、经验表          未改
F5 具体数值 / U7 规则           未实现
不加压式                        引擎保留，UI 不开放
其他计算器、全局布局            未改
版本号                          未改
```

---

## 2. A1：修复结果布置图文字溢出

### 2.1 已确认原因

结果图由 `js/views/verticalDiagram.js` 的 `verticalDiagramSvg()` 生成。旧版：

```text
viewBox = "0 0 660 Hpx"
左侧标注 x = CX − RW/2 − 8 = 98，text-anchor="end"
```

加压式左侧长标注 `梯形 7.5/15×15（≥需 152）` 实测宽度约 112 px，bbox 左边缘约 `x=-14.3`，超出旧 viewBox 左边界；所以被裁切。问题在 SVG 本身，不是外层 HTML 容器滚动或缩放。

### 2.2 修复

- viewBox 左边界扩展到 `-34`，右边界同步留出 12 px：`viewBox="-34 0 706 Hpx"`；
- 加压式左侧长文字拆成三行：
  - `垂直流道：169mm²`
  - `梯形 7.5/15×15`
  - `（≥需 152 mm²）`
- 减压式段标注保持两行；
- 右侧分层说明按 ` · ` 拆成两行，避免一层堆叠过长；
- 不缩小全部字体；通过留白、拆行和右边界余量解决；
- 结果图 footer 增加 `F4/F5/F8` 提示行；
- 输入区三种位置图未发现同类越界，已纳入测试但未改图形结构。

### 2.3 bbox 前后对比

默认加压式、3 层、顶入：

| 项目 | 修复前 | 修复后 |
|---|---|---|
| viewBox 左边界 | 0 | -34 |
| viewBox 右边界 | 660 | 672 |
| 左侧 `梯形 7.5/15×15` | 与下一段合并成约 112 px 长串，整体 bbox `x=-14.3` | 单独一行，bbox `x=35.8 ~ 98.4` |
| 左侧 `（≥需 152 mm²）` | 被合并、越界 | 单独一行，bbox `x=26.6 ~ 98.0` |
| 结论 | 左侧裁切 | 完整落在 viewBox 内 |

浏览器自动化矩阵：

```text
桌面 1366：
  加压/减压/混合 × 顶/中/底 × 1/3/8 层 = 27 组
  所有文字 bbox 越界数 = 0

手机 360：
  加压/减压/混合 × 顶/中/底 × 3 层 = 9 组
  所有文字 bbox 越界数 = 0
  输入区三张位置图（顶/中/底）文字越界数 = 0

桌面输入区位置图（顶/中/底）文字越界数 = 0
```

截图：

- `D:/CDXProject/_disa_tmp/shots_uxa/02_diagram_pressurized_large.png`
- `D:/CDXProject/_disa_tmp/shots_uxa/03_mobile_360_diagram.png`

---

## 3. A2/A3：混合式顶部流道提示与 F4/F5/F8 区分

### 3.1 A2 根因与修复

混合式原实现：

```text
res.runnerSegs = dec.runnerSegs;
res.horiz = dec.horiz;
// 没有复制 dec.basis.recommendations
```

因此混合式既有“顶部连接段 / 上横流道，U7 未实现”的减压式提示被丢弃。

修复位置：`calcs/verticalGating.js` 混合分支：

```js
res.basis.recommendations = dec.basis.recommendations.map((x) => ({ ...x }));
```

这是**已有文本的数据透传**：

- 不生成 F5 数值；
- 不实现 U7；
- 不改变任何计算字段；
- 复制对象，避免混合结果与减压结果共享可变对象。

### 3.2 recommendations 数据结构对照

| 状态 | 混合式 `basis.recommendations` |
|---|---|
| 修改前 | `[]` |
| 修改后 | 与减压式相同的 1 条已有提示：`手册另含"顶部连接段 F4"与"上横流道（人为取保守小头 H=40 再按实际/平均头比放大）"两步 —— 布置相关，V1 未实现（见 UNRESOLVED-U7）。` |
| 是否新增字段 | 否 |
| 是否新增数值 | 否 |
| 是否改变 gates/runnerSegs/horiz/cup | 否（逐字段对比 0 差异） |

### 3.3 A3 最终展示

结果区现在明确分成三个部位：

```text
垂直流道（F4）
  ├─ 加压式：1 段
  └─ 减压/混合：自下而上逐段
      行标签：垂直流道 F4 · 段N

上部水平流道（F5，即顶部横浇道）
  ├─ 加压式：工程参考 · 尚未计算正式尺寸
  │   保留 a≈1.25×F4 的手册参考关系，不冒充正式选型
  ├─ 减压式：未计算（布置相关）
  │   显示顶部连接段 / U7 未实现提示
  └─ 混合式：未计算（布置相关）
      显示与减压式相同的已有提示，不再空白

层横浇道（F8）
  ├─ 减压/混合：显示 F8 面积与梯形尺寸
  └─ 加压式：明确说明“当前系统不计算独立的层横浇道 F8”
```

结果区顶部另有统一图例：

> F4 = 垂直流道 · F5 = 上部水平流道（顶部横浇道） · F8 = 层横浇道（仅减压/混合）。三者不是同一部位。

布置图 footer 也增加了同样的 F4/F5/F8 图例。

截图：

- `D:/CDXProject/_disa_tmp/shots_uxa/01_result_mixed_top_runner.png`
- `D:/CDXProject/_disa_tmp/shots_uxa/02_diagram_pressurized_large.png`

---

## 4. A4：示例数据提示与状态变化

### 4.1 页面提示

输入区顶部新增醒目提示条：

```text
当前为示例数据：单件重量 0.7 kg、壁厚 20 mm、分层 A=135/260/385、
造型速度 480 型/h、C/B=100。这些不是你的实际生产参数；
请逐项替换后再使用结果。
```

不是小字提示；使用 warning 色、边框和独立区域。

### 4.2 状态变化

新增只读状态比较，不改变默认值：

```text
未修改任何示例字段
  → 当前为示例数据

修改部分字段
  → 示例数据已修改：仍有 N 项是示例值（…）
    请替换为你的实际生产参数后再使用结果

全部示例字段已替换
  → 已替换示例数据：请复核所有输入，结果仅作为计算参考
```

比较范围包括：系统、材料、单件重量、壁厚、时间依据、造型速度、引入方式、C/B、分层 A、出品率、损失因数 m、内浇口厚度、浇注时间、分层厚度覆盖、层数。

本轮**没有添加“清空数据/恢复示例”按钮**，避免误删客户已填写内容；只提供状态提示。

### 4.3 验证

- 初始提示：通过；
- 修改单件重量后：提示从“当前为示例数据”切换为“示例数据已修改”，通过；
- 未改变任何默认计算值；计算对比 0 数值差异。

---

## 5. A5/A6：能力描述与金属液术语

### 5.1 能力描述

`calcs/registry.js`：

```text
旧：加压/减压/不加压/混合四种系统
新：加压/减压/混合三种系统（不加压式仅引擎保留）
```

同时移除搜索关键词里的“不加压式”，避免客户从搜索进入后误以为 UI 提供该方式；引擎实现和手册知识未删除。

`data/process/vertical_gating_design.json`：

- 原“三大系统”改为“手册系统”，保留手册中的加压、减压、不加压（开放）知识；
- 明确标注不加压“当前工具 UI 不提供，仅引擎保留”；
- 新增“当前工具可用系统”：加压式、减压式、混合式；
- 手册压力术语由“铁水静压高度”改为“金属液静压高度”。

`js/views/guideContent.js`：

- 垂直造型线指南同步为“三种系统”的当前能力口径；
- “铁水总重”改为“金属液总重”；
- 英文 `total iron weight` 改为 `total liquid-metal weight`；
- “产出率”统一为“出品率”。

### 5.2 金属液术语

本工具页面现在使用：

```text
金属液总重（配料参考）
铸件总重 → 金属液总重
÷ 出品率
```

不再用“铁水总重/铁水”描述铝、铜合金也能使用的浇注重量。  
页面上“铁水”相关文案在本工具范围内已清零；`calcs/registry.js` 中独立“出品率与铁水重量”计算器不属于本工具，本轮未扩大修改。

---

## 6. A7：基础错误和结果可见性

### 6.1 输入区

- 输入卡顶部新增 `#vg_formError`；
- 当前第一个非法输入会：
  - 在输入区顶部显示 `请先处理：<错误>`；
  - 给对应输入添加 `vg-invalid` 和 `aria-invalid="true"`；
  - 下一次合法输入后清除。
- 覆盖重量、壁厚、出品率、内浇口 m、流道 m、造型速度、C/B、内浇口厚度、各层 A、浇注时间。

### 6.2 结果区

- 新增 `#vg_resultAlert`；
- 输入阻断/计算阻断显示 `⛔ ...`；
- 有工程 warning 时显示 `⚠️ 有 N 项工程提示，请查看下方带“⚠️”的结果行。`；
- 原有 `⚠️` warnings、`UNRESOLVED` 折叠区和计算依据仍保留；
- 没有把 U1/U7 等内部编号提升为客户主提示；U 编号仍主要在折叠详情中出现。

本轮没有做整体输入/结果布局重构，只增加可见性提示。

---

## 7. 计算结果逐字段对照

### 7.1 方法

使用同一组 15 个输入，在修改前后分别运行 `runVerticalGating()`：

```text
加压/减压/混合 × 1/3/8 层 = 9 组
加压/减压/混合 × 铝合金/铜合金 × 3 层 = 6 组
合计 15 组
```

比较所有字段，显式排除 `basis.recommendations`（A2 预期的文本透传）。

### 7.2 结果

```text
数值 / 非 recommendations 字段差异：0
混合式 recommendations：由 0 条变为 1 条，内容与减压式一致
所有混合式 gates / runnerSegs / horiz / cup / t / summary 数值：不变
```

证据文件（工作区外留存）：

```text
D:/CDXProject/_disa_tmp/ux_a_baseline.json
D:/CDXProject/_disa_tmp/ux_a_after.json
D:/CDXProject/_disa_tmp/ux_a_compare.mjs
```

---

## 8. 修改文件清单

| 文件 | 用途 |
|---|---|
| `calcs/verticalGating.js` | 混合分支透传减压式已有 `recommendations`；仅文本，无公式/数值变化 |
| `js/views/verticalDiagram.js` | A1 viewBox 左/右留白、左侧标注拆行、右侧说明拆行、F4/F5/F8 图例 |
| `js/views/verticalGatingView.js` | A2/A3 顶部流道区块、F4/F5/F8 标签；A4 示例提示；A6 金属液/出品率术语；A7 错误和 warning 可见性 |
| `calcs/registry.js` | 工具能力描述改为三种系统；移除“不加压式”搜索关键词 |
| `css/app.css` | 仅在文件末尾追加垂直工具专属提示、顶部流道、错误/warning、360 行样式；未改现有全局规则 |
| `data/process/vertical_gating_design.json` | 手册系统/当前工具系统拆分；金属液静压高度术语 |
| `js/views/guideContent.js` | 垂直造型线使用指南的系统口径、金属液总重、出品率、英文术语 |
| `tests/vertical_gating_test.mjs` | 新增 A2 recommendations、A3 图例、A6 术语断言 |
| `scripts/browser_vertical_ux_a_test.mjs` | 新增 A1–A7 浏览器验收、SVG bbox 矩阵、360/1366、截图 |
| `docs/PHASE_VERTICAL_GATING_CUSTOMER_UX_A.md` | 本报告 |

说明：

- `js/views/guideContent.js` 在本阶段前已是未跟踪文件；本轮修改其垂直工具段落，未改变其他工具内容。
- `css/app.css` 在本阶段前已带有 PHASE190-B/P1 的未提交修改；本轮只在末尾追加 `.vg-*` 和 `#vg_*` 规则，没有删除或改写既有规则。
- 未修改 `index.html`、`js/app.js`、其他计算器源码、`calcs/riser.js`、`calcs/gating.js` 等历史未提交内容。

---

## 9. 测试与验收

### 9.1 静态测试

```text
node tests/runner.mjs vertical_gating
→ 49 通过 / 0 失败

原 47 项全部保留并通过；新增：
  M11 混合式 recommendations 透传
  A6 本工具文案不使用“铁水”
  V1.1-6 增加 viewBox 左留白 + F4/F5/F8 图例断言

node tests/runner.mjs phase78
→ 7 通过 / 0 失败
```

### 9.2 原浏览器验收

```text
node scripts/browser_vertical_gating.mjs
→ 56 通过 / 0 失败
→ JS 异常 / console.error：0
```

### 9.3 新增 UX-A 浏览器验收

```text
node scripts/browser_vertical_ux_a_test.mjs
→ 21 通过 / 0 失败
→ JS 异常 / console.error：0
```

覆盖：

- A1 桌面 27 组结果图 bbox、手机 9 组结果图 bbox、桌面/手机位置图 bbox；
- A2 三系统 F5 提示，混合式非空且不重复；
- A3 F4/F5/F8 标签与图例；
- A4 示例提示初始/修改后状态；
- A5 三种系统描述；
- A6 金属液总重、无“铁水”；
- A7 输入错误高亮、结果阻断、warning 可见性；
- 1366px 与 360px 布局。

### 9.4 截图记录

保存在 `D:/CDXProject/_disa_tmp/shots_uxa/`：

```text
01_result_mixed_top_runner.png      混合式 F5 状态与顶部流道提示
02_diagram_pressurized_large.png    加压式大尺寸布置图（左侧标注完整）
03_mobile_360_diagram.png           360px 布置图
04_desktop_sample_notice.png        桌面示例提示（已修改状态）
05_dark_theme_vertical.png          深色主题页面
```

原浏览器验收截图仍在 `D:/CDXProject/_disa_tmp/shots/`，其中 `01_01_top_default.png` 可作为初始示例提示的补充记录。

---

## 10. 当前工作区

本报告写入前：

```text
分支：main
HEAD：09cd01a
工作区：67 项 = 29 已修改 + 38 未跟踪
```

写入本报告后新增 1 项未跟踪文档，预计：

```text
工作区：68 项 = 29 已修改 + 39 未跟踪
```

相对实施前 60 项：

```text
+6 个已跟踪文件变为修改（registry、verticalGating、data JSON、verticalDiagram、verticalGatingView、vertical test）
+1 个新浏览器脚本
+1 个本报告
css/app.css 本阶段前已修改，本轮仅追加垂直专属规则
js/views/guideContent.js 本阶段前已未跟踪，本轮修改其垂直工具段落
```

未执行 reset / checkout / clean / stash / commit / push / release；此前 P1、PHASE187、PHASE188、PHASE189、PHASE190-B 的未提交内容保留。

---

## 11. 尚未解决与第二阶段建议

### 11.1 360px 页面级横向溢出（非本工具内容）

新增测试在 360px 实测：

```text
垂直工具内容：scrollWidth 332 = clientWidth 332  ✓
结果图容器：  scrollWidth 290 = clientWidth 290  ✓

整个页面：    scrollWidth 367 > clientWidth 360
溢出元素：全局 .topbar-actions / .sidebar（右侧约 7px）
```

来源是全局顶栏动作组和移动端底部侧栏，不是垂直工具的结果图或卡片。按本阶段“不修改全局共享布局/样式”的边界，本轮没有修。建议：
- 单独做一次全局 360px 顶栏/底栏收口；
- 或在第二阶段允许该页使用专属顶栏收缩规则。

### 11.2 本阶段按授权未做

- F5 正式数值计算；
- 减压/混合 U7 顶部连接段与头比放大；
- 不加压式 UI 重新开放；
- `FACES_PER_MOLD=2` 参数化；
- 每层每面件数 n 输入（独立任务）；
- 整页桌面双栏、结果区全面卡片化、移动端重新布局；
- 深色主题下 SVG 背景/配色的专门重做（本轮只确保新增提示使用主题变量，未改结果图原有浅色背景）。

### 11.3 建议第二阶段

1. 360px 全局顶栏/底栏溢出收口；
2. 输入区 C/B 前移、位置图折叠、分层卡片化；
3. 结果区双栏与每层独立卡片；
4. 深色主题 SVG 配色；
5. 独立完成 n 输入后，再适配每层件数/每型两面显示口径。

---

**本阶段完成，按任务书暂停，等待 ChatGPT 和用户审查；不自动开始第二阶段。**
