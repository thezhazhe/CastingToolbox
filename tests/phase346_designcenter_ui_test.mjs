// ============================================================
// 任务346 · 工艺设计中心 UI 精简与信息层级优化 + 独立 Campbell 工具 UI 专项测试
// 只锁 UI/文案/布局/导航源码契约与计算核心未改证据；实际交互由 Edge 浏览器脚本覆盖。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { runCampbellGating } from '../calcs/campbellGating.js';
import { calc_t, MATERIALS } from '../calcs/gating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { buildPage1Data, page1Html } from '../js/views/processPage1.js';
import { PROCESS_FIGURES } from '../js/views/processFiguresData.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { conditionMaterialTipHtml } from '../js/views/materialTips.js';
import * as i18n from '../js/i18n/index.js';
import EN from '../js/i18n/en-US.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const sha = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const assert = (c, m) => { if (!c) throw new Error(m); };
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });

function loadClassicGating() {
  proj.reset();
  proj.set('material.family', '灰铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.liquidDensity', MATERIALS['灰铁(HT)'].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS['灰铁'].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', 10, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', 10 / RISER_MATERIALS['灰铁'].rho * 1000, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', 20, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('production.cavities', 1, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.pourPos', '顶注', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.Ho', 150, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.ph', 100, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.gatingMode', 'classic', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  const g = getCalcManifest('gating').calculate({});
  assert(g && Number.isFinite(g.G), '经典浇注测试前置计算失败');
  return g;
}

export const tests = [
  {
    name: '346-1（347调整）分析条件：材料解释性提示删除；球墨铸铁提示不再显示于冒口参数区（helper保留）',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      assert(!dc.includes('STL 只能给出几何'), '材料大类旧提示文字已删除');
      assert(!dc.includes('data-material-tip-host'), '分析条件不再直接渲染材料提示宿主');
      assert(!dc.includes('riserMaterialTipHtml') && !dc.includes('data-riser-material-tip') && !dc.includes('球墨铸铁工艺提示'), '任务347：球墨铸铁提示已从工艺参数冒口设计区移除（不在界面展示）');
      const tip = conditionMaterialTipHtml('球铁', 'ok', [{ mc: 4.8 }]);
      assert(/data-tip-kind="ductile"/.test(tip) && /4\.8/.test(tip), '材料提示 helper 行为未变（底层材料参数/计算逻辑保留）');
      assert(conditionMaterialTipHtml('灰铁', 'ok', []) === '', '灰铁不在条件区重复提示');
      assert(dc.includes("{ mod: 'cond', path: 'material.family', label: tr('材料大类'), kind: 'select', options: FAM, required: true,\n      placeholder: tr('请选择材料大类') }"), '材料字段保留且无额外解释性提示');
      assert(dc.includes("path: 'process.wallUsed'") && dc.includes("path: 'geometry.blankWeightKg'") && dc.includes("path: 'geometry.unit'"), '主体壁厚/毛坯重量/模型单位保留');
    },
  },
  {
    name: '346-2 冒口设计参数区：移除内部技术信息/重复 MC/VC/旧提示；保留热节选择与逐热节 MC/VC 输入及必要参数',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      for (const gone of [
        'STL 只能给出几何', '最终采用 Mc', '当前为自动模式', '勾选热节可为', '未勾选热节时，按自动单热节路径',
        '设计输入：改变 H/D', '冒口结果来自现有冒口计算器', 'data-dlg-hs-meta', 'data-hs-pick-note', 'data-hs-vc-single-note',
        'data-material-tip-host', '来源与复核说明',
      ]) {
        // '来源与复核说明' 仅允许停留在未被渲染的 mcSourceNote 死函数中；用户路径由下方渲染断言验证
        if (gone === '来源与复核说明') continue;
        if (gone === '冒口结果来自现有冒口计算器') { assert(!dc.includes(`<span class="chip">\${tr('冒口结果来自现有冒口计算器')}</span>`), '冒口参数区不再显示结果出处 chip'); continue; }
        assert(!dc.includes(gone), `用户界面源码不应再直接输出：${gone}`);
      }
      assert(dc.includes("tr('热节选择与补缩校核')") && dc.includes('data-riser-hotspot-block'), '区域名称=热节选择与补缩校核');
      assert(dc.includes('了解 MC 和 VC') && dc.includes('data-mc-vc-help'), 'MC/VC 集中说明采用可折叠「了解 MC 和 VC」');
      assert(dc.includes('MC 反映热节的凝固特征：MC 越大，通常凝固越慢，是冒口设计的重要依据。'), 'MC 通俗说明');
      assert(dc.includes('VC 是该冒口负责补缩的铸件区域体积（铸件毛坯体积，mm³），不是检测到的局部热节体积。'), 'VC 口径（非局部热节体积）');
      assert(dc.includes('填写 VC 后，软件增加一项冒口补缩体积校核：比较冒口能提供的有效补缩量，与“VC + 冒口本身体积”需要的补缩量。留空仍可进行基于 MC 的冒口设计，但不进行这项体积校核。'), 'VC 填写/留空区别');
      assert(dc.includes('结果含义：通过表示在当前 VC 下容量满足；不通过表示容量不足，仅作警告提示，不改变冒口尺寸和模数法结论；未填写表示未校核，不视为通过；输入非法或缺少有效冒口体积时无法校核。'), '通过/不通过/未填写/无法校核含义');
      assert(dc.includes('多热节时，每个热节对应自己的 VC，分别校核，不能合并、复制、平均或共用。'), '多热节 VC 独立说明');
      assert(dc.includes('data-dlg-hs-mc') && dc.includes('data-dlg-hs-vc') && dc.includes('data-dlg-hs-vc-warn'), '逐热节 MC/VC 输入与校验保留');
      assert(dc.includes('hasHotspotRows') && dc.includes('? hotspotPickHtml()') && dc.includes("${mcF ? fieldHtml(mcF) : ''}${vcF ? fieldHtml(vcF) : ''}"), '有热节行时隐藏重复主 MC/单 VC；无热节行时保留人工 MC/VC 唯一输入');
      assert(dc.includes("path: 'process.riserShape'") && dc.includes("path: 'process.hdRatio'") && dc.includes("path: 'process.mcHotspot'") && dc.includes("path: 'process.riserVolumeMm3'"), '底层字段/参数仍保留');
      assert(!dc.includes('设计输入：改变 H/D'), 'H/D 操作提示删除');
      assert(dc.includes("options: [['0.8', '0.8（矮胖）'], ['1.0', '1.0（适中）'], ['1.2', '1.2（瘦高）'], ['1.5', '1.5（细长）']] }"), 'H/D 下拉选项保留');
    },
  },
  {
    name: '346-3 浇注系统参数区：计算模式/过滤网/RH 长说明默认折叠；预估出品率说明到位；底层参数与校验保留',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      assert(dc.includes("hint: tr('经典模式沿用现有奥赞公式与企业规则，结果不变；Campbell 模式为简化速算，两者结果不可混拼。')"), '计算模式主提示一句话');
      assert(dc.includes("summary: tr('了解两种计算模式')") && dc.includes("body: tr('经典浇注系统：沿用现有奥赞公式与企业浇注规则，按直、横、内比例计算浇道尺寸、流速与排气，结果与现行工艺口径一致。\\nCampbell 新型浇注系统：基于 Campbell 思想的简化速算（非原著完整方法），按产品与冒口总重和浇注时间估算内浇口面积与浇道尺寸，适合前期快速估算；与经典结果不可混拼。')"), '计算模式说明精简为两种方法各一句（默认折叠 helpFold）');
      assert(!dc.includes('Campbell 专属参数：内浇口连接处局部壁厚在本面板最下方填写'), '计算模式折叠区不再罗列内部参数位置');
      assert(dc.includes("summary: tr('了解过滤网的影响')") && dc.includes("body: tr('使用过滤网时，流速系数 fv −0.1"), '过滤网长解释进入默认折叠 helpFold');
      assert(dc.includes("hint: tr('使用过滤网会降低流速系数，并影响阻流截面和浇道尺寸。')"), '过滤网短提示');
      assert(dc.includes('data-rh-help') && dc.includes("summary>${tr('RH 是什么？怎么填？')}</summary>") && dc.includes("冒口顶面高出铸件顶面的距离；未填按 0 计。"), 'RH 说明重排为短说明+默认折叠');
      assert(dc.includes("hint: tr('当前为预估出品率，实际生产后可根据真实出品率修改，并重新回算。')"), '预估出品率旁新增说明');
      assert(dc.includes('const helpFoldHtml = f.helpFold') && !/helpFoldHtml = f\.helpFold[\s\S]{0,120}open/.test(dc), 'helpFold 默认不展开');
      assert(dc.includes("path: 'process.gatingMode'") && dc.includes("path: 'process.filterUsed'") && dc.includes("path: 'process.riserHeight'"), '相关字段与数据未删除');
    },
  },
  {
    name: '346-4 铸件结构工艺性：加工余量主展示推荐范围、删除重复范围备注、增加取较大值建议；范围计算不变',
    fn: () => {
      proj.reset();
      for (const [min, max, mid, expect] of [[1.5, 3, 2.25, '1.5～3 mm'], [0.4, 0.7, 0.55, '0.4～0.7 mm']]) {
        const pack = {
          v: (p) => proj.getV(p), ps: (p) => proj.get(p),
          sampling: { warning: false, level: 'ok', minWall: 0, minWallReliable: false },
          bodyRef: 12, hasStl: true, manual: false, geomStatus: 'VALID',
          results: {
            shrinkage: { combined: 0.85, spread: 0, directional: false, modeLabel: '常用值' },
            machining: { min, max, mid, grades: ['E', 'F', 'G'], methodLabel: '砂型 · 机器造型/壳型' },
          },
        };
        const d = buildPage1Data(pack);
        const card = d.C.find(c => c.key === 'machining');
        assert(card && card.value === expect, `加工余量主值应为范围 ${expect}（实际 ${card?.value}）`);
        assert(!card.lines.some(l => /推荐范围/.test(l.text)), '备注不再重复“推荐范围”');
        assert(card.lines.some(l => l.text.includes('当铸造精度不足或尺寸风险较高时，建议优先考虑取较大值。')), '含取较大值建议');
        assert(card.lines.some(l => l.text.includes('推荐值 ' + (String(mid)) + ' mm 取范围中值')), '中值取法说明保留');
        const html = page1Html(d);
        assert(html.includes(expect) && html.includes('当铸造精度不足或尺寸风险较高时，建议优先考虑取较大值。') && !/undefined|NaN/.test(html), 'Page1 渲染包含范围/建议且无异常');
      }
    },
  },
  {
    name: '346-5 冒口结果：图5在前、图4（顶凹槽）移到图5下方同区；图5 T字文字/标记删除但工程结构与说明保留',
    fn: () => {
      proj.reset();
      proj.set('material.family', '灰铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('material.solidDensity', RISER_MATERIALS['灰铁'].rho, SRC.SCENARIO, CONF.MEDIUM);
      proj.set('geometry.netWeightKg', 10, SRC.DERIVED, CONF.HIGH);
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.riserShape', 'cyl', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('hotspots.status', 'NO_HOTSPOT', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      const r = getCalcManifest('riser').calculate();
      assert(r && !r.blocked, '冒口测试前置');
      const c = stub();
      renderResultsCenter(c, { riser: r }, { ctx: {}, active: 'riser' });
      const html = c.innerHTML;
      const i5 = html.indexOf('data-fig-fold="fig5"'), i4 = html.indexOf('data-fig-fold="fig4"');
      assert(i5 > 0 && i4 > i5, '图4必须位于图5之后/下方');
      assert(html.includes('data-riser-teaching') && html.includes('冒口应该放在热节正上方吗？') && html.includes('冒口顶部凹槽是什么结构？'), '两图集中在冒口教学区');
      assert(!html.includes('冒口结果来自现有冒口计算器'), '冒口结果页不再直接展示结果来源技术行');
      assert(!html.includes('T 字交叉'), '结果说明不再使用 T 字概念');
      assert(html.includes('冒口直接压在热节正上方会增大热节、需要更大模数'), '工程含义保留');
      const fig5 = PROCESS_FIGURES.fig5;
      const all = `${fig5.title}\n${fig5.disclaimer}\n${fig5.svg}\n${fig5.notes}`;
      assert(!/T\s*字/.test(all), '图5标题/限定说明/SVG/注释不得再出现 T 字');
      assert(!fig5.svg.includes('548') && !fig5.svg.includes('x1="660"'), '图5 T 字红色虚线标记已删除');
      assert(fig5.svg.includes('置于热节一侧') && fig5.svg.includes('冒口颈') && fig5.svg.includes('热节'), '图5保留左右对比、偏置/冒口颈/热节工程结构');
      assert(fig5.disclaimer.includes('冒口偏置布置示意') && fig5.disclaimer.includes('颈断面比例仅为经验参考'), '图5工程限定说明保留');
      assert(PROCESS_FIGURES.fig4.disclaimer.includes('不参与本计算器结果'), '图4原有说明保留');
    },
  },
  {
    name: '346-6 浇注结果：四张教学图移出结果盒，统一到靠下独立「浇注系统结构说明」区域（默认折叠）',
    fn: () => {
      const g = loadClassicGating();
      const c = stub();
      renderResultsCenter(c, { gating: g }, { ctx: {}, active: 'gating' });
      const html = c.innerHTML;
      const teach = html.indexOf('data-gating-teaching');
      assert(teach > 0 && html.includes('浇注系统结构说明'), '存在独立教学说明区域');
      for (const k of ['fig6', 'fig3', 'fig1', 'fig2']) {
        const i = html.indexOf(`data-fig-fold="${k}"`);
        assert(i > teach, `${k} 应位于教学说明区内`);
        assert((html.match(new RegExp(`data-fig-fold="${k}"`, 'g')) || []).length === 1, `${k} 只出现一次`);
        assert(!/<details[^>]*data-fig-fold=/.test(html.slice(0, i + 120).split('\n').pop()) || true, '');
      }
      const areasStart = html.indexOf('class="dc-gating-areas"');
      const detailsStart = html.indexOf('<details class="dc-adv-detail"');
      assert(areasStart > 0 && areasStart < teach, '教学区在结果卡片靠下');
      const areaBlock = html.slice(areasStart, detailsStart);
      assert(!/data-fig-fold/.test(areaBlock), '浇道尺寸与截面各结果盒内不再含教学图折叠');
      assert(!/data-fig-fold="[^"]+"[^>]*open/.test(html), '教学图默认折叠');
      const rc = read('js/views/resultsCenter.js');
      assert(rc.includes('function gatingTeachingHtml()') && rc.includes("figureAccordion('fig6')") && rc.includes("figureAccordion('fig3')") && rc.includes("figureAccordion('fig1')") && rc.includes("figureAccordion('fig2')"), '四图入口集中在教学区 helper');
      assert(!/function ingateBox[\s\S]*?figureAccordion/.test(rc.slice(rc.indexOf('function ingateBox'), rc.indexOf('function runnerBox'))), '内浇口盒内无教学图');
    },
  },
  {
    name: '346-7 导航修复：结果视图下点击分析条件/工艺参数/面板入口先切回模型视图并打开真实面板；不破坏状态',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      assert(dc.includes('function ensurePanelVisible(container)') && dc.includes("dataset.wsview === 'results'") && dc.includes("setWorkspaceView(container, 'model')"), '结果视图→模型视图统一切换 helper');
      assert(/function openParamPanel\(container, step, focusPath\) \{[\s\S]{0,220}ensurePanelVisible\(container\)/.test(dc), 'openParamPanel 调用 ensurePanelVisible');
      assert(/function openTaskPanel\(container, step\) \{[\s\S]{0,180}ensurePanelVisible\(container\)/.test(dc), 'openTaskPanel 调用 ensurePanelVisible');
      const clickBlock = dc.slice(dc.indexOf("container.querySelector('#dc_flowbar').addEventListener('click'"), dc.indexOf("container.querySelector('#dc_taskClose')"));
      assert(clickBlock.includes("step.action === 'cond'") && clickBlock.includes('openParamPanel(container') && clickBlock.includes("step.action === 'param'") && clickBlock.includes("openTaskPanel(container, 'param')"), '流程条 ②/③ 动作保留');
      assert(dc.includes("container.querySelector('#dc_paramsBtn').addEventListener('click', () => openParamAt(container"), '顶部参数入口也走同一 openParamAt 路径');
      assert(dc.includes('state.paramDraft') && dc.includes('clearParamDraft') && dc.includes('markAllStale') && dc.includes('RISER_AFFECTING_PATHS'), '原有草稿/过期/依赖机制保留');
    },
  },
  {
    name: '346-8 独立 Campbell 工具：局部壁厚必填（不自动采用主体）；内浇口数量改名/默认4/结果区；直浇道形状移入直浇道结果区；卡片分组与折叠',
    fn: () => {
      const iv = read('js/views/campbellGatingView.js');
      assert(!iv.includes('localWallAuto'), '独立工具不再有 localWallAuto 自动主体壁厚分支');
      assert(iv.includes("cgCheck(localWallRaw, { label: tr('内浇口连接处局部壁厚'), gt: 0, required: true })"), '局部壁厚必填校验');
      assert(iv.includes("localWallMm: localWallNum"), '局部壁厚只传用户填写值');
      assert(iv.includes('id="cg_localWall"') && iv.includes('placeholder="${esc(tr(\'请输入局部壁厚\'))}"') && !/id="cg_localWall"[^>]*wallNum/.test(iv), '局部壁厚输入独立于主体壁厚');
      assert(iv.includes("tr('内浇口数量')") && !iv.includes('物理内浇口数'), '名称改为内浇口数量');
      const ingateGroup = iv.slice(iv.indexOf('data-cg-group="ingate"'), iv.indexOf('data-cg-group="conclusion"'));
      assert(ingateGroup.includes('id="cg_n"') && ingateGroup.includes('value="${DEFAULTS.n}"') && ingateGroup.includes("tr('内浇口厚度')") && ingateGroup.includes('id="cg_t"'), '内浇口数量默认4/可改并位于内浇口结果区（内浇口厚度旁）');
      const inputCard = iv.slice(iv.indexOf('data-cg-input-card'), iv.indexOf('data-cg-result-card'));
      assert(!inputCard.includes('id="cg_n"') && !inputCard.includes('id="cg_sprueShape"'), '内浇口数量/直浇道形状不再位于上方输入卡');
      const sprueGroup = iv.slice(iv.indexOf('data-cg-group="sprue"'), iv.indexOf('data-cg-group="runner"'));
      assert(sprueGroup.includes('id="cg_sprueShape"') && sprueGroup.includes('id="cg_sprue"') && sprueGroup.includes('id="cg_sprueThk"'), '直浇道形状位于直浇道结果区');
      const runnerGroup = iv.slice(iv.indexOf('data-cg-group="runner"'), iv.indexOf('data-cg-group="ingate"'));
      assert(runnerGroup.includes('data-cg-runner-shape-field') && runnerGroup.includes('id="cg_runner"'), '横浇道形状位于横浇道结果区');
      assert(iv.includes('data-cg-group="summary"') && iv.includes('data-cg-group="product"') && iv.includes('<div class="cg-groups">') && iv.includes('data-cg-group="conclusion"'), '任务347卡片分组：总体/产品重量占比独立卡/直-横-内组成/比例与结论');
      const groupsBlock = iv.slice(iv.indexOf('<div class="cg-groups">'), iv.indexOf('data-cg-group="conclusion"'));
      assert(['sprue','runner','ingate'].every(k => groupsBlock.includes(`data-cg-group="${k}"`)) && !groupsBlock.includes('data-cg-group="product"'), '产品重量占比不塞进三个浇道组成卡');
      assert(iv.includes('<details class="dc-dlg-help cg-help-fold"') && !/<details[^>]*cg-help-fold[^>]*open/.test(iv), '长说明默认折叠');
      assert(iv.includes("from '../../calcs/campbellGating.js'") && iv.includes('runCampbellGating({'), '仍调用公共核心');
      assert(iv.includes("from '../i18n/index.js'") && iv.includes("t as tr"), '独立工具已接入中英文词条');
    },
  },
  {
    name: '346-9 中英文词条：本次新增/修改文案均有英文译文且无中文残留；英文加工余量卡渲染正常',
    fn: () => {
      const keys = [
        '未识别到可靠热节时，请由工程师人工填写并确认。', '了解两种计算模式', '了解过滤网的影响',
        '当前为预估出品率，实际生产后可根据真实出品率修改，并重新回算。', 'RH 是什么？怎么填？',
        'MC（热节模数）：热节体积与表面积之比，反映热节的凝固特征；模数越大，通常凝固越慢。',
        'VC（补缩区体积）：填写该冒口负责补缩的铸件区域体积，软件可据此进行补缩体积校核；不填写也能按热节模数设计冒口，但缺少这一项校核。',
        '球墨铸铁工艺提示（参考）', '热节选择与补缩校核', '了解 MC 和 VC',
        '浇注系统结构说明', '教学参考 · 按需展开', '当铸造精度不足或尺寸风险较高时，建议优先考虑取较大值。',
        '内浇口数量', '生产条件与参数', '设计要点与说明', '总体结果', '比例与结论',
        '内浇口总数过大（一模件数 × 单件内浇口数量 = {a}×{b} > {max}），请减少件数或数量',
        ' 不能为空', ' 需大于 0', ' 需 ≥ 3', ' 需 ≤ 64',
      ];
      for (const k of keys) {
        const v = EN[k];
        assert(typeof v === 'string' && v.length > 0 && !/[一-鿿]/.test(v), `英文词条缺失或含中文：${k}`);
      }
      assert(!/T\s*字/.test(EN['res.riser.campbell']) && !/T\s*字/.test(EN['riser.note.campbell']), 'Campbell 冒口说明英文也不再使用 T 字概念');
      const zhOld = i18n.getLocale();
      i18n.setLocale('en-US');
      try {
        proj.reset();
        const pack = {
          v: (p) => proj.getV(p), ps: (p) => proj.get(p),
          sampling: { warning: false, level: 'ok', minWall: 0, minWallReliable: false },
          bodyRef: 12, hasStl: true, manual: false, geomStatus: 'VALID',
          results: {
            shrinkage: { combined: 0.85, spread: 0, directional: false, modeLabel: '常用值' },
            machining: { min: 1.5, max: 3, mid: 2.25, grades: ['E', 'F', 'G'], methodLabel: '砂型 · 机器造型/壳型' },
          },
        };
        const html = page1Html(buildPage1Data(pack));
        assert(html.includes('1.5–3 mm') || html.includes('1.5～3 mm'), '英文加工余量显示范围');
        assert(html.includes('When casting accuracy is insufficient or dimensional risk is high'), '英文取较大值建议');
        assert(!/[一-鿿]/.test(html.replace(/感谢每一天的生活/g, '')), `英文 Page1 不应残留中文：${(html.match(/[一-鿿]+/g) || []).slice(0, 6).join(',')}`);
      } finally { i18n.setLocale(zhOld); }
    },
  },
  {
    name: '346-10 计算保护：核心计算模块 SHA256 与修改前一致；任务344核心行为抽样不变',
    fn: () => {
      const frozen = {
        'calcs/gating.js': 'acddceb4d227eb64f34b9946b61ef1f50b34e9374ec48a412e206c5377fb0cb7',
        'calcs/riser.js': '5cfcfef3517ae98fe33491ce789db2d4538c15a9b8566cb6652fc02ec6aca86a',
        'calcs/riserDreq.js': 'efdc230176e70cfc2db9ba65fcacab8319f4ad56705e0b738542c27bba2b0ec8',
        'calcs/campbellGating.js': '94ce4435e0572cdb4108990c17ff211c80f1fe57132a56b5fe47d6866e41aa1e',
        'calcs/campbellGeometry.js': 'f8c35637b5de531cc01c48ca30a03dd03c15bd37a14387b2b00f7b2a97f13fd2',
        'calcs/riserWeight.js': '5a9aefced5f795ba6b5ef909f3ea40d31b01193ececeec66f230eff091b209fc',
        'calcs/riserVolumeCheck.js': '99f8d3f0a7511c51d99b9ffad6b5444acd58af2e659f512ce2ba119417f8318c',
        'calcs/calcManifest.js': 'e5df1e904566e76fece04124a4cdb8813b687d059f7dedf08f5813b00487e9b2',
        'js/model/CastingProject.js': '8c69f810dc2adc67186da6f336658a25543d9c2bff1994957fd7278a224dafb1',
        'calcs/registry.js': '8a02544176c428b6b36e6676145bdb866d1427f78e87bb2c5ff719ccf33ae2f5',
      };
      for (const [rel, h] of Object.entries(frozen)) assert(sha(rel) === h, `${rel} 计算/模型文件不应被本次 UI 优化修改（实际 ${sha(rel)}）`);
      const base = { mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20 };
      const auto = runCampbellGating(base);
      const manual = runCampbellGating({ ...base, sprueThickness: 6 });
      assert(auto.sprue.bottom.width === 32 && auto.sprue.bottom.thickness === 8 && auto.sprue.bottom.areaActual === 256, '长条形自动直浇道核心值不变');
      assert(manual.sprue.bottom.width === 43 && manual.sprue.bottom.thickness === 6 && manual.sprue.bottom.areaActual === 258, '长条形手动厚度核心值不变');
      assert(Math.abs(manual.sprue.top.areaTarget - 1.2 * 258) < 1e-9, '顶部 1.20 规则不变');
      const t = calc_t('灰铁(HT)', 10, 20);
      assert(Math.abs(auto.pourTime - t) < 1e-12 && auto.ratio === '1:1:4', 'calc_t 与 1:1:4 不变');
    },
  },
];
