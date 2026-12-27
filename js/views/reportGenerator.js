// ============================================================
// 工艺计算报告生成（272：最终结果优先，输入/中间量靠后）
// 数据全部来自 CastingProject（含参数来源 SRC）+ 本次 results（calcs 输出），
// 与 Design Center 页面状态一致；不复制任何计算公式。
// 结构：报告摘要 / 零件与模型 / 关键输入(含来源) / 热结与结构 /
//       冒口设计 / 浇注系统设计 / 其他模块(如有) / 风险与限制 / 版本与生成信息
// ============================================================
import * as proj from '../model/CastingProject.js';
import { CALC_MANIFEST } from '../../calcs/calcManifest.js';
import { VERSION_LABEL } from '../version.js';   // PHASE 73：版本号唯一来源（原先写死 v0.3.0，与应用不一致）
// PHASE V2.0-15（126.txt §三 · 导出报告）：**未收敛警告不得在报告里缺席**。
//   与结果卡共用 riserStatus 的判定与文案（单一来源）；报告是中文单语，故用 fillWarning 本地代入占位符。
import { riserWarning, fillWarning } from './riserStatus.js';
import { buildYieldLedger } from './yieldLedger.js';
import { gatingFacts, riserItemFacts, collectRisks, isCampbellGating } from './resultFacts.js';
import { RATIO_CUSTOM_KEY, ratioTripleText, formatRatioNumber } from '../../calcs/gatingCustomRatio.js';
import { RISER_SHAPES } from '../../calcs/riser.js';
import { RISER_VOLUME_VC_MAX_MM3 } from '../../calcs/riserVolumeCheck.js';
import { riserWeightFromResult } from '../../calcs/riserWeight.js';
import { minWallOf, criticalWallOf, filletRadii, draftAngles, MIN_HOLE_BATCH } from '../../calcs/castability.js';
import { batchOfQty, CAST_MAT_KEY, THICK_RATIO_WARN } from './processPage1.js';
import { reportDocument, reportSection, reportHeaderFigure } from './reportTemplate.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? parseFloat(v.toFixed(d)).toString() : '—');

/** PHASE 28.5：网格校验行状态（geomStatus + 问题清单）——INVALID/WARNING 明确标注，不静默 */
function statusLabel(geomStatus, meshIssues) {
  const n = (meshIssues || []).length;
  if (geomStatus === 'INVALID') return `<span class="bad">无效（${n} 项问题）</span>`;
  if (geomStatus === 'WARNING') return `<span class="warn">有风险（${n} 项提示，仅供参考）</span>`;
  return n ? `通过（${n} 项提示）` : '通过';
}

/** SRC → 报告文字徽章 */
export const SRC_BADGE_TEXT = {
  STL_GEOMETRY_ANALYSIS: '🟢 STL 自动',
  DERIVED: '🔵 计算得到',
  USER_INPUT: '🟡 用户输入',
  USER_OVERRIDE: '🟠 用户修改',
  SCENARIO: '🟡 生产场景',
  DEFAULT: '🟡 系统默认',
  CALC_RESULT: '🔵 计算结果',
};

/** PHASE V2.0-08-FINAL（118.txt §二）：可靠度等级 → 文字。
 *  **与结果页共用同一张表**（resultsCenter 从这里 import）——
 *  页面与导出报告对"确定性"的表达必须同一口径，不允许两处各写一份标签（D1 根因就是两处各判一次）。
 *  `[0]` 图标、`[1]` 文字（结果页过 tr() 走双语，报告为中文单语）。 */
export const LEVEL_TEXT = {
  SAFE_TO_RECOMMEND: ['✅', '可直接采用'],
  WARNING_REVIEW: ['🟡', '需人工复核'],
  BLOCK_AUTO_RECOMMEND: ['⛔', '自动建议已阻止'],
};

/** PHASE V2.0-08-FINAL：冒口 **Mc 的来源** → 报告文字。
 *  口径与结果页 `mcSourceLine` 一致；**只认 calcManifest 在选值处标注的 `mcSrc`**，
 *  不从任何别的字段反推（反推会把多热结路径的用户值标成 STL 检出值）。
 *  来源缺失/未知 → 返回 null ⇒ 调用处**不出行**，绝不编造。 */
function mcSrcText(src) {
  if (src === proj.SRC.USER_OVERRIDE || src === proj.SRC.USER_INPUT) return '🟠 用户确认';
  if (src === proj.SRC.STL_GEOMETRY_ANALYSIS) return '🟢 STL 自动检测（未经确认）';
  if (src === proj.SRC.DERIVED) return '🔵 壁厚/结构参考值';
  return null;
}

/** 参数表（含来源徽章）：paths = [[路径, 显示名, 单位, 可选显示转换]] */
function paramsTable(paths) {
  return `<table><tr><th>参数</th><th>数值</th><th>来源</th></tr>` +
    paths.map(([path, label, unit = '', transform]) => {
      const p = proj.get(path);
      if (!p || p.v == null || (p.v === '' && path !== 'process.campbellRunnerShape') || (Array.isArray(p.v) && !p.v.some(x => x > 0))) return '';
      /* R6-S3.1：字符串参数（材料/浇注方向/造型线/形状…）不能走数值 fmt，否则报告显示“—”。 */
      const raw = Array.isArray(p.v)
        ? p.v.map(x => fmt(x, 1)).join('×')
        : (typeof p.v === 'string' ? p.v : fmt(p.v, 2));
      const shown = transform ? transform(p.v) : raw;
      if (shown == null || shown === '') return '';
      const unitTxt = String(shown).includes('未指定') ? '' : unit;
      return `<tr><td>${label}</td><td><b>${esc(shown)}</b> ${unitTxt}</td><td>${SRC_BADGE_TEXT[p.src] || p.src}</td></tr>`;
    }).join('') + `</table>`;
}

const HS_REASON_TEXT = {
  no_candidate: '无候选区域',
  uniform: '模型壁厚均匀，无相对厚区',
  all_low_confidence: '候选置信度不足',
  invalid_mesh: '网格无效',
  no_inside_points: '模型过薄，无法可靠分析',
  refine_limit: '局部细化超限，置信度不足',
};
/** 热结表 */
function hotspotTable() {
  const items = proj.getV('hotspots.items') || [];
  if (!items.length) {
    const reason = proj.getV('hotspots.reason');
    return `<p class="meta">未检出热结${reason ? `（${esc(HS_REASON_TEXT[reason] || reason)}）` : ''}</p>`;
  }
  return `<table><tr><th>#</th><th>Mc (mm)</th><th>区域体积 (cm³)</th><th>代表点 (x,y,z)</th><th>置信度</th></tr>` +
    items.map(h => `<tr><td>${h.id}</td><td>${fmt(h.mc, 1)}</td><td>${fmt(h.regionVolumeCm3, 1)}</td>` +
      `<td>(${fmt(h.x, 0)}, ${fmt(h.y, 0)}, ${fmt(h.z, 0)})</td><td>${h.confidence ? Math.round(h.confidence * 100) + '%' : '—'}</td></tr>`).join('') +
    `</table>`;
}

/** 报告与结果页共用同一条结果有效性状态（由 resultsCenter 传入 `status`）。 */
const REPORT_STATUS_TEXT = {
  ok: '✓ 当前结果有效：以下结果由当前参数计算',
  stale: '⚠️ 参数已修改，以下结果待重新分析（仍是上一次成功结果）',
  failed: '❌ 上次分析未完成。以下为上一次结果，已标记为过期',
  busy: '⏳ 正在计算；报告只代表当前内存结果',
  needparam: '⚠️ 缺少必要条件；结果不得作为当前参数下的设计依据',
};

function statusHtml(extra = {}) {
  const st = extra.status;
  if (!st) {
    return `<div class="rpt-warning">⚠️ 未提供结果状态。本报告由当前内存结果生成，不能替代结果页的有效性判定。</div>`;
  }
  const bad = st.k === 'stale' || st.k === 'failed' || st.k === 'needparam';
  const text = REPORT_STATUS_TEXT[st.k] || st.text || '—';
  const detail = (st.k === 'failed' || st.k === 'needparam') && /[一-鿿]/.test(st.text || '') ? st.text : '';
  return `<div class="rpt-warning${bad ? ' bad' : ' info'}">${bad ? '' : '✅'} <b>${esc(text)}</b>${detail ? `<br><span class="rpt-muted">${esc(detail)}</span>` : ''}</div>
    <p class="rpt-muted">报告与屏幕结果读取同一批 results / CastingProject 参数；若状态为“待重新分析 / 分析失败”，本报告只代表上一次成功结果，不得作为当前参数下的设计依据。</p>`;
}

