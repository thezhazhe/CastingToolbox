# PHASE 299 — NO_HOTSPOT 自动 Mc 风险处理实施与验收报告

> 命令文件：`D:\CDXProject\新建 文本文档 (298).txt` 第一部分
> 实施日期：2026-12-02
> 产品：Casting Toolbox V2.1.0，正式基线 `main` @ `a70dfde6de663b51ff41da266d63536d9acd31ce`
> 性质：仅针对 NO_HOTSPOT 的冒口自动 Mc 风险处理；未修改版本号，未 commit / push / release。
> 299 阶段只读调查另见研究目录报告 `report/LOCAL_MODULUS_D_OVER_3_AUDIT_299.md`。

---

## 0. 结论

NO_HOTSPOT 状态下，产品不再把 `bodyRef/2`（`process.wallHot`）自动作为可信 Mc 传入冒口设计：

- 没有人工 Mc 时，`riser` 计算返回 `blocked: true`、`reason: 'no_hotspot'`，不生成 D/H；
- 参数面板明确提示“未识别到可靠热节，没有可自动确认的 Mc，请人工填写”；
- 人工填写 `process.mcHotspot` 后，冒口计算正常使用该值；
- 有正式热点的路径、用户已确认 Mc、LOW_CONFIDENCE/INSUFFICIENT_RESOLUTION 的既有门禁均保持不变；
- 自动 `mcHotspot` 在状态切换/重新分析时清理；用户显式值保留。

全量 Node 测试：**1076 通过 / 0 失败，退出码 0**。  
相关浏览器验收：S1 全绿；`browser_dc_r3` 全绿（含 NO_HOTSPOT 人工 Mc + 四形状结果链路）。

---

## 1. 修改文件

产品代码：

```text
calcs/calcManifest.js
js/views/hsSourceNote.js
js/views/designCenter.js
js/views/processPage1.js
js/views/resultsCenter.js
js/i18n/en-US.js
js/model/CastingProject.js          （仅注释语义同步，无行为变化）
```

测试与验证脚本：

```text
tests/phase299_no_hotspot_mc_test.mjs       新增 6 条
tests/phase29_test.mjs
tests/phase283a_test.mjs
tests/phase284_test.mjs
tests/phase716_test.mjs
tests/phasev2008_test.mjs
tests/phasev2008final_test.mjs
tests/phasev2010_test.mjs
tests/phasev2011_test.mjs
tests/phasev20s1_test.mjs
scripts/browser_s1_test.mjs
scripts/browser_dc_r3_test.mjs
scripts/design_center_test.mjs              旧脚本断言同步（脚本本身仍为历史超时脚本）
```

未修改：`calcs/riser.js`、`calcs/riserDreq.js`、V3 引擎、NMS、排序、版本号、已发布记录。

---

## 2. 行为变化

### 2.1 状态矩阵

| 状态 | 修改前 | 修改后 |
|---|---|---|
| `ok` + 自动 Mc | `mcHotspot` 计算 | **不变** |
| `ok` + 用户 Mc | 用户值优先 | **不变** |
| `ok` + 勾选热结 | 逐热结计算 | **不变** |
| `NO_HOTSPOT` + 无人工 Mc | `wallHot = bodyRef/2` 自动估算并出尺寸 | **blocked(no_hotspot)**，不出 D/H，明确提示人工填写 |
| `NO_HOTSPOT` + 人工 `mcHotspot` | 用户值优先 | **不变，正常出结果** |
| `NO_HOTSPOT` + 旧版人工 `wallHot` | 用户值可用 | **保留为历史人工值**；新 `mcHotspot` 用户值优先 |
| `LOW_CONFIDENCE` | 无用户 Mc → blocked | **不变** |
| `INSUFFICIENT_RESOLUTION` | 无用户 Mc → blocked | **不变** |
| `none`（无 STL 手动模式） | `wallHot` 兼容路径 | **不变**（不在本阶段范围） |

### 2.2 计算层

`calcs/calcManifest.js`：

