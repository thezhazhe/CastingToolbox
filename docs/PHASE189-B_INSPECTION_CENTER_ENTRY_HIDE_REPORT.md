# PHASE189-B · 隐藏工艺检测中心普通用户入口报告

> 日期：2026-11-19
> 性质：入口展示调整。未修改路由、页面、模型、计算代码、版本号；未 commit / push / release。
> 依据：`docs/PHASE189-A_INSPECTION_CENTER_ENTRY_INVESTIGATION.md`
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`

---

## 1. 修改文件

| 文件 | 修改 |
|---|---|
| `index.html` | 检测中心导航按钮加 `hidden`；About 静态回退「主要功能」移除检测中心 |
| `js/views/home.js` | 无生产场景分支的 `[data-inspection]` 卡片加 `hidden`；点击监听保留 |
| `css/app.css` | 新增 `.home-wizard-cta[data-inspection][hidden] { display: none !important; }` |
| `js/views/guideContent.js` | 中英文总览移除检测中心引导步骤 |
| `js/i18n/zh-CN.js` | `about.body` 主要功能移除检测中心 |
| `js/i18n/en-US.js` | `about.body` Main features 移除检测中心 |
| `scripts/browser_test.mjs` | 可见导航断言 5→4；检测中心改为「DOM 存在但 hidden」 |
| `scripts/browser_inspection_test.mjs` | 导航语义断言改为「隐藏 DOM」；直接路由页面测试保留 |
| `tests/phase189_test.mjs` | 新增静态契约测试 |
| `scripts/browser_phase189_test.mjs` | 新增 PHASE189 浏览器验收 |
| `docs/PHASE189-B_INSPECTION_CENTER_ENTRY_HIDE_REPORT.md` | 本报告 |

**未修改：**

```text
js/app.js 的 inspection lazy route
js/views/inspectionCenter.js
js/model/processInspection.js
共享模型（objectMetrics / sectionShape / meshComponents / flowTrace / ingateConnection / meshDistance 等）
js/engine/**
calcs/**
版本号
```

---

## 2. 隐藏结果

### 2.1 桌面端

- 检测中心导航按钮 DOM 仍在：`data-view="inspection"`、`data-i18n-title`、`nav.inspection`、`nav.trial` 全部保留；
- `hidden` 生效，`display:none`；
- 可见导航：**4 项**（首页 / 计算工具 / 工艺设计中心 / 支持与资源）；
- 首页其他 15 个工具卡不受影响。

### 2.2 移动端 360px

- 检测中心底部导航仍为 `hidden` / `display:none`；
- 可见底部导航 4 项；
- 首页检测中心卡片仍隐藏；
- `scrollWidth = 360 / innerWidth = 360`，无横向溢出。

### 2.3 首页卡片

- `[data-inspection]` 卡片仍在 DOM（方便恢复）；
- 加 `hidden` 后由专用 CSS 规则强制 `display:none`（`.home-wizard-cta` 的 `display:flex` 不会翻盘）；
- 点击监听仍保留在 `home.js`；
- 其他首页工具卡（15 个）与向导卡片正常。

### 2.4 使用指南

- 中文总览删除了「需要检查已有工艺：进入『工艺检测中心』」；
- 英文总览删除了「To inspect an existing process, open the Process Inspection Center.」；
- 其他指南内容、主题数量（17）不变。

### 2.5 关于页

- About 静态回退、`zh-CN.js`、`en-US.js` 三处「主要功能」均不再列检测中心；
- 其他主要功能、使用边界、GitHub/MIT/反馈等均保留；
- 三处同步，避免运行时 i18n 覆盖静态回退造成中英文/首屏不一致。

### 2.6 直接路由

```text
#/inspection
```

仍可正常打开：

- 页面 `.pi-ws` 正常渲染；
- 页面标题「工艺检测中心 试用中」正常；
- 直接访问时导航仍隐藏，页面内试用标记可见；
- 路由、页面、底层计算能力全部保留。

### 2.7 其他工具

- 计算工具页正常（工具卡 ≥15）；
- 设计中心入口/页面正常（`#dc_file` 可加载）；
- 首页/导航其他项正常；
- 无未捕获异常。

---

## 3. 测试结果

### 3.1 通过项

```text
node tests/runner.mjs phase189,phasep1,phase93
→ 27 通过 / 0 失败

node tests/runner.mjs phasev2021
→ 17 通过 / 0 失败（calcs/engine 指纹未变）

node scripts/browser_phase189_test.mjs
→ PASS（0 failures）

node scripts/browser_test.mjs
→ 全部通过 ✅

node scripts/browser_p1_experience_test.mjs
→ PASS（0 failures）
```

PHASE189 浏览器验收覆盖：

- 桌面导航隐藏、可见导航 4；
- 移动端 360px 导航隐藏、无横向溢出；
- 首页卡片隐藏、其他 15 个工具卡正常；
- 中文/英文指南不再引导；
- 中文/英文关于不再列检测中心；
- 直接 `#/inspection` 页面加载、标题/试用标记正常；
- 计算工具/设计中心正常；
- 无运行时异常。

### 3.2 既有 `browser_inspection_test.mjs` 的 14 项失败（非本次引入）

`node scripts/browser_inspection_test.mjs` 本次运行结果：**14 项失败**。页面本身可加载、无未捕获异常，且本次更新过的「导航隐藏」断言不在失败列表中。

失败全部是**工程数值/PASS 判定断言**，分两类：

1. A2–A5、B2、C1、C3、D3、E3–E7：
   - 断言勾选后应出现 `PASS` / 模数比 ≥1.2；
   - 实际提示 `⚠ 模数比不足（< 1.2）`。
2. ⑩⑥：
   - 断言 D/H = 147/147、f = 1.75；
   - 实际 D/H = 101/101、f = 1.2。

这些值与 PHASE187 的 **C+floor 设计 Mc** 及 **Mr=1.2Mc** 结果一致（Mc 变大后模数比下降，D 由旧基线 147 变为 101）。本阶段只改了入口/指南/关于/CSS/测试导航断言，未改 `inspectionCenter.js`、`processInspection.js`、共享模型、engine 或 calcs，因此这些失败**不是 PHASE189-B 引入**，而是 PHASE187 之后仍保留的旧浏览器工程断言。

> 说明：PHASE187 汇总中曾记录 `browser_inspection` 为 184/1；该数字是旧基线，不能直接套用于 PHASE187 之后的实际代码。本次实测为 14 项失败，以上面列出的工程断言为准；页面加载/直接路由/无异常本身正常。

**建议**：把这些 14 项作为单独的「PHASE187 后续测试基线更新」处理，不在隐藏入口任务里修改工程期望值；否则会掩盖算法变化。当前先如实记录，不修改这些断言。

---

## 4. 工作区状态

```text
分支：main
HEAD：09cd01a3447abbb6becdd3ea25fd0f5151118646
PHASE189-B 完成后：48 项 = 14 已修改 + 34 未跟踪
```

说明：

- 本阶段新增：`tests/phase189_test.mjs`、`scripts/browser_phase189_test.mjs`、本报告；
- 本阶段修改：`index.html`、`js/views/home.js`、`css/app.css`、`js/views/guideContent.js`、`js/i18n/zh-CN.js`、`js/i18n/en-US.js`、`scripts/browser_test.mjs`、`scripts/browser_inspection_test.mjs`；
- 此前 P1、PHASE187、PHASE188 的未提交内容全部保留；
- 未 commit / push / release。

---

## 5. 风险与说明

1. **直接 URL 仍可访问**：保留路由的预期结果，不是访问控制。
2. **`hidden` 而非删除 DOM**：导航/卡片/监听/i18n 全部保留，便于未来恢复；删除会破坏既有导航文字测试。
3. **CSS 显式规则**：首页卡片 `.home-wizard-cta` 的 `display:flex` 会覆盖默认 `[hidden]`，已用专用规则压过。
4. **`browser_test.mjs` 的可见导航断言**是产品决定导致的必要契约更新：5→4，并额外断言检测中心 DOM 仍存在且 hidden。
5. **既有 `browser_inspection_test` 14 项工程断言**仍为 PHASE187 后的旧基线失败，需单独处理，不属于本次隐藏入口。
6. **About/指南文案**已中英同步；未删除任何 i18n key、页面或计算能力。
7. **本次未修改** `js/app.js`、`inspectionCenter.js`、`processInspection.js`、共享模型、`js/engine/**`、`calcs/**`。

**PHASE189-B 完成，等待审查。**
