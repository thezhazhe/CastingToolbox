# PHASE189-A · 工艺检验中心入口调查（只读）

> 日期：2026-11-19
> 性质：**只读调查**。未修改代码、测试、配置、UI、版本号；未执行 Git 清理/重置；未 commit / push / release。
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`
> 本次唯一新增文件：本报告。

---

## 0. 结论摘要

1. 当前产品实际使用的名称是 **「工艺检测中心」**；旧名「工艺检验中心」仍留在部分 i18n 词条与注释中。路由是 **`#/inspection`**，组件是 `js/views/inspectionCenter.js`，英文常用名 **Process Inspection / Process Inspection Center**。
2. 用户可见的**可点击入口只有两处**：
   - 左侧/移动端导航栏：`index.html:61-64` 的 `[data-view="inspection"]`；
   - 首页推荐区：`js/views/home.js:189-195` 的 `[data-inspection]` 卡片，点击监听在 `:200`。
3. 另有 **两处文案指向**（不是按钮，但会引导用户进入）：
   - 使用指南总览：`js/views/guideContent.js:24`（中文）和 `:31`（英文）；
   - 关于页「主要功能」：`index.html:174`（静态回退）、`js/i18n/zh-CN.js:171`、`js/i18n/en-US.js:385`。
4. 路由与页面本身独立：
   - `js/app.js:40` 的 `LAZY_VIEWS.inspection` 是唯一生产入口；
   - 没有其他生产代码 import `inspectionCenter.js`；
   - `inspectionCenter.js` 只读 `CastingProject` / `context`，未发现 `proj.set` 或 localStorage 写入；
   - 隐藏入口不会影响设计中心、计算器、知识库或已保存项目数据。
5. 推荐隐藏方式：
   - **导航按钮加 `hidden`**（`css/app.css:101` 已有 `.nav-item[hidden] { display:none; }`）；
   - **首页卡片加 `hidden`**，并补一条 CSS（`.home-wizard-cta` 有 `display:flex`，会盖掉浏览器默认 `[hidden]`）；
   - 更新指南/关于文案，避免“指南让用户进入一个已隐藏的页面”；
   - **保留路由、页面、模型、测试**，不删除任何文件。
6. 测试影响：
   - **必须更新** `scripts/browser_test.mjs:94-95`：它断言可见导航 5 项且包含检测中心；
   - `scripts/browser_inspection_test.mjs` 使用**直接路由** `#/inspection`，页面测试可继续；其中 `:471/:494/:498` 的导航文字断言在元素被 `hidden` 后仍能取到 `textContent`，不会报错，但语义会变成“隐藏栏目的 DOM 文字”，建议顺手更新；
   - `scripts/browser_ui_polish_test.mjs` 也是直接路由，不受入口隐藏影响；
   - `tests/phase93_test.mjs:392` 只校验 i18n key 存在，保留 key 即通过；`phase88–96` 等页面/模型测试不依赖入口。

---

## 1. 所有用户可见入口

### 1.1 左侧/移动端导航栏（可点击）

| 项 | 内容 |
|---|---|
| 文件 | `index.html:61-64` |
| DOM | `<button class="nav-item" data-view="inspection" ...>` |
| 中文 | `工艺检测中心` + `试用中` |
| 英文 | `Process Inspection` + `Trial`（i18n key `nav.inspection` / `nav.trial`） |
| 标题 | `工艺检测中心：检查已经完成的铸造工艺设计` |
| 行为 | `js/app.js` 的 `.nav-item` 点击处理 → `#/inspection`；`app.js:127-133` 负责 active 高亮 |
| 可见性 | 桌面侧栏与 <768px 底部标签栏共用同一 DOM |
| 建议 | 加 `hidden` 属性；保留 DOM、i18n 与点击处理，便于恢复 |

现有 CSS 已支持：

```css
/* css/app.css:101 */
.nav-item[hidden] { display: none; }
```

### 1.2 首页推荐区卡片（可点击）

| 项 | 内容 |
|---|---|
| 文件 | `js/views/home.js:188-195` |
| 条件 | 仅在 **没有生产场景**（`!context.hasAny()`）的“常用工具”分支渲染；有场景时本来就不出现 |
| DOM | `<div class="card hover home-wizard-cta" data-inspection>` |
| 文案 | `${t('工艺检测中心')}` + `${t('试用中')}` + `导入产品与冒口 STL，检查冒口模数比` |
| 行为 | `home.js:200`：`location.hash = '#/inspection'` |
| 建议 | 在模板上加 `hidden`；保留点击监听（隐藏元素用户点不到，恢复时不用改逻辑） |

