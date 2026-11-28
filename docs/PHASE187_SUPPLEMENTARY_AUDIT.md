# PHASE187 补充只读核查（命令 191）

> 日期：2026-11-19
> 性质：**只读核查**。未修改正式代码、测试期望、版本号；未 commit / push / release。
> 基线：`main` @ `09cd01a3447abbb6becdd3ea25fd0f5151118646`
> 关联：`docs/PHASE187_C_FLOOR_AND_NO_HOTSPOT_IMPLEMENTATION_REPORT.md`

---

## 1. `peaks[].score` 的语义与调用链

### 1.1 写入点

`js/engine/v3/v3ViewAdapter.js:35-47`：

```js
const mc = Number.isFinite(h.designModulus) && h.designModulus > 0
  ? h.designModulus
  : h.peakModulus;
...
mc, score: mc, peaks: [{ x, y, z, score: mc }]
```

- PHASE187 前：`peaks[].score = peakModulus`（检测值）。
- PHASE187 后：`peaks[].score = designModulus`（C+floor 最终设计值）。

### 1.2 所有消费点

| 位置 | 用途 | 是否影响计算 |
|---|---|---|
| `js/views/designCenter.js:2524` | `[HS-DEBUG]` 控制台日志，打印 `score=` | **否**，仅调试输出 |
| `js/views/designCenter.js:2459` | `hotspots.items[].peaks` 写入项目 | **否**，仅持久化；未发现下游计算读取 |
| `js/model/CastingProject.js:117` | 字段注释（`peaks[]`） | **否**，注释 |
| `js/engine/v3/v3ViewAdapter.js:47` | 写入点 | — |

全仓库 `js/` 下未发现其他 `peaks[].score` 的排序、筛选、展示或计算消费。
热点排序发生在引擎内部，仍按 `peakModulus`：

- `js/engine/v3/hotspotV3.js:233`（sync）
- `js/engine/v3/hotspotV3.js:408`（sliced）

因此改 `peaks[].score` **不改变**热点检测、排序、数量、接受/拒绝或冒口计算。

### 1.3 最终冒口计算确实使用设计 Mc

```text
hotspotV3: designModulus
→ v3ViewAdapter: hotspots[].mc = designModulus
→ designCenter:2457  hotspots.items[].mc = round(mc×10)/10
→ designCenter:2463  process.mcHotspot = round(hotspots[0].mc×10)/10
→ calcManifest:248  mc = process.mcHotspot
→ calcManifest:283  runRiser({ mc })
```

多热结勾选路径：

- `designCenter.js:1477-1490`：勾选框的默认 Mc 取 `h.mc`（= `hotspots.items[].mc`，设计值，0.1mm 取整）；
- `calcManifest.js:220-224`：勾选项的 `p.mc` 优先；
- `calcManifest.js:283-291`：逐项 `runOne(p.mc)`。

未发现 `runRiser` 直接读取 `peakModulus` 的路径。

### 1.4 仍存在的“旧 Mc”入口（均为明确语义，不是漏改）

1. **用户手动覆盖**：`process.mcHotspot.src === USER_OVERRIDE` 时分析不覆盖；用户值优先，符合既有产品语义。
2. **`process.hsPick`**：勾选/逐项改值绑定旧热结 id，`hsPick` 没有自动写入口；旧项目里已保存的 picks 会继续使用其存储值，直到用户重新勾选/修改。
3. **旧项目数据**：已保存项目的 `hotspots.items[].mc` / `process.mcHotspot` 是旧算法值；本次**没有做数据迁移**，需重新分析才会变成 C+floor 值。
4. **过期注释（非代码）**：
   - `js/model/processInspection.js:153` 仍写 “`hotspots[].mc` … 来自 `peakModulus`”；
   - `js/engine/v3/v3ViewAdapter.js:5` 头注释仍写 “peakModulus→mc”；
   - `js/engine/v3/hotspotV3.js:27` 的 JSDoc 未列新增字段。

以上注释建议后续随文档同步修正，不影响运行结果。

---

## 2. UNIFORM 判断可靠性

### 2.1 判定条件与位置

调用点：

- `js/engine/v3/hotspotV3.js:89`（sync）
- `js/engine/v3/hotspotV3.js:299`（sliced）

判定函数 `isUniformCoarse`（`hotspotV3.js:449-464`）：

1. **≥3 个粗峰**：
   - `top2/top1 ≥ 0.85`
   - `top3/top1 ≥ 0.85`
   - `top1.prominence < 0.6`
2. **恰好 1 个粗峰**：
   - 峰窗口 `R ≥ 0.8 × cap`（`cap = 0.5 × mdim`）
   - 峰到 bbox 中心距离 `< 0.2 × mdim`
3. **0 或 2 个粗峰**：不判 uniform。

