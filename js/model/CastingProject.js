// ============================================================
// CastingProject · 统一项目数据模型（命令3 第10/26/27节）
// 所有计算器从这个模型读参数，计算结果写回模型。
// 每个参数携带来源元数据：{v, src, conf, editable} —— 可解释、可追溯。
// 内存单例 + localStorage 持久化 + onChange 订阅（沿用 context.js 模式）。
// 第一阶段只建实际用到的子结构，其余（Mold/Pattern/Cooling/Melting/Shakeout）按需扩展。
// ============================================================

const KEY = 'ct-project';
const LISTENERS = new Set();

/* ---- 参数来源枚举（命令3 第27节） ---- */
export const SRC = {
  STL_GEOMETRY_ANALYSIS: 'STL_GEOMETRY_ANALYSIS', // 从 STL 自动提取
  DERIVED: 'DERIVED',                 // 从已有参数计算推导
  USER_INPUT: 'USER_INPUT',           // 用户直接输入
  USER_OVERRIDE: 'USER_OVERRIDE',     // 用户修改了自动值
  SCENARIO: 'SCENARIO',               // 来自生产场景预填
  DEFAULT: 'DEFAULT',                 // 系统默认值
  CALC_RESULT: 'CALC_RESULT',         // 计算器计算结果
};

/* ---- 置信度 ---- */
export const CONF = { HIGH: 'high', MEDIUM: 'medium', LOW: 'low', USER_CONFIRMED: 'user_confirmed' };

/** 创建参数：v=值，src=来源，conf=置信度，editable=是否允许用户修改 */
export function P(v, src = SRC.DEFAULT, conf = CONF.MEDIUM, editable = true) {
  return { v, src, conf, editable };
}