**CSS 注意**：`.home-wizard-cta` 在 `css/app.css:886` 设置了 `display:flex`，会覆盖浏览器默认的 `[hidden] { display:none }`。必须补：

```css
.home-wizard-cta[data-inspection][hidden] { display: none !important; }
```

### 1.3 使用指南总览（文案指向，不可点击）

| 语言 | 文件/行 | 当前文字 |
|---|---|---|
| 中文 | `js/views/guideContent.js:24` | `需要检查已有工艺：进入「工艺检测中心」。` |
| 英文 | `js/views/guideContent.js:31` | `To inspect an existing process, open the Process Inspection Center.` |

这不是按钮，但会让用户按指南去找一个已隐藏的入口。建议删除这两步（保留其他 3 步），或明确写“内部试用，不在此入口”。

### 1.4 关于页「主要功能」（文案指向）

| 位置 | 行 | 内容 |
|---|---|---|
| `index.html` 静态回退 | `:174` | `…工艺设计中心…；工艺检测中心；172 条…` |
| `js/i18n/zh-CN.js` 的 `about.body` | `:171` | 同上 |
| `js/i18n/en-US.js` 的 `about.body` | `:385` | `…Process Design Center…; Process Inspection Center; 172 knowledge cards…` |

建议从「主要功能」列表中移除该项（或改成“内部试用，不公开入口”），三处必须同步；否则运行时 i18n 会把静态回退覆盖成旧文案。

### 1.5 未发现的入口

已检索但未发现其他可点击入口：

- 计算工具列表 / 工具卡片：无 inspection 项；
- 知识库 / 搜索：无 inspection 入口；
- 设计中心/计算器页面：无跳转到 `#/inspection` 的按钮；
- 结果页/报告：无入口；
- 使用指南主题列表：没有独立的 inspection 主题（只有总览里的一句引导）。

---

## 2. 页面、路由和底层依赖

### 2.1 路由

`js/app.js:38-42`：

```js
const LAZY_VIEWS = {
  designCenter: () => import('./views/designCenter.js'),
  inspection: () => import('./views/inspectionCenter.js'),
};
```

- 唯一生产入口是 `app.js`；
- `#/inspection` 仍可**直接访问**（地址栏/书签/内部链接），这是“保留路由”的必然结果；
- 隐藏导航不会删除 lazy route，也不会影响已经加载的模块缓存；
- `app.js:127-133` 会把隐藏的 nav 按钮也加上 `active` class，但不可见，无影响。

### 2.2 页面组件

`js/views/inspectionCenter.js`：

- 页面标题：`工艺检测中心` + `试用中`（`:236`）；
- 内部业务：产品/冒口/浇注系统导入、几何度量、热点/模数比检查、浇注系统截面检查；
- 依赖：
  - `engine/stl.js`、`engine/meshValidation.js`、`engine/mesh3d.js`、`engine/geometryAnalysis.js`、`engine/v3/hotspotV3.js`、`engine/v3/v3ViewAdapter.js`；
  - `calcs/gating.js`（材料表）、`model/processInspection.js`、`objectMetrics.js`、`sectionShape.js`、`meshComponents.js`、`flowTrace.js`、`ingateConnection.js`、`meshDistance.js`；
  - `views/components/modelView3D.js`（与设计中心共享）；
  - `context.js` / `CastingProject.js`：**只读**。
- 未发现 `proj.set(...)`、`localStorage.setItem(...)` 或删除项目数据的操作；隐藏入口不会改动已有项目数据。

### 2.3 反向依赖

```text
js/app.js  →  inspectionCenter.js（唯一生产 importer）
```

没有其他生产视图 import `inspectionCenter.js`。因此：

- 隐藏入口不会改变设计中心/计算器/知识库的代码路径；
- 共享模块（如 `modelView3D.js`、`meshDistance.js`）仍被其他功能使用，不能因为隐藏检测中心而删除；
- `model/processInspection.js` 目前主要由检测中心使用，但保留不动；
- 路由删除才会影响直接访问，本次不建议删除。

---

## 3. 相关测试

### 3.1 会受入口隐藏影响