参数：`configV3.js:40`（`windowCapRatio: 0.5`）、`:79`（`uniformTop2Ratio: 0.85`）、`:84`（`uniformPromMax: 0.6`）。

### 2.2 与 NO_CANDIDATE 的区分

`hotspotV3.js:92`（sliced 为 `:302`）：

```js
reason = uniform ? HS_REASON.UNIFORM : HS_REASON.NO_CANDIDATE
```

- `uniform` 为真 → UNIFORM；
- `uniform` 为假且 `!coarsePeaks.length` → NO_CANDIDATE；
- 有候选但细化后全部被拒 → `rejected`（`hotspotV3.js:429-431`）。

因此“无候选”与“候选被拒”不会再落成 UNIFORM；真正均匀件现在能正确得到 `reason=uniform`。

### 2.3 非均匀模型误入 UNIFORM 的可能性

**可能，但只限于“粗峰恰好满足启发式”的情况**：

- 无粗峰 → 不可能（`isUniformCoarse` 在 0 峰时返回 false）；
- 有候选但细化被拒 → 不可能（走 `rejected`）；
- 有粗峰且满足上述等高/低 prominence 或“单峰靠中心 + 窗口接近 cap” → **会**走 uniform 快路径，跳过细化。此时 UNIFORM 是启发式结论，不是“已证明均匀”。

具体残余风险：

1. 多个**完全等高**的对称厚区，且粗场 prominence 恰好低于 0.6；
2. 单一**位于模型中心的大厚区**，窗口 R 达到 0.8×cap（已有注释称真实热结 R/cap 约 0.25–0.46，但未覆盖“中心大厚块”极端情形）；
3. 粗分辨率下薄特征信号消失，粗场看起来像均匀场（V2 时期已有同类诊断记录，V3 的判据仍基于粗场）。

**本次只读抽查**（未加入测试套件）：

```text
threeBosses       ok n=3    （3 个等高凸台未被误判 UNIFORM）
steppedThickness  ok n=1
ribBoss           ok n=1
thickCorner       ok n=1
lShape            ok n=1
tShape            ok n=1
```

### 2.4 已有正向 / 反向测试

**正向（应判均匀）**

- `tests/hotspot_v3_test.mjs`：uniform cube / plate / cylinder / tube → NO_HOTSPOT；
- `tests/phase187_modulus_decision_test.mjs` B1：cube / cylinder / plate，断言 `reason=uniform`、`debug.coarse.uniform=true`、`noCandidates=false`；
- `tests/v3_adapter_test.mjs`：uniform plate → NO_HOTSPOT；
- `tests/phase24_test.mjs` T4：cube / plate / cyl / tube → NO_HOTSPOT（V3）。

**反向（非均匀，不得被 uniform 快路径吞掉）**

- `tests/hotspot_v3_test.mjs`：hollow thick ring、boss on plate（20mm）、boss on plate（8mm）、thick block + thin wall、flange → 均 OK；
- `tests/phase187_modulus_decision_test.mjs` B2：bossOnPlate → OK，n=1；
- 本次只读抽查：threeBosses / steppedThickness / ribBoss / thickCorner / lShape / tShape → 均 OK。

**状态区分**

- `tests/phase187_modulus_decision_test.mjs` B3：合成 `no_candidate` / `rejected`，确认不被合并成 `uniform`。

**缺口**

- 没有真实模型或专门构造用例断言 `reason=no_candidate` / `reason=rejected`（B3 是合成输入）；
- 没有“中心大厚块”或“低分辨率薄特征消失”导致 uniform 误判的专门反向用例。

---

## 3. 性能测试核查

### 3.1 事实更正

PHASE187 报告中写作 `tests/hotspot_v3_test.mjs` 的两条 8s 性能失败，**实际来源是 `tests/hotspot_v2_test.mjs`**（V2.1 引擎 `js/engine/hotspot.js`）。

- `tests/hotspot_v3_test.mjs` 没有 8s 性能门槛（只有 cube 的 120s 上限）；
- `tests/hotspot_v2_test.mjs` 的 `large thin shell` / `large thin + local thick` 才使用 `< 8s` 门槛；
- 该文件是独立自跑脚本（无 `tests` 导出），被 `tests/runner.mjs` 作为 `*_test.mjs` 载入时执行顶层代码，但其内部 `check` 失败**不计入 runner 的 927/1 汇总**。这解释了“汇总 927/1，日志里却有 2 条 ✗”。

### 3.2 修改前是否已存在

**是，历史记录明确：**

- `docs/PHASE73_REPORT.md:117`：`large thin shell 18184ms`、`large thin + local thick 15274ms`（阈值 8s）；
- `docs/PHASE94_REPORT.md:329-334`：`large thin shell` 本机 9.0–9.9s；
- `docs/PHASE96_REPORT.md:389-390`：10.5s / 8.5s；
- `docs/PHASE98_REPORT.md:197-198`：11.6s / 9.1s；
- `docs/PHASE_V2.0-14_RISER_AUDIT.md:586-602`：12.8s / 9.1s，并记录 40/2 ↔ 41/1 随负载摆动。