/** 铸件结构性检查（报告是中文单语；直接复用 castability 的数值函数，不经过 UI 的 i18n 层）。 */
function page1ReportHtml() {
  const fam = proj.getV('material.family') || '';
  const matKey = CAST_MAT_KEY[fam] || null;
  const size = proj.getV('geometry.size') || [0, 0, 0];
  const maxDim = Math.max(...size);
  const body = proj.getV('process.wallUsed') || proj.getV('geometry.wallAvg') || 0;
  const wallMax = proj.getV('geometry.wallMax') || 0;
  const qty = proj.getV('production.qty') || 0;
  const rows = [];
  if (matKey && maxDim > 0) {
    const mw = minWallOf(matKey, maxDim);
    const crit = criticalWallOf(mw.mid);
    rows.push(['最小壁厚', `建议 ${mw.text} mm（${matKey} · ${mw.bucketLabel}砂型档）；临界壁厚 ≈ ${crit} mm`]);
  } else {
    rows.push(['最小壁厚', '材料大类或外形尺寸未就绪，无法给出参考。']);
  }
  if (body > 0) {
    const fr = filletRadii(body);
    rows.push(['铸造圆角', `相邻壁均值 ${fmt(body, 1)} mm → 外圆角 ≈${fr.outer} mm（${fr.outerRange}），内圆角 ≈${fr.inner} mm（${fr.innerRange}）`]);
    const h = Math.max(10, maxDim || 50);
    const da = draftAngles(h, '金属/塑料', '潮模砂（湿型）');
    rows.push(['拔模斜度', `外壁 ${da.outer} · 内表面 ${da.inner}（JB/T 5105-2022，按高度 ≤${fmt(h, 0)} mm 档）`]);
  }
  if (matKey) {
    const batch = batchOfQty(qty);
    const hole = (MIN_HOLE_BATCH[matKey] || {})[batch];
    rows.push(['最小铸出孔径', `砂型参考 ${hole != null ? '≥' + hole + ' mm' : '—'}（${matKey} · ${batch}，按目标产量 ${qty || '—'} 件判定）`]);
  }
  const risks = [];
  if (wallMax > 0 && body > 0 && wallMax / body >= THICK_RATIO_WARN) {
    risks.push(`厚薄突变：最大壁厚 ${fmt(wallMax, 1)} / 主体 ${fmt(body, 1)} = ${fmt(wallMax / body, 1)}×（阈值 ≥${THICK_RATIO_WARN}×）`);
  }
  const hsN = (proj.getV('hotspots.items') || []).length;
  if (hsN) risks.push(`${hsN} 处厚大热结（详见第 3 节）`);
  return `<table><tr><th>检查项</th><th>结论 / 参考依据</th></tr>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
    <p class="meta">结构风险信号：${esc(risks.length ? risks.join('；') : '未检出明显结构风险信号。')}</p>`;
}

/** P0/P1 风险（与结果页共用 collectRisks；报告不重复各模块 note，避免同一句话出现两次）。 */
const fillVars = (s, vars = {}) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
function riskSection(results) {
  const risks = collectRisks(results || {}, { limit: 20 });
  if (!risks.length) return '';
  return `<h3 style="margin:14px 0 4px">待复核 / 风险</h3>
    ${risks.map(r => `<div class="warn" style="border-color:${r.level === 'P0' ? '#dc2626' : '#f59e0b'}">
      <b>${r.level}</b> ${esc(fillVars(r.textKey, r.params))}</div>`).join('')}`;
}

function volumeCheckStatusText(vc) {
  if (!vc) return '—';
  const st = vc.status || (vc.provided ? (!vc.applicable ? 'invalid' : (vc.pass ? 'pass' : 'fail')) : (vc.VrMm3 == null ? 'invalid' : 'not_provided'));
  if (st === 'pass') return '通过（仅容量校核）';
  if (st === 'fail') return '不通过（仅提示）';
  if (st === 'invalid') return '冒口数据无效/输入无效，无法校核';
  return '未填写 Vc，未校核';
}

/** V2.3.0（332.txt R阶段 / 任务344）：冒口补缩体积校核报告块。
 *  单热节/旧单值：未填 Vc 时调用方不输出（无 volumeCheck 对象）；
 *  多热节：每项均输出（含未填写/无效状态）；
 *  opts.headingPrefix 用于逐热节标题前缀。 */
function riserVolumeCheckReportHtml(vc, { headingPrefix = '' } = {}) {
  if (!vc) return '';
  const heading = `<h3>${esc(headingPrefix)}冒口补缩体积校核（用户输入 Vc · 仅提示）</h3>`;
  const shapeKey = vc.designType === 'insulated' ? 'insulated' : (vc.shapeKey || 'cyl');
  const shapeName = shapeKey === 'insulated' ? '发热/保温冒口' : ((RISER_SHAPES[shapeKey] || RISER_SHAPES.cyl).name || shapeKey);
  const etaTxt = vc.etaPct != null ? fmt(vc.etaPct, 1) + '%' : '—';
  const epsTxt = vc.epsPct != null ? fmt(vc.epsPct, 2) + '%' : '—';
  const vcTxt = (vc.provided && vc.VcMm3 != null) ? fmt(vc.VcMm3, 0) + ' mm³' : '—';
  const vrTxt = vc.VrMm3 != null ? fmt(vc.VrMm3, 0) + ' mm³' : '—';
  const sourceNote = '<div class="meta">η、ε 为项目经验参数（η 按冒口类型取值、ε 沿用项目现有材料体积收缩率参数），不是普遍适用行业标准或原著统一规定；公式未计型壁移动/湿型胀大（V_e = 0）。</div>';
  const passNote = '<div class="meta">通过仅表示在输入 Vc 下的体积容量校核满足，不代表铸件已致密、无缩松或已完成凝固验证；不通过仅作警告提示，不改变冒口直径、高度、推荐尺寸及模数法结论。体积校核独立于现有模数法；未填写 Vc 时不校核。</div>';
  if (!vc.provided) {
    const invalidRiser = (vc.status === 'invalid') || vc.VrMm3 == null;
    if (invalidRiser) {
      return `${heading}
        <div class="warn">⚠️ 冒口数据无效，无法校核：缺少有效冒口几何体积 Vr（或该项冒口结果无效）。</div>
        <table>
          <tr><td>校核结论</td><td><b>冒口数据无效，无法校核</b></td></tr>
          <tr><td>Vc（用户输入 · 补缩区铸件毛坯体积）</td><td><b>—</b></td></tr>
          <tr><td>Vr（自动 · 现有冒口几何体积）</td><td><b>—</b></td></tr>
          <tr><td>η（自动 · 冒口类型：${esc(shapeName)}）</td><td><b>${etaTxt}</b>（项目经验参数）</td></tr>
          <tr><td>ε（自动 · 当前材料：${esc(vc.matKey || '—')}）</td><td><b>${epsTxt}</b>（项目现有体积收缩率参数）</td></tr>
        </table>${sourceNote}`;
    }
    return `${heading}
      <div class="meta">校核结论：未填写 Vc，未校核（不视为通过）。</div>
      <table>
        <tr><td>校核结论</td><td><b>未填写 Vc，未校核</b></td></tr>
        <tr><td>Vc（用户输入 · 该冒口负责补缩区铸件毛坯体积）</td><td><b>—</b></td></tr>
        <tr><td>Vr（自动 · 现有冒口几何体积）</td><td><b>${vrTxt}</b></td></tr>
        <tr><td>η（自动 · 冒口类型：${esc(shapeName)}）</td><td><b>${etaTxt}</b>（项目经验参数）</td></tr>
        <tr><td>ε（自动 · 当前材料：${esc(vc.matKey || '—')}）</td><td><b>${epsTxt}</b>（项目现有体积收缩率参数）</td></tr>
      </table>
      <div class="meta">请在补缩区体积 Vc 输入该热节对应冒口负责补缩区的铸件毛坯体积（mm³）；未填写时不做体积校核，也不判定通过。</div>${sourceNote}${passNote}`;
  }
  if (!vc.applicable) {
    const reason = vc.reason === 'vc_invalid' ? 'Vc 输入非法：必须为大于 0 的有限数字（mm³）'
      : vc.reason === 'vc_too_large' ? `Vc 超过上限 ${RISER_VOLUME_VC_MAX_MM3} mm³，请核对输入`
        : vc.reason === 'eta_le_eps' ? 'η ≤ ε：当前效率不足以补偿收缩，不判定通过（请核对参数）'
          : vc.reason === 'params_invalid' ? '缺少可用的 η/ε 参数，无法校核'
            : vc.reason === 'vr_invalid' ? '缺少有效冒口几何体积 Vr，无法校核' : '当前输入不适用体积校核';
    return `${heading}
      <div class="warn">⚠️ 不适用/输入无效：${esc(reason)}</div>
      <table>
        <tr><td>Vc（用户输入 · 补缩区铸件毛坯体积）</td><td><b>${vcTxt}</b></td></tr>
        <tr><td>Vr（自动 · 现有冒口几何体积）</td><td><b>${vrTxt}</b></td></tr>
        <tr><td>η（自动 · 冒口类型：${esc(shapeName)}）</td><td><b>${etaTxt}</b>（项目经验参数）</td></tr>
        <tr><td>ε（自动 · 当前材料：${esc(vc.matKey || '—')}）</td><td><b>${epsTxt}</b>（项目现有体积收缩率参数）</td></tr>
      </table>${sourceNote}${passNote}`;
  }
  const passTxt = vc.pass ? '通过（仅容量校核）' : '不通过（仅提示）';
  const warn = (vc.warnings || []).includes('exceeds_casting_volume')
    ? `<div class="warn">⚠️ 输入 Vc 超过整件铸件毛坯体积参考值 ${fmt(vc.castingVolumeMm3, 0)} mm³，请核对是否误填或是否把多个冒口重复计算。</div>` : '';
  const ins = shapeKey === 'insulated'
    ? '<div class="meta">发热/保温冒口采用项目经验效率 η = 67%，实际产品与工艺可能存在差异；Vr 取现有发热/保温经验模型的几何体积，不新增物理模型。</div>' : '';
  const src = vc.vcSource === 'legacy-single' ? '<div class="meta">当前沿用旧版单热节 Vc；多热节请逐热节分别填写。</div>' : '';
  return `${heading}
    <table>
      <tr><td>校核结论</td><td><b>${passTxt}</b>${vc.pass ? ' ✅' : ' ⚠️'}</td></tr>
      <tr><td>Vc（用户输入 · 该冒口负责补缩区铸件毛坯体积）</td><td><b>${vcTxt}</b></td></tr>
      <tr><td>Vr（自动 · 现有冒口几何体积）</td><td><b>${vrTxt}</b></td></tr>
      <tr><td>η（自动 · 冒口类型：${esc(shapeName)}）</td><td><b>${etaTxt}</b>（项目经验参数）</td></tr>
      <tr><td>ε（自动 · 当前材料：${esc(vc.matKey || '—')}）</td><td><b>${epsTxt}</b>（项目现有体积收缩率参数）</td></tr>
      <tr><td>有效补缩量 η·Vr</td><td><b>${fmt(vc.V_effMm3, 0)} mm³</b></td></tr>
      <tr><td>需求 ε·(Vc+Vr)</td><td><b>${fmt(vc.V_needMm3, 0)} mm³</b></td></tr>
      <tr><td>差值（有效 − 需求）</td><td><b>${fmt(vc.marginMm3, 0)} mm³</b></td></tr>
      <tr><td>Vc,max = (η−ε)/ε·Vr</td><td><b>${fmt(vc.VcMaxMm3, 0)} mm³</b></td></tr>
      <tr><td>校核比值 η·Vr ÷ ε·(Vc+Vr)</td><td><b>${vc.ratio != null ? fmt(vc.ratio, 3) : '—'}</b></td></tr>
    </table>
    <div class="meta">公式：η·Vr ≥ ε·(Vc+Vr)（等价 Vc ≤ (η−ε)/ε·Vr）。</div>
    ${warn}${ins}${src}${sourceNote}${passNote}`;
}

