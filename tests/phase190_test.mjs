// ============================================================
// PHASE190-B · 结果区细节优化（静态契约）
//   tab 卡片选择器 / 浇注卡片精简 / 名称与内部代号清理。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

export const tests = [
  {
    name: '190-B-1 三板块选择器：三列卡片、短标签、≥44px、保留 data-nav',
    fn: () => {
      const rc = read('js/views/resultsCenter.js');
      assert(rc.includes("name: '③ 浇注系统设计'"), '③ 名称应为浇注系统设计');
      assert(rc.includes("shortName: '③ 浇注系统'"), '移动端短标签应存在');
      assert(rc.includes("name: '① 铸件结构工艺性'"), 'Page1 必须保持一个完整板块');
      assert((rc.match(/\{ key: 'page1'/g) || []).length === 1, 'Page1 不得拆成两个 key');
      assert(rc.includes('dc-nav-full') && rc.includes('dc-nav-short'), '全称/短标签两套 span 必须存在');
      assert(rc.includes('role="tablist"') && rc.includes('aria-current="page"'), '选中态需有可访问语义');
      assert(rc.includes('data-nav="${id}"'), 'data-nav 切换契约必须保留');

      const css = read('css/app.css');
      assert(/\.dc-result-nav\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s.test(css),
        '桌面/移动端均应为三列等宽卡片');
      assert(/\.dc-result-nav-btn\s*\{[^}]*min-height:\s*48px/s.test(css), '桌面点击高度至少 48px');
      assert(/@media \(max-width: 720px\)[\s\S]*?\.dc-result-nav-btn\s*\{[^}]*min-height:\s*44px/s.test(css),
        '移动端点击高度至少 44px');
      assert(/\.dc-result-nav-btn:focus-visible/.test(css) && /\.dc-result-nav-btn:hover/.test(css),
        '未选中态需要 hover/focus 可点击反馈');
      assert(css.includes('.dc-nav-short { display: none; }'), '桌面默认隐藏短标签');
    },
  },
  {
    name: '190-B-2 浇注卡片主界面精简：目标面积/长说明/内部代号不进主卡',
    fn: () => {
      const rc = read('js/views/resultsCenter.js');
      assert(!rc.includes('目标总面积 A_run = {a} mm²；A_each = A_run ÷ 条数 = {e} mm²。尺寸按 {s} 面积公式反算并回算。'),
        '主卡不得再显示目标面积/面积计算过程');
      assert(!rc.includes('runnerSectionNote()'), '设计中心不得再调用共享长说明 runnerSectionNote');
      assert(!rc.includes("tr('浇注时间 t（PHASE 47 公式）')"), '不得再显示 PHASE 47');
      assert(!rc.includes("tr('实际阻流截面（P51 判定）')"), '不得再显示 P51');
      assert(!rc.includes("tr('仅 P47 浇注时间公式用')"), '不得再显示 P47');
      assert(!rc.includes("tr('PHASE 47 公式（按主壁厚与 Hp）')"), '核心卡不得再显示 PHASE 47');
      assert(rc.includes('按梯形面积公式计算，并对显示尺寸进行回算校核；未进行梯形流动仿真。'),
        '主卡必须保留一句梯形技术限制');
      assert(rc.includes('自动匹配：开放→扁梯形，封闭→高梯形，其他→标准梯形；手动选择会保留。'),
        '自动匹配压缩成一句');
      assert(rc.includes('参考面积按 S:R:G 确定；长度按（厚度 × 条数）反算，取 5 mm 档。'),
        '矩形横浇道说明压缩成一句');
      assert(!rc.includes('在目标区间或偏低'), '不得再把无目标速度误写成“在目标区间或偏低”');
      assert(rc.includes('本材质不设目标速度，仅显示计算值') && rc.includes('低于目标区间（可保留）'),
        '流速状态必须区分 none/low');
      assert(rc.includes('请调整排气孔直径（孔数自动重算）。'), '排气提示必须与实际输入一致');
      assert(rc.includes('内浇道数量（整模合计）') && rc.includes('内浇道数量为整套浇注系统中所有铸件的内浇道数量合计。'),
        '内浇道数量口径保留，说明只进详细信息');
      assert(rc.includes('浇注系统设计'), 'section 标题应为浇注系统设计');
      assert(!rc.includes("tr('③ 经典浇注系统设计')"), '不得再显示旧 section 名称');
    },
  },
  {
    name: '190-B-3 中英文名称同步：经典名称清理、新 key 有英文',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      /* V2.3.0（332.txt C1）：新增计算模式选项文案「经典浇注系统（默认）」为用户指定；
         旧「③ 经典浇注系统设计」section 名称清理的断言收窄为不含「经典浇注系统设计」。 */
      assert(dc.includes('结果页 → 浇注系统设计') && !dc.includes('经典浇注系统设计'), '设计中心提示名称同步');
      const gv = read('js/views/gatingView.js');
      assert(gv.includes('内浇道数量（整模合计）'), '独立浇注计算器同口径标签同步');
      assert(gv.includes('内浇道数量为整套浇注系统中所有铸件的内浇道数量合计。'), '独立浇注计算器同口径说明同步');

      const en = read('js/i18n/en-US.js');
      for (const k of [
        '③ 浇注系统设计', '③ 浇注系统', '① 结构工艺性', '结果板块',
        '按主体壁厚与 Hp 计算', '浇注时间 t（按主体壁厚与 Hp）',
        '实际阻流截面（按实际截面积判定）', '仅用于浇注时间计算',
        '单条实际面积', '总实际面积',
        '按梯形面积公式计算，并对显示尺寸进行回算校核；未进行梯形流动仿真。',
        '自动匹配：开放→扁梯形，封闭→高梯形，其他→标准梯形；手动选择会保留。',
        '内浇道数量（整模合计）',
        '内浇道数量为整套浇注系统中所有铸件的内浇道数量合计。',
        '排气面积比 {v} 倍不在企业标准 1.5~4 倍内；请调整排气孔直径（孔数自动重算）。',
        '低于目标区间（可保留）', '本材质不设目标速度，仅显示计算值',
      ]) assert(en.includes(k), `英文缺少词条：${k}`);
      assert(!/Classic Gating System/.test(en), '英文不得残留 Classic Gating System');
    },
  },
];
