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
import { gatingFacts, riserItemFacts, collectRisks } from './resultFacts.js';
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
      if (!p || p.v == null || p.v === '' || (Array.isArray(p.v) && !p.v.some(x => x > 0))) return '';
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

/** 单模块结果 → HTML 摘要（复用结果中心的展示数据，无公式） */
function moduleResultHtml(id, r, allResults = {}) {
  const out = [];
  const stat = (k, v, ok = null) => `<tr><td>${k}</td><td><b>${v}</b>${ok === null ? '' : ok ? ' ✅' : ' ⚠️'}</td></tr>`;
  if (id === 'gating' && r) {
    /* R6-S3.1（154.txt §八）：报告与结果页共用 gatingFacts 的三段/整模账目/RH 口径。
       所有缺失字段一律 fmt → '—'，不出现 undefined / NaN。 */
    const gf = gatingFacts(r, allResults);
    const ledger = gf.ledger;
    // PHASE 73 P1 修复：s_r/r_r/g_r 缺失时原样插值会打印 "undefined : undefined : undefined"
    const ratioTxt = [r.s_r, r.r_r, r.g_r].every(v => typeof v === 'number' && Number.isFinite(v))
      ? `（${fmt(r.s_r, 2)} : ${fmt(r.r_r, 2)} : ${fmt(r.g_r, 2)}）` : '';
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
      ${stat('系统比例', esc(r.ratioKey || '—') + ratioTxt)}
    </table>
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
        out.push(`<table><tr><th>热结</th><th>设计模数 Mc</th><th>Mc 来源</th><th>发热/保温尺寸</th><th>目标体积</th><th>实际几何体积</th></tr>` +
          r.items.map(it => `<tr><td>H${it.hsId ?? '—'}</td><td>${fmt(it.Mc, 1)} mm</td><td>${mcSrcText(it.mcSrc) || '—'}</td><td>${dimOf(it)}</td><td>${fmt(it.V1 / 1000, 1)} cm³</td><td>${fmt(it.Vactual / 1000, 1)} cm³</td></tr>`).join('') +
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
      out.push(`<table>${mcSrc ? stat('设计模数 Mc', fmt(r.Mc, 1) + ' mm（' + mcSrc + '）') : ''}${stat('冒口形状', esc(r.sd?.name || '圆柱形'))}${stat('冒口尺寸', dim)}${stat('H/D（高度 / 直径）', hdTxt)}${stat('目标冒口模数 Mr_target', fmt(MrT, 2) + ' mm（Mc × ' + fmt(r.targetRatio != null ? r.targetRatio : 1.2, 2) + '）')}${stat('实际模数 Mr_actual', fmt(r.Mr_act, 2) + ' mm（≥目标 ' + fmt(MrT, 2) + '）', r.modOk)}${stat('补缩效率', fmt(r.eff * 100, 0) + '%')}${stat('冒口体积 Vr', fmt(r.Vr / 1000, 1) + ' cm³')}${stat('可补缩量 = Vr × 补缩效率', fmt(rf?.effVCm3, 1) + ' cm³')}${r.M_neck != null ? stat('冒口颈参考 M_N', fmt(r.M_neck, 2) + ' mm') : ''}${r.d_neck != null ? stat('冒口颈直径 d_N', fmt(r.d_neck, 0) + ' mm') : ''}</table>`);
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
        // S5-01：旧体积参考列已移除（不是设计判据，也不再作为用户需要处理的提示）。
        out.push(`<table><tr><th>热结</th><th>设计模数 Mc</th><th>Mc 来源</th><th>冒口尺寸</th><th>目标模数 Mr_target</th></tr>` +
          r.items.map(it => `<tr><td>H${it.hsId ?? '—'}</td><td>${fmt(it.Mc, 1)} mm</td><td>${mcSrcText(it.mcSrc) || '—'}</td><td>${dimOf(it)}</td><td>${fmt(it.Mr_target != null ? it.Mr_target : it.Mr_need, 2)} mm</td></tr>`).join('') +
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
  } else if (id === 'yield' && r) {
    /* R6-S3（153.txt §四）/ S4（155.txt §2.2）：原报告写「铸件重量 = r.castWt（单件）」
       再除以「r.pourWt（整模 G）」，型腔数 > 1 时出品率被除以型腔数；`r.runnerWt` 还包含冒口。
       S4 在核心**新增**整模字段（旧字段语义未改），报告优先消费新字段并列整模账目；
       仍不把任何“铸件 ÷ G”百分比当作实称最终出品率。 */
    const g = allResults?.gating || null;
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
  const riser = results?.riser;
  const risks = collectRisks(results || {}, { limit: 20 });
  const top = risks.slice(0, 3);
  return reportSection('0. 报告摘要',
    `<div class="rpt-kpis">
      ${kpi('浇注系统', g ? `${fmt(g.G, 1)} kg · ${fmt(g.t, 1)} s` : '未执行', g ? `阻流截面 ${fmt(g.A, 0)} mm²` : '本次未选择浇注系统计算')}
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

  const keyInputSection = reportSection('2. 关键输入与来源', `${paramsTable([
    ['material.yieldSug', '设计预估出品率（用于反算 G）', '%'],
    ['production.line', '造型线'],
    ['production.method', '铸造方法'],
    ['process.pourPos', '浇注方向'],
    ['process.Ho', '内浇道至上箱面', 'mm', showMm],
    ['process.ph', '铸件高度', 'mm', showMm],
    ['process.riserHeight', 'RH（冒口顶面高出铸件顶面）', 'mm', showRh],
    ['process.riserShape', '冒口形状', '', v => SHAPE_TEXT[v] || v],
    ['process.ratioKey', '浇注系统比例'],
    ['process.gateThk', '内浇道厚度', 'mm', autoHide],
    ['production.ingateN', '内浇道个数', '个', autoHide],
    ['process.runnerThk', '横浇道厚度', 'mm', autoHide],
    ['production.runnerN', '横浇道条数', '条', autoHide],
    ['process.runnerSection', '横浇道截面', '', v => v || '自动'],
    ['production.trapezoidN', '梯形横浇道条数', '条', autoHide],
    ['process.ventD', '排气孔直径', 'mm', autoHide],
  ])}<p class="rpt-muted">未列出的参数表示本次没有有效输入或使用模块内部默认值；参数来源徽章与结果页同源。</p>`);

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

  const gatingSection = reportSection('5. 🏗️ 浇注系统设计',
    results?.gating ? moduleResultHtml('gating', results.gating, results)
      : '<p class="rpt-muted">本次未执行浇注系统计算，或结果不可用。</p>');

  const otherIds = doneIds.filter(id => id !== 'gating' && id !== 'riser' && !(id === 'yield' && results.gating));
  const otherSection = reportSection('6. 其他工艺模块', otherIds.length
    ? otherIds.map(id => {
      const c = m.find(x => x.id === id);
      return `<h3>${c?.icon || ''} ${c?.name || id}</h3>${moduleResultHtml(id, results[id], results) || '<p class="rpt-muted">该模块没有可展示的结果。</p>'}`;
    }).join('')
    : `<p class="rpt-muted">本次未启用其他附加工艺模块。${results?.gating && results?.yield ? '出品率与整模重量账目已并入第 5 节浇注系统设计。' : ''}</p>`);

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
     ${results?.gating ? '<div class="rpt-quote"><b>出品率口径：</b>只展示设计预估出品率与设计口径的重量分解，不把推算值称为实际出品率；实际出品率请用本厂实绩在独立「出品率与铁水重量」计算器中回算。</div>' : ''}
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