- `riser.calculate()` 新增 `NO_HOTSPOT` 分支：无人工 Mc 时返回
  ```text
  { blocked: true, reason: 'no_hotspot', level: 'BLOCK_AUTO_RECOMMEND',
    note: '未识别到可靠热节……不会使用主体壁厚 ÷ 2 自动估算' }
  ```
- 无热结项时人工 Mc 优先级改为：`mcHotspot` 用户值 → 旧版 `wallHot` 用户值；
- 有正式热点时保持 `mcHotspot` / 勾选热结路径；
- `INSUFFICIENT_RESOLUTION` / `LOW_CONFIDENCE` 的阻止逻辑不变。

### 2.3 参数面板与状态提示

`js/views/designCenter.js`：

- `mcAutoInfo()` 在 `NO_HOTSPOT` 下不再返回 `wallHot` 自动值：无人工值返回 `value: null, blocked: true`；
- Mc 输入框在 `NO_HOTSPOT` 下保持为空，不再用 wallHot 作 placeholder；
- 参数面板来源徽章不显示旧自动 `mcHotspot`；
- 概览卡“最大热结 Mc”在无人工值时显示“需人工填写”，不再显示 wallHot；
- 流程条 ③ 在 `NO_HOTSPOT` 无人工 Mc 时显示阻断状态与人工入口提示；
- 状态切换/重新分析时：
  - `writeHotspotsToProject()` 把非 `ok` 状态下遗留的自动 `mcHotspot` 归零；
  - 清理失效的 `hsPick`；
  - 保留 `USER_INPUT` / `USER_OVERRIDE` 用户显式值；
- NO_HOTSPOT 的人工输入按 `USER_INPUT` 保存（直接输入，不是“修改自动值”），避免被界面标成“用户修改自动值”，并与既有 STL 生命周期清理规则一致。

`js/views/hsSourceNote.js`：

- 新增 `HS_SRC_KIND.BLOCKED_NO_HOTSPOT`；
- NO_HOTSPOT 无人工 Mc 时文案明确：“没有可自动确认的 Mc”“不会使用主体壁厚 ÷ 2 自动估算”；
- 保留 `reason` 展示（uniform / no_candidate / rejected）。

`js/views/processPage1.js`：

- NO_HOTSPOT 无人工 Mc → Page1 可靠度等级显示 `BLOCK_AUTO_RECOMMEND`；
- 状态/风险条明确提示自动冒口已阻断；
- 人工填 Mc 后显示“已人工填写 Mc”，不再阻断；
- 旧版人工 `wallHot` 也按兼容口径识别（仅显示层/页面状态）。

`js/views/resultsCenter.js`：

- NO_HOTSPOT 不再把 `wallHot` 当作 Mc 来源回退；
- 冒口阻断卡给出参数面板人工填写入口，不再笼统指向独立计算器；
- 用户人工 Mc 的结果来源仍显示“用户输入”。

`js/i18n/en-US.js`：

- 补齐本次新增 UI 词条的英文翻译，`phase72` 词条完整性检查通过。

---

## 3. 状态切换与生命周期

| 场景 | 行为 |
|---|---|
| OK → 重新分析为 NO_HOTSPOT | 自动 `mcHotspot` 清零；旧 `hsPick` 清空；用户显式 Mc 保留 |
| NO_HOTSPOT → 人工填 Mc → 重新分析 | 人工值保留，计算放行 |
| NO_HOTSPOT → 替换 STL | `USER_INPUT` 人工值按既有规则保留；自动值清空；用户需复核 |
| 重新导入/删除 STL | 不保留自动兜底 Mc；不会暗中使用旧 `wallHot` 作为 riser Mc |
| 历史项目加载 | `dlgValue` 不显示 NO_HOTSPOT 的遗留自动 `mcHotspot`；计算仍阻断 |
| 有正式热点 | 自动/用户/多热结逻辑不变 |

**说明：** `process.wallHot` 自动值仍用于冷铁/结构参考（`chill T = 2×wallHot`），本阶段不改冷铁；它不再是 NO_HOTSPOT 的 riser 自动 Mc。

---

## 4. 验收测试

### 4.1 专项

新增 `tests/phase299_no_hotspot_mc_test.mjs`：**6 / 0**

覆盖：

