// ============================================================
// 使用指南内容（PHASE V2.1-P1）
// 每条主题只描述当前实际界面/结果；不新增工程参数、公式或阈值。
// 正文按 zh / en 成对维护；guide.js 只负责渲染，不参与计算。
// ============================================================

export const GUIDE_GROUPS = [
  { id: 'start', title: { zh: '开始使用', en: 'Getting started' } },
  { id: 'pouring', title: { zh: '浇注系统', en: 'Pouring system' } },
  { id: 'feed', title: { zh: '补缩与凝固', en: 'Feeding & solidification' } },
  { id: 'dim', title: { zh: '尺寸与加工', en: 'Dimensions & machining' } },
  { id: 'structure', title: { zh: '结构与成型', en: 'Structure & molding' } },
  { id: 'melt', title: { zh: '熔炼与经济性', en: 'Melting & yield' } },
  { id: 'method', title: { zh: '方法与诊断', en: 'Methods & diagnosis' } },
];

const T = (id, group, icon, zh, en) => ({ id, group, icon, zh, en });

export const GUIDE_TOPICS = [
  T('overview', 'start', '🧭', {
    title: '产品总览与使用边界',
    purpose: 'Casting Toolbox 是一个免费、开源、轻量化的铸造工程辅助工具，目标是在 Excel 和大型铸造仿真软件之间，提供日常工艺计算、几何辅助分析和可追溯的工程参考。它不是 CAE 软件，不会自动完成全套铸造工艺设计。',
    inputs: ['本页无计算输入。', '先在左侧选择“计算工具”做单项计算，或进入“工艺设计中心”导入 STL 做流程化分析。'],
    steps: ['需要单个公式/查表：从「计算工具」进入对应工具。', '需要分析铸件几何与热结：进入「工艺设计中心」。', '遇到缺陷：用「缺陷查找」或搜索知识库。'],
    results: ['每个工具的输出只对应它声明的输入与假设。', '自动值、经验值和用户输入会用来源徽章区分；结果页通常会给出依据/注意事项。'],
    notes: ['所有计算都在本地浏览器或本机运行；本阶段没有账号、云端或自动上传。', '结果是工程辅助参考，最终工艺必须结合实际生产条件、材料批次、设备和首件验证。', '不同工具可能采用不同方法，不能把多个工具的数值跨方法拼成一套未经验证的“标准答案”。'],
  }, {
    title: 'Overview and scope',
    purpose: 'Casting Toolbox is a free, open-source, lightweight casting-engineering aid. It sits between spreadsheets and full casting simulation: everyday calculations, geometry-assisted analysis and traceable engineering references. It is not a CAE package and does not automatically complete a whole process design.',
    inputs: ['No calculation input on this page.', 'Choose “Calculators” for a single calculation, or open “Process Design Center” to import an STL and follow the workflow.'],
    steps: ['For a single formula or lookup, open the matching calculator.', 'For geometry and hotspot analysis, open the Process Design Center.', 'For a defect, use Defect Finder or the knowledge search.'],
    results: ['Each tool reports results for the inputs and assumptions it actually uses.', 'Automatic values, empirical values and user inputs are marked with source badges; the result area usually points to its basis and cautions.'],
    notes: ['Calculations run locally in the browser or on this machine; this release has no account, cloud storage or automatic upload.', 'Results are engineering aids. Final decisions require production conditions, material batches, equipment and first-article validation.', 'Different tools may use different methods; do not combine their numbers into an unverified “standard answer”.'],
  }),

  T('designCenter', 'start', '◎', {
    title: '工艺设计中心：完整流程',
    purpose: '把 STL 铸件从几何分析、热结识别、冒口设计、浇注系统到结果保存串成一条可追踪的流程。它帮助工程师快速得到起步方案和需要复核的点，不替代工艺员的最终判断。',
    inputs: ['一个铸件 STL（二进制或 ASCII；本地解析）。', '材料大类、模型单位、毛坯重量等分析条件。', '按实际工艺补充/确认冒口形状、H/D、浇注位置、RH、比例、型腔数等参数。'],
    steps: ['导入 STL：拖入或选择文件；查看三角面、包围尺寸和网格校验提示。', '查看模型与几何：主体壁厚、最大壁厚、体积、重量、模型状态。', '确认分析条件：材料大类、单位、毛坯重量；材料不能由 STL 自动识别，必须选择。', '检查热结：查看热点数量、最大热结 Mc、来源和采样提示；需要时在冒口设计里勾选/修改热结 Mc。', '冒口设计：选择形状和 H/D，查看推荐尺寸、实际模数、可补缩量和校核；旧整件体积字段只作诊断参考。', '浇注系统：填写/确认浇注位置、Ho、ph、RH、比例和生产条件，查看浇注时间、阻流面积、浇道尺寸、速度与排气。', '查看结果：在结果页检查各模块的状态、来源和注意事项；参数改动后结果会标记为过期，需要重新分析。', '保存与复用：保存只写参数，不自动分析；需要更新结果时点顶部「分析并查看结果」。'],
    results: ['热结：V3 检出的局部模数峰值 Mc、位置、区域体积和置信度；没有可靠结果时会明确阻断，不猜默认 Mc。', '冒口：当前推荐尺寸由目标模数 Mr=1.2×Mc 反求；旧整件体积校核保留为内部诊断，不参与尺寸。', '浇注：Dietert 浇注时间、奥赞阻流面积、直/横/内浇道尺寸、速度/排气校核；均为工程方法结果。', '结果页会保留参数来源、未保存/过期状态和失败原因；几何与自动值可重新分析。'],
    notes: ['设计中心当前不自动完成全部结构工艺性判断，也不自动决定“是否免冒口”；可配合独立的结构工艺性、冷铁、开箱等计算器。', '热结分析基于体素/距离场采样；薄壁、复杂结构或大模型可能欠采样，界面会显示提示，必须阅读。', '热结位置通常是区域代表点，不等于峰值点；需要人工核对热节壁厚和补缩条件。', 'STL 分析只给几何，不给材料、浇注系统、铸型刚性、孕育或生产缺陷；这些必须由工程师补充。', '本阶段没有自动上传、账号或云端存储；模型和参数保留在本机。'],
  }, {
    title: 'Process Design Center: complete workflow',
    purpose: 'Links an STL casting from geometry analysis and hotspot detection through riser and gating design to saved results, with traceable sources. It gives a starting point and items to review; it does not replace the process engineer.',
    inputs: ['One casting STL (binary or ASCII; parsed locally).', 'Material family, model unit and blank weight (analysis conditions).', 'Confirm/supply riser shape, H/D, pouring position, RH, ratio and cavity count as required by the actual process.'],
    steps: ['Import STL: drag or choose a file; check triangle count, envelope and mesh validation messages.', 'Review the model and geometry: body wall, maximum wall, volume, weight and model status.', 'Confirm analysis conditions: material family, unit and blank weight. The material cannot be inferred from STL and must be selected.', 'Review hotspots: count, maximum hotspot Mc, source and sampling warning. Select/edit hotspot Mc in riser design when needed.', 'Riser design: choose shape and H/D; review recommended size, actual modulus, available feed volume and checks. The old whole-casting volume field is diagnostic only.', 'Gating: confirm pouring position, Ho, ph, RH, ratio and production conditions; review pouring time, choke area, runner/ingate sizes, velocity and venting.', 'Review results: check module status, sources and cautions. After parameter changes, results are marked stale and must be re-analysed.', 'Save and reuse: Save writes parameters only, not a new analysis. Use “Analyse and view results” to update.'],
    results: ['Hotspots: V3 local peak modulus Mc, position, region volume and confidence. When no reliable result exists the automatic path is blocked rather than guessing a default Mc.', 'Riser: current recommended size is solved from the target modulus Mr = 1.2 × Mc. The old whole-casting volume check remains internal diagnostic and does not size the riser.', 'Gating: Dietert pouring time, Osann choke area, sprue/runner/ingate sizes and velocity/venting checks; engineering-method outputs.', 'The result view keeps parameter sources, unsaved/stale state and failure reasons; geometry and automatic values can be re-analysed.'],
    notes: ['The Design Center does not automatically complete every processability decision or decide “no riser”. Use the standalone structure, chill and shakeout calculators alongside it.', 'Hotspot analysis uses voxel/distance-field sampling. Thin features, complex structures or large models may be under-sampled; read the warning.', 'A hotspot position is usually a representative region point, not the peak point. Check the local section and feeding conditions manually.', 'STL gives geometry only: not material, gating practice, mold rigidity, inoculation or production defects. The engineer must supply these.', 'This release has no automatic upload, account or cloud storage; models and parameters stay on this machine.'],
  }),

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
    notes: ['Formulas and sources are in “Basis and notes”. Some velocity/filter data are plant experience references, not a universal standard.', 'This is a separate method from the Campbell quick calculator and the vertical molding-line calculator; do not mix their dimensions.', 'Real production also depends on the flask, pouring machine, ingate location, metal cleanliness and first-article validation.'],
  }),

  T('campbell_gating', 'pouring', '🌿', {
    title: 'Campbell 浇注系统速算',
    purpose: '快速估算内浇口面积，给出固定 1:1:4 的直浇道/横浇道参考尺寸；用于早期方案，不是完整设计器。',
    inputs: ['材料、单件重量（不含浇冒系统）、平均壁厚、一模件数、单件物理内浇口数。', '内浇口厚度、横浇道高度可在结果区修改。'],
    steps: ['填材料、重量、壁厚、件数、口数。', '看设计流量、总内浇口面积、设计速度和尺寸。', '按实际模具改厚度/高度，再看尺寸与速度。', '结果作为方案起点，试浇或常规计算复核。'],
    results: ['设计流量（平均×1.95）、总内浇口面积、单口面积。', '直浇道/横浇道目标与实际尺寸；基础比例 1:1:4，实际取整比例另列。', '设计速度与限值；平均速度仅参考。'],
    notes: ['500/1000 为工程经验规则；速度限值来源不同（项目/Campbell/算例/参考），不是统一标准。', '物理口数只分配单口面积；20%弯角补偿默认关闭。', '5mm 取整会使实际比例偏离 1:1:4；直浇道高度/锥度需按布置确定。', '不要与常规浇注系统或垂直造型线计算器结果混拼。'],
  }, {
    title: 'Campbell gating quick calculator',
    purpose: 'Quick estimate of ingate area and fixed 1:1:4 sprue/runner reference sizes for early concept work; not a full gating designer.',
    inputs: ['Material, casting weight per part (excluding gating/risers), average wall thickness, cavities per mold, physical ingates per part.', 'Ingate thickness and runner height can be edited in the results area.'],
    steps: ['Enter material, weight, wall thickness, cavity count and ingate count.', 'Review design flow, total ingate area, design velocity and sizes.', 'Adjust thickness/height to the actual mold and recheck sizes and velocity.', 'Use as a starting point; verify by trial pour or a conventional calculator.'],
    results: ['Design flow (average × 1.95), total ingate area, single-gate area.', 'Sprue/runner target and actual sizes; base ratio 1:1:4, actual rounded ratio shown separately.', 'Design velocity and limit; average velocity is reference only.'],
    notes: ['500/1000 is an empirical rule; velocity limits come from different sources (project/Campbell/example/reference), not one standard.', 'Physical gate count only splits the single-gate area; the 20% bend compensation is off by default.', '5 mm rounding makes the actual ratio differ from 1:1:4; sprue height/taper depend on layout.', 'Do not mix with conventional gating or vertical molding-line results.'],
  }),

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
    notes: ['当前尺寸由 Mr=1.2Mc 反求；旧整件体积校核不参与尺寸。', '1.2 是模数设计比例，不是通用工程常数；结果需结合热节位置、补缩通道、铸型、压力和材料工艺复核。', '灰铁的石墨化膨胀等提示只作知识提醒，不自动取消冒口。'],
  }, {
    title: 'Riser design',
    purpose: 'Uses hotspot modulus Mc and riser shape to give riser dimensions, actual modulus, available feed volume, neck size and checks. A modulus-method starting tool, not an automatic feeding expert system.',
    inputs: ['Material and casting weight (diagnostic input for the old whole-casting volume check).', 'Hotspot modulus Mc: direct input, hot-spot diameter d/2, plate wall t/2, or hot-spot V/A.', 'Riser shape, H/D (insulated is a view-level empirical estimate); efficiency uses the current shape-based algorithm coefficient.'],
    steps: ['Confirm the source and unit of Mc (mm).', 'Select the shape and H/D that match the actual process; a sphere has no independent H/D.', 'Review recommended D/H (or sphere diameter), Mr_target/Mr_act, Vr, effV, neck and checks.', 'Read the basis and old whole-casting volume reference, but do not treat diagnostic fields as sizing constraints.'],
    results: ['Recommended riser D/H (or sphere diameter), Mr_target = 1.2 Mc, actual modulus, Vr, effV and d_neck.', 'Modulus pass/fail, old whole-casting volume reference and the shape/efficiency basis.'],
    notes: ['Current size is solved from Mr = 1.2 Mc; the old whole-casting volume check does not size the riser.', '1.2 is a modulus design ratio, not a universal engineering constant. Review hotspot location, feeding path, mold, pressure and material process.', 'Graphitisation notes for grey iron are knowledge reminders only; they never remove a riser automatically.'],
  }),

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
    notes: ['依据 GB/T 42124.3-2025 的余量体系；不要把等级当成加工标准或唯一余量。', '大件、变形敏感件和关键加工面应结合工艺/首件调整。'],
  }, {
    title: 'Machining allowance',
    purpose: 'Looks up a recommended RMAG grade and single-side machining allowance from casting method, material and final maximum contour, with top/bottom face notes.',
    inputs: ['Casting method, material and final maximum contour after machining (mm).'],
    steps: ['Choose the actual casting method and material.', 'Enter the final maximum contour.', 'Review the RMAG grade, allowance range and top/bottom face notes.'],
    results: ['Recommended RMAG grade and single-side allowance range (mm); top/bottom face grading.', 'The grade is a recommendation; actual allowance also depends on the machined face, setup and distortion.'],
    notes: ['Based on the GB/T 42124.3-2025 allowance system; a grade is not a machining standard or a universal allowance.', 'Large, distortion-sensitive or critical faces require process/first-article adjustment.'],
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

export const GUIDE_BY_ID = Object.fromEntries(GUIDE_TOPICS.map(t => [t.id, t]));
