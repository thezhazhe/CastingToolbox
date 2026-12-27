// ============================================================
// 使用指南内容（PHASE V2.1-P1）
// 每条主题只描述当前实际界面/结果；不新增工程参数、公式或阈值。
// 正文按 zh / en 成对维护；guide.js 只负责渲染，不参与计算。
// ============================================================

import { GUIDE_CORE_TOPICS } from './guideCoreContent.js';

export const GUIDE_GROUPS = [
  { id: 'guide', title: { zh: '使用说明 · 原理与判读', en: 'User guide · principles & reading results' } },
  { id: 'start', title: { zh: '开始使用', en: 'Getting started' } },
  { id: 'pouring', title: { zh: '浇注系统', en: 'Pouring system' } },
  { id: 'feed', title: { zh: '补缩与凝固', en: 'Feeding & solidification' } },
  { id: 'dim', title: { zh: '尺寸与加工', en: 'Dimensions & machining' } },
  { id: 'structure', title: { zh: '结构与成型', en: 'Structure & molding' } },
  { id: 'melt', title: { zh: '熔炼与经济性', en: 'Melting & yield' } },
  { id: 'method', title: { zh: '方法与诊断', en: 'Methods & diagnosis' } },
];

const T = (id, group, icon, zh, en, related = []) => ({ id, group, icon, zh, en, ...(related.length ? { related } : {}) });