1. NO_HOTSPOT 无人工 Mc → blocked，旧 wallHot/mcHotspot 自动值都不使用；
2. NO_HOTSPOT + 人工 mcHotspot → 放行，来源用户，Page1 同步；
3. 旧版人工 wallHot 保留；新 mcHotspot 优先；
4. 正式热点自动/用户/多热结路径不变；
5. 替换 STL/会话清理：自动值清空，USER_INPUT 保留；
6. 源码/UI 源头守卫（无旧兜底、状态切换清理）。

相关既有测试（含新增）：`phase72, phase299, phase29, phase283a, phase284, phase716, phasev20s1, phasev2008, phasev2008final, phasev2010, phasev2011` → **92 / 0**。

### 4.2 全量 Node

```text
npm test
结果：1076 通过 / 0 失败
退出码：0
```

备注：`hotspot_v2_test.mjs` 为**独立性能脚本**，不在 1076 功能断言内；本次自报 `40 通过 / 2 失败`，两条均为 >8s 的性能门限（`large thin shell`、`large thin + local thick`），不是功能断言失败；本阶段未修改 V3 引擎或性能路径。该脚本的退出码由 runner 单独报告，不污染功能测试统计。

### 4.3 浏览器

| 脚本 | 结果 | 覆盖 |
|---|---|---|
| `scripts/browser_s1_test.mjs` | **全部通过** | 五态 Mc 来源文案、NO_HOTSPOT 阻断文案、参数面板、帮助、视图、i18n |
| `scripts/browser_dc_r3_test.mjs` | **全部通过** | cube50 NO_HOTSPOT + 人工 Mc=20；四种冒口形状、尺寸映射、结果视图往返 |
| `scripts/design_center_test.mjs` | **未完成（超时/旧脚本）** | 历史脚本在“保存后材料落盘”处失败并卡住；该脚本已知与当前 UI 不匹配，本次未把它当作通过 |

`browser_dc_r3` 的通过证明：NO_HOTSPOT 下人工 Mc 确实进入计算，四种形状结果正常显示；没有人工 Mc 时由 Node/浏览器 S1 覆盖阻断。

---

## 5. 未解决风险

1. **冷铁仍使用 wallHot 自动参考**  
   NO_HOTSPOT 时 `chill` 仍可用 `2×wallHot` 作为 T_hot 初始建议。它不是 riser 的 Mc，但同属未经真实件验证的几何参考；本阶段按“不扩大影响范围”未修改。报告中应明确披露。

2. **旧版人工 wallHot 兼容**  
   历史项目若存在用户显式 `wallHot`，仍可作为 NO_HOTSPOT 的人工 Mc 使用；新 `mcHotspot` 优先。不会自动把自动 wallHot 当 Mc。

3. **人工 Mc 的生命周期**  
   NO_HOTSPOT 人工输入按 `USER_INPUT` 保存；替换 STL 时按既有规则保留，用户需自行复核是否仍适用于新模型。没有自动删除用户值。

4. **状态级 reliabilityLevel 仍为 WARNING_REVIEW**  
   `reliabilityLevel({hsStatus:'NO_HOTSPOT'})` 本身仍返回 WARNING_REVIEW；Page1 已按人工 Mc 状态改为 BLOCK。其他旧调用方若直接使用该纯函数，看到的是状态级标签，不是 riser 门禁结果。

5. **未做人工截图验收**  
   本次使用无头 Edge 浏览器脚本，未单独生成截图归档。

6. **未做 Android/签名/发布**  
   未改版本号，未提交、未推送、未发布。

---

## 6. 保护与边界

- 未修改 `calcs/riser.js`、`calcs/riserDreq.js`；
- 未修改 V3 热点检测/NMS/排序/d 定义；
- 未修改 V2.1.0 发布记录/版本号；
- 未执行 reset / checkout / clean / stash；
- 未覆盖 292–298 报告、脚本或数据；
- 未引入新依赖；
- 未 commit / push / release。

**最终状态：NO_HOTSPOT 自动 Mc 风险处理完成；全量 Node 1076/0；S1 与 dc_r3 浏览器验收通过；旧 design_center_test 历史脚本未完成并已如实记录。**
