# PHASE190-B · 工艺设计中心结果区细节优化报告

> 日期：2026-11-19
> 性质：UI / 展示内容 / 文案优化。未修改计算公式、引擎、版本号；未 commit / push / release。
> 依据：`docs/PHASE190-A_...`（只读调查）
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`

---

## 1. 实际修改文件

| 文件 | 修改 |
|---|---|
| `js/views/resultsCenter.js` | 三板块卡片选择器；浇注系统名称；横/内浇道主卡压缩；内部代号清理；流速状态文案；排污提示；生产条件重复 G 移除 |
| `css/app.css` | 三列紧凑卡片选择器；移动端短标签、≥44px；hover/focus/选中态 |
| `js/i18n/en-US.js` | 新名称/短标签/新文案英文；清理旧 `Classic Gating System` 词条与旧内浇口总数词条 |
| `js/views/designCenter.js` | 结果页提示名称改为「浇注系统设计」 |
| `js/views/gatingView.js` | 为保持两个浇注入口同一口径，内浇道数量标签/说明同步改名（纯文案） |
| `js/views/inspectionCenter.js` | 同一名称口径的说明文案（纯文案，隐藏页面） |
| `tests/phase190_test.mjs` | 新增静态契约 |
| `scripts/browser_phase190_test.mjs` | 新增桌面/移动端/文案/切换验收 |
| `tests/phase72_test.mjs`、`tests/phases6_gating_reference_test.mjs`、`scripts/browser_s5_test.mjs`、`scripts/browser_dc_715_test.mjs`、`scripts/browser_s3_test.mjs`、`scripts/browser_s31_test.mjs`、`scripts/design_center_test.mjs` | 名称/文案/短标签契约同步 |
| `docs/PHASE190-B_RESULT_AREA_REFINEMENT_REPORT.md` | 本报告 |

**未修改：**

```text
calcs/gating.js
calcs/calcManifest.js
calcs/riser.js
calcs/riserDreq.js
js/engine/**
js/views/gatingReference.js（共享 runnerSectionNote 未动）
垂直造型线工具
Campbell 工具
版本号
```

`js/views/gatingView.js` / `inspectionCenter.js` 仅改用户可见文案；原因：两处现有断言/产品文案要求「两个浇注入口同一口径」，不改会出现设计中心叫“内浇道”、独立计算器仍叫“内浇口总数”的不一致。

---

## 2. UI 和文案修改

### 2.1 三个板块选择器

- 从胶囊按钮改为 **3 列等宽紧凑卡片**；
- 保留 `data-nav`、`PAGE_ORDER` key、`onNav` 逻辑；
- 桌面：3 列一行，`min-height:48px`；
- 移动 360px：3 列仍一行，短标签，`min-height:44px`；
- 选中：主色边框 + 主色浅底 + 左侧 3px 主色条 + `aria-selected/aria-current`；
- 未选中：卡片底色、边框、hover/focus-visible 反馈；
- 第一板块仍是一个完整「铸件结构工艺性」，未拆分。
- 名称：
  - `③ 经典浇注系统` → `③ 浇注系统设计`
  - section `③ 经典浇注系统设计` → `③ 浇注系统设计`
  - 英文 `Classic Gating System (Design)` → `Gating System Design`

实际测量：

```text
1366×900：nav 3 列；按钮 359×48px；三个同一行；无横向溢出
360×800： nav 3 列；按钮 107×44px；三个同一行；无横向溢出
```

### 2.2 横浇道（重点压缩）

保留：

- 截面形式（矩形/标准梯形/扁梯形/高梯形）；
- 数量/厚度/条数输入；
- 上底 a、下底 2a、高 h；
- 单条实际面积、总实际面积；
- 矩形单条长度/总截面；
- 实际设计尺寸与必要长度。

主界面删除/压缩：

- 不再显示目标总面积、单条目标面积、A_run/A_each 面积计算过程；
- 删除主卡片的完整 `runnerSectionNote()` 长说明；
- 主卡只保留一句：
  > 按梯形面积公式计算，并对显示尺寸进行回算校核；未进行梯形流动仿真。
- 自动匹配压缩为一句：
  > 自动匹配：开放→扁梯形，封闭→高梯形，其他→标准梯形；手动选择会保留。
- 矩形说明压缩为一句：
  > 参考面积按 S:R:G 确定；长度按（厚度 × 条数）反算，取 5 mm 档。
- 完整目标面积、反算过程、技术限制仍在「详细信息」；
- 未修改共享 `runnerSectionNote()`，独立浇注计算器不受影响。

### 2.3 内浇道

保留：

- 厚度；
- 数量；
- 单条长度或直径；
- 总截面积；
- 输入、推荐值、自动重算、用户编辑语义不变。

修改：

- 标签：`内浇口总数（整模，全部铸件合计）` → `内浇道数量（整模合计）`；
- 推荐说明压缩为一句：
  > 推荐：厚 X mm（主体壁厚÷3）· 2~3 个；长度按阻流面积反算，取 5 mm 档。
- 主卡片不再重复“内浇口总数”的整段解释；
- 解释移到「详细信息」：
  > 内浇道数量为整套浇注系统中所有铸件的内浇道数量合计。
- 独立浇注计算器同步该标签/说明，保持两个入口同口径。

### 2.4 其他细节

- 生产条件区删除重复的 `预计浇铸重量 G`，保留核心卡中的重量结果；重量核对折叠区仍保留 G。
- 排气异常提示改为：
  > 请调整排气孔直径（孔数自动重算）。
  中英文同步。
- 清理设计中心结果页中的：
  - `PHASE 47`
  - `P47`
  - `P51`
  改为普通工程描述（如“按主体壁厚与 Hp”“按实际截面积判定”）。
- 流速状态按 `vState` 区分：
  - high：略高（R7 ≤…）
  - low：低于目标区间（可保留）
  - rec：在目标区间
  - none/旧结果：本材质不设目标速度，仅显示计算值
  不修改 `vState` 计算和材料判断。
- 未修改垂直造型线、Campbell、冒口、热点识别、浇注计算公式。

---

## 3. 桌面/移动端实测

浏览器验收 `scripts/browser_phase190_test.mjs`：

```text
桌面 1366×900：
  三列卡片同一行 ✓；按钮 359×48px；选中 aria-selected/current ✓
  浇注系统三张卡片 3 列 ✓；无横向溢出 ✓

移动 360×800：
  三列卡片同一行 ✓；按钮 107×44px；无横向溢出 ✓
  浇注系统三张卡片纵向 1 列 ✓
  卡片高度：直浇道 153 / 横浇道 309 / 内浇道 195（横浇道已从 434 降下）
```

点击切换 page1 / riser / gating 均正常，`data-nav` 与当前选中态一致；矩形/梯形切换、自动匹配恢复、重新计算均正常。

---

## 4. 计算结果未变化证据

- `git diff --stat -- calcs`：**空**；
- `js/engine/**` 的 diff 仍是 PHASE187 的既有修改，本次未触碰；
- `phasev2021`：17/17，`riser.js` / `riserDreq.js` / 引擎指纹通过；
- `phase93`：20/20；
- `phase716`：8/8；
- `phases6_gating_reference_test`：全部通过（梯形面积、自动匹配、矩形/梯形主结果转换）；
- `phase72`：12/12（含语言切换不改变计算结果）；
- 本次只改 `resultsCenter.js` 的 HTML/文案、CSS、i18n 和测试，未改 `calcs/gating.js`、`calcs/calcManifest.js`、`runGating`、`runRiser`、热点识别或任何公式。

---

## 5. 测试明细

### 通过

```text
node tests/runner.mjs phase190,phase72,phases6,phasep1     → 35 通过 / 0 失败
node tests/runner.mjs phase190,phasev2021,phase93,phase716,phases6 → 64 通过 / 0 失败
node tests/runner.mjs phase190,phase72,phases6,phase95     → 45 通过 / 0 失败（最终复跑）

node scripts/browser_phase190_test.mjs     → PASS（0 failures；最终复跑）
node scripts/browser_s5_test.mjs           → 全部通过 ✅
node scripts/browser_dc_715_test.mjs       → 全部通过 ✅
node scripts/browser_s3_test.mjs           → 全部通过 ✅
node scripts/browser_s31_test.mjs          → 全部通过 ✅
node scripts/browser_p1_experience_test.mjs → PASS（0 failures）
node scripts/browser_phase189_test.mjs     → PASS（0 failures）
```

### 已知历史失败（不归因 PHASE190）

`scripts/browser_inspection_test.mjs` 的 **14 项失败**仍为 PHASE189-A/B 已核实的 PHASE187/V2.0-22 历史测试漂移：

- 13 项与 PHASE187 设计 Mc 改变后的模数比/PASS 基线有关；
- 1 项 ⑩⑥ 属于 V2.0-22 旧基线 D/H=147/1.75（现行 101/1.2）。

本次未运行该脚本全量重跑；它不属于 PHASE190 的 UI 结果区改动，也不应把这些失败归因于本次。建议按 PHASE189 收尾报告独立安排基线更新。

---

## 6. 保护范围检查

- 未修改 `calcs/gating.js`、`calcs/calcManifest.js`、`calcs/riser.js`、`calcs/riserDreq.js`；
- 未修改 `js/engine/**`；
- 未修改 `js/views/gatingReference.js`（共享 `runnerSectionNote()` 保留）；
- 未修改垂直造型线、Campbell 工具；
- 未改变 `data-nav`、`PAGE_ORDER` key、`onNav` 切换逻辑；
- 未改变任何计算结果对象或关键数值；
- 未更新版本号；
- 未 commit / push / release。

额外文件 `gatingView.js` / `inspectionCenter.js` 仅做名称/文案同步，原因是保持两个浇注入口同口径；不涉及公式或数值。

---

## 7. 当前 Git / 工作区

```text
分支：main
HEAD：09cd01a
工作区：60 项 = 23 已修改 + 37 未跟踪
```

此前 P1、PHASE187、PHASE188、PHASE189 的未提交内容全部保留；未 reset/checkout/clean/stash，未 commit/push/release。

**PHASE190-B 完成，等待 ChatGPT 审查。**