/* ---- 项目默认结构（参数均为 P() 对象；聚合结果用裸对象） ---- */
export function defaultProject() {
  return {
    meta: {
      name: '', createdAt: '', updatedAt: '',
      stlSession: P(null, SRC.DEFAULT, CONF.LOW, false),   // {fingerprint, fileName, importedAt}（18.txt 会话绑定）
    },
    geometry: {
      valid: P(false, SRC.DEFAULT, CONF.LOW, false),
      // PHASE 28.5（42.txt 五）：结构化几何状态（VALID/WARNING/INVALID）——valid 是布尔门禁，
      //   geomStatus 是结构化状态（WARNING=可继续但体积仅供参考），两者同源派生不重复语义。
      geomStatus: P('VALID', SRC.DEFAULT, CONF.LOW, false),
      triCount: P(0, SRC.DEFAULT, CONF.LOW, false),
      unit: P('mm', SRC.USER_INPUT, CONF.USER_CONFIRMED, true),   // STL 无单位，导入时确认
      size: P([0, 0, 0], SRC.DEFAULT, CONF.LOW, false),            // X/Y/Z mm
      bounds: P(null, SRC.DEFAULT, CONF.LOW, false),
      center: P(null, SRC.DEFAULT, CONF.LOW, false),
      volumeCm3: P(0, SRC.DEFAULT, CONF.LOW, true),                // 体积 cm³（自动计算，可改）
      areaCm2: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 表面积 cm²
      // PHASE 28.3-A canonical：重量三语义拆分（禁止 weightKg 混用）
      netWeightKg: P(0, SRC.DEFAULT, CONF.LOW, true),              // 净重（STL 体积×固态密度 派生，可改；仅展示/校准）
      blankWeightKg: P(0, SRC.DEFAULT, CONF.LOW, true),            // 毛坯重（含加工余量，用户可改；gating/yield/riser/sandbox/shakeout 统一口径）
      wallMax: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 最大壁厚 mm
      wallAvg: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 平均壁厚 mm
      wallHist: P([], SRC.DEFAULT, CONF.LOW, false),               // 壁厚分布直方图
      meshIssues: P([], SRC.DEFAULT, CONF.LOW, false),             // Geometry Validation 问题清单
    },
    material: {
      family: P('', SRC.DEFAULT, CONF.LOW, true),                  // 材料大类 灰铁/球铁/铸钢/铝合金/铜合金
      grade: P('', SRC.DEFAULT, CONF.LOW, true),                   // 牌号（如 QT500-7）
      // PHASE 28.3-A canonical：密度双语义拆分（禁止一个 density 同时代表液态/固态）
      liquidDensity: P(7.0, SRC.SCENARIO, CONF.MEDIUM, true),      // 液态密度 g/cm³（gating 用，材料表自动）
      solidDensity: P(7.0, SRC.SCENARIO, CONF.MEDIUM, true),       // 固态密度 g/cm³（净重计算/riser 体积换算用）
      pourTemp: P('', SRC.DEFAULT, CONF.LOW, true),                // 浇注温度 ℃
      linearShrinkage: P('', SRC.DEFAULT, CONF.LOW, true),         // 线收缩率
      yieldMin: P(65, SRC.DEFAULT, CONF.MEDIUM, true),             // 出品率区间（材料推荐）
      yieldMax: P(85, SRC.DEFAULT, CONF.MEDIUM, true),
      yieldSug: P(80, SRC.DEFAULT, CONF.MEDIUM, true),   // 灰铁默认（V2.3.0 任务343：75→80；其余材料见 calcs/gating.js）
    },
    production: {
      qty: P(1000, SRC.USER_INPUT, CONF.USER_CONFIRMED, true),     // 目标产量 件
      cavities: P(1, SRC.USER_INPUT, CONF.USER_CONFIRMED, true),   // 一模件数
      ingateN: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 内浇道个数（0=按推荐自动 2~3）
      // PHASE 80（79.txt 追问）：横浇道条数——与内浇道同级，结果页 ③ 可直接改（0=用默认 2 条）
      runnerN: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 横浇道条数（矩形）
      // 164.txt 五：三种梯形正式接入后的条数。与矩形条数分开保存，切换截面时不互相重置。
      trapezoidN: P(1, SRC.DEFAULT, CONF.LOW, true),               // 梯形横浇道条数（默认 1）
      line: P('不指定', SRC.DEFAULT, CONF.LOW, true),               // 造型线
      prod: P('不指定', SRC.DEFAULT, CONF.LOW, true),               // 生产方式
      method: P('不指定', SRC.DEFAULT, CONF.LOW, true),             // 铸造方法
    },
    process: {
      pourPos: P('顶注', SRC.DEFAULT, CONF.LOW, true),              // 浇注方向
      wallUsed: P(0, SRC.DEFAULT, CONF.LOW, true),                  // 浇注时间用主壁厚（自动=wallAvg 可改）
      // PHASE 28.3-A canonical：mcUsed 双语义拆分（热结模数 vs 壁厚/2）
      mcHotspot: P(0, SRC.DEFAULT, CONF.LOW, true),                 // 热结模数 Mc（STL 热结自动；NO_HOTSPOT 时仅接受人工输入）
      wallHot: P(0, SRC.DEFAULT, CONF.LOW, true),                   // 壁厚/结构参考 = 主体壁厚/2（chill T=2×wallHot；299 起不再作为 riser 自动 Mc）
      // R6-S3.1：**RH = 冒口顶面高出铸件顶面的距离**（浇注系统几何量），不是冒口自身总高 H。
      //   由用户按实际冒口位置指定；riser 计算不再自动回写该字段。
      riserHeight: P(0, SRC.DEFAULT, CONF.LOW, true),
      // PHASE 71.7（77.txt 二）：冒口热结选择——[{id, mc}]，空 = 自动（最大设计 Mc 的热结；301 A1）
      hsPick: P([], SRC.DEFAULT, CONF.LOW, true),                   // 用户勾选的热结 + 各自 Mc（弹窗改值）
      // PHASE 71.7（77.txt 六）：内浇道厚度/个数（推荐 = 主体壁厚÷3 / 2~3 个；0=按推荐自动）
      gateThk: P(0, SRC.DEFAULT, CONF.LOW, true),                   // 内浇道厚度 mm
      // PHASE 80（79.txt 追问）：横浇道厚度——同上，0 = 用工具既有默认 25 mm
      runnerThk: P(0, SRC.DEFAULT, CONF.LOW, true),                 // 横浇道厚度 mm
      // 164.txt 五：横浇道截面。'' = 自动（开放式→扁梯形 / 封闭式→高梯形 / 其它→标准梯形）；
      // 用户手动选择后保存具体键，后续结果重建不再自动覆盖。
      runnerSection: P('', SRC.DEFAULT, CONF.LOW, true),            // rect / standard / flat / tall
      // PHASE 78（78.txt 二/三/八）：三项用户可选的工艺设计口径（默认值=工程常用档）
      ratioKey: P('', SRC.DEFAULT, CONF.LOW, true),                 // 浇注系统比例预设（'' = 自动推荐；'__custom' = 自定义比例）
      // V2.3.0（330.txt 功能 B）：自定义比例三项（仅 ratioKey === '__custom' 时参与计算；默认 1 : 2 : 2）
      ratioCustomS: P(1, SRC.DEFAULT, CONF.LOW, true),              // 自定义比例 S直（直浇道，正数）
      ratioCustomR: P(2, SRC.DEFAULT, CONF.LOW, true),              // 自定义比例 S横（横浇道，正数）
      ratioCustomG: P(2, SRC.DEFAULT, CONF.LOW, true),              // 自定义比例 S内（内浇口，正数）
      // V2.3.0（330.txt 功能 A）：经典浇注系统是否使用过滤网（false=不使用，保持既有结果；true → runGating 内 fv −0.1）
      filterUsed: P(false, SRC.DEFAULT, CONF.LOW, true),
      // V2.3.0（332.txt C阶段）：浇注系统计算模式——默认经典（老项目/历史数据缺省即经典）；
      //   'classic' = 既有经典计算链（逐字段不变）；'campbell' = Campbell 简化速算（独立结果，不混经典账本）。
      gatingMode: P('classic', SRC.DEFAULT, CONF.LOW, true),
      // V2.3.0（332.txt C2）：Campbell 专属参数（在结果页「Campbell浇注系统设计」调整）；
      //   campbellGateCount = 单件物理内浇口数（个/件，非直浇道数、非整模总数；默认 4）；
      //   campbellGateThk = 内浇口厚度 mm（0=自动 max(3, 局部壁厚/2)；手填 ≥3 且 ≤200）。
      campbellGateCount: P(4, SRC.DEFAULT, CONF.LOW, true),
      campbellGateThk: P(0, SRC.DEFAULT, CONF.LOW, true),        // 0=自动 max(3, 局部壁厚/2)；手填需 ≥3 且 ≤200 mm
      campbellRunnerH: P(0, SRC.DEFAULT, CONF.LOW, true),        // 旧字段保留（兼容旧项目）；新几何横浇道为扁梯形/圆形，不再使用
      // V2.3.0（任务343）：Campbell 新算法参数
      campbellProductRatio: P(0, SRC.DEFAULT, CONF.LOW, true),   // 产品重量占比 %；0=材料默认（80/70/70/67/63）；1~100 为用户值（方式B）
      campbellWeightMode: P('actual', SRC.DEFAULT, CONF.LOW, true), // 总重计算方式：'actual'=方式A 按已设计冒口实际重量（默认）；'ratio'=方式B 按产品重量占比估算
      campbellSprueShape: P('slot', SRC.DEFAULT, CONF.LOW, true), // 直浇道形状：slot 长条形（默认，内部枚举保留）/ circle 圆形
      campbellRunnerShape: P('', SRC.DEFAULT, CONF.LOW, true),    // 横浇道形状：''=跟随直浇道；'flat'=扁梯形；'circle'=圆形
      campbellSprueAspect: P(4, SRC.DEFAULT, CONF.LOW, true),    // 已废弃：旧版宽厚比字段，保留仅为旧项目兼容；不读取/不校验/无 UI
      campbellSprueThk: P(0, SRC.DEFAULT, CONF.LOW, true),       // 长条形直浇道手动厚度 mm；0=自动内部4:1推荐；用户值须 ≥5 且 ≤上限；圆形忽略
      campbellLocalWall: P(0, SRC.DEFAULT, CONF.LOW, true),      // 内浇口连接处局部壁厚 mm；0(DEFAULT)=自动采用主体壁厚；用户显式0非法；换STL清空
      // V2.3.0（332.txt R阶段 / 344）：可选冒口体积校核输入——该冒口负责补缩区域的铸件毛坯体积 Vc（mm³）。
      //   单热节旧字段：0/空 = 不填写、不启用体积校核；多热节请用下方按 hsId 的 riserVcByHs；换 STL 清零。
      riserVolumeMm3: P(0, SRC.DEFAULT, CONF.LOW, true),
      // V2.3.0（任务344）：逐热节独立补缩体积 Vc（mm³），按稳定 hsId 关联：[{hsId, vcMm3}]。
      //   vcMm3 正数为用户输入；null 表示显式清空（压过旧单值回退）；不存在的 hsId = 未填写。换 STL 清零。
      riserVcByHs: P([], SRC.DEFAULT, CONF.LOW, true),
      riserShape: P('cyl', SRC.DEFAULT, CONF.LOW, true),            // 冒口形状（riser.RISER_SHAPES 键；默认圆柱形）
      // S5-05：冒口 H/D（高度/直径比）。默认 1.0，保持既有行为；球形不使用（H ≡ D）。
      hdRatio: P(1.0, SRC.DEFAULT, CONF.LOW, true),
      // PHASE 79（79.txt 四）：排气 = 用户定**直径**、系统按企业标准反算**孔数**
      //   （79.txt 原文："直径用户可以输入，默认 3，可以改成 2 或 1；数量根据总排气面积由系统自动生成"）
      ventD: P(3, SRC.DEFAULT, CONF.LOW, true),                     // 排气孔直径 mm（默认 3）
      chillT: P(0, SRC.DEFAULT, CONF.LOW, true),                    // 热节壁厚 T_hot mm（chill 独立输入；默认 2×热节模数 自动派生）
      // PHASE 28.3-B：gating 声明了 process.Ho/ph 但模型无字段 → 用户输入静默失败（set 返回 false）
      //   → calculate 永远用 fallback 150/100。补字段（默认 0=缺失→设计中心提示输入；未填时 calculate fallback 150/100 不变）。
      Ho: P(0, SRC.DEFAULT, CONF.LOW, true),                        // 内浇道至上箱面距离 mm
      ph: P(0, SRC.DEFAULT, CONF.LOW, true),                        // 铸件高度（浇注方向）mm
    },
    hotspots: {
      status: P('none', SRC.DEFAULT, CONF.LOW, false),              // none/ok/no_valid_hotspot
      reason: P('', SRC.DEFAULT, CONF.LOW, false),                  // NO_VALID_HOTSPOT 原因（命令3 第21节）
      items: P([], SRC.DEFAULT, CONF.LOW, false),                   // [{id, x,y,z, mc, vol, region, peaks[]}]
    },
    runner: { result: P(null, SRC.DEFAULT, CONF.LOW, false) },      // 浇注系统计算结果
    risers: { items: P([], SRC.DEFAULT, CONF.LOW, false) },         // 冒口建议（按热点/整体）
    yield: { result: P(null, SRC.DEFAULT, CONF.LOW, false) },       // 出品率结果
    results: { summary: P([], SRC.DEFAULT, CONF.LOW, false) },      // 结果中心汇总条目
  };
}

