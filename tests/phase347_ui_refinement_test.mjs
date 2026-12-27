// ============================================================
// 任务347 · 工艺设计中心与独立 Campbell 工具二次信息精简和结果展示优化
// 只锁 UI/文案/折叠结构/布局契约与计算核心未改证据；真实浏览器交互由 Edge 脚本覆盖。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { MATERIALS, runGating } from '../calcs/gating.js';
import { RISER_MATERIALS } from '../calcs/riser.js';
import { withRiserVolumeCheck } from '../calcs/riserVolumeCheck.js';
import { renderResultsCenter } from '../js/views/resultsCenter.js';
import { conditionMaterialTipHtml, grayIronRiserTipHtml } from '../js/views/materialTips.js';
import * as i18n from '../js/i18n/index.js';
import EN from '../js/i18n/en-US.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const sha = (rel) => createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
const assert = (c, m) => { if (!c) throw new Error(m); };
const stub = () => ({ innerHTML: '', querySelectorAll: () => [], querySelector: () => null });
const setP = (p, v) => proj.set(p, v, SRC.USER_INPUT, CONF.USER_CONFIRMED);

function loadBase({ mat = '灰铁', mode = 'campbell', localWall, vc, shape = 'cyl', weightMode = 'ratio' } = {}) {
  proj.reset();
  proj.set('material.family', mat, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  const matKey = { '灰铁': '灰铁(HT)', '球铁': '球铁(QT)', '铝合金': '铝合金(Al)' }[mat] || '灰铁(HT)';
  proj.set('material.liquidDensity', MATERIALS[matKey].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('material.solidDensity', RISER_MATERIALS[mat].rho, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.blankWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.netWeightKg', 10, SRC.DERIVED, CONF.HIGH);
  proj.set('geometry.volumeCm3', 10 / RISER_MATERIALS[mat].rho * 1000, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('process.wallUsed', 20, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('production.cavities', 1, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('hotspots.status', 'NO_HOTSPOT', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  setP('process.mcHotspot', 15);
  setP('process.riserShape', shape);
  setP('process.gatingMode', mode);
  if (mode === 'campbell') {
    setP('process.campbellWeightMode', weightMode);
    setP('process.campbellSprueShape', 'slot');
    setP('process.campbellGateCount', 4);
    if (localWall !== undefined) setP('process.campbellLocalWall', localWall);
  }
  if (vc !== undefined) setP('process.riserVolumeMm3', vc);
}

const render = (res, active = 'riser') => {
  const c = stub();
  renderResultsCenter(c, res, { ctx: {}, active });
  return c.innerHTML;
};
const calcRiser = () => getCalcManifest('riser').calculate();
const renderRiser = () => render({ riser: calcRiser() }, 'riser');

export const tests = [
  {
    name: '347-1 MC/VC 说明完整准确：MC 作用 / VC 非局部热节 / 填写与留空区别 / 通过/不通过/未填写/无法校核含义 / 多热节各自 VC；与实际校核行为一致',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      for (const s of [
        'MC（热节模数）越大，通常凝固越慢，是冒口设计的重要依据；VC（补缩区体积）填该冒口负责补缩的铸件区域体积（不是局部热节体积），选填。',
        'MC 反映热节的凝固特征：MC 越大，通常凝固越慢，是冒口设计的重要依据。',
        'VC 是该冒口负责补缩的铸件区域体积（铸件毛坯体积，mm³），不是检测到的局部热节体积。',
        '填写 VC 后，软件增加一项冒口补缩体积校核：比较冒口能提供的有效补缩量，与“VC + 冒口本身体积”需要的补缩量。留空仍可进行基于 MC 的冒口设计，但不进行这项体积校核。',
        '结果含义：通过表示在当前 VC 下容量满足；不通过表示容量不足，仅作警告提示，不改变冒口尺寸和模数法结论；未填写表示未校核，不视为通过；输入非法或缺少有效冒口体积时无法校核。',
        '多热节时，每个热节对应自己的 VC，分别校核，不能合并、复制、平均或共用。',
      ]) assert(dc.includes(s), `MC/VC 说明缺少：${s.slice(0, 24)}`);
      assert(dc.includes('<details class="dc-dlg-help" data-mc-vc-help>') && !/<details[^>]*data-mc-vc-help[^>]*\bopen\b/.test(dc), 'MC/VC 折叠结构保留且默认收起');
      // 与核心行为对齐：单热节未填 Vc 无 volumeCheck；填写后附加；不通过不改变 D/H/modOk/Vr
      loadBase({ vc: undefined });
      const r0 = calcRiser();
      assert(!('volumeCheck' in r0), '单热节未填 Vc：不附加体积校核（只进行 MC 冒口设计）');
      loadBase({ vc: 500000 });
      const r1 = calcRiser();
      assert(r1.volumeCheck && r1.volumeCheck.status === 'pass' && r1.volumeCheck.pass === true, '填写 Vc 后增加容量校核（通过）');
      loadBase({ vc: 8e9 });
      const rFail = calcRiser();
      assert(rFail.volumeCheck && rFail.volumeCheck.status === 'fail' && rFail.volumeCheck.pass === false, '容量不足 → 不通过');
      assert(rFail.D === r1.D && rFail.H === r1.H && rFail.modOk === r1.modOk && rFail.Vr === r1.Vr, '体积校核不改变冒口尺寸/模数结论');
      // 多热节：各自 Vc 独立校核；未填为未校核，不视为通过
      loadBase({ vc: undefined });
      proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      proj.set('hotspots.items', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      setP('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }]);
      setP('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: 8e9 }]);
      const rm = calcRiser();
      const h1 = rm.items.find(it => it.hsId === 1), h2 = rm.items.find(it => it.hsId === 2);
      assert(h1.volumeCheck.status === 'pass' && h2.volumeCheck.status === 'fail' && rm.volumeCheckSummary.status === 'fail', '多热节逐项独立校核（H1 通过/H2 不通过）');
      setP('process.riserVcByHs', []);
      const ru = calcRiser();
      assert(ru.items.every(it => it.volumeCheck.status === 'not_provided' && it.volumeCheck.pass === null) && ru.volumeCheckSummary.status === 'incomplete', '多热节未填 Vc → 未校核，不冒充通过');
    },
  },
  {
    name: '347-2 球墨铸铁工艺提示：从工艺参数冒口设计区移除且不在界面展示；底层 helper/阈值保留；灰铁结果提示保留',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      assert(!dc.includes('conditionMaterialTipHtml') && !dc.includes('riserMaterialTipHtml') && !dc.includes('data-riser-material-tip') && !dc.includes('球墨铸铁工艺提示'), '参数面板不再渲染球铁提示');
      const tip = conditionMaterialTipHtml('球铁', 'ok', [{ mc: 4.8 }]);
      assert(/data-tip-kind="ductile"/.test(tip) && /4\.8/.test(tip), 'materialTips helper 与 4.8 阈值保留');
      assert(grayIronRiserTipHtml('灰铁', 'ok', []).includes('石墨化膨胀'), '灰铁结果提示 helper 保留');
      const rc = read('js/views/resultsCenter.js');
      assert(!rc.includes('conditionMaterialTipHtml') && !rc.includes('球墨铸铁提示'), '结果页不额外展示球铁提示（未增加复杂结构）');
      assert(rc.includes('grayIronRiserTipHtml') && rc.includes('data-riser-material-tip'), '灰铁结果提示容器保留');
    },
  },
  {
    name: '347-3 参数区说明精简：计算模式两句说明（折叠）；局部壁厚短提示+折叠详细；内浇道/横浇道/排气说明缩短且 Campbell 下隐藏',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      assert(dc.includes("summary: tr('了解两种计算模式')") && dc.includes('经典浇注系统：沿用现有奥赞公式与企业浇注规则，按直、横、内比例计算浇道尺寸、流速与排气，结果与现行工艺口径一致。\\nCampbell 新型浇注系统：基于 Campbell 思想的简化速算（非原著完整方法），按产品与冒口总重和浇注时间估算内浇口面积与浇道尺寸，适合前期快速估算；与经典结果不可混拼。'), '计算模式折叠内容为两种方法各一句');
      assert(!dc.includes('Campbell 专属参数：内浇口连接处局部壁厚在本面板最下方填写'), '计算模式不再罗列内部参数位置');
      assert(dc.includes("hint: tr('填写内浇口连接处的实际铸件壁厚；留空时自动采用主体壁厚。')"), '局部壁厚可见短提示');
      assert(dc.includes("summary: tr('局部壁厚怎么取？')") && dc.includes('用于确定内浇口厚度及相关尺寸。建议填写内浇口连接位置的实际铸件壁厚；留空时自动采用模型识别的主体壁厚。\\n自动厚度 = max(3 mm, 局部壁厚 ÷ 2)'), '局部壁厚详细解释折叠保留');
      assert(dc.includes("const helpFoldHtml = f.helpFold") && dc.includes(".replace(/\\n/g, '<br>')") && !/helpFoldHtml[^;]{0,160}\bopen\b/.test(dc), '折叠默认收起且分行渲染');
      assert(dc.includes("tr('内浇道 / 横浇道 / 排气在结果页 → 浇注系统设计中调整。')"), '下方内浇道/横浇道/排气说明缩短');
      assert(dc.includes('dc-edit-in-results" data-classic-only${modeCamp ? \' hidden\' : \'\'}'), '该说明在 Campbell 模式下隐藏');
      assert(dc.includes('data-volume-params-fold') && dc.includes("tr('当前自动取值说明（体积校核）')"), '体积参数自动取值长说明折叠');
    },
  },
  {
    name: '347-4 冒口结果：补缩校核详细内容默认折叠，外层保留状态/简短结论；位于主要信息之后、详细信息之前；失败与未填写不被隐藏/冒充通过；多热节逐项对应',
    fn: () => {
      // 单热节通过
      loadBase({ vc: 500000 });
      const passHtml = renderRiser();
      const passFold = passHtml.match(/<details class="dc-result-sub dc-volume-check dc-volume-fold"[^>]*>/);
      assert(passFold && !/\bopen\b/.test(passFold[0]), '单热节通过：校核折叠默认收起');
      assert(passHtml.includes('data-volume-status="pass"') && passHtml.includes('data-volume-pass="1"'), '外层状态标记 pass');
      const sumMatch = passHtml.match(/<summary class="dc-volume-fold-summary">[\s\S]*?<\/summary>/);
      assert(sumMatch && sumMatch[0].includes('通过（仅容量校核）') && sumMatch[0].includes('容量满足'), '折叠外层可见通过状态与简短结论');
      const iCore = passHtml.indexOf('<div class="dc-core-row">');
      const iFold = passHtml.indexOf('<details class="dc-result-sub dc-volume-check dc-volume-fold"');
      const iDetails = passHtml.indexOf('<details class="dc-adv-detail">');
      assert(iCore > 0 && iFold > iCore && iDetails > iFold, '位置：主要结果/参考卡之后、「详细信息」之前');
      assert(!/\bopen\b/.test(passFold[0]), '详细内容默认不展开');
      // 单热节不通过 + 超过整件警告：外层可见风险
      loadBase({ vc: 8e9 });
      const failHtml = renderRiser();
      assert(failHtml.includes('data-volume-status="fail"') && failHtml.includes('data-volume-pass="0"'), '外层状态 fail');
      const failSum = failHtml.match(/<summary class="dc-volume-fold-summary">[\s\S]*?<\/summary>/);
      assert(failSum && failSum[0].includes('不通过（仅提示）') && failSum[0].includes('容量不足'), '折叠外层保留不通过警告与简短结论');
      assert(failSum[0].includes('超过整件铸件毛坯体积参考值'), 'Vc 超过整件参考在折叠外层仍提示');
      assert(failHtml.includes('data-volume-warning="exceeds"'), '详细区保留超过整件警告');
      // 单热节未填 Vc：保持“不启用不渲染校核块”，不显示为通过
      loadBase({ vc: undefined });
      const noneHtml = renderRiser();
      assert(!noneHtml.includes('data-riser-volume-check') && !/全部通过|通过（仅容量校核）/.test(noneHtml), '单热节未填 Vc：不渲染校核块，也不显示为通过');
      // 多热节：逐热节校核折叠 + 汇总外层状态（不通过/未填写）
      loadBase({ vc: undefined });
      proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      proj.set('hotspots.items', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      setP('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }]);
      setP('process.riserVcByHs', [{ hsId: 1, vcMm3: 500000 }, { hsId: 2, vcMm3: 8e9 }]);
      const multiHtml = renderRiser();
      const folds = multiHtml.match(/<details class="dc-result-sub dc-volume-check dc-volume-fold"[^>]*>/g) || [];
      assert(folds.length >= 2 && folds.every(x => !/\bopen\b/.test(x)), '多热节逐项校核块均默认折叠');
      assert(multiHtml.includes('data-riser-volume-summary') && multiHtml.includes('data-volume-overall-status="fail"'), '多热节汇总外层状态不通过');
      const summaryMatch = multiHtml.match(/<div class="dc-result-sub dc-volume-summary dc-volume-strip"[^>]*>[\s\S]*?<\/div>\s*<\/div>|<div class="dc-result-sub dc-volume-summary dc-volume-strip"[\s\S]*?data-volume-summary-items[^>]*>[^<]*<\/span>/);
      assert(summaryMatch && /H1：通过/.test(summaryMatch[0]) && /H2：不通过/.test(summaryMatch[0]), '汇总保留逐热节对应关系（H1/H2 状态）');
      assert(multiHtml.includes('软件不判定重叠') && multiHtml.includes('不做自动合并或按热节数平摊'), '多热节不重叠/不合并/不平摊提示保留');
      assert((multiHtml.match(/热节 H1/g) || []).length >= 1 && (multiHtml.match(/热节 H2/g) || []).length >= 1, '逐热节 H1/H2 标签在各自折叠外层可见');
      // 多热节未填：不得显示全部通过
      setP('process.riserVcByHs', []);
      const multiNone = renderRiser();
      assert(multiNone.includes('data-volume-overall-status="incomplete"') && multiNone.includes('尚未全部校核') && multiNone.includes('未填写 Vc，未校核') && !multiNone.includes('全部通过（'), '多热节未填 Vc → 尚未全部校核，不冒充通过');
      // 内部精简：不再堆叠重复 8 行表（保留关键依据与核心卡）
      assert(passHtml.includes('data-volume-formula') && passHtml.includes('data-volume-core') && passHtml.includes('η·Vr ≥ ε·(Vc+Vr)'), '折叠内部保留公式与关键结果');
      assert(!passHtml.includes('dt(undefined)') && !/undefined|NaN/.test(passHtml), '无异常值');
    },
  },
  {
    name: '347-5 设计中心 Campbell 结果：核心卡突出关键结果；总重计算方式独立清晰分行；分子卡简洁；长说明折叠；真实警告精简保留并本地化',
    fn: () => {
      loadBase({ mode: 'campbell', weightMode: 'ratio' });
      const g = getCalcManifest('gating').calculate({});
      assert(g && g.G_theory_mm2 > 0, 'Campbell 前置计算');
      const html = render({ gating: g }, 'gating');
      const sec = html.slice(html.indexOf('data-campbell-section'));
      const iDetails = sec.indexOf('data-cg-details');
      const main = sec.slice(0, iDetails);
      const labels = [...main.matchAll(/<div class="dc-core-label">([^<]+)<\/div>/g)].map(m => m[1]);
      assert(labels.join('|') === '浇注时间 t|总内浇口目标面积 G|单口目标面积|最终速度 v', `核心卡应只突出 4 项（实际 ${labels.join('|')}）`);
      assert(main.includes('data-cg-method-pick') && main.includes('选择总重计算方式'), '总重计算方式标题单独展示');
      assert(main.includes('dc-radio-group dc-cg-method-group') && main.includes('data-cg-method-current') && main.includes('当前采用：方式B · 按产品重量占比估算'), '方式B：选择选项与当前采用结果分行');
      const areasStart = main.indexOf('class="dc-gating-areas"');
      const areasBlock = main.slice(areasStart);
      assert(areasBlock.includes('data-cg-sprue-box') && areasBlock.includes('data-cg-runner-box') && areasBlock.includes('data-cg-ingate-box'), '浇道区含直/横/内三卡');
      assert(!areasBlock.includes('data-cg-product-box'), '产品重量占比/总重方式卡不混入浇道三卡');
      const productPos = main.indexOf('data-cg-product-box');
      assert(productPos > 0 && productPos < areasStart, '总重方式卡独立位于浇道区之前');
      for (const id of ['data-cg-weight-help', 'data-cg-sprue-help', 'data-cg-runner-help', 'data-cg-ingate-help']) {
        const m = main.match(new RegExp(`<details class="dc-dlg-help" ${id}>`));
        assert(!!m, `${id} 折叠说明存在`);
      }
      assert(!/<details class="dc-dlg-help" data-cg-(weight|sprue|runner|ingate)-help[^>]*\bopen\b/.test(main), '说明折叠默认收起');
      assert(main.includes('方式B：W_total = W_product ÷ 产品重量占比'), '方式B长说明折叠内保留');
      // 方式A（需冒口结果）：当前采用行与长说明同步切换
      proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      proj.set('hotspots.items', [{ id: 1, mc: 15 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      setP('process.campbellWeightMode', 'actual');
      const rA = getCalcManifest('riser').calculate();
      const gA = getCalcManifest('gating').calculate({ riser: rA });
      assert(gA && !gA.blocked, '方式A Campbell 前置计算');
      const hA = render({ gating: gA, riser: rA }, 'gating');
      const secA = hA.slice(hA.indexOf('data-campbell-section'));
      const mainA = secA.slice(0, secA.indexOf('data-cg-details'));
      assert(mainA.includes('当前采用：方式A · 按已设计冒口重量计算') && mainA.includes('按已设计冒口重量计算：W_total = W_product + W_riser实际'), '方式A：当前采用行与重量口径说明齐全');
      // 内浇口警告精简：局部壁厚 3mm 的真实设计限制保留为简短警告，不再直接堆砌内部长句
      loadBase({ mode: 'campbell', localWall: 3 });
      const gThin = getCalcManifest('gating').calculate({});
      const hThin = render({ gating: gThin }, 'gating');
      const secThin = hThin.slice(hThin.indexOf('data-campbell-section'));
      assert(secThin.includes('局部壁厚 3 mm 较薄') && secThin.includes('已大于半壁厚') && secThin.includes('等于局部壁厚'), '薄壁/3mm 下限保留简洁必要警告');
      assert(!secThin.includes('受3mm最小尺寸限制，未满足通常小于半壁厚的条件') && !secThin.includes('局部壁厚 ≤4mm：'), '不再直接展示长技术句（受3mm最小尺寸限制/局部壁厚≤4mm 长句）');
      // 手动厚度超半壁：重要风险保留
      loadBase({ mode: 'campbell', localWall: 20 });
      setP('process.campbellGateThk', 15);
      const gMan = getCalcManifest('gating').calculate({});
      const hMan = render({ gating: gMan }, 'gating');
      assert(hMan.includes('超过局部壁厚一半') && hMan.includes('可能形成内浇口下热节'), '手动超半壁风险警告保留');
      // 宽度>100 与形状不匹配警告保留
      loadBase({ mat: '灰铁', mode: 'campbell' });
      setP('process.campbellSprueShape', 'circle');
      setP('process.campbellRunnerShape', 'flat');
      const gMis = getCalcManifest('gating').calculate({});
      const hMis = render({ gating: gMis }, 'gating');
      assert(hMis.includes('data-cg-shape-hint') && hMis.includes('建议直浇道与横浇道采用相匹配的形状'), '形状不匹配必要建议保留');
      // 英文界面无中文残留
      i18n.setLocale('en-US');
      try {
        loadBase({ mode: 'campbell' });
        const gEn = getCalcManifest('gating').calculate({});
        const hEn = render({ gating: gEn }, 'gating');
        const secEn = hEn.slice(hEn.indexOf('data-campbell-section'));
        assert(secEn.includes('Select total-weight calculation mode') && secEn.includes('Currently used: Mode B') && secEn.includes('Estimate by product weight ratio'), '英文界面：选择方法/当前采用本地化');
        assert(!/[一-鿿]/.test(secEn), `英文 Campbell 区残留中文：${(secEn.match(/[一-鿿]+/g) || []).slice(0, 8).join(',')}`);
        loadBase({ mode: 'campbell', localWall: 3 });
        const gEnThin = getCalcManifest('gating').calculate({});
        const hEnThin = render({ gating: gEnThin }, 'gating');
        const secEnThin = hEnThin.slice(hEnThin.indexOf('data-campbell-section'));
        assert(secEnThin.includes('Local wall 3 mm is thin') && secEnThin.includes('equals the local wall') && !/[一-鿿]/.test(secEnThin), '英文界面：精简内浇口警告本地化且无中文残留');
      } finally { i18n.setLocale('zh-CN'); }
    },
  },
  {
    name: '347-6 独立 Campbell 工具：产品重量占比独立卡（不混入浇道组成）；组成卡单列纵向复用设计中心样式；警告精简本地化；既有功能/必填保留',
    fn: () => {
      const iv = read('js/views/campbellGatingView.js');
      const css = read('css/app.css');
      assert(iv.includes('data-cg-group="summary"') && iv.includes('data-cg-group="product"') && iv.includes('data-cg-group="conclusion"'), '总体/产品重量占比/比例与结论独立分组');
      const groupsStart = iv.indexOf('<div class="cg-groups">');
      const groupsEnd = iv.indexOf('data-cg-group="conclusion"', groupsStart);
      const groupsBlock = iv.slice(groupsStart, groupsEnd);
      assert(['sprue', 'runner', 'ingate'].every(k => groupsBlock.includes(`data-cg-group="${k}"`)) && !groupsBlock.includes('data-cg-group="product"') && !groupsBlock.includes('data-cg-group="summary"'), 'cg-groups 只包含直/横/内三个组成卡');
      assert(iv.includes('class="dc-core-row cg-core-row"') && iv.includes('class="dc-edit-box dc-gating-area cg-group"') && iv.includes('class="dc-gating-metrics dc-cg-metrics cg-metrics-grid"'), '复用设计中心 core row / edit box / gating metrics 样式结构');
      assert(css.includes('.cg-groups { display: flex; flex-direction: column;') && css.includes('.cg-metrics-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));'), '组成卡单列纵向、卡内指标双列网格');
      assert(iv.includes("metric(tr('产品+冒口总重 W_total')") && iv.includes("metric(tr('反算冒口重量 W_riser')"), '产品重量占比卡展示总重/反算冒口重量');
      assert(iv.includes("data-cg-group=\"product\"") && iv.includes("tr('重量参数 · 不是浇道组成')"), '一眼可辨产品重量占比不是浇道组成');
      assert(!iv.includes('localWallAuto') && iv.includes("cgCheck(localWallRaw, { label: tr('内浇口连接处局部壁厚'), gt: 0, required: true })"), '局部壁厚必填不变');
      assert(iv.includes('id="cg_n"') && iv.includes('value="${DEFAULTS.n}"') && iv.includes('id="cg_t"') && iv.includes('id="cg_sprueShape"'), '内浇口数量默认4/厚度/直浇道形状输入保留');
      assert(iv.includes('id="cg_tTouched"') && iv.includes('id="cg_ratioTouched"') && iv.includes('id="cg_sprueThkTouched"'), 'touched 隐藏状态保留（语言切换保输入）');
      assert(iv.includes('局部壁厚 {w} mm 较薄：内浇口厚度按最小 3 mm 取下限，已大于半壁厚（{half} mm），请复核。') || iv.includes('局部壁厚 {w} mm 较薄') || iv.includes("tr('局部壁厚 {w} mm 较薄：内浇口厚度按最小 3 mm 取下限，已大于半壁厚（{half} mm），请复核。'"), '精简警告映射存在');
      assert(!iv.includes('slot.warnings.map') && !iv.includes('cg.slot.warnings'), '不再把核心长警告原样堆到主界面');
      assert(iv.includes("from '../../calcs/campbellGating.js'") && iv.includes('runCampbellGating({'), '仍调用公共核心');
    },
  },
  {
    name: '347-7 中英文词条与样式：新增文案均有英文且无中文残留；折叠/卡片样式存在；未新增依赖',
    fn: () => {
      const keys = [
        'MC 反映热节的凝固特征：MC 越大，通常凝固越慢，是冒口设计的重要依据。',
        'VC 是该冒口负责补缩的铸件区域体积（铸件毛坯体积，mm³），不是检测到的局部热节体积。',
        '填写 VC 后，软件增加一项冒口补缩体积校核：比较冒口能提供的有效补缩量，与“VC + 冒口本身体积”需要的补缩量。留空仍可进行基于 MC 的冒口设计，但不进行这项体积校核。',
        '结果含义：通过表示在当前 VC 下容量满足；不通过表示容量不足，仅作警告提示，不改变冒口尺寸和模数法结论；未填写表示未校核，不视为通过；输入非法或缺少有效冒口体积时无法校核。',
        '多热节时，每个热节对应自己的 VC，分别校核，不能合并、复制、平均或共用。',
        '局部壁厚怎么取？', '选择总重计算方式', '当前采用：方式A · 按已设计冒口重量计算', '当前采用：方式B · 按产品重量占比估算',
        '重量参数 · 不是浇道组成', '浇注系统组成部分',
        '局部壁厚 {w} mm 较薄：内浇口厚度按最小 3 mm 取下限，已大于半壁厚（{half} mm），请复核。',
        '薄壁（局部壁厚 {w} mm）：内浇口厚度等于局部壁厚，请确认充型与补缩条件。',
        '内浇口厚度 {t} mm 超过局部壁厚一半（{half} mm），可能形成内浇口下热节；建议不超过半壁厚或复核。',
        '冒口体积补缩校核', '展开查看校核依据与结果', '有效补缩量 {a} cm³ ≥ 需求 {b} cm³，容量满足',
        '有效补缩量 {a} cm³ < 需求 {b} cm³，容量不足（仅提示，不改变冒口尺寸）',
      ];
      for (const k of keys) {
        const v = EN[k];
        assert(typeof v === 'string' && v.length > 0 && !/[一-鿿]/.test(v), `英文词条缺失或含中文：${k}`);
      }
      const css = read('css/app.css');
      for (const c of ['.dc-volume-fold', '.dc-volume-brief', '.dc-cg-method-pick', '.dc-cg-method-group', '.dc-cg-metric-grid', '.cg-weight-card', '.cg-groups { display: flex; flex-direction: column;']) {
        assert(css.includes(c), `样式缺失：${c}`);
      }
      const pkg = JSON.parse(read('package.json'));
      assert(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, '未引入运行时依赖');
    },
  },
  {
    name: '347-8 计算保护：核心/模型文件 SHA256 与任务346基线一致；经典与 Campbell 抽样结果不变',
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
      for (const [rel, h] of Object.entries(frozen)) assert(sha(rel) === h, `${rel} 计算/模型文件不应被 UI 优化修改（实际 ${sha(rel)}）`);
      loadBase({ mode: 'campbell' });
      const g = getCalcManifest('gating').calculate({});
      assert(Math.abs(g.pourTime - 6.155567) < 1e-4 && g.sprue.bottom.width === 32 && g.sprue.bottom.thickness === 8 && g.sprue.bottom.areaActual === 256, 'Campbell 抽样值不变（t/T=8/W=32/面积256）');
      assert(g.ratio === '1:1:4' && g.slot.thickness === 10 && g.slot.localWallMm === 20, '比例/内浇口厚度/局部壁厚抽样不变');
      loadBase({ mode: 'classic' });
      setP('process.pourPos', '顶注'); setP('process.Ho', 150); setP('process.ph', 100);
      const gc = getCalcManifest('gating').calculate({});
      const direct = runGating({ mat: '灰铁(HT)', pw: 10, cav: 1, yv: 80, wall: 20, pos: '顶注', Ho: 150, ph: 100, rh: 0, filterUsed: false });
      assert(Math.abs(gc.G - direct.G) < 1e-9 && Math.abs(gc.A - direct.A) < 1e-9 && gc.t === direct.t, '经典 gating 抽样结果与直接调用一致');
      // withRiserVolumeCheck 不改原对象（核心纯函数边界未变）
      const raw = { D: 100, H: 100, Mr_act: 15, modOk: true, Vr: 785000 };
      const out = withRiserVolumeCheck(raw, { mat: '灰铁', vcMm3: 500000 });
      assert(!('volumeCheck' in raw) && out.volumeCheck && out.volumeCheck.status === 'pass', '体积校核纯函数未修改、未变异原对象');
    },
  },
];
