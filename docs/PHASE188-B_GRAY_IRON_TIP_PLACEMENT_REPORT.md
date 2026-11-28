# PHASE188-B · 灰铸铁无冒口提示位置调整报告

> 日期：2026-11-19
> 性质：展示层调整。未修改 `js/engine/**`、`calcs/**`、版本号；未 commit / push / release。
> 依据：`docs/PHASE188-A_GRAY_IRON_NO_RISER_NOTICE_INVESTIGATION.md`
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`

---

## 1. 修改结果

灰铁无冒口知识提示从：

```text
工艺设计中心 → 分析条件 → 材料大类 下方
```

调整到：

```text
工艺设计中心 → 结果页 → ② 冒口设计
  └─ ② 冒口设计 标题下方
     └─ 灰铁提示卡
        └─ 冒口形状只读行 / 推荐冒口参数（冒口规格、Mr_actual、可补缩量、Vr）
```

- 只在 `material.family === '灰铁'` 时显示；
- 球铁、铸钢、铝合金不显示；
- 提示卡在推荐冒口参数**上方**；
- 分析条件区不再显示灰铁提示，避免同屏重复；
- 原有球铁 4.8 mm 条件卡仍保留在分析条件区（本次只移动灰铁提示，未删除无关 P1 功能）。

---

## 2. 修改文件

| 文件 | 修改 |
|---|---|
| `js/views/materialTips.js` | 新增 `conditionMaterialTipHtml()`（分析条件区只输出球铁条件卡）与 `grayIronRiserTipHtml()`（结果区只输出灰铁卡）；文案仍由原 `materialTipHtml()` 提供，未复制 |
| `js/views/designCenter.js` | 材料字段改为调用 `conditionMaterialTipHtml()`；灰铁不再出现在分析条件区；球铁条件卡保留 |
| `js/views/resultsCenter.js` | `riserSection()` 引入 `grayIronRiserTipHtml()`；在「② 冒口设计」标题后、形状/推荐参数前插入，带 `data-riser-material-tip` 包装 |
| `css/app.css` | 新增 `.dc-riser-material-tip` 间距；复用既有 `.dc-material-tip` 信息卡样式 |
| `tests/phasep1_product_experience_test.mjs` | 新增 P1-T4：结果区只灰铁、条件区不重复、球铁条件卡仍保留、结果区不复制文案 |
| `scripts/browser_p1_experience_test.mjs` | 改为真实结果页验收：灰铁提示位置/顺序、球铁/铸钢/铝合金不显示、材料切换、英文、360px |
| `docs/PHASE188-B_GRAY_IRON_TIP_PLACEMENT_REPORT.md` | 本报告 |

**未修改**：

```text
js/engine/**
calcs/riser.js
calcs/riserDreq.js
calcs/calcManifest.js
版本号
```

---

## 3. 显示位置与触发条件

### 3.1 位置

`resultsCenter.js` 的 `riserSection()` 中：

```text
② 冒口设计 [等级 chip]
  ↓
灰铁提示卡（本次新增位置）
  ↓
冒口形状只读行
  ↓
Mc 来源
  ↓
推荐冒口核心卡（冒口规格 / Mr_actual / 可补缩量 / Vr）
  ↓
...
```

浏览器验收用 `compareDocumentPosition` 确认提示卡在 `.dc-core-row`（推荐冒口参数核心卡）之前。

### 3.2 触发

```text
material.family === '灰铁'
且 riser 结果不是 blocked
```

- 不依赖 `hotspots.status`；
- 不依赖 Mc 阈值；
- 不自动取消冒口；
- `r.blocked`（自动冒口建议不可用）时刻意不显示：此时没有“推荐冒口参数”，把知识提示与失败信息并排容易被误读为“可以无冒口”。这是一个有意的安全边界，可在后续产品确认后单独调整。

### 3.3 不显示

- 球铁：不显示（球铁条件卡仍只在分析条件区，且仍受 `status=ok && maxMc≤4.8 mm` 限制）；
- 铸钢：不显示；
- 铝合金：不显示；
- 铜合金：不显示（当前判断只对 gray 返回卡）。

---

## 4. 文案与单一来源

灰铁文案完全复用 `materialTips.js` 中原有 i18n key：

> 灰铸铁凝固过程中会产生石墨化膨胀，在一定条件下可以补偿凝固收缩。因此，部分灰铁铸件可以减少冒口，甚至采用无冒口工艺。是否需要设置冒口，请结合铸件结构和实际生产条件综合判断。

- `resultsCenter.js` 不包含这段中文，只调用 helper；
- 英文仍由既有 `en-US.js` 词条提供；
- 没有新增第二套文案，避免中英文以后不一致；
- 没有增加模数阈值。

---

## 5. 计算结果未变化的证据

### 5.1 代码范围

`git diff --stat -- calcs`：**空**。

`js/engine/**` 的两个文件 `hotspotV3.js` / `v3ViewAdapter.js` 是 PHASE187 的既有未提交修改，本次**未触碰**；`phasev2021` 指纹测试通过，说明二者仍为 PHASE187 记录值：

```text
js/engine/v3/hotspotV3.js   7fc72799
js/engine/v3/v3ViewAdapter.js 7ab9fe6f
calcs/riser.js        5cfcfef3
calcs/riserDreq.js    efdc2301
calcs/calcManifest.js 3bfc3e16
```

### 5.2 测试

```text
node tests/runner.mjs phasep1,phasev2021,phase93,phase716
→ 49 通过 / 0 失败
```

其中：

- `phasev2021`：17/17，包含 `riser.js` / `riserDreq.js` 指纹与引擎指纹；
- `phase93`：20/20，冒口检测/模数比/多热点/无热点/无冒口处理；
- `phase716`：8/8，冒口链路闭环与 NO_HOTSPOT 语义；
- `phasep1`：4/4，含新增 P1-T4。

### 5.3 渲染层

- `riserSection` 只在现有 HTML 前插入一个卡片，未改 `riserBlock`、`coreCard`、`riserShapeRow` 的数值或布局顺序；
- `materialTips.js` 只读 `family/status/items`，不写 `CastingProject`；
- 没有新的 `runRiser` 调用、参数写入或计算分支。

---

## 6. 浏览器验收

```text
node scripts/browser_p1_experience_test.mjs
→ PASS（0 failures）
```

本次新增/调整的检查：

- 分析条件区灰铁无提示（已移走）；
- 灰铁冒口结果可用；
- 灰铁提示在冒口结果区显示，`data-tip-kind="gray"`；
- 提示在推荐冒口核心卡之前（`aboveCore=true`）；
- 文案保留原文，且没有 4.8 mm；
- 球铁 / 铸钢 / 铝合金冒口结果不显示灰铁提示；
- 切换回灰铁后提示恢复，无残留；
- 英文界面显示 `Grey iron notice`；
- 360px 视口提示卡不出视口（`left=23, right=327, vw=360`）；
- 无运行时异常。

原有指南、About、Feedback、主题、移动端顶栏检查全部继续通过。

---

## 7. 风险与后续

1. **blocked 时不显示**：这是本次有意选择，避免把“分析失败”与“可无冒口”并排。若产品要求分析失败时也显示，需要单独确认；不建议直接放开。
2. **球铁条件卡仍在分析条件区**：本次只移动灰铁提示；球铁 4.8 mm 条件卡的既有单位/PHASE187 设计 Mc 口径问题仍未处理（见 PHASE188-A §4.2）。
3. **材料别名**：标准 UI 使用 `灰铁`；旧项目/外部导入若写 `灰铸铁` 仍不会显示；本次未扩大归一化范围。
4. **无新 i18n**：中文原文即 key，英文已有词条；未新增语言条目。
5. **未提交/未发布**：本次只改工作区，未 commit / push / release；P1/PHASE187 原有未提交内容全部保留。

---

## 8. 交付边界

- 修改 UI：**是**（仅提示位置/包装/间距）；
- 修改计算：**否**；
- 修改测试期望以掩盖计算变化：**否**；本次只新增展示契约测试；
- 新增依赖：**否**；
- 修改版本号：**否**；
- 生成 EXE：**否**；
- 修改其他页面：**否**；
- 未 commit / push / release。

**PHASE188-B 完成。**