/**
 * PHASE 28.3-A 旧参数迁移（只拆分语义，不改变数值）：
 *   material.density  → liquidDensity/solidDensity（同值同 src）
 *   geometry.weightKg → netWeightKg/blankWeightKg（同值同 src）
 *   process.mcUsed    → mcHotspot/wallHot（同值同 src；riser/chill 消费逻辑等价，数值不变）
 * 迁移后旧字段从结构移除（defaultProject 无旧字段），get() 返回 null → 杜绝旧路径继续被使用。
 */
export function migrateProject(p) {
  if (!p || typeof p !== 'object') return defaultProject();   // 防御：空项目直接给默认骨架（不返回 null）
  const old = (path) => {
    let o = p;
    for (const k of path.split('.')) { if (o == null) return null; o = o[k]; }
    return o && typeof o === 'object' && 'v' in o ? o : null;
  };
  const dup = (dst, srcObj, srcKey) => {
    if (!srcObj) return;
    if (!dst[srcKey]) dst[srcKey] = { v: 0, src: SRC.DEFAULT, conf: CONF.LOW, editable: true };   // 目标字段缺失时创建（防御）
    const n = dst[srcKey];
    n.v = srcObj.v; n.src = srcObj.src; n.conf = srcObj.conf;
    if (srcObj.editable !== undefined) n.editable = srcObj.editable;
  };
  const src = old('material.density');
  if (src) { dup(p.material, src, 'liquidDensity'); dup(p.material, src, 'solidDensity'); delete p.material.density; }
  const wt = old('geometry.weightKg');
  if (wt) { dup(p.geometry, wt, 'netWeightKg'); dup(p.geometry, wt, 'blankWeightKg'); delete p.geometry.weightKg; }
  const mc = old('process.mcUsed');
  if (mc) { dup(p.process, mc, 'mcHotspot'); dup(p.process, mc, 'wallHot'); delete p.process.mcUsed; }
  /* R6-S3.1（154.txt §五.3）：旧版本把**冒口总高 H** 自动回写到 process.riserHeight，
     而该字段的真实语义是浇注系统的 RH（冒口顶面高出铸件顶面的距离）。两者只在
     “顶冒口直接坐在铸件顶面”时相等，不能继续把旧自动值当成用户指定的 RH 使用。
     ⇒ 载入旧项目时，仅清除 CALC_RESULT 来源的旧自动值；USER_INPUT / USER_OVERRIDE
     是用户明确指定的 RH，原样保留。 */
  const rh = old('process.riserHeight');
  if (rh && rh.src === SRC.CALC_RESULT) {
    rh.v = 0; rh.src = SRC.DEFAULT; rh.conf = CONF.LOW;
    delete rh.orig;
  }
  return p;
}