**代码层面：**

- `js/engine/hotspot.js`（V2 引擎）与 `tests/hotspot_v2_test.mjs` 在 PHASE187 中**零修改**（`git status` 均未列出）；
- PHASE187 只改 V3 引擎的字段与 reason，不进入 V2 路径。

因此这两条性能失败在 PHASE187 前后**是同一状态**，与本次 A/B 无关。

### 3.3 本次复现

同一环境下单独运行 `node tests/hotspot_v2_test.mjs`：

```text
large thin shell        21,545ms（NO_HOTSPOT 正确）
large thin + local thick 15,384ms（OK / 位置 / Mc 均通过）
结果：40 通过 / 2 失败（仅 2 条 8s 门槛）
```

全量运行日志中同一文件为 10,632ms / 9,196ms。两者都说明这是**负载敏感的门槛抖动**，不是算法回归。

未修改门槛、未修改算法。

---

## 4. PHASE24 T5 历史失败

- 本次实测：`node tests/runner.mjs phase24` → **5 通过 / 1 失败**；T5：ALHR4510 期望 5 个热结，实际 2 个。
- PHASE187 之前已存在：
  - `docs/HANDOFF_2026-10-07.md:24`：Node 891/1，唯一历史 `phase24 T5`；
  - `docs/HANDOFF_2026-10-07.md:170`、`:280`：明确记录 T5 5→2 未修；
  - `docs/PHASE180_RISER_SIZE_INVESTIGATION_REPORT.md:366`：`phase24` 5/1，失败即 T5；
  - `docs/PHASE181_STL_MODULUS_AND_D3_INVESTIGATION_REPORT.md:641`、`PHASE182:501`、`PHASE183:363`、`PHASE184:620`：均记录为既有失败。
- 与 A/B 无关的代码证据：
  - PHASE187 的 diff 只对已接受热点**增加字段**，并把快路径的 `reason` 从 `NO_CANDIDATE` 改为按 `uniform` 区分；
  - 未改 `findPeaks` / `refine` / NMS / region / confidence / 热点数量；
  - T5 返回的是 `status=OK` 且 2 个热点，根本不进入 B 的 NO_HOTSPOT 分支。
- 未修改测试期望值。

---

## 5. 工作区与 PHASE187 实际修改范围

### 5.1 当前状态

```text
分支：main
HEAD：09cd01a3447abbb6becdd3ea25fd0f5151118646
工作区：37 项 = 10 已修改 + 27 未跟踪
```

### 5.2 PHASE187 实际修改

已修改：

```text
js/engine/v3/hotspotV3.js
js/engine/v3/v3ViewAdapter.js
tests/v3_adapter_test.mjs
tests/phasev2021_test.mjs
```

新增：

```text
tests/phase187_modulus_decision_test.mjs
docs/PHASE187_C_FLOOR_AND_NO_HOTSPOT_IMPLEMENTATION_REPORT.md
docs/PHASE187_SUPPLEMENTARY_AUDIT.md（本文件）
```

### 5.3 非 PHASE187 的既有修改（保留，未触碰）

```text
css/app.css
index.html
js/app.js
js/i18n/en-US.js
js/i18n/zh-CN.js
js/views/designCenter.js
```

这些属于 PHASE187 之前已有的 P1 工作（材料提示等）；其余未跟踪文件为 PHASE175–186 报告、实验脚本与 P1 资产，均保留。

### 5.4 交付边界

- 未修改正式算法/测试期望（本次只读）；
- 未新增依赖；
- 未修改版本号；
- 未生成 EXE；
- 未 commit / push / release。

---

## 6. 结论

1. `peaks[].score` 已随 adapter 切到设计 Mc；唯一消费点是调试日志和持久化，不影响排序/筛选/计算；最终冒口自动路径使用的是 `designModulus`。
2. UNIFORM 与 NO_CANDIDATE/REJECTED 的语义已正确分开；UNIFORM 本身仍是粗场启发式，存在“对称等高厚区 / 中心大厚块 / 低分辨率薄特征”误判的理论风险，现有测试覆盖了标准正反例，但缺专门极端反向用例。
3. 两条 8s 性能失败来自未修改的 `hotspot_v2_test.mjs`（V2 引擎），PHASE187 前多年记录一致；报告中把它写成 `hotspot_v3_test.mjs` 是**笔误**，应更正。
4. `phase24 T5` 为 PHASE187 前既有失败，本次修改不触及热点数量/检测逻辑，表现一致（5/1）。
5. 工作区未被破坏；PHASE187 的实际代码范围仅两个引擎文件，其余为既有 P1/研究资产。