| 测试 | 位置 | 依赖 | 影响/建议 |
|---|---|---|---|
| `scripts/browser_test.mjs` | `:74-95` | 可见 `.nav-item` 数量 = 5；`[data-view="inspection"]` 可见且文字 = `工艺检测中心\|试用中` | **必须更新**：隐藏后可见导航应为 4；把 inspection 断言改为“存在但 `hidden`”，不要删除该断言 |
| `scripts/browser_inspection_test.mjs` | `:471`、`:494`、`:498` | 读取隐藏 nav 的 trial/文字；`:146` 直接 `#/inspection` | 页面测试可继续（直达路由）；导航文字断言仍能取到 DOM 文字，但不代表用户可见，建议改为“隐藏栏目的 DOM 存在性”或页面标题断言 |
| `scripts/browser_ui_polish_test.mjs` | `:164-172` | 直接 `location.hash = '#/inspection'` | 不受入口隐藏影响；继续用于验证页面仍能按需加载 |

### 3.2 不依赖入口的页面/模型测试

- `tests/phase88_test.mjs`、`phase89`、`phase90`、`phase91`、`phase92`、`phase93`、`phase94`、`phase95`、`phase96`：静态/模型/纯函数测试，直接读 `inspectionCenter.js` 或模型文件，不依赖导航；
- `tests/phase93_test.mjs:392`：断言 `nav.inspection` / `nav.trial` i18n key 存在——**保留 key**即可通过；
- `tests/phasev2006a1_test.mjs`：静态读取 `inspectionCenter.js`，不依赖入口；
- `scripts/browser_i18n_audit.mjs`：未发现 inspection 专用依赖；
- `scripts/browser_responsive_test.mjs`：未发现 inspection 专用依赖；隐藏一个导航项一般只会减少宽度/数量，需最终重跑确认；
- `scripts/browser_p72_test.mjs`：只检查导航包含首页/计算器/设计中心等，不要求 inspection，隐藏后仍通过。

### 3.3 建议的测试方案

**静态测试**（建议新增 PHASE189 测试）：

```text
- index.html 的 [data-view="inspection"] 存在且带 hidden；
- home.js 的 [data-inspection] 模板带 hidden；
- css/app.css 有 .home-wizard-cta[data-inspection][hidden] { display:none !important; }；
- guideContent.js 中英文都不再出现「工艺检测中心 / Process Inspection Center」引导；
- about.body 三处（index 静态 + zh + en）不再把检测中心列为主要功能；
- app.js 仍有 inspection lazy route；inspectionCenter.js 仍存在且未被删除。
```

**浏览器测试**：

```text
- 首页：可见导航 4 项；[data-view="inspection"] 存在但 hidden；首页无可见 [data-inspection]；
- 直接 goto('#/inspection')：页面仍可加载，标题/试用标记正常；
- 设计中心/计算器/知识库/首页正常，无 JS 异常；
- 360px 移动端底部导航不溢出；
- 中英文切换正常（隐藏 nav 不显示，但 key/页面标题保留）；
- 直接路由仍可用（明确验证“保留路由”）。
```

**回归**：

- `scripts/browser_test.mjs`（更新可见导航 5→4）；
- `scripts/browser_inspection_test.mjs`（页面端到端；直达路由）；
- `scripts/browser_ui_polish_test.mjs`（lazy load）；
- `scripts/browser_p72_test.mjs`（i18n 导航）；
- `scripts/browser_responsive_test.mjs`（移动端）；
- `node tests/runner.mjs phase88,phase89,phase90,phase91,phase92,phase93,phase94,phase95,phase96`（页面/模型）；
- 全量 Node 作为最终回归（本次只改 UI 入口，仍需跑一次确认）。

---

## 4. 建议隐藏哪些入口

### 4.1 推荐隐藏（普通用户界面）

| 入口 | 建议 | 方式 |
|---|---|---|
| 侧栏/移动端导航 `[data-view="inspection"]` | 隐藏 | `index.html` 加 `hidden`；现有 `.nav-item[hidden]` 生效 |
| 首页 `[data-inspection]` 卡片 | 隐藏 | `home.js` 模板加 `hidden` + CSS `!important` 补丁 |
| 指南总览的检测中心步骤 | 删除/改为内部说明 | `guideContent.js` 中英文同步 |
| 关于页「主要功能」中的检测中心 | 删除/改为内部说明 | `index.html:174`、`zh-CN.js:171`、`en-US.js:385` 三处同步 |

### 4.2 保留（不隐藏、不删除）