/**
 * PHASE 78 修复（78.txt 四·交互 Bug 根因）：**深合并恢复**。
 * 原先 `{ ...defaultProject(), ...saved }` 是顶层浅合并——持久化项目里的 `process` 子对象
 * 会整体替换默认值，于是**版本升级后新增的参数字段**（process.hsPick / gateThk /
 * production.ingateN / process.riserShape …）在旧项目上根本不存在：
 *   get(path) → null → set(path, …) 直接 return false（静默失败）
 *   → UI 写不进去、勾选框不打勾、内浇道厚度改了没反应（用户实测："点确认后前面的选项不打对号"）。
 * 规则：以 defaultProject 为骨架，持久化值覆盖同名字段；两侧同为**普通对象**才递归下降，
 *   参数对象（含 v 的 {v,src,conf,editable}）与数组**整体覆盖**，不做深挖（保护参数语义）。
 */
const isParamObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o) && 'v' in o;
export function mergeDeep(base, saved) {
  // 无存档（首次运行 / localStorage 为空）→ 直接用默认骨架。
  //   注意 null 与 undefined 都必须回落到 base：早期写成 `saved === undefined ? base : saved`
  //   会让首次运行得到 project = null → get() 恒 null → 全站静默失效（实测踩坑）。
  if (saved === undefined || saved === null) return base;
  if (typeof saved !== 'object' || Array.isArray(saved)) return saved;
  const out = { ...base };
  for (const [k, s] of Object.entries(saved)) {
    const b = out[k];
    if (!isParamObj(b) && !isParamObj(s) && b && typeof b === 'object' && !Array.isArray(b) && s && typeof s === 'object' && !Array.isArray(s)) {
      out[k] = mergeDeep(b, s);          // 结构层（material/geometry/process/…）
    } else {
      out[k] = s;                        // 参数对象/数组/标量：以持久化值为准
    }
  }
  return out;
}

let project = defaultProject();
try {
  project = migrateProject(mergeDeep(defaultProject(), JSON.parse(localStorage.getItem(KEY) || 'null')));
} catch (e) { /* 首次运行 */ }

/* ---- 基础 API ---- */

