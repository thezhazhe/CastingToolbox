# 自由结构第二阶段 · 第一批：固定面积可靠性与状态体系报告

日期：2026-11-23  
范围：225.txt 第一批  
状态：本批完成，代码冻结；未 commit / push / release，未改版本号

---

## 1. 固定面积容量公式核查

### 实际实现

`calcs/verticalGatingNetwork.js:490`：

```js
capacityKg = A_fixed * m * t * Math.sqrt(H) / mat.k
```

符号：

- `A_fixed`：固定几何面积，mm²；
- `m`：损失系数（Runner/Segment/Branch 为 `mRunner`，Ingate 为该口 `mUsed`）；
- `t`：统一进型腔浇注时间，s（不是 `t0`）；
- `H`：目标位置的有效压头，mm；
- `mat.k`：手册材料系数（灰铁 1036、铝 3100、铜 850 等）。

### 物理关系

```text
Q_cap  = A_fixed × m × √(2gH)          [mm³/s]
ṁ_cap  = ρ × Q_cap                      [kg/s]
G_cap  = ṁ_cap × t                      [kg]
```

因为：

```text
k ≈ 1/(ρ × √(2g))
```

所以：

```text
G_cap = A_fixed × m × t × √H / k
```

代码公式无重复系数、无漏乘 `t`、无单位转换错误；输出是“在一次浇注时间 t 内，该固定截面理论上能通过的金属重量（kg）”，不是 kg/s，也不是不随时间变化的永久容量。

### 独立数值对照

测试使用独立关系 `ρ·A·m·√(2gH)·t`，不调用代码的容量公式。

| 材料 | 面积 mm² | H mm | m | t s | 代码 kg | 独立关系 kg | 相对差 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 灰铸铁 | 100 | 135 | 0.70 | 4 | 3.140257 | 3.139740 | +0.01647% |
| 灰铸铁 | 250 | 260 | 0.40 | 6 | 9.338522 | 9.336985 | +0.01647% |
| 铝合金 | 100 | 135 | 0.70 | 4 | 1.049454 | 1.048099 | +0.12925% |
| 铝合金 | 250 | 260 | 0.50 | 6 | 3.901092 | 3.896057 | +0.12925% |
| 铜合金 | 150 | 200 | 0.60 | 5 | 7.487013 | 7.487836 | −0.01099% |

允许相对误差取：

```text
|k_exact / k_manual − 1| + 1e-7
```

依据：`k` 是手册取整值，代码和独立关系之间的差异不能把手册取整误差误判为程序公式错误。上述灰铁约 0.0165%、铝约 0.1293%、铜约 0.0110%，均通过；独立测试同时覆盖不同面积、H、m、t 和三套材料。

**结论：容量公式正确，本次没有修改公式。**  
现有旧的 N04/N05 只验证了“够/不够”和状态，不能证明数值正确；已由新增 N05a/N05e 补齐。仍未覆盖实际分流，这是有意保留的 `UNVERIFIED`，不是公式缺陷。

---

## 2. Runner 最小 H 口径最终判断

### 当前代码与语义

固定面积现在有四种目标：

- `runner`：整条垂直流道采用同一固定截面；
- `segment`：某个具体层段截面；
- `branch`：某条层横浇道；
- `ingate`：某个内浇口。

本次新增 `segment` 目标。具体容量口径：

| targetKind | 使用的 H | 使用的下游重量 G | 说明 |
|---|---|---|---|
| runner | 全部 Segment 的最小 H | 整条 Runner 下游总 G | 整条等截面；控制位置为上段 |
| segment | 该 Segment 自身 H | 该 Segment 下游 G | 指定截面 |
| branch | 该 Branch 自身 H | 该 Branch 下游 G | — |
| ingate | 该口所在铸件 H | 该 Casting 重量 | 使用该口 m |

### 判断

1. 原先的“Runner 最小 H + 总 G”不再是所有固定截面的通用口径。
2. 对 **整条 Runner 等截面**，最小 H + 总 G 是控制口径：上段截面承担全部下游金属，且 H 最小；这在本阶段树结构中是正确的，不是随意的保守估算。
3. 对指定截面，必须使用该截面自身 H；现在通过 `targetKind:'segment'` 表达。
4. 同一 Runner 的不同高度固定截面可以分别建立多个 `segment` 固定面积约束；不再把一个截面的容量冒充整个 Runner。
5. 指定 Segment 的固定截面若容量不足，会影响该 Segment 及其下游 Branch、Runner 和整体 Network 状态。

UI 已把“整条垂直流道（等截面）”和“指定层段截面”分开，并在固定截面表中显示 `capacityBasis`。

---

## 3. 状态规则

### 定义

| 状态 | 含义 | 本批使用 |
|---|---|---|
| `CALCULATED` | 有充分依据的叶节点计算，例如单个内浇口、需求汇总 | 加压/混合单口；不向父节点提升 |
| `REFERENCE` | 理论/参考值，不可当正式合格 | 固定面积容量足够时的理论容量 |
| `UNVERIFIED` | 输入完整，但缺少工程依据或关键联动 | 自由上游 F4/Branch、自由减压 gate、实际分流 |
| `BLOCKED` | 已明确违反计算前提、固定截面容量或设计限制 | 无效 H、固定容量不足、设计 min/max 违反 |
| `MISSING_INPUT` | 必要结构或计算输入不完整 | 空 Runner/Segment/Branch、无铸件、固定截面缺 H/t/m/G |