/** V2.3.0（332.txt C阶段 / 任务344）：Campbell 浇注系统简化速算报告块（独立于经典 gating 字段/账本）。 */
function campbellReportHtml(r) {
  const inp = r.inputs || {};
  const pSrcTxt = (m) => (m && m.src ? (SRC_BADGE_TEXT[m.src] || esc(m.src)) : '—');
  const st = (k, v) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`;
  if (r.blocked) {
    const reasonCode = r.riserWeightReason || inp.riserWeightReason || '';
    const reasonTxt = ({
      riser_unavailable: '本次分析没有可用的冒口设计结果（尚未完成、被阻断或结果失效）',
      item_invalid: '某个冒口结果无效',
      item_insulated_invalid: '某个发热/保温冒口换算失败',
      item_volume_invalid: '某个冒口缺少有效几何体积 Vr',
      item_density_invalid: '某个冒口缺少有效密度 ρ',
      item_weight_invalid: '某个冒口重量计算无效',
      item_weight_inconsistent: '发热/保温冒口重量字段与 Vr×ρ 不一致',
      cavity_invalid: '型腔数无效',
      zero_weight: '冒口重量合计无效（为 0 或非法）',
    })[reasonCode] || '冒口实际重量不可用';
    return `<div class="meta">定位：基于 Campbell 思想的简化速算（ENGINEERING_REFERENCE），与经典浇注系统结果不可混拼。</div>
      <div class="warn" style="border-color:#dc2626">⛔ <b>方式A（按已设计冒口重量计算）当前被阻断：</b>${esc(reasonTxt)}。请先完成冒口设计并重新分析，或切换到方式B「按产品重量占比估算」。</div>
      <table>
        <tr><td>方式A口径</td><td>W_total = W_product + W_riser实际；冒口重量取本次冒口设计结果（所有选中冒口合计，按每腔一套 × 型腔数换算为整模）</td></tr>
        <tr><td>阻断处理</td><td>不静默使用 0，不回退方式B，不读取持久化历史冒口结果；切换到方式B时保留已填写的产品重量占比。</td></tr>
        <tr><td>当前模式</td><td>方式A（默认，按已设计冒口重量计算）</td></tr>
      </table>`;
  }
  const slot = r.slot || null;
  const sprue = r.sprue || null;
  const runner = r.runner || null;
  const src = inp.sources || {};
  const weightMode = inp.weightMode || r.weightMode || 'ratio';
  const isActual = weightMode === 'actual';
  const sprueShapeTxt = (r.sprueShape || 'slot') === 'circle' ? '圆形' : '长条形';
  const runnerShapeTxt = (r.runnerShape || 'flat') === 'circle' ? '圆形' : '扁梯形';
  const localAuto = inp.localWallAuto != null ? !!inp.localWallAuto : false;
  const localSourceTxt = (inp.localWallSource || (localAuto ? 'model-auto' : 'user')) === 'user' ? '用户手动指定' : '模型自动识别主体壁厚（Auto）';
  const ratioAuto = inp.productRatioAuto != null ? !!inp.productRatioAuto : !!r.productRatioIsDefault;
  const sprueBottomTxt = sprue ? (sprue.shape === 'circle'
    ? `⌀${fmt(sprue.bottom.diameter, 2)} mm`
    : `宽 ${fmt(sprue.bottom.width, 2)} × 厚 ${fmt(sprue.bottom.thickness, 2)} mm`) : '—';
  const sprueTopTxt = sprue ? (sprue.shape === 'circle'
    ? `⌀${fmt(sprue.top.diameter, 2)} mm`
    : `宽 ${fmt(sprue.top.width, 2)} × 厚 ${fmt(sprue.top.thickness, 2)} mm`) : '—';
  const runnerDim = runner ? (runner.shape === 'circle'
    ? `⌀${fmt(runner.diameter, 2)} mm`
    : `上底 ${fmt(runner.top, 2)} / 下底 ${fmt(runner.bottom, 2)} / 高 ${fmt(runner.height, 2)} mm`) : '—';
  const sprueThkSource = sprueShapeTxt === '长条形' ? (inp.sprueThicknessSource || (sprue && sprue.thicknessSource) || 'auto') : null;
  const sprueThkAuto = inp.sprueThicknessAuto != null ? inp.sprueThicknessAuto : (sprue ? sprue.thicknessAuto : null);
  const weightInputRows = isActual
    ? `<tr><td>总重计算方式</td><td>按已设计冒口重量计算（方式A，默认）</td><td>当前设置</td></tr>
       <tr><td>冒口实际重量（单套，全部选中冒口合计）</td><td>${fmt(inp.riserWeightPerSetKg != null ? inp.riserWeightPerSetKg : r.riserWeightPerSetKg, 3)} kg</td><td>本次冒口设计结果（Vr × ρ 逐项合计；items 非空只按明细求和）</td></tr>
       <tr><td>冒口实际重量（整模 × 型腔数）</td><td>${fmt(inp.riserWeightMoldKg != null ? inp.riserWeightMoldKg : r.riserWeightMoldKg, 3)} kg</td><td>单套 × ${esc(String(inp.cavity ?? r.cavity ?? 1))} 件（每腔一套假设）</td></tr>`
    : `<tr><td>总重计算方式</td><td>按产品重量占比估算（方式B）</td><td>当前设置</td></tr>
       <tr><td>产品重量占比</td><td>${fmt(r.productRatioPct, 4)}%${ratioAuto ? '（材料默认）' : '（用户设置）'}</td><td>产品 / (产品 + 冒口)，不含浇道系统</td></tr>`;
  const inTable = `<table>
    <tr><th>输入 / 参数</th><th>数值</th><th>来源</th></tr>
    <tr><td>材料大类</td><td>${esc(inp.matKey || r.mat || '—')}</td><td>${pSrcTxt(src.family ? { src: src.family } : null)}</td></tr>
    <tr><td>单件毛坯重量</td><td>${fmt(inp.weightKg, 2)} kg</td><td>${pSrcTxt(src.weight)}</td></tr>
    <tr><td>主体壁厚（calc_t 用）</td><td>${fmt(inp.wallMm, 1)} mm</td><td>${pSrcTxt(src.wall)}</td></tr>
    <tr><td>型腔数</td><td>${fmt(inp.cavity, 0)} 件</td><td>${pSrcTxt(src.cavities)}</td></tr>
    <tr><td>液态密度（当前生效，速度用）</td><td>${fmt(inp.rhoUsed, 2)} g/cm³</td><td>${inp.rhoSource === 'project-user' ? '用户覆盖（项目当前生效值）' : '内置材料表（Auto）'}</td></tr>
    ${weightInputRows}
    <tr><td>单件物理内浇口数</td><td>${esc(String(r.gateCount))} 个/件（整模合计 ${esc(String(r.nTotal))} 个）</td><td>用户设置/默认 4</td></tr>
    <tr><td>内浇口连接处局部壁厚</td><td>${fmt(slot ? slot.localWallMm : null, 3)} mm${localAuto && inp.localWallAutoValue != null ? `（自动采用主体壁厚 ${fmt(inp.localWallAutoValue, 3)} mm）` : ''}</td><td>${localSourceTxt}</td></tr>
    <tr><td>内浇口厚度</td><td>${slot ? fmt(slot.thickness, 3) + ' mm' : '—'}</td><td>${slot && slot.thicknessSource === 'user' ? '用户设置' : 'Auto（max(3, 局部壁厚/2)）'}</td></tr>
    <tr><td>直浇道形状</td><td>${sprueShapeTxt}</td><td>${r.sprueShape === 'circle' ? '用户选择' : '默认'}</td></tr>
    ${sprueShapeTxt === '长条形' ? `<tr><td>长条形直浇道厚度</td><td>${sprue ? fmt(sprue.bottom.thickness, 3) + ' mm' : '—'}</td><td>${sprueThkSource === 'user' ? `用户手动指定（自动推荐 ${fmt(sprueThkAuto, 3)} mm）` : `自动推荐（内部4:1工程默认，最小5mm；推荐 ${fmt(sprueThkAuto ?? (sprue ? sprue.bottom.thickness : null), 3)} mm）`}</td></tr>` : ''}
    <tr><td>横浇道形状</td><td>${runnerShapeTxt}</td><td>${r.runnerFollowActive ? '自动跟随直浇道' : '用户设置'}</td></tr>
  </table>`;
  const warnings = (slot && Array.isArray(slot.warnings) && slot.warnings.length)
    ? `<div class="warn">${slot.warnings.map(w => '⚠️ ' + esc(w)).join('<br>')}</div>` : '';
  const widthWarn = sprue && sprue.widthWarning === 'sprue_wide'
    ? `<div class="warn">⚠️ 直浇道宽度 ${fmt(sprue.bottom.width, 1)} mm > ${sprue.widthLimitMm ?? 100} mm（软件工程参考提示，非标准限值）：请检查砂型、模样及布置条件，必要时考虑多根直浇道；不会自动改变直浇道数量。</div>` : '';
  const weightResultRows = isActual
    ? `${st('总重计算方式', '方式A：按已设计冒口重量计算（默认）')}
       ${st('产品本体总重 W_product = 单件 × 型腔数', fmt(r.Wproduct, 2) + ' kg')}
       ${st('冒口实际重量（单套，全部选中冒口合计）', fmt(inp.riserWeightPerSetKg != null ? inp.riserWeightPerSetKg : r.riserWeightPerSetKg, 3) + ' kg')}
       ${st('冒口实际重量（整模 = 单套 × 型腔数）', fmt(r.Wriser, 2) + ' kg')}
       ${st('产品+冒口总重 W_total = W_product + W_riser实际', fmt(r.Wtotal, 2) + ' kg（不含浇道）')}`
    : `${st('总重计算方式', '方式B：按产品重量占比估算')}
       ${st('产品本体总重 W_product = 单件 × 型腔数', fmt(r.Wproduct, 2) + ' kg')}
       ${st('产品重量占比 R', fmt(r.productRatioPct, 4) + '%')}
       ${st('产品+冒口总重 W_total = W_product ÷ R', fmt(r.Wtotal, 2) + ' kg（不含浇道）')}
       ${st('反算冒口重量 W_riser = W_total − W_product', fmt(r.Wriser, 2) + ' kg')}`;
  const sprueRow = sprueShapeTxt === '长条形'
    ? `目标 ${fmt(r.A_sprue_target, 1)} mm² · 底部 ${sprueBottomTxt} → ${sprue ? fmt(sprue.bottom.areaActual, 2) + ' mm²' : '—'}（当前采用厚度 ${sprue ? fmt(sprue.bottom.thickness, 3) : '—'} mm，${sprueThkSource === 'user' ? '用户手动指定' : '自动推荐'}；内部4:1工程默认，最小5mm；实际宽厚比 ${sprue && sprue.bottom ? fmt(sprue.bottom.aspectActual, 3) : '—'}，取整/手改后不必等于4:1） · 顶部 ${sprueTopTxt} → ${sprue ? fmt(sprue.top.areaActual, 2) + ' mm²' : '—'}（实际比 ${sprue ? fmt(sprue.areaRatioActual, 4) : '—'}）`
    : `目标 ${fmt(r.A_sprue_target, 1)} mm² · 底部 ${sprueBottomTxt} → ${sprue ? fmt(sprue.bottom.areaActual, 2) + ' mm²' : '—'} · 顶部 ${sprueTopTxt} → ${sprue ? fmt(sprue.top.areaActual, 2) + ' mm²' : '—'}（实际比 ${sprue ? fmt(sprue.areaRatioActual, 4) : '—'}；圆形保持原有5mm取整）`;
  return `<div class="meta">定位：基于 Campbell 思想的简化速算（ENGINEERING_REFERENCE），与经典浇注系统结果不可混拼。</div>
  <h3>输入与参数</h3>${inTable}
  <h3>Campbell 浇注系统结果</h3>
  <table>
    ${weightResultRows}
    ${st('浇注时间 t = calc_t(mat, W_product, 主体壁厚)', fmt(r.pourTime, 3) + ' s')}
    ${st('质量流率 ṁ = W_total ÷ t', fmt(r.mdot, 3) + ' kg/s')}
    ${st(`Campbell 经验规则（${r.ruleGroup || '重合金'}）`, r.ruleMM2 + ' mm²/(kg/s)')}
    ${st('总内浇口目标面积 G = K × W_total ÷ t', fmt(r.G_theory_mm2, 1) + ' mm²')}
    ${st('实际内浇口总面积 G_实际', fmt(r.G_actual_mm2, 1) + ' mm²')}
    ${st('最终速度 v = 1000 × ṁ ÷ (ρ × G_实际)', fmt(r.v, 3) + ' m/s（仅显示，不参与面积修正）')}
    ${st('目标比例', '1:1:4（S 直浇道下口 : R 横浇道 : G 全部内浇口）')}
    ${st('实际取整比例 S:R:G', esc(r.ratioActual || '—'))}
    ${st('直浇道（' + sprueShapeTxt + '，顶部=底部实际×1.20）', sprueRow)}
    ${st('横浇道（' + runnerShapeTxt + '）', `目标 R=S_实际 ${runner ? fmt(runner.target, 2) : '—'} mm² · 实际 ${runnerDim} → ${runner ? fmt(runner.area, 2) + ' mm²' : '—'}`)}
    ${st('内浇口（T形缝隙）', slot ? `厚 ${fmt(slot.thickness, 3)} mm × 长 ${slot.length} mm → ${fmt(slot.area, 1)} mm²/口（合计 ${fmt(r.G_actual_mm2, 1)} mm²）` : '—')}
    ${st('内浇口半壁厚状态', slot ? esc(slot.status || '—') : '—')}
  </table>
  ${warnings}${widthWarn}
  <div class="meta">口径说明：产品重量占比 R = W_product / (W_product + W_riser)，不含直浇道/横浇道/内浇口，不等同整体出品率；方式A（默认）W_total = W_product + W_riser实际（取本次冒口设计结果，所有选中冒口合计×型腔数；items非空时只按明细求和，不重复计顶层主冒口）；方式B W_total = W_product ÷ R；面积 G = K × W_total ÷ t；t 始终按产品本体重量计算；目标比例 1:1:4 为项目目标，实际比例按最终几何面积重算。直浇道默认长条形/可改圆形；长条形4:1工程默认、最小厚度5mm、底部1mm向上取整/宽度按面积反算、宽度>100mm提示均为软件工程默认或参考，非Campbell原著统一规定；顶部=底部实际×1.20为项目设计规则（非原著普遍定律）；圆形保持原有5mm取整；横浇道扁梯形复用现有 calcTrapezoidRunner；内浇口厚度自动 = max(3, 局部壁厚/2)（项目规则最小3mm），局部壁厚留空自动采用模型识别主体壁厚；速度仅按最终实际内浇口面积显示，不参与面积二次修正。浇注时间复用产品 calc_t（非原著 13.5）。证据等级 ENGINEERING_REFERENCE；结果需试浇或常规计算复核。</div>`;
}

/** 单模块结果 → HTML 摘要（复用结果中心的展示数据，无公式） */
function moduleResultHtml(id, r, allResults = {}) {
  const out = [];
  const stat = (k, v, ok = null) => `<tr><td>${k}</td><td><b>${v}</b>${ok === null ? '' : ok ? ' ✅' : ' ⚠️'}</td></tr>`;
  if (id === 'gating' && r) {
    /* V2.3.0（332.txt C4）：Campbell 结果走独立报告分支，不混入经典 G/A/阻流/排气/整模账本。 */
    if (isCampbellGating(r)) return campbellReportHtml(r);
    /* R6-S3.1（154.txt §八）：报告与结果页共用 gatingFacts 的三段/整模账目/RH 口径。
       所有缺失字段一律 fmt → '—'，不出现 undefined / NaN。 */
    const gf = gatingFacts(r, allResults);
    const ledger = gf.ledger;
    // PHASE 73 P1 修复：s_r/r_r/g_r 缺失时原样插值会打印 "undefined : undefined : undefined"
    const ratioTxt = [r.s_r, r.r_r, r.g_r].every(v => typeof v === 'number' && Number.isFinite(v))
      ? `（${fmt(r.s_r, 2)} : ${fmt(r.r_r, 2)} : ${fmt(r.g_r, 2)}）` : '';
    /* V2.3.0（330.txt 功能 A/B）：自定义比例显示用户设置的比例（不显示 '—'）；过滤网明确标出状态与 fv 影响。 */
    const ratioIsCustom = r.rd?.type === '自定义';
    const ratioNums = ratioTripleText(r);
    const ratioName = ratioIsCustom ? `自定义比例${ratioNums ? ' ' + ratioNums : ''}` : (r.ratioKey || '—');
    const rf = gf.areas[1];
    const runnerDim = rf?.isTrapezoid
      ? `${fmt(rf.count, 0)} 条 × 上底 ${fmt(rf.top, 2)} mm × 下底 ${fmt(rf.bottom, 2)} mm × 高 ${fmt(rf.height, 2)} mm（${esc(rf.sectionLabel)}）`
      : `${fmt(rf?.count, 0)} 条 × 厚 ${fmt(rf?.thickness, 0)} mm × 长 ${fmt(rf?.length, 0)} mm（矩形）`;
    if (!gf.validity.ok) out.push(`<div class="warn" style="border-color:#dc2626">⛔ <b>P0</b> ${esc(gf.validity.textKey)}</div>`);
    out.push(`<h3 style="margin:14px 0 4px">总体结果</h3><table>
      ${stat('浇注重量 G（单件 × 型腔数 ÷ 预估出品率）', fmt(r.G, 1) + ' kg')}
      ${stat('浇注时间 t', fmt(r.t, 1) + ' s')}
      ${stat('阻流截面 A', fmt(r.A, 0) + ' mm²')}
      ${stat('内浇口流速', fmt(gf.areas[2]?.velocity, 2) + ' m/s（企业上限 ≤' + fmt(r.vLimit, 1) + '）', r.vState !== 'high')}
      ${stat('系统比例', esc(ratioName) + (ratioIsCustom ? '' : ratioTxt))}
      ${stat('过滤网', r.filterUsed ? `已使用：fv ${fmt(r.fv, 2)}（基准 ${fmt(r.fvBase, 2)} − 0.1，企业规则）` : `未使用：fv ${fmt(r.fv, 2)}`)}
    </table>
    ${ratioIsCustom ? `<div class="meta">自定义比例 ${esc(ratioNums || '—')}：按相对比例归一化（等比缩放等价）；企业 R7 审核上限按 1.5 m/s 显示；横浇道未手动选择截面时自动采用标准梯形。</div>` : ''}
    <h3 style="margin:14px 0 4px">直浇道 / 横浇道 / 内浇道</h3><table>
      <tr><th>部位</th><th>实际尺寸 / 数量</th><th>实际总截面</th><th>参考截面</th></tr>
      <tr><td>直浇道 S</td><td>⌀${fmt(gf.areas[0]?.diameter, 0)} mm</td><td>${fmt(gf.areas[0]?.area, 0)} mm²</td><td>${fmt(gf.areas[0]?.reference, 0)} mm²</td></tr>
      <tr><td>横浇道 R</td><td>${runnerDim}</td><td>${fmt(rf?.area, 0)} mm²</td><td>${fmt(rf?.reference, 0)} mm²</td></tr>
      <tr><td>内浇道 G</td><td>${fmt(gf.areas[2]?.count, 0)} 个 × ${gf.areas[2]?.shape === '圆形' ? '⌀' + fmt(gf.areas[2]?.diameter, 0) + ' mm' : '厚 ' + fmt(gf.areas[2]?.thickness, 0) + ' mm × 长 ' + fmt(gf.areas[2]?.length, 0) + ' mm'}</td><td>${fmt(gf.areas[2]?.area, 0)} mm²</td><td>${fmt(gf.areas[2]?.reference, 0)} mm²</td></tr>
      <tr><td>排气（次级）</td><td>⌀${fmt(gf.vent.diameter, 2)} × ${fmt(gf.vent.count, 0)} 个</td><td>${fmt(gf.vent.area, 1)} mm²（${fmt(gf.vent.ratio, 2)} 倍）</td><td>企业标准 1.5~4 倍 ${gf.vent.ok ? '✅' : '⚠️'}</td></tr>
    </table>
    ${rf?.isTrapezoid ? `<div class="meta">梯形横浇道：全部横浇道的目标总面积按条数均分后反算单条尺寸；表中实际总截面由最终显示尺寸回算。阻流位置/面积比按实际总截面积重算；未进行梯形流动仿真，不能视为矩形流动校核的等价验证。</div>` : ''}
    <h3 style="margin:14px 0 4px">整模重量口径与出品率</h3><table>
      ${stat('单件毛坯重', fmt(ledger.blankWt, 2) + ' kg')}
      ${stat('整模铸件毛坯重', `${fmt(ledger.blankTotal, 2)} kg（× ${ledger.cav} 腔）`)}
      ${stat('浇注重量 G', fmt(ledger.pourWt, 2) + ' kg')}
      ${stat('差值 = G − 整模铸件重', fmt(ledger.delta, 2) + ' kg（含冒口 + 浇道）')}
      ${stat('整模冒口重（假设每腔一套）', fmt(ledger.riserTotal, 2) + ' kg')}
      ${stat('浇道重（反推残差，假设每腔一套冒口）', fmt(ledger.gatingEst, 2) + ' kg')}
    </table>
    <div class="meta">当前为工艺预估值。获得实际出品率后，可手动输入并回算相关参数（独立「出品率与铁水重量」计算器）。</div>`);
    const sugs = (r.sugs || []).filter(s => /⚠|❌|ℹ/.test(String(s)));
    if (sugs.length) out.push(`<div class="warn">${sugs.slice(0, 5).map(s => esc(String(s)) + '<br>').join('')}</div>`);
  } else if (id === 'riser' && r) {
    if (r.blocked) {
      out.push(`<div class="warn">⛔ ${esc(r.note || '自动冒口建议不可用')}</div>`);
    } else if (r.designType === 'insulated') {
      /* 164 §4：发热/保温为当前设计类型；报告只印换算后的几何与体积，
         不把普通圆柱的目标模数/补缩效率冒充成新方案结果。 */
      const dim = r.sd?.label ? r.sd.label(r.D, r.H) : `⌀${fmt(r.D, 0)}×H${fmt(r.H, 0)}`;
      const hdAct = r.D > 0 ? r.H / r.D : null;
      const dimOf = (it) => `⌀${fmt(it.D, 0)}×H${fmt(it.H, 0)}`;
      out.push(`<table>
        ${stat('冒口类型', '发热/保温冒口（经验估算）')}
        ${stat('冒口尺寸', dim)}
        ${stat('实际 H/D', fmt(hdAct, 2) + `（沿用名义 ${fmt(r.hd, 2)}）`)}
        ${stat('普通圆柱基准体积 V0', fmt(r.V0 / 1000, 1) + ' cm³（几何体积，不含补缩效率修正）')}
        ${stat('目标体积 V1 = 0.4 × V0', fmt(r.V1 / 1000, 1) + ' cm³（40% 为本产品经验系数）')}
        ${stat('实际几何体积（按显示尺寸回算）', fmt(r.Vactual / 1000, 1) + ' cm³' + (r.volumeOk ? ' ✅' : ' ⚠️ 小于目标'))}
        ${stat('几何模数（参考）', fmt(r.Mr_act, 2) + ' mm（由新几何 D×H 计算，不作普通目标模数判定）')}
        ${r.weightKg != null ? stat('冒口重量（按几何体积与密度）', fmt(r.weightKg, 3) + ' kg') : ''}
      </table>
      <div class="meta">发热/保温冒口以普通圆柱几何体积 V0 乘 0.4 得到目标体积，再沿用当前 H/D 反算尺寸；未重复应用补缩效率或其它体积修正。该模式属于经验估算，不套用普通目标模数判定，实际补缩效果需通过铸造模拟或生产验证。</div>`);
      if (r.items?.length > 1) {
        const wtOf = (it) => { const wt = riserWeightFromResult(it); return wt.ok ? fmt(wt.perSetKg, 3) + ' kg' : '—'; };
        out.push(`<table><tr><th>热结</th><th>检出 Mc</th><th>设计模数 Mc</th><th>Mc 来源</th><th>发热/保温尺寸</th><th>目标体积</th><th>实际几何体积 Vr</th><th>冒口重量</th><th>补缩校核状态</th></tr>` +
          r.items.map(it => `<tr><td>H${it.hsId ?? '—'}</td><td>${it.hsMc != null ? fmt(it.hsMc, 1) + ' mm' : '—'}</td><td>${fmt(it.Mc, 1)} mm</td><td>${mcSrcText(it.mcSrc) || '—'}</td><td>${dimOf(it)}</td><td>${fmt(it.V1 / 1000, 1)} cm³</td><td>${fmt(it.Vactual / 1000, 1)} cm³</td><td>${wtOf(it)}</td><td>${volumeCheckStatusText(it.volumeCheck)}</td></tr>`).join('') +
          `</table>`);
      }
      if (r.note) out.push(`<div class="meta">${esc(r.note)}</div>`);
    } else {
      // PHASE V2.0-08-FINAL（118.txt §二）：**可靠度等级必须随报告一起印出**。
      //   页面上「🟡 需人工复核 / ✅ 可直接采用」是结果卡上最醒目的 chip；报告原来一处也不提，
      //   只列 ✅ 校核行 ⇒ 读者会把"自动估计值算出的尺寸"读成"已验证的设计"。
      //   等级未知（旧结果/合成数据）时**不出行**，不编造一个等级。
      const lv = r.level && LEVEL_TEXT[r.level];
      if (lv) {
        const cls = r.level === 'SAFE_TO_RECOMMEND' ? 'lvl-s' : r.level === 'BLOCK_AUTO_RECOMMEND' ? 'lvl-b' : 'lvl-w';
        out.push(`<div class="lvl ${cls}">可靠度：${lv[0]} ${lv[1]}</div>`);
      }
      // PHASE 79（79.txt 三）：尺寸称谓随形状（正方柱=边长，球形=球径，柱=⌀×H）——用形状库自带的 label
      const dim = r.sd?.label ? r.sd.label(r.D, r.H) : '⌀' + fmt(r.D, 0) + '×H' + fmt(r.H, 0);
      // PHASE V2.0-08-FINAL：**Mc 及其来源随结果一起印出**。
      //   页面早有"来源：…"一行，报告原来一处也没有 ⇒ 读者无法判断这个冒口是按
      //   "STL 自动估计的 Mc"还是"用户确认的 Mc"算出来的（Mc 来源缺失 = 关键事实缺失）。
      const mcSrc = mcSrcText(r.mcSrc);
      // PHASE V2.0-22（138.txt §五）：报告与页面同口径 —— 目标模数必须印出；旧体积模型降级为
      //   "参考值"，**不再**以红/绿判定出现（它已不是设计判据）。
      const MrT = r.Mr_target != null ? r.Mr_target : r.Mr_need;
      const rf = riserItemFacts(r);
      /* S5-05：报告与页面使用同一 H/D 口径 —— 实际值由最终 D/H 计算，名义值来自设计输入。 */
      const hdAct = (r.D > 0 && r.H > 0) ? r.H / r.D : null;
      const hdNom = Number(r.hd);
      const hdTxt = r.shapeKey === 'sphere'
        ? 'H ≡ D（球形）'
        : (hdAct != null
          ? hdAct.toFixed(2) + (Number.isFinite(hdNom) && Math.abs(hdAct - hdNom) > 0.005 ? '（名义 ' + hdNom.toFixed(2) + '）' : '')
          : '—');
      const wtSelf = riserWeightFromResult(r);
      out.push(`<table>${mcSrc ? stat('设计模数 Mc', fmt(r.Mc, 1) + ' mm（' + mcSrc + '）') : ''}${stat('冒口形状', esc(r.sd?.name || '圆柱形'))}${stat('冒口尺寸', dim)}${stat('H/D（高度 / 直径）', hdTxt)}${stat('目标冒口模数 Mr_target', fmt(MrT, 2) + ' mm（Mc × ' + fmt(r.targetRatio != null ? r.targetRatio : 1.2, 2) + '）')}${stat('实际模数 Mr_actual', fmt(r.Mr_act, 2) + ' mm（≥目标 ' + fmt(MrT, 2) + '）', r.modOk)}${stat('补缩效率', fmt(r.eff * 100, 0) + '%')}${stat('冒口体积 Vr', fmt(r.Vr / 1000, 1) + ' cm³')}${wtSelf.ok ? stat('冒口实际重量（Vr × ρ）', fmt(wtSelf.perSetKg, 3) + ' kg') : ''}${stat('可补缩量 = Vr × 补缩效率', fmt(rf?.effVCm3, 1) + ' cm³')}${r.M_neck != null ? stat('冒口颈参考 M_N', fmt(r.M_neck, 2) + ' mm') : ''}${r.d_neck != null ? stat('冒口颈直径 d_N', fmt(r.d_neck, 0) + ' mm') : ''}</table>`);
      // PHASE V2.0-15（126.txt §三 / §五）：**导出报告必须带未收敛警告**。
      //   本行紧随尺寸表，说明"哪条约束通过/未通过 + 不是收敛解 + 不可当作已通过全部约束的设计结果"。
      //   措辞只描述**算法约束状态**，不外推"真实铸件会缩孔"，也不把理论计算说成已验证的生产尺寸。
      const wWarn = fillWarning(riserWarning(r));
      if (wWarn) out.push(`<div class="warn">${wWarn}</div>`);
      // PHASE 71.7（77.txt 二）：多热结逐热结方案（与结果页一致）
      // PHASE V2.0-08-FINAL：① 逐项标 Mc 来源 —— 混合场景（部分用户改、部分仍是检出值）下
      //   报告原来把两类数字并列成完全同质的两行，读者无从分辨；
      //   ② 尺寸改用形状库的 label —— 原来写死「⌀D×H」，正方柱印成"⌀134"、球形印成"⌀147×H147"，是标注错误。
      if (r.items?.length > 1) {
        const dimOf = (it) => it.sd?.label ? it.sd.label(it.D, it.H) : '⌀' + fmt(it.D, 0) + '×H' + fmt(it.H, 0);
        // 任务344：逐热节列出冒口尺寸/重量/Vr/补缩校核状态（不得只显示主冒口）。
        const wtOf = (it) => { const wt = riserWeightFromResult(it); return wt.ok ? fmt(wt.perSetKg, 3) + ' kg' : '—'; };
        out.push(`<table><tr><th>热结</th><th>检出 Mc</th><th>设计模数 Mc</th><th>Mc 来源</th><th>冒口尺寸</th><th>目标模数 Mr_target</th><th>冒口体积 Vr</th><th>冒口重量</th><th>补缩校核状态</th></tr>` +
          r.items.map(it => `<tr><td>H${it.hsId ?? '—'}</td><td>${it.hsMc != null ? fmt(it.hsMc, 1) + ' mm' : '—'}</td><td>${fmt(it.Mc, 1)} mm</td><td>${mcSrcText(it.mcSrc) || '—'}</td><td>${dimOf(it)}</td><td>${fmt(it.Mr_target != null ? it.Mr_target : it.Mr_need, 2)} mm</td><td>${fmt(it.Vr / 1000, 1)} cm³</td><td>${wtOf(it)}</td><td>${volumeCheckStatusText(it.volumeCheck)}</td></tr>`).join('') +
          `</table>`);
        // PHASE V2.0-15（126.txt §三）：多热结路径**逐个热结**给出未收敛警告 ——
        //   上表是汇总，某个热结未收敛时那一行只是"体积校核：不足"，读者无法区分
        //   「体积不足但尺寸是收敛解」与「迭代根本没收敛」。此处按热结点名，避免遗漏。
        for (const it of r.items) {
          const wt = fillWarning(riserWarning(it));
          if (wt) out.push(`<div class="warn">热结 H${it.hsId ?? '—'}：${wt}</div>`);
        }
      }
      /* S5-02：Mc 估计值说明放在冒口结果最下方，普通说明文字，不用警告样式。 */
      const mcItems = (r.items && r.items.length) ? r.items : [r];
      const hasAutoMc = mcItems.some(it => it.mcSrc !== proj.SRC.USER_OVERRIDE && it.mcSrc !== proj.SRC.USER_INPUT);
      if (hasAutoMc) out.push(`<div class="meta">Mc 为基于 STL 几何计算的估计值，实际热节情况仍需结合铸件结构和工艺经验复核。</div>`);
      if (r.note) out.push(`<div class="meta">${esc(r.note)}</div>`);
    }
    /* V2.3.0（332.txt R阶段 / 任务344）：单热节沿用顶层 volumeCheck；多热节逐项输出（含未填写/无效）+汇总。 */
    const riserItems = (Array.isArray(r.items) && r.items.length) ? r.items : [r];
    if (riserItems.length > 1) {
      riserItems.forEach((it, i) => {
        const vcH = riserVolumeCheckReportHtml(it.volumeCheck, { headingPrefix: `热节 H${it.hsId ?? i + 1} · ` });
        if (vcH) out.push(vcH);
      });
      const sm = r.volumeCheckSummary;
      if (sm && sm.total) {
        const overall = sm.status === 'all_pass' ? `全部通过（${sm.pass}/${sm.total}）`
          : sm.status === 'fail' ? `存在不通过（${sm.fail}/${sm.total}）`
            : sm.status === 'invalid' ? `存在无法校核（${sm.invalid}/${sm.total}）`
              : `尚未全部校核（已填 ${sm.pass + sm.fail}/${sm.total}）`;
        out.push(`<h3>逐热节补缩校核汇总</h3><table>
          <tr><td>整体状态</td><td><b>${overall}</b></td></tr>
          <tr><td>逐项统计</td><td>通过 ${sm.pass} · 不通过 ${sm.fail} · 未填写未校核 ${sm.notProvided} · 无法校核 ${sm.invalid}</td></tr>
        </table>
        <div class="meta">各热节的 Vc 由工程师按各自冒口负责补缩区分别填写；当前没有可靠补缩区几何边界，软件不判定重叠、不做自动合并或按热节数平摊。整体状态只有在所有选中热节均完成且通过时才显示全部通过。</div>`);
      }
    } else {
      const vcHtml = riserVolumeCheckReportHtml(r.volumeCheck);
      if (vcHtml) out.push(vcHtml);
    }
  } else if (id === 'yield' && r) {
    /* R6-S3（153.txt §四）/ S4（155.txt §2.2）：原报告写「铸件重量 = r.castWt（单件）」
       再除以「r.pourWt（整模 G）」，型腔数 > 1 时出品率被除以型腔数；`r.runnerWt` 还包含冒口。
       S4 在核心**新增**整模字段（旧字段语义未改），报告优先消费新字段并列整模账目；
       仍不把任何“铸件 ÷ G”百分比当作实称最终出品率。 */
    /* V2.3.0（332.txt C阶段）：Campbell 结果不进入 yield 账本；此处仅消费经典 gating 结果。 */
    const g = allResults?.gating && !isCampbellGating(allResults.gating) ? allResults.gating : null;
    /* S4：没有浇注系统结果时，单件 pourWt 不能与整模 castingMass 拼成一张账。
       整模账目明确标为不可核对，不把单件/整模混算。 */
    if (!g || !(g.G > 0)) {
      out.push(`<table>
        ${stat('单件毛坯重', fmt(r.castWt, 2) + ' kg')}
        ${stat('浇注重量 G', '缺少浇注系统结果，整模账目不可核对')}
      </table>
      <div class="meta">⚠️ 本模块没有可用的浇注系统结果：不得用“单件 ÷ 单件估算”反推整模出品率，也不得把单件字段乘型腔数后当作整模账目。</div>`);
    } else {
      const ledger = buildYieldLedger({
        cav: g.cav ?? (proj.getV('production.cavities') || 1),
        blankWt: g.pw ?? r.castWt,
        pourWt: g.G,
        riserWt: r.riserUnit ?? r.riserWt,
        castingMass: r.castingMass,
        riserWtTotal: r.riserWtTotal,
        gatingWtResidual: r.gatingWtResidual,
        designYield: (g.ya != null ? g.ya : (g.yv ?? r.designYield ?? null)),
      });
      out.push(`<table>
        ${stat('单件毛坯重', fmt(ledger.blankWt, 2) + ' kg')}
        ${stat('整模铸件毛坯重', fmt(ledger.blankTotal, 2) + ' kg（× ' + ledger.cav + ' 腔）')}
        ${stat('浇注重量 G', fmt(ledger.pourWt, 2) + ' kg')}
        ${stat('设计预估出品率（用于反算 G）', (ledger.designYield != null ? fmt(ledger.designYield, 1) : '—') + '%')}
        ${stat('铸件占 G（恒等反算，不是实重统计）', ledger.productShare != null ? fmt(ledger.productShare, 1) + '%' : '—')}
        ${stat('参考区间', (r.range || []).join('~') + '%')}
        ${stat('单套冒口重（现有输出）', ledger.riserUnit != null ? fmt(ledger.riserUnit, 2) + ' kg' : '—')}
        ${stat('整模冒口重（假设每腔一套）', ledger.riserTotal != null ? fmt(ledger.riserTotal, 2) + ' kg' : '—')}
        ${stat('浇道重（反推残差，假设每腔一套冒口）', ledger.gatingEst != null ? fmt(ledger.gatingEst, 2) + ' kg' : '—')}
      </table>
      <div class="meta">口径说明：整模铸件/冒口重优先取核心新增整模字段；G 由预估出品率反推，
        浇道重是“G − 整模铸件 − 整模冒口”的反推残差，不是实测浇道重量。本表是设计口径的重量分解，不是实称产出。
        当前为工艺预估值；获得实际出品率后，可手动输入并回算相关参数（独立「出品率与铁水重量」计算器）。</div>`);
    }
  } else if (id === 'chill' && r) {
    if (r.blocked) {
      out.push(`<div class="warn">⛔ ${esc(r.note || '自动冷铁推荐不可用')}</div>`);
    } else {
      out.push(`<table>${stat('冷铁厚度', Array.isArray(r.thickness) ? r.thickness.map(v => fmt(v, 1)).join('~') + ' mm' : fmt(r.mid, 1) + ' mm')}${stat('推荐值', fmt(r.mid, 1) + ' mm')}${stat('类型', esc(r.type))}</table>`);
      if (r.warnings?.length) out.push(`<div class="warn">${r.warnings.slice(0, 4).map(w => esc(w.replace(/^[❌⚠️✅]+\s*/, '')) + '<br>').join('')}</div>`);
    }
  } else if (id === 'sandbox' && r) {
    out.push(`<table>${stat('砂型最小壁厚', fmt(r.minWall, 0) + ' mm')}${stat('砂型轮廓', fmt(r.dim, 0) + ' mm')}${stat('铸件重', fmt(r.wt, 1) + ' kg')}</table>`);
    if (r.warning) out.push(`<div class="warn">${esc(r.warning)}</div>`);
  } else if (id === 'machining' && r) {
    if (r.unsupported) {
      out.push(`<div class="warn">ℹ️ ${esc(r.note || '该工艺×材质无标准 RMA 等级')}</div>`);
    } else {
      out.push(`<table>${stat('余量范围', fmt(r.min, 1) + '~' + fmt(r.max, 1) + ' mm')}${stat('推荐值', fmt(r.mid, 1) + ' mm')}${stat('等级', (r.grades || []).join('~'))}</table>`);
    }
  } else if (id === 'charge' && r) {
    if (r.unsupported) {
      out.push(`<div class="warn">${esc(r.note || '暂不支持该牌号')}</div>`);
    } else {
      out.push(`<table>${stat('牌号', esc(r.defGrade))}${stat('铁水总重', fmt(r.pourWt, 1) + ' kg')}${stat('目标碳当量 CE', r.targetCE ? fmt(r.targetCE, 2) + '%' : '—')}${stat('成分平衡', r.allOk ? '全部达标' : '有差额，见补料建议', r.allOk)}</table>`);
      if (r.sugs?.length) out.push(`<div class="warn">${r.sugs.slice(0, 4).map(s => esc(`${s.label} +${s.kg} kg`) + '<br>').join('')}</div>`);
    }
  } else if (id === 'shakeout' && r) {
    const [lo, hi] = r.timeRange || [0, 0];
    out.push(`<table>${stat('型内冷却时间', fmt(lo, 0) + (r.unit === 'h' ? '~' + fmt(hi, 1) + ' h' : '~' + fmt(hi, 0) + ' min'))}${stat('开箱温度', fmt(r.shakeTemp, 0) + ' ℃')}</table>`);
    if (r.warnings?.length) out.push(`<div class="warn">${r.warnings.slice(0, 3).map(w => esc(w.replace(/^[❌⚠️✅]+\s*/, '')) + '<br>').join('')}</div>`);
  } else if (id === 'shrinkage' && r) {
    out.push(`<table><tr><th>方向 (mm)</th><th>收缩率</th><th>放尺量 (mm)</th><th>样板尺寸 (mm)</th></tr>` +
      (r.dirs || []).map(d => `<tr><td>${fmt(d.size, 0)}</td><td>${fmt(d.rate, 2)}%</td><td>${fmt(d.amount, 2)}</td><td>${fmt(d.pattern, 1)}</td></tr>`).join('') + `</table>`);
    out.push(`<p class="meta">综合比例：${r.combined != null ? fmt(r.combined, 2) + '%' : '不推荐（方向差 ' + fmt(r.spread, 2) + '% ≥ 0.2%，建议分方向放缩水）'} · 参考区间 ${esc(r.range || '')}</p>`);
  }
  return out.join('');
}

const SHAPE_TEXT = {
  cyl: '圆柱形', sphere: '球形', sphere_head: '球顶圆柱暗冒口', square: '正方柱', insulated: '发热/保温冒口',
};
/** 0 表示“自动/未指定”的尺寸类参数不进入报告，避免把 0 mm 当成真实设计输入。 */
const autoHide = (v) => Number(v) > 0 ? fmt(v, 0) : null;
const showMm = (v) => Number(v) > 0 ? fmt(v, 0) : '未指定';
const showRh = (v) => Number(v) > 0 ? fmt(v, 0) : '未指定（计算按 0）';

function infoTable(rows) {
  const shown = rows.filter(([, v]) => v != null && v !== '');
  return `<table class="rpt-table"><tr><th style="width:28%">项目</th><th>数值</th><th style="width:20%">来源</th></tr>${
    shown.map(([k, v, src]) => `<tr><td>${esc(k)}</td><td>${v}</td><td>${src || '—'}</td></tr>`).join('')
  }</table>`;
}
const srcOf = (path) => {
  const p = proj.get(path);
  return p ? (SRC_BADGE_TEXT[p.src] || esc(p.src || '—')) : '—';
};

function dimOfRiser(r) {
  if (!r || r.blocked) return '不可用';
  if (r.designType === 'insulated') {
    return r.D > 0 && r.H > 0 ? `⌀${fmt(r.D, 0)} × H${fmt(r.H, 0)} mm` : '—';
  }
  return r.sd?.label ? r.sd.label(r.D, r.H) : (r.D > 0 && r.H > 0 ? `⌀${fmt(r.D, 0)} × H${fmt(r.H, 0)} mm` : '—');
}

function kpi(label, value, note = '') {
  return `<div class="rpt-kpi"><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div>${note ? `<div class="n">${esc(note)}</div>` : ''}</div>`;
}

/** 0. 摘要：先给结论，再给有效性；详细数据在后文展开。 */
function summarySection(results, extra) {
  const g = results?.gating;
  const gCamp = isCampbellGating(g);
  const riser = results?.riser;
  const risks = collectRisks(results || {}, { limit: 20 });
  const top = risks.slice(0, 3);
  return reportSection('0. 报告摘要',
    `<div class="rpt-kpis">
      ${gCamp
        ? (g.blocked
          ? kpi('浇注系统（Campbell 简化速算）', '未计算（方式A待完成冒口）', '请先完成冒口设计并重新分析，或切换到方式B「按产品重量占比估算」')
          : kpi('浇注系统（Campbell 简化速算）', `${fmt(g.pourTime, 1)} s`, `总内浇口目标面积 ${fmt(g.G_theory_mm2 ?? g.A_mm2, 0)} mm² · 最终速度 ${fmt(g.v, 2)} m/s · 非原著完整方法`))
        : kpi('浇注系统', g ? `${fmt(g.G, 1)} kg · ${fmt(g.t, 1)} s` : '未执行', g ? `阻流截面 ${fmt(g.A, 0)} mm²` : '本次未选择浇注系统计算')}
      ${kpi('冒口设计', riser ? (riser.blocked ? '不可用' : dimOfRiser(riser)) : '未执行', riser?.blocked ? '自动冒口建议已阻止' : (riser ? `设计模数 Mc ${fmt(riser.Mc, 1)} mm` : '本次未选择冒口计算'))}
      ${kpi('风险与待确认', risks.length ? `${risks.length} 项` : '无 P0/P1', top.length ? `最高 ${top[0].level}` : '请继续查看模块级提示')}
    </div>
    ${statusHtml(extra)}
    ${top.length ? `<div class="rpt-warning"><b>最高优先级提示</b><br>${top.map(rk => `<b>${rk.level}</b> ${esc(fillVars(rk.textKey, rk.params))}`).join('<br>')}</div>` : ''}`
  );
}

/**
 * 生成完整工艺报告 HTML（19.txt 十二：只含用户实际选择的模块）
 * @param {object} results  designCenter 本次执行结果（模块 id → calcs 输出）
 * @param {object} [extra]  { fileName, sampling, modelImage }  STL 会话/可选模型图
 */
export function buildWorkflowReport(results, extra = {}) {
  const m = CALC_MANIFEST;
  const doneIds = Object.keys(results || {}).filter(id => results[id]);
  const stl = proj.get('meta.stlSession')?.v;
  const fileName = extra.fileName || stl?.fileName || '—';
  const shownFile = fileName === '—' ? '' : fileName;

  const size = proj.getV('geometry.size') || [0, 0, 0];
  const sizeTxt = Array.isArray(size) && size.some(v => Number(v) > 0) ? size.map(v => fmt(v, 0)).join(' × ') + ' mm' : '—';
  const tri = proj.getV('geometry.triCount');
  const geomStatus = proj.getV('geometry.geomStatus');
  const meshTxt = tri != null ? statusLabel(geomStatus, proj.getV('geometry.meshIssues')) : '未提供（未导入 STL）';

  const modelInfo = infoTable([
    ['STL 文件', shownFile ? `<b>${esc(shownFile)}</b>` : '未提供（未导入 STL）', '—'],
    ['长度单位', 'mm（STL 文件不含单位，按 mm 解释）', '—'],
    ['材料大类', esc(proj.getV('material.family') || '—'), srcOf('material.family')],
    ['密度（液态 / 固态）', `${fmt(proj.getV('material.liquidDensity'), 2)} / ${fmt(proj.getV('material.solidDensity'), 2)} g/cm³`, `${srcOf('material.liquidDensity')} / ${srcOf('material.solidDensity')}`],
    ['净重 / 毛坯重', `${fmt(proj.getV('geometry.netWeightKg'), 2)} / ${fmt(proj.getV('geometry.blankWeightKg'), 2)} kg`, `${srcOf('geometry.netWeightKg')} / ${srcOf('geometry.blankWeightKg')}`],
    ['体积', `${fmt(proj.getV('geometry.volumeCm3'), 1)} cm³`, srcOf('geometry.volumeCm3')],
    ['外形尺寸', sizeTxt, srcOf('geometry.size')],
    ['主体壁厚 / 最大壁厚', `${fmt(proj.getV('process.wallUsed') || proj.getV('geometry.wallAvg'), 1)} / ${fmt(proj.getV('geometry.wallMax'), 1)} mm`, `${srcOf('process.wallUsed')} / ${srcOf('geometry.wallMax')}`],
    ['一模件数 / 目标产量', `${fmt(proj.getV('production.cavities'), 0)} 件 / ${fmt(proj.getV('production.qty'), 0)} 件`, `${srcOf('production.cavities')} / ${srcOf('production.qty')}`],
    ['三角面数量', fmt(tri, 0), srcOf('geometry.triCount')],
    ['网格校验', meshTxt, srcOf('geometry.geomStatus')],
    ['STL 会话', stl?.fingerprint ? '已绑定当前文件' : '未导入（手动模式）', srcOf('meta.stlSession')],
  ]);
  const modelSection = reportSection('1. 零件与模型信息', modelInfo);
  const headerImage = reportHeaderFigure(extra.modelImage, shownFile ? `${shownFile} 模型预览` : 'STL 模型预览');

  /* V2.3.0（332.txt）：经典模式关键输入保持原表；Campbell 模式只列共用/模式专属参数，不混列经典浇注专属项。 */
  const gCampForInputs = isCampbellGating(results?.gating) || proj.getV('process.gatingMode') === 'campbell';
  const classicKeyRows = [
    ['material.yieldSug', '设计预估出品率（用于反算 G）', '%'],
    ['production.line', '造型线'],
    ['production.method', '铸造方法'],
    ['process.pourPos', '浇注方向'],
    ['process.Ho', '内浇道至上箱面', 'mm', showMm],
    ['process.ph', '铸件高度', 'mm', showMm],
    ['process.riserHeight', 'RH（冒口顶面高出铸件顶面）', 'mm', showRh],
    ['process.riserShape', '冒口形状', '', v => SHAPE_TEXT[v] || v],
    /* V2.3.0（R阶段）：可选 Vc——未填时 transform 返回 null 不产生行（经典报告零变化）。 */
    ['process.riserVolumeMm3', '补缩区铸件毛坯体积 Vc（可选）', 'mm³', v => Number(v) > 0 ? fmt(v, 0) : null],
    ['process.ratioKey', '浇注系统比例', '', v => v === RATIO_CUSTOM_KEY
      ? `自定义（${[proj.getV('process.ratioCustomS'), proj.getV('process.ratioCustomR'), proj.getV('process.ratioCustomG')].map(formatRatioNumber).join(' : ')}）`
      : v],
    ['process.filterUsed', '过滤网', '', v => v ? '使用' : '不使用'],
    ['process.gateThk', '内浇道厚度', 'mm', autoHide],
    ['production.ingateN', '内浇道个数', '个', autoHide],
    ['process.runnerThk', '横浇道厚度', 'mm', autoHide],
    ['production.runnerN', '横浇道条数', '条', autoHide],
    ['process.runnerSection', '横浇道截面', '', v => v || '自动'],
    ['production.trapezoidN', '梯形横浇道条数', '条', autoHide],
    ['process.ventD', '排气孔直径', 'mm', autoHide],
  ];
  const campbellKeyRows = [
    ['production.line', '造型线'],
    ['production.method', '铸造方法'],
    ['process.riserShape', '冒口形状', '', v => SHAPE_TEXT[v] || v],
    ['process.riserVolumeMm3', '补缩区铸件毛坯体积 Vc（可选，旧单热节）', 'mm³', v => Number(v) > 0 ? fmt(v, 0) : null],
    ['process.gatingMode', '浇注系统计算模式', '', v => v === 'campbell' ? 'Campbell新型浇注系统（简化速算）' : '经典浇注系统'],
    ['process.campbellWeightMode', 'Campbell总重计算方式', '', v => v === 'ratio' ? '按产品重量占比估算（方式B）' : '按已设计冒口重量计算（方式A，默认）'],
    ['process.campbellProductRatio', '产品重量占比（Campbell，方式B）', '%', v => (proj.getV('process.campbellWeightMode') || 'actual') !== 'ratio' ? null : (Number(v) > 0 ? fmt(v, 2) : '材料默认')],
    ['process.campbellGateCount', '单件物理内浇口数', '个/件'],
    ['process.campbellLocalWall', '内浇口连接处局部壁厚（Campbell）', 'mm', v => Number(v) > 0 ? fmt(v, 2) : '留空（自动采用模型识别主体壁厚）'],
    ['process.campbellSprueShape', '直浇道形状（Campbell）', '', v => v === 'circle' ? '圆形' : '长条形'],
    ['process.campbellSprueThk', '长条形直浇道手动厚度（Campbell）', 'mm', v => proj.getV('process.campbellSprueShape') === 'circle' ? null : (Number(v) > 0 ? fmt(v, 3) : '自动推荐（内部4:1工程默认）')],
    ['process.campbellRunnerShape', '横浇道形状（Campbell）', '', v => v === 'circle' ? '圆形' : (v === 'flat' ? '扁梯形' : '自动跟随直浇道')],
    ['process.campbellGateThk', '内浇口厚度（Campbell）', 'mm', v => Number(v) > 0 ? fmt(v, 3) : '自动'],
  ];
  const keyInputSection = reportSection('2. 关键输入与来源', `${paramsTable(gCampForInputs ? campbellKeyRows : classicKeyRows)}<p class="rpt-muted">未列出的参数表示本次没有有效输入或使用模块内部默认值；参数来源徽章与结果页同源。</p>`);

  const moduleWarnCount = doneIds.reduce((n, id) => {
    const r = results[id];
    const w = Array.isArray(r?.warnings) ? r.warnings.length : 0;
    const s = Array.isArray(r?.sugs) ? r.sugs.filter(x => !String(x).startsWith('✅')).length : 0;
    return n + w + s;
  }, 0);

  const hotSection = reportSection('3. 热结与结构分析',
    `${hotspotTable()}
     <h3>结构工艺性检查</h3>${page1ReportHtml()}`);

  const riserSection = reportSection('4. 🏗️ 冒口设计',
    results?.riser ? moduleResultHtml('riser', results.riser, results)
      : '<p class="rpt-muted">本次未执行冒口计算，或冒口结果不可用。</p>');

  const gCamp = isCampbellGating(results?.gating);
  const gatingSection = reportSection(gCamp ? '5. 🏗️ Campbell浇注系统设计（简化速算）' : '5. 🏗️ 浇注系统设计',
    results?.gating ? moduleResultHtml('gating', results.gating, results)
      : '<p class="rpt-muted">本次未执行浇注系统计算，或结果不可用。</p>');

  const otherIds = doneIds.filter(id => id !== 'gating' && id !== 'riser' && !(id === 'yield' && results.gating));
  const otherSection = reportSection('6. 其他工艺模块', otherIds.length
    ? otherIds.map(id => {
      const c = m.find(x => x.id === id);
      return `<h3>${c?.icon || ''} ${c?.name || id}</h3>${moduleResultHtml(id, results[id], results) || '<p class="rpt-muted">该模块没有可展示的结果。</p>'}`;
    }).join('')
    : `<p class="rpt-muted">本次未启用其他附加工艺模块。${results?.gating && results?.yield && !gCamp ? '出品率与整模重量账目已并入第 5 节浇注系统设计。' : ''}${gCamp ? 'Campbell 模式下不展示经典整模重量账本 / 出品率账本。' : ''}</p>`);

  const samplingHtml = extra.sampling?.warning
    ? `<div class="rpt-warning">⚠️ ${esc(extra.sampling.detail || '采样分辨率不足，结果需复核。')}</div>`
    : '<p class="rpt-muted">采样分辨率正常。</p>';
  const riskHtml = riskSection(results) || '<p class="rpt-muted">未发现跨模块 P0/P1 风险。</p>';
  const riskSectionHtml = reportSection('7. 风险、校验与适用限制',
    `${riskHtml}
     ${samplingHtml}
     ${moduleWarnCount ? `<p class="rpt-muted">模块级警告/提示共 ${moduleWarnCount} 条，已随对应模块列在第 4～6 节，本节不重复全文。</p>` : '<p class="rpt-muted">未发现模块级警告/提示。</p>'}
     <div class="rpt-quote"><b>适用条件：</b>材料、收缩率、补缩效率、最小壁厚、圆角、拔模斜度等均含经验参数或标准参考值，应结合本厂工艺、合金牌号、实际生产条件与首件验证使用；不得把经验值当作普遍适用的工程定律。</div>
     <div class="rpt-quote"><b>数据缺口：</b>本报告不代表已完成真实生产验证。缺少实测出品率、温度、浇注操作记录或铸造模拟结果时，只能作为设计计算记录。</div>
     ${results?.gating && !gCamp ? '<div class="rpt-quote"><b>出品率口径：</b>只展示设计预估出品率与设计口径的重量分解，不把推算值称为实际出品率；实际出品率请用本厂实绩在独立「出品率与铁水重量」计算器中回算。</div>' : ''}
     <p class="rpt-muted">结果有效性、分析失败、缺失参数和“待重新分析”状态以第 0 节为准。</p>`);

  const versionSection = reportSection('8. 版本与生成信息', `<table class="rpt-table">
    <tr><th>应用版本</th><td>Casting Toolbox ${VERSION_LABEL}</td></tr>
    <tr><th>热结引擎</th><td>Hotspot Engine V3（Local V/A + Adaptive Sampling）</td></tr>
    <tr><th>计算核心</th><td>calcs/ 单一核心（与独立计算器一致）</td></tr>
    <tr><th>参数来源</th><td>🟢 STL 自动 / 🔵 计算得到 / 🟡 用户输入 / 🟠 用户修改 / 🟡 生产场景 / 🟡 系统默认</td></tr>
    <tr><th>报告生成</th><td>${esc(new Date().toLocaleString('zh-CN', { hour12: false }))}</td></tr>
  </table>`);

  return reportDocument({
    title: '铸造工艺计算报告',
    subtitle: shownFile,
    meta: [`生成时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`, `Casting Toolbox ${VERSION_LABEL}`, '引擎：Hotspot V3 + calcs 单一计算核心'],
    headerImage,
    body: `${summarySection(results, extra)}${modelSection}${keyInputSection}${hotSection}${riserSection}${gatingSection}${otherSection}${riskSectionHtml}${versionSection}`,
  });
}