/** 取参数对象（含元数据）。path 如 'geometry.volumeCm3'；不存在返回 null */
export function get(path) {
  let o = project;
  for (const k of String(path).split('.')) {
    if (o == null) return null;
    o = o[k];
  }
  return o && typeof o === 'object' && 'v' in o ? o : null;
}

/** 取裸值（计算器适配层常用）：p.getV('geometry.volumeCm3') */
export function getV(path) { const p = get(path); return p ? p.v : undefined; }

/**
 * 设置参数：自动附带来源元数据。
 * @param {string} path  'geometry.volumeCm3'
 * @param {*} v          值
 * @param {string} [src]  SRC 枚举；缺省：原参数是自动来源且可编辑 → USER_OVERRIDE，否则保持原 src
 * @param {string} [conf] CONF 枚举
 */
export function set(path, v, src, conf) {
  const p = get(path);
  if (!p) return false;
  if (src === undefined) {
    // 未显式给来源：若原是自动值且可编辑 → 标记为"用户修改过"（命令3 第12节）
    // PHASE 28.3-B：CALC_RESULT 同样算自动值——用户直接改计算结果（如 riserHeight 冒口高度）
    //   必须标记 USER_OVERRIDE，否则计算器重算会静默覆盖用户输入。
    if (p.editable && (p.src === SRC.STL_GEOMETRY_ANALYSIS || p.src === SRC.DERIVED || p.src === SRC.DEFAULT || p.src === SRC.SCENARIO || p.src === SRC.CALC_RESULT)) {
      src = SRC.USER_OVERRIDE;
      conf = CONF.USER_CONFIRMED;
    } else src = p.src, conf = p.conf;
  }
  // PHASE 71.5（75.txt §八）：自动值基准 orig——用户覆盖 STL/派生自动值时保留"原始值"，
  //   支持 UI 显示"STL 原始 X · 当前采用 Y"与一键恢复（不丢来源语义）。
  //   自动写入（STL/DERIVED）→ 基准随时刷新为最新自动值；
  //   非自动写入且原值是自动值 → 首次覆盖时固化基准（orig ??= 旧值，多次覆盖只保留最初的自动值）。
  /* R6-S3（153.txt §七.5）：`CALC_RESULT` 也是自动值（上面的默认来源判定已把它算进去）。
     旧实现漏在这里 ⇒ 用户第一次改 `process.riserHeight`（冒口计算回写值）时不会固化自动原值，
     「↺ 恢复自动值」永远不出现 —— 与"自动值可改、可恢复"的既有承诺不一致。
     纳入后只影响"CALC_RESULT → 用户覆盖"这一条路径：首次覆盖时记下 orig，其余行为不变。 */
  const wasAuto = p.src === SRC.STL_GEOMETRY_ANALYSIS || p.src === SRC.DERIVED || p.src === SRC.CALC_RESULT;
  if (src === SRC.STL_GEOMETRY_ANALYSIS || src === SRC.DERIVED) {
    // 自动写入本身即基准值（STL 重算/单位切换后 orig 随最新自动值刷新）
    p.orig = { v, src, conf: conf || p.conf };
  } else if (wasAuto && (src === SRC.USER_OVERRIDE || src === SRC.USER_INPUT) && !p.orig) {
    p.orig = { v: p.v, src: p.src, conf: p.conf };   // 首次覆盖：固化覆盖前的自动原值
  }
  p.v = v; p.src = src; if (conf) p.conf = conf;
  touch();
  return true;
}

/** 恢复自动原值（PHASE 71.5：orig 存在且用户已覆盖时；自动值来源一并还原）。返回是否成功。 */
export function restoreAutoValue(path) {
  const p = get(path);
  if (!p || !p.orig || p.src !== SRC.USER_OVERRIDE) return false;
  const { v, src, conf } = p.orig;
  p.orig = undefined;   // 清除基准：恢复后再改 = 以当前自动值为新基准
  set(path, v, src, conf);
  return true;
}

/** 设置 + 显式来源（计算器写回结果用） */
export function setResult(path, v) {
  return set(path, v, SRC.CALC_RESULT, CONF.HIGH);
}

/* ---- 持久化 / 订阅 ---- */
function touch() {
  project.meta.updatedAt = new Date().toISOString();
  save(); notify();
}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(project)); } catch (e) {}
}
export function onChange(fn) { LISTENERS.add(fn); return () => LISTENERS.delete(fn); }
export function notify() { LISTENERS.forEach(fn => fn(project)); }
export function reset() { project = defaultProject(); save(); notify(); }
export function getProject() { return project; }

/* ---- 便捷派生 ---- */

/**
 * 根据体积×固态密度刷新净重（密度变化/体积变化后调用；PHASE 28.3-A：净重用固态密度）。
 * 毛坯重 blankWeightKg 未手动覆盖时默认同步净重（毛坯=净重，用户可上调含余量值）。
 */
export function refreshWeight() {
  const v = getV('geometry.volumeCm3');
  const d = getV('material.solidDensity');
  if (v > 0 && d > 0 && get('geometry.netWeightKg').src !== SRC.USER_OVERRIDE) {
    const nw = parseFloat((v * d / 1000).toFixed(3));
    set('geometry.netWeightKg', nw, SRC.DERIVED, CONF.HIGH);
    if (get('geometry.blankWeightKg').src !== SRC.USER_OVERRIDE) {
      set('geometry.blankWeightKg', nw, SRC.DERIVED, CONF.HIGH);
    }
  }
}