- `#/inspection` 路由与 `LAZY_VIEWS.inspection`；
- `js/views/inspectionCenter.js` 及所有模型/计算依赖；
- 页面内的「工艺检测中心」标题、「试用中」标签；
- i18n key `nav.inspection` / `nav.inspectionTitle` / `nav.trial`；
- 现有页面端到端测试、模型测试、底层计算能力；
- `inspectionCenter.js` 对 `CastingToolbox` 项目/context 的只读访问。

### 4.3 不建议

- 删除 nav 按钮或 home 卡片 DOM：会破坏 `browser_inspection_test` 的 nav 文字断言，也不利于恢复；
- 删除 `inspectionCenter.js` / 模型文件 / 路由：超出“只隐藏入口”的产品决定；
- 加路由守卫或 404：与“暂时保留页面、路由”冲突；
- 只隐藏导航、不更新指南/关于：用户会被文案引导到一个找不到的入口。

---

## 5. 预计修改文件范围（供后续实现）

### 必改

```text
index.html                       // nav 按钮 hidden；About 静态回退去检测中心
js/views/home.js                 // [data-inspection] 卡片 hidden
css/app.css                      // .home-wizard-cta[data-inspection][hidden] display:none !important
js/views/guideContent.js         // 中英文总览步骤去检测中心
js/i18n/zh-CN.js                 // about.body 去检测中心
js/i18n/en-US.js                 // about.body 去检测中心
scripts/browser_test.mjs         // 可见导航 5→4；inspection 改为 hidden 断言
tests/...（新增 PHASE189 静态测试）
scripts/browser_...（新增/扩展浏览器验收）
```

### 可选

```text
scripts/browser_inspection_test.mjs  // 仅更新 :471/:494/:498 的导航文字断言语义
```

### 明确不修改

```text
js/app.js 的 LAZY_VIEWS.inspection
js/views/inspectionCenter.js
js/model/processInspection.js
js/model/{objectMetrics,sectionShape,meshComponents,flowTrace,ingateConnection,meshDistance}.js
js/engine/**
calcs/**
版本号
```

---

## 6. 风险

1. **直接 URL 仍可访问**：这是“保留路由”的预期结果，不是漏洞；如果产品要真正阻止普通用户，需另做路由守卫，和当前决定冲突。
2. **首页卡片 `hidden` 失效**：`.home-wizard-cta` 的 `display:flex` 会覆盖默认 `[hidden]`，必须加 `!important` 规则；这是本项目已多次出现的坑。
3. **指南/关于文案不同步**：三处 About 文案（静态 + zh + en）必须同步；否则中文/英文/首屏回退会不一致。
4. **测试契约**：`browser_test.mjs` 的“5 个可见导航”是既有结构性断言，隐藏后必须改成 4 + hidden 断言；这是产品决定导致的必要更新，不是放宽断言。
5. **隐藏 vs 删除**：建议 `hidden` 而不是删 DOM；删除会破坏 `browser_inspection_test` 的 nav 断言，也不方便恢复。
6. **移动端底部导航**：少一个 tab 后需确认 4 项布局不溢出；现有 `.nav-item` 样式应能适应，但需浏览器实测。
7. **i18n key**：保留 `nav.inspection` / `nav.trial`；页面直达时仍需要它们。
8. **数据**：检测中心只读项目/context，未发现写项目或 localStorage；隐藏入口不会删除或迁移任何已有数据。
9. **术语**：旧「工艺检验中心」仍存在于 i18n/注释；本次不需要统一改名，但搜索时要同时覆盖两词。

---

## 7. 当前工作区

```text
分支：main
HEAD：09cd01a3447abbb6becdd3ea25fd0f5151118646
调查开始时工作区：41 项 = 11 已修改 + 30 未跟踪
```

本报告新增后为 42 项 = 11 已修改 + 31 未跟踪。此前 P1、PHASE187、PHASE188 的未提交内容全部保留；本次只读，未修改代码/测试/UI/配置/版本号，未 commit / push / release。

---

## 8. 需要确认的事项

1. 是否同意同时隐藏**导航按钮 + 首页卡片**，并清理指南/关于两处文案？
2. 关于页是“完全移除检测中心”还是改成“内部试用，不公开入口”？
3. 是否同意保留 `#/inspection` 直达路由（即入口隐藏但不做访问控制）？
4. 是否同意用 `hidden` 属性而非删除 DOM，以便后续恢复？
5. 是否需要在隐藏后保留一个内部可见的恢复说明（文档/注释即可，不进普通 UI）？

**本阶段只调查，等待确认后再实施。**