`WARNING` 不是独立状态，只是提示样式；硬约束违反本身使用 `BLOCKED`。

### 聚合规则

```text
BLOCKED > MISSING_INPUT > UNVERIFIED
局部 CALCULATED 不向父节点或整个 Network 提升
```

- 固定截面容量不足：节点 `BLOCKED`，不是仅 warning；
- 固定截面违反设计 min/max：`BLOCKED`；
- 几何派生 H 不成立：相关 gate 和祖先 `BLOCKED`；
- 空结构/空层/空分支/空铸件：`MISSING_INPUT`，并沿父级汇总；
- 自由上游/F8-F9/实际分流：`UNVERIFIED`；
- 固定面积容量足够：`REFERENCE`，同时 `flowSplitStatus = UNVERIFIED`。

固定截面容量不足时**不自动修改几何**，也不推断实际分流；只阻断当前理论容量校核。结构 Schema 校验失败（重复 ID、错误父级等）仍作为无结果的输入错误处理，不伪造 Node 状态。

---

## 4. 修改文件

### 代码

- `calcs/verticalGatingNetwork.js`
  - 新增 `segment` 固定面积目标；
  - Runner/Segment/Branch/Ingate 各自正确的 H/G/m 关联；
  - 固定容量不足/设计限制/无效 H 的 `BLOCKED`；
  - 空结构 `MISSING_INPUT`；
  - `BLOCKED`/`MISSING_INPUT` 向上及受影响分支传播；
  - 容量校核依据 `capacityBasis`/`capacityBasisEn`；
  - 返回 `blockedNodeIds` / `missingNodeIds`。
- `js/views/verticalNetworkView.js`
  - 固定面积目标增加“指定层段截面”；
  - 显示 `BLOCKED`、`MISSING_INPUT`、`REFERENCE/UNVERIFIED`；
  - 状态定义与聚合规则说明；
  - 固定面积表显示容量依据和分流状态。
- `css/app.css`
  - 增加固定截面 BLOCKED 行样式。

### 测试

- `tests/vertical_network_test.mjs`
  - N05a：独立物理公式、材料、面积、H、m、t 对照；
  - N05b：Segment 自身 H vs Runner 最小 H + 总 G；
  - N05c：同一 Runner 多高度固定截面；
  - N05d：缺输入 MISSING_INPUT；
  - N05e：0/负面积边界；
  - 原 N04/N05/N11a 状态断言更新。
- `scripts/browser_vertical_network.mjs`
  - Segment 目标 UI；
  - 固定不足/设计限制 → BLOCKED；
  - 空层 → MISSING_INPUT；
  - 移动端/暗色/语言/旧入口回归。

### 未修改

- `calcs/verticalGating.js`：旧 `runVerticalGating` 链未改。
- 保存/导入导出、旧模板载入自由界面、自由 F4/Branch、自由 F8/F9、实际分流、不同 `t_i`、DAG、自动优化：本批未开发。

---

## 5. 测试结果

### Node

- 自由结构新增模块：**21 / 0**
- 全量：**966 通过 / 1 失败**
  - 唯一失败仍是历史基线 `phase24_test.mjs :: T5`：
    `ALHR4510塑料模具v2-2.1.stl 热结数应=5，实际 2`；
  - 与本批改动无关，本任务未修改该模块或夹具。

### 浏览器

- 自由结构：**34 / 0**，JS 异常 0
- 旧垂直主验收：**56 / 0**
- 旧 UX-A：**32 / 0**
- 旧 M/自动优化：**26 / 0**

截图仍位于：

`D:/CDXProject/_disa_tmp/shots/01_vgn_default.png` … `05_vgn_dark.png`

### 旧默认模板逐值回归

N07/N14 与旧基线均通过：

- 总件数 12；
- 总铸件重 8.4 kg；
- t 4 s；
- 单口面积 `31.20763914077354 / 22.48749738102349 / 18.479807161528303 mm²`；
- 旧 F4 `168.75 mm²` 未被改写。

---

## 6. 尚未解决 / 后续

1. 结构 Schema 非法仍是无结果输入错误，不在 Node 状态中表达；后续应决定是否统一为 BLOCKED 结果页。
2. 固定容量不足被阻断，但仍只有理论容量，实际分流/同时充满仍未验证。
3. 保存、恢复、JSON 导入导出、旧模板载入自由界面，均按整体计划留待后续。
4. 自由 F4/Branch、自由 F8/F9 的工程依据仍未解决。
5. Segment/Runner 目标只覆盖本阶段树结构；DAG/多父、共同上游尚未支持。
6. 本批未重跑全量之外的额外硬件/人工验收。

## 7. 是否进入下一批

本批的固定面积公式验证、位置化 H 关联、BLOCKED/MISSING_INPUT 聚合和测试补齐已完成，可认为达到进入下一批的条件。

下一批应按整体计划进入“保存/恢复/导入导出”和“旧模板载入自由结构”的产品工作流，不得把本次未验证的实际分流或自由 F4/F8/F9 规则带入。