/** 生产场景 → 项目（与 context.js 对接：材料大类/造型线/生产方式/铸造方法） */
export function importFromContext(ctx) {
  if (ctx?.material) set('material.family', ctx.material, SRC.SCENARIO, CONF.MEDIUM);
  if (ctx?.line)     set('production.line', ctx.line, SRC.SCENARIO, CONF.MEDIUM);
  if (ctx?.prod)     set('production.prod', ctx.prod, SRC.SCENARIO, CONF.MEDIUM);
  if (ctx?.method)   set('production.method', ctx.method, SRC.SCENARIO, CONF.MEDIUM);
}

/* ---- PHASE 71.7（77.txt 末）：生产场景 → 设计中心参数的"柔性"联动 ----
   与 importFromContext 的区别：只写"用户从未显式设定过"的参数（DEFAULT/SCENARIO），
   已有 USER_INPUT / USER_OVERRIDE 的一律不覆盖——让场景成为默认值来源而不是覆盖源。 */
/** 场景弹窗取值 → 设计中心铸造方法选项（含工艺细分档；3D 打印砂型按砂型机器造型档参考） */
export const CTX_METHOD_MAP = {
  '砂型': '砂型 · 机器造型/壳型',
  '金属型': '金属型（重力/低压）',
  '3D打印': '砂型 · 机器造型/壳型',
};
const isUserSet = (path) => {
  const p = get(path);
  return !!p && (p.src === SRC.USER_INPUT || p.src === SRC.USER_OVERRIDE);
};
/**
 * 从生产场景补齐设计中心参数（不覆盖用户选择）。
 * @param {object} ctx  context.get() 的返回值
 * @param {(fam:string)=>void} [applyMaterialDefaults] 材料大类 → 密度/出品率回填（由 UI 层提供，避免 model 依赖材料表）
 * @returns {string[]} 实际写入的参数路径
 */
export function syncFromContext(ctx, applyMaterialDefaults) {
  const written = [];
  if (!ctx) return written;
  if (!getV('material.family') && ctx.material) {
    const fam = ctx.family || ctx.material;   // 调用方（designCenter）可先用 context.familyOf 归一
    if (set('material.family', fam, SRC.SCENARIO, CONF.MEDIUM)) written.push('material.family');
    applyMaterialDefaults?.(fam);
  }
  const pair = [['production.line', ctx.line, null], ['production.method', ctx.method, CTX_METHOD_MAP],
    ['production.prod', ctx.prod, null]];
  for (const [path, val, map] of pair) {
    if (!val || isUserSet(path)) continue;
    if (set(path, map?.[val] || val, SRC.SCENARIO, CONF.MEDIUM)) written.push(path);
  }
  return written;
}

/* ---- STL 生命周期（18.txt PHASE 16-B） ---- */

/**
 * 301 B2：新 STL 模型导入前，清除**旧模型的人工 Mc**。
 *
 * 为什么不能只靠 `clearStlBoundData()`：
 *   该函数按 18.txt 的语义把 USER_INPUT 视为“与 STL 无关的用户数据”而保留。
 *   `process.mcHotspot` 在 NO_HOTSPOT 下的人工输入正是 USER_INPUT ⇒ 换模型后
 *   旧 Mc 会默认继续生效，新模型可能按旧模型的热节尺寸做冒口。
 *
 * 本函数只清与 Mc 直接相关的两个入口（当前 mcHotspot + 旧版兼容 wallHot）的
 * **用户来源**，不动 material/production/其他 process 参数。调用时机必须是
 * “新 STL 解析成功、即将替换旧模型”时（designCenter.importFile），
 * 不在项目加载/刷新/同模型重算时调用——因此保存后重新打开项目不会误删人工 Mc。
 *
 * @returns {string[]} 实际清除的参数路径
 */
export function clearManualMcForNewModel() {
  const cleared = [];
  for (const path of ['process.mcHotspot', 'process.wallHot']) {
    const p = get(path);
    if (!p || (p.src !== SRC.USER_INPUT && p.src !== SRC.USER_OVERRIDE)) continue;
    const hadValue = p.v !== 0 && !(Array.isArray(p.v) && p.v.length === 0);
    set(path, 0, SRC.DEFAULT, CONF.LOW);
    const q = get(path);
    if (q && q.orig !== undefined) q.orig = undefined;   // 防止 ↺ 恢复到旧模型的值
    if (hadValue) cleared.push(path);
  }
  return cleared;
}