const TOOL_TOPICS = [
  T('designCenter', 'start', '◎', {
    title: '工艺设计中心：完整流程',
    purpose: '把 STL/STEP 铸件从几何分析、热结识别、冒口设计、浇注系统到结果保存串成一条可追踪的流程。它帮助工程师快速得到起步方案和需要复核的点，不替代工艺员的最终判断；完整的上手步骤与原理见 B–H 章。',
    inputs: ['一个铸件 STL（Binary/ASCII，本地解析）或 STEP/STP（本地转换）。', '材料大类、模型单位、毛坯重量等分析条件。', '按实际工艺补充/确认冒口形状、H/D、浇注位置、RH、比例、型腔数等参数；可选补缩区体积 Vc。'],
    steps: ['导入模型：拖入或选择 STL/STEP 文件；查看三角面、包围尺寸和网格校验提示；确认导入的是铸件本体。', '查看模型与几何：主体壁厚、最大壁厚、体积、重量、模型状态与采样提示。', '确认分析条件：材料大类、单位、毛坯重量；材料不能由 STL 自动识别，必须选择。', '检查热结：查看热点数量、最大热结 Mc、代表位置、区域体积、置信度与采样提示；需要时在冒口设计里勾选/修改热结 Mc。', '冒口设计：选择形状和 H/D，查看推荐尺寸、实际模数、可补缩量、冒口颈与校核；可选填逐热节 Vc 做 η·Vr≥ε·(Vc+Vr) 体积校核（不改尺寸）。', '浇注系统：选择经典或 Campbell 模式，填写/确认浇注位置、Ho、ph、RH、比例、过滤网和生产条件，查看浇注时间、阻流面积、浇道尺寸、速度与排气。', '查看结果：在结果页检查各模块的状态、来源、材料提示和注意事项；参数改动后结果会标记为过期，需要重新分析。', '保存与复用：保存只写参数，不自动分析；需要更新结果时点顶部「分析并查看结果」。'],
    results: ['热结：V3 几何模数场检出的局部热节 Mc、位置、区域体积和置信度；G1 均匀壁厚平台过滤只删除经验性几何平台峰（audit 可追溯）；没有可靠结果时会明确阻断，不猜默认 Mc。', '冒口：当前推荐尺寸由目标模数 Mr=1.2×Mc 反求；旧整件体积校核（volOk）仅内部诊断；Vc 体积校核独立附加、不改尺寸。', '浇注：经典模式按材料经验浇注时间、奥赞阻流面积、比例分配与企业规则输出尺寸/速度/排气；Campbell 模式为简化 Campbell-inspired 速算；两模式独立不可混拼。', '结果页会保留参数来源、未保存/过期状态、失败原因与限制提示；几何与自动值可重新分析。'],
    notes: ['设计中心当前不自动完成全部结构工艺性判断，也不自动决定“是否免冒口”；可配合独立的结构工艺性、冷铁、开箱等计算器。', '关于 STL 热节分析结果：本软件通过三维模型分析热节位置和模数，为铸造工艺设计提供参考。模型几何结构、网格质量和采样分辨率等因素，都可能影响分析结果（热节分析基于体素/距离场采样；薄壁、复杂结构或大模型可能欠采样，界面会显示提示，必须阅读）。对于结构复杂或采样条件不足的模型，热节位置和模数可能存在一定偏差。', '目前软件尚不能保证所有复杂铸件的分析结果都具有相同的准确度，也不能提供统一的误差范围。建议结合实际工艺经验进行判断；对于重要或不确定的结果，可通过专业凝固仿真或实际生产验证进一步确认。', '热结位置通常是区域代表点，不等于峰值点；regionVolume 是“0.8×峰值连通域”的几何体积，不是补缩区体积 Vc；需要人工核对热节壁厚和补缩条件。', 'STL/STEP 分析只给几何，不给材料、浇注系统、铸型刚性、孕育或生产缺陷；这些必须由工程师补充。', '本阶段没有自动上传、账号或云端存储；模型和参数保留在本机。'],
  }, {
    title: 'Process Design Center: complete workflow',
    purpose: 'Links an STL/STEP casting from geometry analysis and hotspot detection through riser and gating design to saved results, with traceable sources. It gives a starting point and items to review; it does not replace the process engineer. See chapters B–H for the complete workflow, principles and troubleshooting.',
    inputs: ['One casting STL (Binary/ASCII, parsed locally) or STEP/STP (converted locally).', 'Material family, model unit and blank weight (analysis conditions).', 'Confirm/supply riser shape, H/D, pouring position, RH, ratio and cavity count as required; optional feeding-zone volume Vc.'],
    steps: ['Import model: drag or choose an STL/STEP file; check triangle count, envelope and mesh validation messages; confirm it is the casting body.', 'Review the model and geometry: body wall, maximum wall, volume, weight, model status and sampling messages.', 'Confirm analysis conditions: material family, unit and blank weight. The material cannot be inferred from STL and must be selected.', 'Review hotspots: count, maximum hotspot Mc, representative position, region volume, confidence and sampling warning. Select/edit hotspot Mc in riser design when needed.', 'Riser design: choose shape and H/D; review recommended size, actual modulus, available feed volume, neck and checks; optional per-hotspot Vc adds the η·Vr≥ε·(Vc+Vr) volume check (does not resize).', 'Gating: choose classic or Campbell mode; confirm pouring position, Ho, ph, RH, ratio, filter and production conditions; review pouring time, choke area, runner/ingate sizes, velocity and venting.', 'Review results: check module status, sources, material tips and cautions. After parameter changes, results are marked stale and must be re-analysed.', 'Save and reuse: Save writes parameters only, not a new analysis. Use “Analyse and view results” to update.'],
    results: ['Hotspots: V3 geometric-modulus-field hotspot Mc, position, region volume and confidence; G1 uniform-wall plateau filtering removes empirical geometric plateau peaks (traceable in audit); when no reliable result exists the automatic path is blocked rather than guessing a default Mc.', 'Riser: current recommended size is solved from the target modulus Mr = 1.2 × Mc; the legacy whole-casting volOk is internal diagnostic only; the Vc volume check is attached independently and does not resize.', 'Gating: classic mode uses material empirical pouring time, Osann choke area, ratio allocation and company rules for sizes/velocity/venting; Campbell mode is a simplified Campbell-inspired quick estimate; the two modes are independent and must not be mixed.', 'The result view keeps parameter sources, unsaved/stale state, failure reasons and limits; geometry and automatic values can be re-analysed.'],
    notes: ['The Design Center does not automatically complete every processability decision or decide “no riser”. Use the standalone structure, chill and shakeout calculators alongside it.', 'About STL hotspot analysis results: the software analyses hotspot location and modulus from the 3D model as an aid to casting process design. Model geometry, mesh quality and sampling resolution can affect the results (hotspot analysis uses voxel/distance-field sampling; thin features, complex structures and large models may be under-sampled — read the interface warning). For complex or under-sampled models, hotspot positions and moduli may deviate.', 'The software cannot currently guarantee the same accuracy for all complex castings and does not provide a uniform error range. Use engineering judgement; verify important or uncertain results with dedicated solidification simulation or production validation.', 'A hotspot position is usually a representative region point, not the peak point; regionVolume is a geometric “0.8×peak connected domain” volume, not feeding-zone volume Vc. Check the local section and feeding conditions manually.', 'STL/STEP gives geometry only: not material, gating practice, mold rigidity, inoculation or production defects. The engineer must supply these.', 'This release has no automatic upload, account or cloud storage; models and parameters stay on this machine.'],
  }, ['quickStart', 'hotspotPrinciples', 'riserPrinciples', 'gatingPrinciples', 'troubleshooting']),

  T('gating', 'pouring', '🌊', {
    title: '浇注系统设计',
    purpose: '按铸件重量、壁厚和浇注位置估算浇注时间、阻流面积、直/横/内浇道尺寸，并检查内浇口速度、排气和过滤网工艺条件。用于常规砂型重力浇注的起步方案。',
    inputs: ['材质、单件毛重、一模件数、产品壁厚、预估出品率。', '浇注方向（顶注/中注/底注）、Ho（内浇道至上箱面）、产品高度 ph、RH（冒口顶面高出铸件顶面；无冒口填 0）。', '浇注比例预设，或自定义 S直:S横:S内；过滤网是否使用。'],
    steps: ['填写基本参数和实际浇注位置。', '选择比例预设或自定义比例；不确定时先用系统推荐。', '查看结果中的浇注时间、阻流面积和组元尺寸；按实际砂箱/模具调整 Ho、ph、RH。', '检查速度、排气和过滤网提示，再决定是否需要工程调整。'],
    results: ['浇注时间 T、阻流面积 A、直/横/内浇道尺寸与内浇口平均速度。', '排气面积/排气比、过滤网推荐工艺条件，以及“判定与建议”区的提示。'],
    notes: ['公式与数据来源在结果页“说明与依据”中；部分速度/过滤网数据是企业经验参考，不是统一标准。', '与 Campbell 速算、垂直造型线计算器是三套独立方法，不要跨方法拼接尺寸。', '实际生产还要结合砂箱、浇注机、内浇口位置、金属液洁净度和首件验证。'],
  }, {
    title: 'Gating system design',
    purpose: 'Estimates pouring time, choke area and sprue/runner/ingate sizes from casting weight, wall thickness and pouring position, with ingate velocity, venting and filter checks. A starting point for conventional green-sand gravity pouring.',
    inputs: ['Material, gross weight per part, cavities per mold, product wall thickness and expected yield.', 'Pouring position (top/middle/bottom), Ho (ingate to cope surface), product height ph, RH (riser top above casting top; use 0 with no riser).', 'Gating ratio preset or custom sprue:runner:ingate; whether a filter is used.'],
    steps: ['Enter the basic parameters and actual pouring position.', 'Select a ratio preset or a custom ratio; use the system recommendation when unsure.', 'Review pouring time, choke area and component sizes; adjust Ho, ph and RH to the actual mold/flask.', 'Review velocity, venting and filter messages before deciding on engineering changes.'],
    results: ['Pouring time T, choke area A, sprue/runner/ingate sizes and mean ingate velocity.', 'Vent area/ratio, filter process conditions and the checks in the “decision and recommendations” area.'],
    notes: ['Formulas and sources are in “Basis and notes”. Some velocity/filter data are plant experience references, not a universal standard.', 'The pouring time uses material-specific empirical formulas; choke area uses the Osann formula with company coefficient 71.47; fv/Hb/R7/target velocity/vent ratio are company rules. W_c (casting body mass) and G (pouring mass) are separated.', 'This is a separate method from the Campbell quick calculator and the vertical molding-line calculator; do not mix their dimensions.', 'Real production also depends on the flask, pouring machine, ingate location, metal cleanliness and first-article validation.'],
  }, ['gatingPrinciples', 'campbellPrinciples', 'campbell_gating', 'parameters', 'troubleshooting']),

  T('campbell_gating', 'pouring', '🌿', {
    title: 'Campbell 浇注系统速算',
    purpose: '基于 Campbell 思想的简化速算（工程参考）：按产品+冒口总重与浇注时间估算总内浇口目标面积 G=K×W_total/t，按 1:1:4 目标与几何规则给直/横/内浇道尺寸，并显示最终速度。不是完整原始 Campbell 方法，也不求解流场；与经典浇注系统结果不可混拼。',
    inputs: ['材料、单件产品重量（kg）、主体/代表性壁厚（mm）、型腔数、单件物理内浇口数。', '重量方式：A 按已设计冒口实际重量（设计中心默认，需冒口结果）或 B 按产品重量占比 p。', '内浇口连接处局部壁厚（空=主体壁厚）、内浇口厚度（空=自动 max(3, 局部壁厚/2)）；直浇道形状（长条形/圆形）与手动厚度；横浇道形状（跟随/扁梯形/圆形）。'],
    steps: ['选择材料，填写单件产品重量、主体壁厚、型腔数、内浇口数。', '选择重量方式（A 确认冒口结果；B 确认产品占比）与局部壁厚、内浇口厚度、直/横浇道形状。', '查看 W_product/W_total、t、mdot、G_target、1:1:4 目标与实际面积/比例、几何尺寸与最终速度。', '按半壁厚/薄壁提示和实际工艺复核；结果作为前期方案起点，用试浇或经典计算/专业模拟复核。'],
    results: ['重量口径：W_product、W_total、W_riser（方式A 按实际冒口重；方式B 按 p 反算），均不含直浇道/横浇道/内浇口。', 't（只用 W_product 计算）、mdot=W_total/t、K（重合金/灰铁/球铁/铸钢/铜 500，铝 1000）、G_target=K×mdot。', '目标 1:1:4（直浇道下口=横浇道=G_target/4，内浇口合计=G_target）与实际 S_act/R_act/G_actual、实际比例、几何尺寸与最终速度 v=1000×mdot/(ρ×G_actual)（仅显示，不校验/不自动放大）。'],
    notes: ['当前实现是简化的 Campbell-inspired 工程速算，不宣称完整复现原始 Campbell 方法；K=500/1000、1:1:4、顶/底 1.20、长条形 4:1、最小厚度 5mm 等为软件/项目经验规则。', '方式A 冒口重量不可用时会明确阻断，不静默用 0 或回退方式B；方式B 产品占比 p 是产品重量占比，不是出品率。', '内浇口厚度自动 max(3, 局部壁厚/2)；超过局部壁厚一半/局部壁厚≤4mm 时给出半壁厚/薄壁例外提示；取整/手动厚度会让实际比例偏离 1:1:4。', '不要与常规（经典）浇注系统或垂直造型线计算器结果混拼。'],
  }, {
    title: 'Campbell gating quick calculator',
    purpose: 'A simplified Campbell-inspired engineering estimate: estimates target total ingate area G=K×W_total/t from product+riser total weight and pouring time, gives sprue/runner/ingate sizes using the 1:1:4 target and geometry rules, and displays final velocity. Not the full original Campbell method, not a flow simulation, and not to be mixed with classic gating results.',
    inputs: ['Material, product weight per part (kg), body/representative wall (mm), cavities, physical ingates per part.', 'Weight mode: A actual designed riser weight (Design Center default, requires riser result) or B product weight ratio p.', 'Local wall at ingate (blank = body wall), ingate thickness (blank = auto max(3, local wall/2)); sprue shape (slot/circle) and manual thickness; runner shape (follow/flat/circle).'],
    steps: ['Choose material, enter product weight per part, body wall, cavities and ingate count.', 'Choose weight mode (A confirm riser result; B confirm product ratio), local wall/ingate thickness and sprue/runner shapes.', 'Review W_product/W_total, t, mdot, G_target, 1:1:4 target/actual areas and ratio, geometry and final velocity.', 'Review half-wall/thin-wall notices and actual process; use as an early starting point and verify by trial pouring or classic calculation/dedicated simulation.'],
    results: ['Weight convention: W_product, W_total, W_riser (mode A actual riser weight; mode B back-calculated from p), excluding sprue/runner/ingates.', 't (computed from W_product only), mdot=W_total/t, K (heavy alloys/grey/ductile/steel/Cu 500, Al 1000), G_target=K×mdot.', 'Target 1:1:4 (sprue bottom = runner = G_target/4; all ingates = G_target) vs actual S_act/R_act/G_actual, actual ratio, geometry and final velocity v=1000×mdot/(ρ×G_actual) (display only; no velocity check/auto enlargement).'],
    notes: ['Current implementation is a simplified Campbell-inspired engineering estimate, not a claim to reproduce the full original Campbell method; K=500/1000, 1:1:4, top/bottom 1.20, slotted 4:1, min thickness 5 mm etc. are software/project empirical rules.', 'Mode A blocks explicitly when riser weight is unavailable, never silently using 0 or falling back to mode B; mode B product ratio p is product weight share, not yield.', 'Ingate thickness auto = max(3, local wall/2); half-wall/thin-wall exception notices appear when thickness exceeds half local wall or local wall ≤4 mm; rounding/manual thickness makes the actual ratio differ from 1:1:4.', 'Do not mix with conventional (classic) gating or vertical molding-line calculator results.'],
  }, ['campbellPrinciples', 'gating', 'parameters', 'troubleshooting']),

  T('vertical_gating', 'pouring', '🏭', {
    title: '垂直造型线小件浇注系统',
    purpose: '按 DISA 应用手册方法，为垂直造型线小件估算分层内浇口、流道和金属液总重；适合多层、小件、串浇布置。',
    inputs: ['浇注系统类型、材料、单件铸件重量、最薄壁厚。', '浇注时间依据（设备节拍或产品限制）、造型速度、推荐浇注时间。', '内浇口引入方式（顶/中/底）、分层表、C/B 几何、内浇口厚度。', '高级项：出品率、内浇口/流道损失因数。'],
    steps: ['选择浇注系统类型和材料，填写单件重量/最薄壁厚。', '选择浇注时间依据，确认推荐值或改成实际值。', '设置引入方式与分层；逐层检查 C/B 和浇注位置。', '查看分层明细、流道截面积、金属液总重和 UNRESOLVED 清单。'],
    results: ['各层内浇口面积/尺寸、直浇道/横浇道尺寸。', '布置示意、金属液总重，以及手册矛盾处保留的未决项。'],
    notes: ['方法来自 DISA 230 应用手册 §6.8~6.12；只适用于垂直造型线小件，不是 DISA 设备专用。', '加压/混合、减压等系统的分层逻辑不同；结果需用浇注试验复核。', '与常规浇注系统设计计算器为两套独立方法，不能混拼。'],
  }, {
    title: 'Vertical molding-line gating',
    purpose: 'Uses the DISA application-manual method to estimate layered ingates, runners and total liquid-metal weight for small parts on a vertical molding line (multi-layer, small-part, cluster layouts).',
    inputs: ['Gating type, material, casting weight per part and thinnest wall.', 'Pouring-time basis (machine cycle or product limit), mold speed and recommended pouring time.', 'Ingate position (top/middle/bottom), layer table, C/B geometry and ingate thickness.', 'Advanced: yield and ingate/runner loss factors.'],
    steps: ['Choose gating type and material; enter part weight and thinnest wall.', 'Choose the pouring-time basis; accept or edit the recommended value.', 'Set ingate position and layers; check C/B and pouring position for each layer.', 'Review layer details, runner areas, total liquid-metal weight and the UNRESOLVED list.'],
    results: ['Ingate area/size per layer, sprue/runner sizes.', 'Layout diagram, total liquid-metal weight and any unresolved manual conflicts.'],
    notes: ['Method: DISA 230 application manual §6.8–6.12; for small parts on vertical molding lines, not exclusive to DISA equipment.', 'Pressurized/mixed and reduced-pressure systems use different layer logic; verify by trial pouring.', 'Independent from the conventional gating calculator; do not mix dimensions.'],
  }),

  T('riser', 'feed', '🏗️', {
    title: '冒口设计',
    purpose: '根据热节模数 Mc 和冒口形状，给出冒口尺寸、实际模数、可补缩量、冒口颈和校核结果。它是一个模数法起步工具，不是自动完成补缩工艺的专家系统。',
    inputs: ['材质、铸件重量（旧整件体积校核的诊断输入）。', '热节模数 Mc：直接输入、热节圆直径 d/2、板状壁厚 t/2，或热节 V/A。', '冒口形状、H/D（发热/保温为视图层经验估算）；补缩效率按形状的当前算法系数。'],
    steps: ['先确认 Mc 的来源和单位（mm）。', '选择与实际工艺一致的形状和 H/D；球形没有独立 H/D。', '查看推荐 D/H、Mr_target/Mr_act、Vr、effV、冒口颈和校核。', '需要时查看“计算依据”和旧整件体积参考，但不要把诊断字段当作尺寸约束。'],
    results: ['推荐冒口 D/H（或球径）、Mr_target=1.2Mc、实际模数、Vr、effV、d_neck。', '模数是否达标、旧整件体积参考、形状和效率依据。'],
    notes: ['当前尺寸由 Mr=1.2Mc 反求；旧整件体积校核（volOk）不参与尺寸。设计中心可选填逐热节 Vc，按 η·Vr≥ε·(Vc+Vr) 做独立体积校核（不改变尺寸）；Vc 是用户填写的补缩负责区体积，不是 regionVolume，也不自动识别。', '1.2 是模数设计比例（暂定设计规则），不是通用工程常数；结果需结合热节位置、补缩通道、铸型、压力和材料工艺复核。体积校核通过仅表示输入 Vc 下容量满足，不代表实际补缩成功。', '发热/保温冒口为经验估算（V1=0.4×V0），不套用普通目标模数判定与补缩效率表；灰铁石墨化膨胀、球铁小件研究案例只作知识提醒，不自动取消冒口。'],
  }, {
    title: 'Riser design',
    purpose: 'Uses hotspot modulus Mc and riser shape to give riser dimensions, actual modulus, available feed volume, neck size and checks. A modulus-method starting tool, not an automatic feeding expert system.',
    inputs: ['Material and casting weight (diagnostic input for the old whole-casting volume check).', 'Hotspot modulus Mc: direct input, hot-spot diameter d/2, plate wall t/2, or hot-spot V/A.', 'Riser shape, H/D (insulated is a view-level empirical estimate); efficiency uses the current shape-based algorithm coefficient.'],
    steps: ['Confirm the source and unit of Mc (mm).', 'Select the shape and H/D that match the actual process; a sphere has no independent H/D.', 'Review recommended D/H (or sphere diameter), Mr_target/Mr_act, Vr, effV, neck and checks.', 'Read the basis and old whole-casting volume reference, but do not treat diagnostic fields as sizing constraints.'],
    results: ['Recommended riser D/H (or sphere diameter), Mr_target = 1.2 Mc, actual modulus, Vr, effV and d_neck.', 'Modulus pass/fail, old whole-casting volume reference and the shape/efficiency basis.'],
    notes: ['Current size is solved from Mr = 1.2 Mc; the legacy whole-casting volume check (volOk) does not size the riser. Design Center optionally accepts per-hotspot Vc for the independent η·Vr≥ε·(Vc+Vr) volume check (does not resize); Vc is the user-entered responsible feeding-region volume, not regionVolume and not automatically identified.', '1.2 is a modulus design ratio (provisional design rule), not a universal engineering constant. Review hotspot location, feeding path, mold, pressure and material process. A volume-check pass only means capacity is sufficient for the entered Vc, not successful feeding.', 'Insulated/exothermic risers are an empirical estimate (V1=0.4×V0), not using the normal target-modulus check or efficiency table; grey-iron graphitisation and ductile small-part research-case notices are knowledge reminders only and never remove a riser automatically.'],
  }, ['riserPrinciples', 'designCenter', 'parameters', 'troubleshooting']),

  T('shrinkage', 'dim', '📏', {
    title: '线收缩率',
    purpose: '按材质、收缩档位和三个方向尺寸，给出方向性线收缩率建议，并提示最大方向取上限和方向悬殊时的分开放缩水风险。',
    inputs: ['材质、收缩档位。', 'X/Y/Z 三个方向的铸件尺寸（mm）。'],
    steps: ['选择材质和适用的收缩档位。', '填写三个方向尺寸。', '查看各方向建议值；若三个方向悬殊，阅读分开放缩水提示。'],
    results: ['各方向线收缩率建议值，以及最大方向/方向差提示。', '结果是模样放缩的工程参考，不替代首件尺寸验证。'],
    notes: ['收缩率受材质、结构约束、铸型和冷却条件影响；档位是经验范围。', '大件、薄厚差大或方向尺寸悬殊时，应与模样/首件实测核对。'],
  }, {
    title: 'Linear shrinkage',
    purpose: 'Suggests directional linear shrinkage from material, shrinkage grade and X/Y/Z dimensions, and warns about the largest direction and very uneven directions.',
    inputs: ['Material and shrinkage grade.', 'X/Y/Z casting dimensions (mm).'],
    steps: ['Choose material and applicable shrinkage grade.', 'Enter the three dimensions.', 'Review each direction; read the split-shrinkage warning when directions differ greatly.'],
    results: ['Directional shrinkage suggestions and the largest-direction/difference warning.', 'An engineering reference for pattern allowance; first-article dimensions still control.'],
    notes: ['Shrinkage depends on material, restraint, mold and cooling; grades are empirical ranges.', 'For large parts, uneven walls or very different directions, check against the pattern and first article.'],
  }),

  T('machining', 'dim', '🛠️', {
    title: '加工余量',
    purpose: '按铸造方法、材质和最终最大轮廓尺寸，查推荐 RMAG 等级和单侧加工余量范围，并区分顶面/底面。',
    inputs: ['铸造方法、材质、铸件最大轮廓尺寸（最终加工后，mm）。'],
    steps: ['选择实际铸造方法和材质。', '填写最终最大轮廓尺寸。', '查看推荐 RMAG 等级、余量范围与顶面/底面提示。'],
    results: ['推荐 RMAG 等级与单侧余量范围（mm）；顶面/底面分级提示。', '等级只是推荐区间，实际余量还需结合加工面、找正和变形。'],
    notes: ['依据 GB/T 42124.3-2025 的余量体系（代码注释说明数值与 GB/T 6414-2017 一致并对照 ISO 8062-3:2023 Table 7 交叉核验；标准官方全文未逐字核对，正式判定以标准原文为准）；不要把等级当成加工标准或唯一余量。', '大件、变形敏感件和关键加工面应结合工艺/首件调整。'],
  }, {
    title: 'Machining allowance',
    purpose: 'Looks up a recommended RMAG grade and single-side machining allowance from casting method, material and final maximum contour, with top/bottom face notes.',
    inputs: ['Casting method, material and final maximum contour after machining (mm).'],
    steps: ['Choose the actual casting method and material.', 'Enter the final maximum contour.', 'Review the RMAG grade, allowance range and top/bottom face notes.'],
    results: ['Recommended RMAG grade and single-side allowance range (mm); top/bottom face grading.', 'The grade is a recommendation; actual allowance also depends on the machined face, setup and distortion.'],
    notes: ['Based on the GB/T 42124.3-2025 allowance system (code comments state values agree with GB/T 6414-2017 and were cross-checked against ISO 8062-3:2023 Table 7; the official standard text was not word-by-word verified — formal decisions follow the standard itself); a grade is not a machining standard or a universal allowance.', 'Large, distortion-sensitive or critical faces require process/first-article adjustment.'],
  }),

  T('yield', 'melt', '📊', {
    title: '出品率与铁水重量',
    purpose: '先给出产品/工艺/材质的预估出品率区间，再按现场实测或预计出品率反算单件/一模铁液重量和浇冒口重量。',
    inputs: ['产品类型、铸造工艺/产线、材质（可不选细类）。', '单件铸件重量、一模件数、出品率（默认=预估中值，应改为本厂实绩）。'],
    steps: ['选择产品/工艺/材质，得到预估出品率区间。', '填写单件重量和件数。', '把出品率改成现场实绩或预计值，查看铁液和浇冒口重量。'],
    results: ['预估出品率区间、单件/一模铁液重量、浇冒口重量。', '出品率越接近本厂实绩，重量越有参考价值。'],
    notes: ['出品率是经验区间，不是标准保证值；现场称量和本厂历史数据优先。', '浇冒口重量由铁液重量反算，仍受浇注系统实际布置影响。'],
  }, {
    title: 'Yield and liquid-metal weight',
    purpose: 'Gives an estimated yield range by product/process/material, then converts field or expected yield into liquid metal per part/mold and gating/riser weight.',
    inputs: ['Product type, casting process/line and material (fine classification optional).', 'Casting weight per part, cavities per mold and yield (default = estimated midpoint; replace with plant actual).'],
    steps: ['Choose product/process/material to get the estimated yield range.', 'Enter part weight and cavity count.', 'Replace yield with the plant actual or expected value and review liquid metal and gating/riser weight.'],
    results: ['Estimated yield range, liquid metal per part/mold and gating/riser weight.', 'The closer the yield is to plant actual, the more useful the weights.'],
    notes: ['Yield ranges are empirical, not guaranteed standards; plant weighing and history take priority.', 'Gating/riser weight is back-calculated and still depends on the actual layout.'],
  }),

  T('chill', 'feed', '🧊', {
    title: '冷铁计算',
    purpose: '按铸件材质、冷铁类型、热节壁厚和冷铁材料，估算外冷铁/内冷铁厚度与长度，并提示失效风险。',
    inputs: ['铸件材质、冷铁类型（外/内）、热节壁厚 T、冷铁材料。'],
    steps: ['选择铸件材质和冷铁类型。', '填写热节壁厚 T，选择冷铁材料。', '查看厚度/长度建议和失效提醒；按布置规则检查挂砂、二分之一原则等。'],
    results: ['外/内冷铁厚度、参考长度和适用提示。', '超过 100 mm、挂砂层、二分之一原则等风险提示。'],
    notes: ['厚度采用材质组合经验系数法，和“按冷铁几何厚度直接取系数”的另一口径不能混用。', '冷铁布置、涂料、干燥和与冒口配合需在工艺/首件中验证。'],
  }, {
    title: 'Chill calculation',
    purpose: 'Estimates external/internal chill thickness and length from casting material, chill type, hot-spot wall and chill material, with failure warnings.',
    inputs: ['Casting material, chill type (external/internal), hot-spot wall T and chill material.'],
    steps: ['Choose casting material and chill type.', 'Enter hot-spot wall T and choose chill material.', 'Review thickness/length and warnings; check coating, the half-thickness rule and placement.'],
    results: ['External/internal chill thickness, reference length and applicability notes.', 'Warnings for >100 mm, coating layer, the half-thickness rule and related risks.'],
    notes: ['Thickness uses a material-combination empirical coefficient method; do not mix it with the direct geometric-thickness method.', 'Chill placement, coating, drying and interaction with the riser require process/first-article validation.'],
  }),

  T('sandbox', 'structure', '🏰', {
    title: '3D 砂型吃砂量',
    purpose: '面向 3D 打印砂型，按埋箱查表/裸浇原则估算吃砂量和砂型最小壁厚，并考虑静水压头。',
    inputs: ['造型方式、砂型最大轮廓尺寸、砂型重量、铸件高度、静水压头高度。'],
    steps: ['选择实际造型方式和砂型尺寸。', '填写砂型重量、铸件高度和压头。', '查看吃砂量、最小砂型壁厚和承重提示。'],
    results: ['吃砂量、砂型最小壁厚和承重/工艺提示。', '结果只针对 3D 打印砂型。'],
    notes: ['不要把本工具套到传统造型/湿型砂；传统砂型需用本厂工艺规范。', '打印砂型强度、树脂含量、固化/清粉和实际压头仍需首件验证。'],
  }, {
    title: '3D-printed sand mold clearance',
    purpose: 'For 3D-printed sand molds, estimates sand clearance and minimum mold wall from burial lookup/bare-pour principles, including hydrostatic head.',
    inputs: ['Molding method, maximum mold contour, mold weight, casting height and hydrostatic head.'],
    steps: ['Choose the actual method and mold size.', 'Enter mold weight, casting height and head.', 'Review sand clearance, minimum wall and load-bearing notes.'],
    results: ['Sand clearance, minimum mold wall and load/process notes.', 'Applies to 3D-printed sand molds only.'],
    notes: ['Do not apply to conventional green-sand molding; follow plant standards instead.', 'Printed-mold strength, resin content, curing/cleaning and actual head still require first-article validation.'],
  }),

  T('castability', 'structure', '🏰', {
    title: '铸件结构工艺性',
    purpose: '按材质、尺寸、批量和结构输入，查最小壁厚、临界壁厚、铸造圆角、拔模斜度和最小铸孔等工艺性参考。',
    inputs: ['材质、铸件最大轮廓尺寸。', '两相连壁各自厚度（算圆角，自动取均值）、生产批量、起模面高度。'],
    steps: ['选择材质并填写最大轮廓尺寸。', '填写相连壁厚、批量和起模面高度。', '查看各项工艺性建议和适用说明。'],
    results: ['最小壁厚、临界壁厚、圆角、拔模斜度、最小铸孔等参考值。', '提示哪些值是结构建议、哪些受材质/批量影响。'],
    notes: ['这些是结构工艺性参考，不等于对所有结构、浇注方法和质量等级都成立。', '关键结构、密封面、加工面和特殊合金需结合标准/首件与工艺评审。'],
  }, {
    title: 'Casting structure processability',
    purpose: 'Looks up minimum wall, critical wall, casting fillet, draft and minimum cast hole references from material, size, batch and structure inputs.',
    inputs: ['Material and maximum casting contour.', 'Two adjacent wall thicknesses (for fillet, mean used), production batch and draft height.'],
    steps: ['Choose material and maximum contour.', 'Enter adjacent wall thicknesses, batch and draft height.', 'Review the processability recommendations and applicability notes.'],
    results: ['Minimum/critical wall, fillet, draft and minimum cast-hole references.', 'Notes on which values are structural recommendations and which depend on material/batch.'],
    notes: ['These are structure-processability references, not universal for every geometry, pouring method or quality grade.', 'Critical structures, sealing/machined faces and special alloys need standards, first articles and process review.'],
  }),

  T('principles', 'method', '🧭', {
    title: '铸造原则 · Campbell 十规则',
    purpose: '按金属液质量、充型、凝固、冷却四阶段展示 Campbell 十规则的机理、关键参数、违反后果和检查点，用于工艺评审和培训。',
    inputs: ['本页为展示型内容，没有计算输入。'],
    steps: ['展开感兴趣的规则。', '按“机理—参数—后果—检查点”阅读。', '把检查点带回具体工艺/缺陷分析。'],
    results: ['十规则的结构化说明和检查要点。', '它是工程原则/知识参考，不是自动判定表。'],
    notes: ['规则来自 Campbell 方法论；具体参数和适用性需结合材料、铸型和生产经验。', '不要把它当成替代工艺设计或缺陷诊断的唯一依据。'],
  }, {
    title: 'Casting principles · Campbell’s ten rules',
    purpose: 'Presents Campbell’s ten rules across metal quality, filling, solidification and cooling, with mechanism, key parameters, consequences and check points for process review and training.',
    inputs: ['Display-only page; no calculation input.'],
    steps: ['Expand the rule you need.', 'Read mechanism → parameters → consequences → check points.', 'Take the check points back to the actual process or defect analysis.'],
    results: ['Structured explanations and check points for the ten rules.', 'An engineering-principles reference, not an automatic decision table.'],
    notes: ['Rules follow Campbell’s methodology; parameters and applicability depend on material, mold and plant practice.', 'They do not replace process design or defect diagnosis.'],
  }),

  T('ct', 'dim', '📐', {
    title: '尺寸公差 CT 查询',
    purpose: '按 GB/T 42124.3-2025 查询铸件尺寸公差和壁厚公差；可按图纸 CT 等级查表，也可按方法×材质查推荐等级。',
    inputs: ['基本尺寸（毛坯，mm）、CT 等级（按图纸标注；未标可用推荐）。', '是否为壁厚（壁厚粗一级）、铸造方法/材质（用于推荐）。'],
    steps: ['图纸已标 CT：直接选等级，填基本尺寸。', '未标：选择方法和材质，查看推荐区间并点“填入推荐”。', '如查的是壁厚，选择“是（粗一级）”，查看壁厚公差。'],
    results: ['尺寸公差总值、对称上下偏差；壁厚公差（如适用）。', '标准/等级和尺寸档说明；无表值时明确提示。'],
    notes: ['公差对称分布，错型值须在公差内，不含拔模斜度。', '小尺寸、超表尺寸或高档位无表值需按图纸/协议个别标注。', '本工具数值表按 GB/T 42124.3-2025；正式引用请核对标准原文。'],
  }, {
    title: 'Dimensional tolerance CT lookup',
    purpose: 'Looks up casting dimensional and wall-thickness tolerances to GB/T 42124.3-2025, either by drawing CT grade or by method × material recommendation.',
    inputs: ['Basic size (blank, mm), CT grade (drawing; use recommendation if unmarked).', 'Whether it is a wall (one grade coarser), and casting method/material for the recommendation.'],
    steps: ['If the drawing specifies CT, select it and enter the basic size.', 'If not, choose method and material, review the recommended range and click “use recommendation”.', 'For a wall, choose “yes (one grade coarser)” and review the wall tolerance.'],
    results: ['Total dimensional tolerance and symmetric upper/lower deviations; wall tolerance where applicable.', 'Standard/grade and size-range notes; a clear message when no table value exists.'],
    notes: ['Tolerances are symmetric; mismatch must stay within the tolerance and draft is not included.', 'Small, over-table or unavailable high-grade values require a drawing/agreement note.', 'The table follows GB/T 42124.3-2025; verify the standard for formal citation.'],
  }),

  T('defect_finder', 'method', '🩹', {
    title: '缺陷查找',
    purpose: '按缺陷名、俗称、症状、材质或 GB/T 5611 八大类查找缺陷卡片，查看特征、原因、对策、检验和相关标准/工具。',
    inputs: ['搜索词（缺陷名/俗称/症状），或材质过滤、分类过滤。'],
    steps: ['输入症状或选择材质/分类。', '在命中列表中打开缺陷卡片。', '按“原因—对策—检验—相关标准/工具”核查实际工艺。'],
    results: ['命中的缺陷条目、特征、原因、对策、检验方法和相关标准/工具。', '每条知识卡带来源与可信度标记。'],
    notes: ['缺陷判断需要现场观察、解剖/探伤和工艺数据；本工具只提供排查线索。', '知识卡引用出版物，正式使用请核对原书出处。'],
  }, {
    title: 'Defect Finder',
    purpose: 'Find defect cards by name, shop-floor alias, symptom, material or the eight GB/T 5611 categories; review features, causes, remedies, inspection and related standards/tools.',
    inputs: ['Search text (defect name/alias/symptom), or material/category filters.'],
    steps: ['Enter a symptom or choose material/category.', 'Open a matching defect card.', 'Check cause → remedy → inspection → related standards/tools against the actual process.'],
    results: ['Matching defects with features, causes, remedies, inspection and related standards/tools.', 'Each knowledge card carries its source and confidence mark.'],
    notes: ['Defect judgement needs shop observation, sectioning/NDT and process data; this tool provides investigation leads only.', 'Cards cite publications; verify the original source for formal use.'],
  }),

  T('charge', 'melt', '🏭', {
    title: '熔炼加料计算',
    purpose: '选牌号后自动给出炉料配比，并实时平衡 C/Si/Mn/P/S 成分，给出补料建议；球铁同时计算球化剂/孕育剂带入。',
    inputs: ['材质牌号、铁液总重。', '生铁/废钢/回炉料比例或用量、增碳剂/硅铁/锰铁用量与吸收率。', '球铁：球化剂、孕育剂类型、加入量和 Mg/RE/Si 吸收率。'],
    steps: ['选牌号并填铁液总重。', '调整炉料配比和合金加入量；吸收率按本厂实际修正。', '查看成分平衡中“目标/计算/差额/补料建议”。', '生成计算记录供配料单使用。'],
    results: ['炉料配比、成分平衡（目标 vs 计算 vs 差额）、补料建议。', '球铁额外显示球化/孕育带入的 Si 等。'],
    notes: ['吸收率默认值来自手册/企业口径，必须按本厂炉况、炉料和操作修正。', 'CE 与成分按当前牌号目标计算，不替代炉前分析。', '本工具不包含自动上传或云端配料记录。'],
  }, {
    title: 'Charge makeup',
    purpose: 'Selects a grade and builds a charge mix, balances C/Si/Mn/P/S in real time and gives makeup suggestions; for ductile iron it also accounts for nodulariser/inoculant carry-over.',
    inputs: ['Grade and total liquid iron weight.', 'Pig iron/scrap/returns proportions or amounts; carburiser/ferrosilicon/ferromanganese amounts and absorption.', 'Ductile iron: nodulariser/inoculant type, addition and Mg/RE/Si absorption.'],
    steps: ['Choose the grade and enter total liquid iron weight.', 'Adjust charge proportions and alloy additions; set absorption to plant actuals.', 'Review target/calculated/difference and makeup suggestions.', 'Generate a calculation record for the charge sheet.'],
    results: ['Charge mix, composition balance (target vs calculated vs difference) and makeup suggestions.', 'For ductile iron, Si and other carry-over from nodularisation/inoculation.'],
    notes: ['Default absorption values are handbook/plant references and must be adjusted to furnace, charge and practice.', 'CE and composition follow the selected grade target; they do not replace furnace analysis.', 'No automatic upload or cloud charge record.'],
  }),

  T('shakeout', 'feed', '⏱️', {
    title: '开箱时间',
    purpose: '按材质、重量、壁厚、造型方式、风险和是否热时效，给出型内冷却时间范围和开箱温度目标，并提示冷裂/热裂风险。',
    inputs: ['材质、铸件重量、壁厚。', '造型方式（流水线/地面）、铸件风险、重要性、是否热时效、开箱温度目标（可改）。'],
    steps: ['填写材质、重量、壁厚和实际造型方式。', '选择风险和重要性；热时效按实际是否入炉退火选择。', '查看冷却时间、开箱温度和风险明细；重要件建议埋热电偶实测。'],
    results: ['型内冷却时间范围、开箱温度目标、调整明细和风险提示。', '结果来自经验表+调整系数，不是材料标准。'],
    notes: ['冷却时间/开箱温度是行业经验表，须按本厂砂型、环境、铸件和首件实测修正。', '热裂/冷裂机理不同；红热打箱只对特定工艺/铜合金有特例，不能当通用做法。'],
  }, {
    title: 'Shakeout time',
    purpose: 'Estimates in-mold cooling range and shakeout temperature target by material, weight, wall, molding mode, risk and heat treatment, with cold-/hot-crack warnings.',
    inputs: ['Material, casting weight and wall thickness.', 'Molding mode (line/floor), casting risk, importance, heat treatment and target shakeout temperature (editable).'],
    steps: ['Enter material, weight, wall and actual molding mode.', 'Choose risk and importance; set heat treatment according to whether the casting goes to a furnace.', 'Review cooling time, shakeout temperature and risks; for critical parts use thermocouples.'],
    results: ['In-mold cooling range, shakeout temperature target, adjustment details and risk notes.', 'Based on empirical tables plus adjustment factors, not a material standard.'],
    notes: ['Cooling/shakeout values are empirical and must be adjusted to plant sand, environment, casting and first article.', 'Hot-crack and cold-crack mechanisms differ; red-hot shakeout is a special process for particular cases, not a general rule.'],
  }),
];

export const GUIDE_TOPICS = [...GUIDE_CORE_TOPICS, ...TOOL_TOPICS];
export const GUIDE_BY_ID = Object.fromEntries(GUIDE_TOPICS.map(t => [t.id, t]));