/**
 * 清除与 STL 强绑定的数据（替换/删除/刷新共用清理语义，18.txt 一/三/四）。
 *
 * 清理规则：
 *   ① 无条件清（STL 专属，无用户价值）：geometry 校验/统计（valid/triCount/size/
 *      bounds/center/wallHist/meshIssues）、hotspots.*、旧计算结果
 *      （runner.result / risers.items / yield.result / results.summary——18.txt 六：
 *      旧模型结果不能冒充新模型结果）、meta.stlSession（会话绑定）。
 *   ② 按来源清（STL 绑定 vs 用户数据，18.txt 二）：
 *      - volumeCm3 / areaCm2 / wallMax / wallAvg / netWeightKg / blankWeightKg：
 *        src ∈ {STL_GEOMETRY_ANALYSIS, USER_OVERRIDE} → 清（STL 几何属性 + 用户对它的
 *        修改都绑定旧几何，"强绑定 STL 几何" → 新 STL 必须重新生成）；
 *        src = USER_INPUT（手动模式填写）→ 保留（与 STL 无关）。
 *      - process.wallUsed / mcHotspot / wallHot：src = USER_INPUT（手动模式填写）→ 保留；
 *        其他（STL_GEOMETRY_ANALYSIS / DERIVED / USER_OVERRIDE）→ 清。
 *   保留：material.*、production.*、process.pourPos 等与 STL 无关的用户输入。
 *
 *   301 B2：`mcHotspot`/`wallHot` 的 USER_INPUT 保留仅适用于**刷新/会话清理**；
 *   真正替换模型时，designCenter 会先调用 `clearManualMcForNewModel()`。
 *
 * @returns {string[]} 实际清理的参数路径（测试断言用）
 */
export function clearStlBoundData() {
  const cleared = [];
  /**
   * PHASE 73 P1 修复：清参数时**一并清掉 orig 基准**。
   *   回归现象：导入 cube50 → 刷新（STL 数据按会话语义清空）→ 手动模式把体积改成 777
   *   → 该行出现 ↺ 锚点（title「恢复 STL/自动原值（当前：125）」）→ 点击后体积变回 125，
   *   而本次会话根本没有 STL。根因是本函数只清 v/src，从不动 p.orig，
   *   而 ↺ 锚点的判定是 `src === USER_OVERRIDE && p.orig` —— 陈旧的基准于是复活。
   *   语义上 orig 是"被覆盖前的自动原值"，自动值既然清了，基准必须一起失效。
   */
  const dropOrig = (path) => { const p = get(path); if (p && p.orig !== undefined) p.orig = undefined; };
  /** 无条件清空（STL 专属数据）——已空且 DEFAULT 来源则跳过 */
  const clearAll = (path, v, conf) => {
    const p = get(path);
    if (!p) return;
    if (p.src === SRC.DEFAULT && JSON.stringify(p.v) === JSON.stringify(v)) return;
    set(path, v, SRC.DEFAULT, conf);
    cleared.push(path);
  };
  /** 按来源清空（STL 绑定才清，用户数据保留） */
  const clearIfBound = (path) => {
    const p = get(path);
    if (!p || (p.src !== SRC.STL_GEOMETRY_ANALYSIS && p.src !== SRC.USER_OVERRIDE)) return;
    const empty = typeof p.v === 'number' ? 0 : (Array.isArray(p.v) ? [] : null);
    if (p.v === empty) return;
    set(path, empty, SRC.DEFAULT, CONF.LOW);
    cleared.push(path);
  };
  /** 按来源清空（仅 USER_INPUT 保留——手动模式填写，与 STL 无关） */
  const clearIfNotUserInput = (path) => {
    const p = get(path);
    if (!p || p.src === SRC.USER_INPUT) return;
    set(path, 0, SRC.DEFAULT, CONF.LOW);
    cleared.push(path);
  };

  // ① 无条件清（STL 专属）
  clearAll('geometry.valid', false, CONF.LOW);
  clearAll('geometry.geomStatus', 'VALID', CONF.LOW);
  clearAll('geometry.triCount', 0, CONF.LOW);
  clearAll('geometry.size', [0, 0, 0], CONF.LOW);
  clearAll('geometry.bounds', null, CONF.LOW);
  clearAll('geometry.center', null, CONF.LOW);
  clearAll('geometry.wallHist', [], CONF.LOW);
  clearAll('geometry.meshIssues', [], CONF.LOW);
  clearAll('hotspots.status', 'none', CONF.LOW);
  clearAll('hotspots.reason', '', CONF.LOW);
  clearAll('hotspots.items', [], CONF.LOW);
  clearAll('process.hsPick', [], CONF.LOW);   // PHASE 71.7：热结选择绑定旧热结 id，替换 STL 必须清
  clearAll('runner.result', null, CONF.LOW);        // 18.txt 六：旧计算结果
  clearAll('risers.items', [], CONF.LOW);
  clearAll('yield.result', null, CONF.LOW);
  clearAll('results.summary', [], CONF.LOW);
  clearAll('meta.stlSession', null, CONF.LOW);
  /* V2.3.0（332.txt R4.9）：补缩区体积 Vc 是依据具体模型的工艺判断，换模型/删除 STL 必须清空，
     不得把旧模型填的 Vc 静默套到新模型（结果为空即不启用校核；调用方负责提示用户重新确认）。 */
  clearAll('process.riserVolumeMm3', 0, CONF.LOW);
  /* 任务344：逐热节补缩区体积绑定旧模型热节 hsId，换模型/删除 STL 必须清空（不得错配到新热节）。 */
  clearAll('process.riserVcByHs', [], CONF.LOW);
  /* 任务344：内浇口连接处局部壁厚是模型相关参数（用户手填也只对旧模型成立）；
     换模型/删除 STL 清空并恢复自动主体壁厚，仅清该模型关联字段，不动其他工艺参数。 */
  clearAll('process.campbellLocalWall', 0, CONF.LOW);
  // 无条件清的那批 + 按来源清的那批，orig 基准全部失效（见上）
  for (const path of ['geometry.volumeCm3', 'geometry.areaCm2', 'geometry.wallMax', 'geometry.wallAvg',
    'geometry.netWeightKg', 'geometry.blankWeightKg', 'process.wallUsed', 'process.mcHotspot',
    'process.wallHot', 'process.riserHeight', 'process.riserVolumeMm3', 'process.riserVcByHs',
    'process.campbellLocalWall', 'geometry.size', 'geometry.unit']) dropOrig(path);

  // ② 按来源清（STL 绑定几何属性）
  const vol = get('geometry.volumeCm3');
  const volBound = !!vol && (vol.src === SRC.STL_GEOMETRY_ANALYSIS || vol.src === SRC.USER_OVERRIDE);
  clearIfBound('geometry.volumeCm3');
  clearIfBound('geometry.areaCm2');
  clearIfBound('geometry.wallMax');
  clearIfBound('geometry.wallAvg');
  // 重量（PHASE 28.3-A 双字段）：DERIVED 时需联动源头——源体积是 STL 绑定（将被清）→ 重量必须清
  //   （否则"STL B + STL A 的重量"残留）；源体积是手动 USER_INPUT → 保留。
  const clearWt = (path) => {
    const wt = get(path);
    if (wt && (volBound || wt.src === SRC.STL_GEOMETRY_ANALYSIS || wt.src === SRC.USER_OVERRIDE) && wt.v !== 0) {
      set(path, 0, SRC.DEFAULT, CONF.LOW);
      cleared.push(path);
    }
  };
  clearWt('geometry.netWeightKg');
  clearWt('geometry.blankWeightKg');
  clearIfNotUserInput('process.wallUsed');
  clearIfNotUserInput('process.mcHotspot');
  clearIfNotUserInput('process.wallHot');
  /* PHASE 28.4 修复：process.riserHeight（riser 结果回写）随 risers.items 一并清理——
     替换 STL 后旧模型的**自动**冒口高度残留会让 gating Hp 用旧模型值
     （新模型只跑 gating 不跑 riser 时不自愈）。
     R6-S3（153.txt §七.5）：`USER_OVERRIDE` 也是**用户显式指定**的 RH，不能随换模型静默清掉
     （旧实现只保留 USER_INPUT，UI 若写 USER_OVERRIDE 就会被清 —— 注释与实现不一致）。
     现在：自动来源（CALC_RESULT / DEFAULT / DERIVED / STL…）清；两类用户来源都保留。
     保留的 USER_OVERRIDE 的 `orig` 已在上方 `dropOrig` 里失效 ⇒ 不会再恢复成旧模型的自动高度；
     换模型后 UI 必须提示用户复核（见 designCenter.importFile）。 */
  const keepUserRiserHeight = (() => {
    const p = get('process.riserHeight');
    if (!p || (p.src !== SRC.USER_INPUT && p.src !== SRC.USER_OVERRIDE)) return false;
    return true;
  })();
  if (!keepUserRiserHeight) clearIfNotUserInput('process.riserHeight');

  return cleared;
}

/**
 * STL 会话校验（18.txt 四：页面刷新/重进不得出现"无 STL 但有 STL 数据"幽灵状态）。
 * 规则：内存 mesh 在（同页路由切换，未刷新）→ 会话有效，不动；
 *   否则（刷新/新会话/重进）只要项目里有 STL 会话或 STL 来源数据 → 清理绑定数据。
 * @param {boolean} hasMeshInMemory  designCenter 内存里是否有当前 STL mesh
 * @returns {{stale:boolean, cleared:boolean}}  stale=检测到失效 STL 会话；cleared=是否清理了数据
 */
export function stlSessionCheck(hasMeshInMemory) {
  if (hasMeshInMemory) return { stale: false, cleared: false };
  const stl = get('meta.stlSession');
  const hasStlData = !!stl?.v?.fingerprint
    || getV('geometry.triCount') > 0
    || (getV('hotspots.items') || []).length > 0;
  if (!hasStlData) return { stale: false, cleared: false };
  const n = clearStlBoundData().length;
  return { stale: true, cleared: n > 0 };
}

/** 项目 → 生产场景（设计中心完成后同步，保持现有计算器预填可用） */
export function exportToContext(ctxApi) {
  const fam = getV('material.family');
  if (fam) ctxApi.set({ material: fam });
  const line = getV('production.line'), prod = getV('production.prod'), method = getV('production.method');
  const patch = {};
  if (line && line !== '不指定') patch.line = line;
  if (prod && prod !== '不指定') patch.prod = prod;
  if (method && method !== '不指定') patch.method = method;
  if (Object.keys(patch).length) ctxApi.set(patch);
}
