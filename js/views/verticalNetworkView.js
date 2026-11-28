// ============================================================
// 垂直造型线 · 自由结构编辑界面（基础版）
// ------------------------------------------------------------
// 只使用新 Network 模型与独立计算入口。旧 DISA 默认视图不在此重写。
// 强调：
//   · 结构树与结果一一对应，点击结构图节点可定位输入/结果；
//   · 图只展示，不参与计算；
//   · 自由结构 F4/Branch、自由减压/混合 F8/F9 不生成正式尺寸；
//   · 固定面积不自动修改，容量不证明实际分流。
// ============================================================
import {
  createDefaultVerticalNetwork, runVerticalNetwork, adaptLegacyVerticalNetwork,
  VG_NET_STATUS, VG_NET_STATUS_TEXT, VG_NET_SYSTEMS,
} from '../../calcs/verticalGatingNetwork.js';
import {
  recommendVerticalNetwork, RECOMMEND_STATUS,
} from '../../calcs/verticalGatingNetworkRecommend.js';
import {
  VG_SYSTEMS, VG_MATERIALS, recommendIngateSFree, FREE_INGATE_S_MIN_MM, recommendedPourTime,
} from '../../calcs/verticalGating.js';
import { verticalNetworkDiagramSvg } from './verticalNetworkDiagram.js';
import { verticalHGuideSvg } from './verticalHGuide.js';
import { saveFile } from '../download.js';
import {
  loadVerticalNetworkDraft, saveVerticalNetworkDraft, clearVerticalNetworkDraft,
  createVerticalNetworkExport, parseVerticalNetworkDocument,
} from '../model/verticalGatingNetworkStore.js';
import {
  readLegacyVerticalInput, setLegacySourceLabel, readLegacySourceLabel, clearLegacySourceLabel,
} from '../model/verticalGatingLegacyBridge.js';
import {
  WEIGHT_MODE, inspectWeightMode, nextNetworkId, branchCastings, branchQuantity,
  setBranchQuantity, applyUniformProductWeight, unifyCastingWeights,
  fixedAreasReferencingIngates,
} from '../model/verticalGatingNetworkQuantity.js';
import { isEn, onChange } from '../i18n/index.js';

const L = (zh, en) => (isEn() ? en : zh);
const fmt = (v, d = 1) => (Number.isFinite(Number(v)) ? String(parseFloat(Number(v).toFixed(d))) : '—');
function formatTime(iso) {
  try {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleString() : String(iso || '');
  } catch (e) { return String(iso || ''); }
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const num = (raw) => (String(raw).trim() === '' ? null : Number(raw));
const statusText = (st) => {
  const x = VG_NET_STATUS_TEXT[st];
  return x ? (isEn() ? x.en : x.zh) : (st || '—');
};
const statusBadge = (st) => `<span class="vgn-status vgn-status-${String(st || 'none').toLowerCase()}">${esc(statusText(st))}</span>`;
const GRADE_LABEL = { normal: '正常', acceptable: '可接受', light: '轻微超限', severe: '严重超限' };
const GRADE_LABEL_EN = { normal: 'Normal', acceptable: 'Acceptable', light: 'Slightly over', severe: 'Severe' };
const NORMAL_MATERIALS = ['灰铸铁', '球铁(QT)', '铝合金'];
const MATERIAL_SYSTEM_SUGGESTIONS = {
  '灰铸铁': ['pressurized'],
  '球铁(QT)': ['decompressed', 'mixed'],
  '铝合金': ['decompressed', 'mixed'],
  '铜合金': ['decompressed'],
};
const POS_OPT = [
  { v: 'top', zh: '顶入', en: 'Top entry' },
  { v: 'side', zh: '中入', en: 'Side entry' },
  { v: 'bottom', zh: '底入', en: 'Bottom entry' },
];
let localeOff = null;
let pagehideHandler = null;
let activeCleanup = null;
let renderInstance = 0;

function shortMaps(net) {
  const runners = Array.isArray(net.runners) ? net.runners : [];
  const layers = [...(net.layers || [])].sort((a, b) => a.index - b.index);
  const segments = net.segments || [], branches = net.branches || [];
  const castings = net.castings || [], ingates = net.ingates || [];
  const runnerNo = new Map(runners.map((r, i) => [r.id, i + 1]));
  const layerNo = new Map(layers.map((l, i) => [l.id, i + 1]));
  const segLabel = new Map(), branchLabel = new Map(), castingLabel = new Map();
  const ingateToCasting = new Map(ingates.map((x) => [x.id, x.castingId]));
  for (const r of runners) {
    for (const l of layers) {
      const sg = segments.find((x) => x.runnerId === r.id && x.layerId === l.id);
      if (!sg) continue;
      const rn = runnerNo.get(r.id), ln = layerNo.get(l.id);
      segLabel.set(sg.id, `R${rn}·L${ln}`);
      let bi = 0;
      for (const b of branches.filter((x) => x.segmentId === sg.id)) {
        bi++;
        branchLabel.set(b.id, `R${rn}·L${ln}·B${bi}`);
        let ci = 0;
        for (const c of castings.filter((x) => x.branchId === b.id)) {
          ci++;
          castingLabel.set(c.id, `R${rn}·L${ln}·B${bi}·C${ci}`);
        }
      }
    }
  }
  return {
    runners, layers, segments, branches, castings, ingates,
    runnerNo, layerNo, segLabel, branchLabel, castingLabel, ingateToCasting,
    label: (id) => segLabel.get(id) || branchLabel.get(id) || castingLabel.get(id) || (runnerNo.has(id) ? `R${runnerNo.get(id)}` : id),
  };
}

/**
 * 与 runVerticalNetwork 的自动 t 完全相同的只读展示值：
 * 取各铸件推荐时间的最大值；不写入 network，不改变计算逻辑。
 */
function autoCommonPourTime(net, material, wallMm, moldSpeed) {
  const castings = Array.isArray(net?.castings) ? net.castings : [];
  const wall = Number(wallMm);
  if (!(wall > 0) || !castings.length) return null;
  const recs = castings
    .map((c) => recommendedPourTime({
      mat: material,
      Gc: Number(c.weightKg),
      wallMm: wall,
      moldSpeed: Number.isFinite(Number(moldSpeed)) ? Number(moldSpeed) : null,
    }))
    .filter(Boolean);
  if (!recs.length) return null;
  return recs.reduce((a, x) => (x.tRec > a.tRec ? x : a), recs[0]).tRec;
}

const newId = nextNetworkId;

function removeNodes(net, remove) {
  const rid = remove;
  net.branches = (net.branches || []).filter((b) => !rid.has(b.segmentId) && !rid.has(b.id));
  net.castings = (net.castings || []).filter((c) => !rid.has(c.branchId) && !rid.has(c.id));
  net.ingates = (net.ingates || []).filter((ig) => !rid.has(ig.branchId) && !rid.has(ig.castingId) && !rid.has(ig.id));
  net.segments = (net.segments || []).filter((sg) => !rid.has(sg.runnerId) && !rid.has(sg.id));
  net.runners = (net.runners || []).filter((r) => !rid.has(r.id));
  net.fixedAreas = (net.fixedAreas || []).filter((fa) => !rid.has(fa.targetId) && !rid.has(fa.id));
}

export function renderVerticalNetwork(container, calc, opts = {}) {
  const thisRender = ++renderInstance;
  // 重新进入本视图时清理上一实例的页面卸载监听与待保存定时器，
  // 避免旧 Network 在新页面里回写覆盖新草稿。
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
  if (pagehideHandler) {
    window.removeEventListener('pagehide', pagehideHandler);
    pagehideHandler = null;
  }
  // 本地草稿是输入数据的唯一恢复源；结果永远重新计算。
  const boot = loadVerticalNetworkDraft();
  let net = boot.status === 'ok' ? boot.network : createDefaultVerticalNetwork();
  let edited = false;
  let restoredDraft = boot.status === 'ok';
  let storageBlocked = boot.status === 'corrupt' || boot.status === 'unsupported';
  const storageUnavailable = boot.status === 'unavailable';
  let savedAt = boot.status === 'ok' ? boot.savedAt : null;
  let saveError = null;
  let saveTimer = null;
  let storageNotice = boot.status === 'ok'
    ? { kind: 'ok', text: L(`已恢复本地草稿${boot.savedAt ? `（保存于 ${formatTime(boot.savedAt)}）` : ''}。`, `Restored the local draft${boot.savedAt ? ` (saved ${formatTime(boot.savedAt)})` : ''}.`) }
    : boot.status === 'corrupt'
      ? { kind: 'bad', text: L('本地草稿损坏；原始内容未被覆盖。当前显示的是示例/默认结构，请导入 JSON 或清除损坏草稿。', 'The local draft is corrupted; its raw content was not overwritten. The example/default structure is shown. Import JSON or clear the damaged draft.') }
      : boot.status === 'unsupported'
        ? { kind: 'bad', text: L('本地草稿使用当前不支持的版本；原始内容未被覆盖。请导入兼容 JSON 或清除损坏草稿。', 'The local draft uses an unsupported version; its raw content was not overwritten. Import a compatible JSON file or clear the damaged draft.') }
        : boot.status === 'unavailable'
          ? { kind: 'warn', text: L('浏览器本地存储不可用；无法自动保存或恢复。仍可导入/导出 JSON。', 'Browser local storage is unavailable; auto-save and restore are disabled. JSON import/export still works.') }
          : null;
  let lastResult = null;
  let lastRecommendation = null;
  // sAuto=true: settings.sIngate 保持 null，输入框显示当前自动推荐；
  // sAuto=false: 使用用户显式厚度，不能把已有手动值误判为自动。
  let sAuto = !(Number(net?.settings?.sIngate) > 0);
  // 与 s 相同：自动 t 保持 settings.t=null，输入框只显示自动值。
  let tAuto = !(Number(net?.settings?.t) > 0);
  let positionSwitchNotice = '';
  let legacySourceLabel = boot.status === 'ok' ? readLegacySourceLabel() : '';
  // 无 Casting 时产品重量没有可持久化来源：只保留为本会话输入，不伪造工程数据。
  let emptyProductWeight = null;
  let lastWeightMode = null;
  const branchErrors = new Map();

  const goDefault = () => {
    flushBeforeLeave();
    if (typeof opts.onBack === 'function') opts.onBack();
    else location.hash = '#/calculators/vertical_gating';
  };

  const shell = () => {
    const s = net.settings || {};
    const pos = s.position || 'top';
    const weightInfo = inspectWeightMode(net);
    const productWeightValue = weightInfo.mode === WEIGHT_MODE.UNIFORM
      ? weightInfo.productWeightKg
      : (weightInfo.mode === WEIGHT_MODE.EMPTY && emptyProductWeight != null ? emptyProductWeight : '');
    const productWeightHidden = weightInfo.mode === WEIGHT_MODE.MIXED;
    const mixedWeights = weightInfo.mode === WEIGHT_MODE.MIXED;
    const mixedRange = mixedWeights && weightInfo.minWeightKg != null
      ? `${fmt(weightInfo.minWeightKg, 3)}–${fmt(weightInfo.maxWeightKg, 3)} kg`
      : '';
    const autoT = tAuto ? autoCommonPourTime(net, s.material, s.wallMm, s.moldSpeed) : null;
    const tValue = tAuto ? (autoT != null ? autoT : '') : (s.t ?? '');
    // 铜合金只从普通新建选择中隐藏；已有/导入的铜合金必须保留原值，不能被下拉框首项覆盖。
    const materialKeys = NORMAL_MATERIALS.filter((k) => Object.prototype.hasOwnProperty.call(VG_MATERIALS, k));
    if (s.material && VG_MATERIALS[s.material] && !materialKeys.includes(s.material)) materialKeys.push(s.material);
    const materialLabel = (k) => (k === '铜合金'
      ? L('铜合金（历史/受限）', 'Copper alloy (historical/limited)')
      : k);
    return `
    <div class="page-head vgn-head">
      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px;flex-wrap:wrap">
          <button class="btn btn-ghost" data-back>← ${L('返回', 'Back')}</button>
          <span class="tool-icon" style="width:36px;height:36px;font-size:1.05rem">${esc(calc.icon)}</span>
          <h1 class="page-title" style="font-size:1.2rem">${L('垂直造型线自由结构', 'Vertical molding free structure')}</h1>
          <span class="chip warning">${L('基础版', 'Foundation')}</span>
        </div>
        <p class="page-sub">${L('输入一次产品单件重量，各分支填铸件数量，程序自动生成内部铸件；逐铸件计算内浇口并汇总下游需求。全浇注系统推荐按“正式推荐 / 工程参考”分开标注，不自动修改输入。', 'Enter the product unit weight once and a casting quantity per branch; the structure is generated internally. Ingates are sized per casting and downstream demand is aggregated. Full gating-system recommendations are labelled formal or engineering-reference and never auto-change inputs.')}</p>
        <div class="vgn-quickstart" aria-label="${L('快速上手', 'Quick start')}">
          <span>${L('快速开始：', 'Quick start:')}</span>
          <button type="button" class="vgn-quickstart-link" data-vgn-jump="vgn_step_input">① ${L('材料和基础参数', 'Material and basic input')}</button>
          <span class="vgn-quickstart-sep">→</span>
          <button type="button" class="vgn-quickstart-link" data-vgn-jump="vgn_step_structure">② ${L('设置结构和数量', 'Set structure and quantity')}</button>
          <span class="vgn-quickstart-sep">→</span>
          <button type="button" class="vgn-quickstart-link" data-vgn-jump="vgn_step_results">③ ${L('查看推荐和结构图', 'View recommendations and diagram')}</button>
        </div>
      </div>
      <div class="vgn-head-actions">
        <button class="btn btn-ghost" id="vgn_toDefault" hidden>${L('返回 DISA 默认模板', 'Back to DISA default')}</button>
        <span class="badge-status badge-ready">${L('可用 · 基础', 'Available · foundation')}</span>
      </div>
    </div>

    <div class="calc-single vgn-layout">
      <div class="calc-col">
        <div class="vgn-storage-bar">
          <div class="vgn-storage-main">
            <b>${L('本地草稿', 'Local draft')}</b>
            <span id="vgn_saveState" class="vgn-save-state"></span>
            <span id="vgn_sourceNote" class="vgn-source-note" hidden></span>
            <span class="vgn-storage-hint">${L('仅保存在本机，不会上传。', 'Saved in this browser only; never uploaded.')}</span>
          </div>
          <div class="vgn-storage-actions">
            <button class="btn btn-ghost" type="button" id="vgn_loadLegacy">↩️ ${L('从旧默认模板载入', 'Load default template')}</button>
            <button class="btn btn-ghost" type="button" id="vgn_export">⬇️ ${L('导出 JSON', 'Export JSON')}</button>
            <button class="btn btn-ghost" type="button" id="vgn_importBtn">⬆️ ${L('导入 JSON', 'Import JSON')}</button>
            <input type="file" id="vgn_importFile" accept=".json,application/json" hidden>
            <button class="btn btn-ghost" type="button" id="vgn_clearDraft" hidden>${L('清除损坏草稿', 'Clear damaged draft')}</button>
          </div>
        </div>
        <div id="vgn_storageNotice" class="vgn-storage-notice" role="status" aria-live="polite" hidden></div>
        <div id="vgn_sampleNotice" class="vg-sample-notice" role="status" aria-live="polite"></div>
        <div id="vgn_formError" class="vg-form-error" role="alert" hidden></div>

        <div class="card section-card" id="vgn_step_input">
          <div class="section-card-title"><span class="step-badge">1</span><span>${L('工艺与几何输入', 'Process and geometry')}</span></div>
          <div class="field-grid2">
            <div class="field">
              <label class="field-label" for="vgn_sys">${L('浇注系统', 'Gating system')}</label>
              <select class="field-select" id="vgn_sys">
                ${VG_NET_SYSTEMS.map((k) => `<option value="${k}"${s.system === k ? ' selected' : ''}>${L(VG_SYSTEMS[k].name, VG_SYSTEMS[k].en)}</option>`).join('')}
              </select>
              <div class="field-hint" id="vgn_sysHint"></div>
              <div class="field-hint vgn-sys-suggestion" id="vgn_sysSuggestion"></div>
            </div>
            <div class="field">
              <label class="field-label" for="vgn_mat">${L('材料', 'Material')}</label>
              <select class="field-select" id="vgn_mat">
                ${materialKeys.map((k) => `<option value="${esc(k)}"${s.material === k ? ' selected' : ''}>${esc(materialLabel(k))}</option>`).join('')}
              </select>
              <div class="field-hint" id="vgn_matHint"></div>
              <div class="field-hint vgn-material-history" id="vgn_materialNotice" hidden></div>
            </div>
            <div class="field vgn-product-weight-field" id="vgn_productWeightField"${productWeightHidden ? ' hidden' : ''}>
              <label class="field-label" for="vgn_productWeight">${L('产品单件重量', 'Product unit weight')}</label>
              <div class="f-row"><input class="field-input" type="number" id="vgn_productWeight" min="0" step="0.1" value="${esc(productWeightValue)}" placeholder="${L('如 0.7', 'e.g. 0.7')}"><span class="f-unit">kg</span></div>
              <div class="field-hint" id="vgn_productWeightHint"></div>
              <div class="field-error" id="vgn_productWeightError" role="alert" hidden></div>
            </div>
            <div class="field">
              <label class="field-label" for="vgn_wall">${L('最薄壁厚', 'Minimum wall')}</label>
              <div class="f-row"><input class="field-input" type="number" id="vgn_wall" min="0" step="1" value="${esc(s.wallMm)}"><span class="f-unit">mm</span></div>
            </div>
            <div class="field">
              <label class="field-label" for="vgn_moldSpeed">${L('造型速度', 'Molding rate')}</label>
              <div class="f-row"><input class="field-input" type="number" id="vgn_moldSpeed" min="0" step="10" value="${esc(s.moldSpeed ?? '')}"><span class="f-unit">${L('型/h', 'molds/h')}</span></div>
              <div class="field-hint">${L('用于自动推荐统一 t；可留空。', 'Used for automatic common-t recommendation; optional.')}</div>
            </div>
          </div>

          <div class="vgn-key-process">
            <div class="vgn-key-process-title">${L('关键工艺参数', 'Key process parameters')}</div>
            <div class="field-grid2">
              <div class="field">
                <label class="field-label" for="vgn_t">${L('统一浇注时间 t', 'Common pouring time t')}</label>
                <div class="f-row">
                  <input class="field-input" type="number" id="vgn_t" min="0" step="0.1" value="${esc(tValue)}" placeholder="${L('自动：按最大铸件推荐', 'Auto: from largest casting')}">
                  <span class="f-unit">s</span>
                  <span class="vgn-s-state" id="vgn_tState">${tAuto ? L('自动推荐', 'Auto') : L('手动', 'Manual')}</span>
                  <button class="btn btn-ghost vgn-s-reset" type="button" id="vgn_tReset">${L('恢复推荐', 'Restore recommendation')}</button>
                </div>
                <div class="field-hint" id="vgn_tHint"></div>
              </div>
              <div class="field">
                <label class="field-label" for="vgn_s">${L('内浇口厚度 s', 'Ingate thickness s')}</label>
                <div class="f-row">
                  <input class="field-input" type="number" id="vgn_s" min="1" step="0.5" value="${esc(sAuto ? (Number(s.wallMm) > 0 ? recommendIngateSFree(Number(s.wallMm)) : '') : (s.sIngate ?? ''))}">
                  <span class="f-unit">mm</span>
                  <span class="vgn-s-state" id="vgn_sState">${sAuto ? L('自动推荐', 'Auto') : L('手动', 'Manual')}</span>
                  <button class="btn btn-ghost vgn-s-reset" type="button" id="vgn_sReset">${L('恢复推荐', 'Restore recommendation')}</button>
                </div>
                <div class="field-hint" id="vgn_sHint"></div>
              </div>
            </div>
            <div class="field-hint">${L('这两项直接参与内浇口与浇注系统尺寸计算；自动值会实际参与计算，也可直接手动修改。', 'Both values directly affect ingate and gating-system sizing. Automatic values are used in calculation and can be edited.')}</div>
          </div>

          <div class="vgn-mixed-panel" id="vgn_mixedPanel"${mixedWeights ? '' : ' hidden'}>
            <div class="vgn-mixed-copy">
              <b>${L('混合重量（逐件）', 'Mixed casting weights')}</b>
              <span>${L(
                `当前 ${weightInfo.castingCount} 个铸件使用 ${weightInfo.distinctWeights ?? '多种'} 种不同重量${mixedRange ? `（${mixedRange}）` : ''}。已保留原始重量，不使用统一产品重量覆盖；数量增加沿用该分支末件重量，空分支沿用最近一件已有铸件重量。`,
                `${weightInfo.castingCount} castings currently use ${weightInfo.distinctWeights ?? 'multiple'} different weights${mixedRange ? ` (${mixedRange})` : ''}. Original weights are preserved and are never overwritten by a product weight. Quantity increases copy the branch's last weight; an empty branch copies the nearest existing casting weight.`,
              )}</span>
            </div>
            <div class="vgn-mixed-unify">
              <label class="field-label" for="vgn_unifyWeight">${L('主动统一全部重量', 'Unify all weights explicitly')}</label>
              <div class="f-row">
                <input class="field-input" type="number" id="vgn_unifyWeight" min="0" step="0.1" placeholder="${L('目标重量', 'target weight')}">
                <span class="f-unit">kg</span>
                <button class="btn btn-ghost" type="button" id="vgn_unifyWeights">${L('统一为产品重量', 'Unify to product weight')}</button>
              </div>
            </div>
          </div>

          <details class="vgn-advanced">
            <summary>${L('高级参数：出品率 / 损失因数', 'Advanced: yield / loss factors')}</summary>
            <div class="field-grid2" style="margin-top:8px">
              <div class="field">
                <label class="field-label" for="vgn_yield">${L('出品率', 'Yield')}</label>
                <div class="f-row"><input class="field-input" type="number" id="vgn_yield" min="1" max="99" step="1" value="${esc((Number(s.yieldRate ?? 0.7) * 100))}"><span class="f-unit">%</span></div>
                <div class="field-hint">${L('当前仅记录并校验，不参与自由结构尺寸推荐。', 'Recorded and validated only; it does not affect free-structure sizing.')}</div>
              </div>
              <div class="field">
                <label class="field-label" for="vgn_mr">${L('流道损失因数 m', 'Runner loss factor m')}</label>
                <div class="f-row"><input class="field-input" type="number" id="vgn_mr" min="0.05" max="1" step="0.05" value="${esc(s.mRunner ?? 0.7)}"></div>
                <div class="field-hint">${L('影响流道推荐面积；通常保持默认。', 'Affects runner recommendations; usually keep the default.')}</div>
              </div>
              <div class="field">
                <label class="field-label" for="vgn_mi">${L('内浇口损失因数 m（留空自动）', 'Ingate loss factor m (blank = auto)')}</label>
                <div class="f-row"><input class="field-input" type="number" id="vgn_mi" min="0.05" max="1" step="0.05" value="${esc(s.mIngate ?? '')}" placeholder="${L('自动', 'Auto')}"></div>
                <div class="field-hint">${L('影响内浇口推荐面积；留空按内浇口厚度经验值。', 'Affects ingate recommendations; blank uses the thickness-based experience value.')}</div>
              </div>
            </div>
          </details>
        </div>

        <div class="card section-card" id="vgn_step_structure">
          <div class="section-card-title"><span class="step-badge">2</span><span>${L('自由结构', 'Free structure')}</span></div>
          <div class="vgn-geometry-panel">
            <div class="vgn-geometry-inputs">
              <div class="vgn-geometry-title">${L('A / B / C 几何与有效压头', 'A / B / C geometry and effective head')}</div>
              <div class="field">
                <label class="field-label" for="vgn_pos">${L('内浇口引入位置（全结构一致）', 'Ingate entry position (whole structure)')}</label>
                <select class="field-select" id="vgn_pos">
                  ${POS_OPT.map((x) => `<option value="${x.v}"${pos === x.v ? ' selected' : ''}>${L(x.zh, x.en)}</option>`).join('')}
                </select>
              </div>
              <div class="field" id="vgn_cbField">
                <label class="field-label" for="vgn_cb" id="vgn_cbLabel"></label>
                <div class="f-row"><input class="field-input" type="number" id="vgn_cb" min="0" step="1" value="${esc(s.cbMm ?? '')}"><span class="f-unit">mm</span></div>
                <div class="field-hint" id="vgn_cbHint">${L('H 由 A 与 B/C 自动派生，不重复输入。', 'H is derived from A and B/C; no duplicate H input.')}</div>
              </div>
              <div class="field-hint">${L('A 为逐层的浇口杯液面 → 内浇口距离；B/C 为全结构共用的几何高度。下面的 H 图随引入位置切换。', 'A is the per-layer distance from cup level to ingate; B/C are shared geometry. The H diagram below follows the selected entry position.')}</div>
              <div class="vgn-pos-recommend" id="vgn_posRecommend" hidden>
                <div class="vgn-pos-recommend-copy">
                  <b>${L('底入推荐', 'Bottom-entry recommendation')}</b>
                  <span>${L('减压式/混合式通常优先考虑底入，可采用底入方案。', 'Decompressed/mixed systems usually prefer bottom entry; you may adopt a bottom-entry layout.')}</span>
                  <small id="vgn_posRecommendHint"></small>
                </div>
                <div class="vgn-pos-recommend-c">
                  <label for="vgn_posRecommendC">C</label>
                  <input class="field-input" type="number" id="vgn_posRecommendC" min="0" step="1" value="${esc(s.cbMm ?? '')}" placeholder="${L('产品+冒口总高', 'product + riser')}">
                  <span>mm</span>
                  <button class="btn btn-ghost" type="button" id="vgn_useBottom">${L('采用底入', 'Use bottom entry')}</button>
                </div>
              </div>
              <div class="field-hint" id="vgn_posChangeNote" hidden></div>
            </div>
            <div class="vgn-hguide" id="vgn_hGuide"></div>
          </div>
          <div class="vgn-toolbar">
            <button class="btn btn-ghost" id="vgn_addRunner">＋ ${L('添加垂直流道', 'Add vertical runner')}</button>
            <button class="btn btn-ghost" id="vgn_addLayer">＋ ${L('添加层', 'Add layer')}</button>
            <span class="field-hint">${L('每条流道在每层有一个 Segment；A 在下方按层填写。', 'Every runner has one segment per layer; A is entered per layer below.')}</span>
          </div>
          <div id="vgn_layerStrip" class="vgn-layer-strip"></div>
          <div id="vgn_runList" class="vgn-runner-list"></div>
        </div>

        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">3</span><span>${L('固定面积设置（可选）', 'Fixed area settings (optional)')}</span></div>
          <div class="vgn-toolbar">
            <button class="btn btn-ghost" id="vgn_addFixed">＋ ${L('添加固定面积', 'Add fixed area')}</button>
            <span class="field-hint">${L('这里填写实际固定面积。系统只校核理论可通过的下游重量，不会自动放大面积，也不计算实际分支流量分配。', 'Enter the actual fixed area here. The system only checks theoretical downstream weight capacity; it never enlarges the area and does not calculate actual branch flow split.')}</span>
          </div>
          <div id="vgn_fixedList"></div>
        </div>

        <div class="card section-card" id="vgn_step_results">
          <div class="section-card-title"><span class="step-badge">4</span><span>${L('计算结果', 'Results')}</span></div>
          <div id="vgn_resultAlert" class="vg-result-alert" role="alert" hidden></div>
          <div id="vgn_summary"></div>
          <div class="group-title" style="margin-top:12px">${L('全浇注系统尺寸推荐', 'Full gating-system recommendation')}</div>
          <div id="vgn_recommend"></div>
          <div class="group-title" style="margin-top:12px">${L('固定面积结论', 'Fixed-area conclusion')}</div>
          <div id="vgn_fixedSummary"></div>
          <div class="group-title" style="margin-top:12px">${L('真实结构图（点击节点定位输入与结果；图不参与计算；可横向滚动）', 'Actual structure diagram (click a node to locate input and result; display only; scroll horizontally if needed)')}</div>
          <div id="vgn_diagram" class="vgn-diagram-wrap"></div>
          <div id="vgn_focusNote" class="field-hint" style="padding:4px 2px"></div>
          <details class="vgn-dev" id="vgn_devDetails">
            <summary>${L('开发 / 复核信息（默认折叠；基础计算、依据与诊断）', 'Developer / review information (collapsed; base calculations, basis and diagnostics)')}</summary>
            <div class="vgn-dev-body">
              <div class="group-title">${L('基础计算警告', 'Base calculation warnings')}</div>
              <div id="vgn_devWarnings"></div>
              <div class="group-title">${L('推荐模块诊断', 'Recommendation diagnostics')}</div>
              <div id="vgn_devDiagnostics"></div>
              <div class="group-title">${L('逐铸件内浇口', 'Per-casting ingates')}</div>
              <div id="vgn_gates"></div>
              <div class="group-title">${L('流道 / 分支 / 下游需求', 'Runners / branches / downstream demand')}</div>
              <div id="vgn_runnerResults"></div>
              <div class="group-title">${L('固定面积校核（理论通过能力）', 'Fixed-area checks (theoretical capacity)')}</div>
              <div id="vgn_fixedResults"></div>
              <div class="group-title">${L('工程限制与依据', 'Engineering limits and basis')}</div>
              <div id="vgn_limits"></div>
            </div>
          </details>
        </div>

        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">5</span><span>${L('说明', 'Notes')}</span></div>
          <details class="vgn-dev" id="vgn_notes">
            <summary>${L('说明 / 依据（默认折叠）', 'Notes / basis (collapsed)')}</summary>
            <div class="field-hint vgn-notes">
              <p><b>${L('基础计算能正式算什么', 'What the base calculation formally provides')}</b>：${L('单个内浇口面积——使用该铸件自身重量、统一 t、所在层有效压头 H 和相应 m；以及下游重量/流量汇总。', 'Ingate area per casting, using its own weight, the common t, its layer head H and the relevant m; plus downstream weight/flow aggregation.')}</p>
              <p><b>${L('推荐结果如何看', 'How recommendations are labelled')}</b>：${L('上方“全浇注系统尺寸推荐”按“正式推荐 / 工程参考”分别标注；正式推荐是手册关系可直接支撑的结果，工程参考必须结合现场工艺复核。', 'The recommendation section above labels results as formal or engineering-reference. Formal results are directly supported by the manual; engineering references must be reviewed against shop practice.')}</p>
              <p><b>${L('不能冒充什么', 'What is never claimed')}</b>：${L('实际分支流量分配；所有铸件同时充满；F5/F6/F7 正式尺寸；工程参考不等于现场验证。', 'Actual branch flow split; simultaneous filling of all castings; formal F5/F6/F7 sizes; engineering reference is not shop validation.')}</p>
              <p><b>${L('旧模板兼容', 'Legacy compatibility')}</b>：${L('旧默认模板计算链和载入适配仍保留；历史旧模板方案可通过“从旧默认模板载入”进入自由结构，普通入口不再要求先选择模板。', 'The legacy default calculation chain and load adapter remain available. Historical legacy schemes can be loaded into the free structure; the normal entry no longer asks users to choose a template first.')}</p>
            </div>
          </details>
        </div>
      </div>
    </div>`;
  };

  const q = (sel) => container.querySelector(sel);
  const qa = (sel) => Array.from(container.querySelectorAll(sel));

  const cleanupSettings = () => {
    return {
      ...net.settings,
      material: q('#vgn_mat').value,
      system: q('#vgn_sys').value,
      position: q('#vgn_pos').value,
      wallMm: num(q('#vgn_wall').value),
      moldSpeed: num(q('#vgn_moldSpeed').value),
      yieldRate: num(q('#vgn_yield').value) != null ? Number(q('#vgn_yield').value) / 100 : null,
      t: tAuto ? null : num(q('#vgn_t').value),
      sIngate: sAuto ? null : num(q('#vgn_s').value),
      mRunner: num(q('#vgn_mr').value),
      mIngate: num(q('#vgn_mi').value),
      cbMm: num(q('#vgn_cb').value),
    };
  };

  const markEdited = () => { edited = true; };

  const setProductWeightError = (msg = '') => {
    const el = q('#vgn_productWeightError');
    const inp = q('#vgn_productWeight');
    if (el) { el.hidden = !msg; el.textContent = msg; }
    if (inp) inp.classList.toggle('vg-invalid', !!msg);
  };

  const productWeightHint = (info) => {
    if (info.mode === WEIGHT_MODE.UNIFORM) {
      return L(
        `统一模式：${info.castingCount} 个铸件均采用该重量；修改会批量更新。不同重量请在分支“逐件重量（高级）”中编辑。`,
        `Uniform mode: all ${info.castingCount} castings use this weight; edits update them together. Use each branch's advanced per-casting weights for differences.`,
      );
    }
    if (info.mode === WEIGHT_MODE.EMPTY) {
      return L(
        '当前没有铸件；此值只用于本次编辑中新建分支的默认重量，不单独写入工程数据。',
        'No casting yet; this value only seeds new branches in this editing session and is not stored as project data.',
      );
    }
    return '';
  };

  const updateProductWeightUI = () => {
    const info = inspectWeightMode(net);
    const previousMode = lastWeightMode;
    lastWeightMode = info.mode;
    const field = q('#vgn_productWeightField');
    const mixedPanel = q('#vgn_mixedPanel');
    const input = q('#vgn_productWeight');
    if (field) field.hidden = info.mode === WEIGHT_MODE.MIXED;
    if (mixedPanel) mixedPanel.hidden = info.mode !== WEIGHT_MODE.MIXED;
    if (input && document.activeElement !== input) {
      if (info.mode === WEIGHT_MODE.UNIFORM) input.value = String(info.productWeightKg);
      else if (info.mode === WEIGHT_MODE.EMPTY) input.value = emptyProductWeight != null ? String(emptyProductWeight) : '';
    }
    const hint = q('#vgn_productWeightHint');
    if (hint) hint.textContent = productWeightHint(info);
    if (info.mode !== WEIGHT_MODE.MIXED) setProductWeightError('');
    qa('[data-castings-summary]').forEach((el) => {
      el.textContent = info.mode === WEIGHT_MODE.MIXED
        ? L('逐件重量（混合，可编辑）', 'Per-casting weights (mixed, editable)')
        : L('逐件重量（高级）', 'Per-casting weights (advanced)');
    });
    if (info.mode === WEIGHT_MODE.MIXED && previousMode !== WEIGHT_MODE.MIXED) {
      qa('.vgn-castings-details').forEach((el) => { el.open = true; });
    }
    const copy = q('.vgn-mixed-copy');
    if (copy && info.mode === WEIGHT_MODE.MIXED) {
      const range = info.minWeightKg != null ? `${fmt(info.minWeightKg, 3)}–${fmt(info.maxWeightKg, 3)} kg` : '';
      copy.innerHTML = `<b>${L('混合重量（逐件）', 'Mixed casting weights')}</b>
        <span>${L(
          `当前 ${info.castingCount} 个铸件使用 ${info.distinctWeights ?? '多种'} 种不同重量${range ? `（${range}）` : ''}。已保留原始重量，不使用统一产品重量覆盖；数量增加沿用该分支末件重量，空分支沿用最近一件已有铸件重量。`,
          `${info.castingCount} castings currently use ${info.distinctWeights ?? 'multiple'} different weights${range ? ` (${range})` : ''}. Original weights are preserved and are never overwritten by a product weight. Quantity increases copy the branch's last weight; an empty branch copies the nearest existing casting weight.`,
        )}</span>`;
    }
  };

  const updateBranchQuantitySummaries = () => {
    const info = inspectWeightMode(net);
    for (const b of net.branches) {
      const cs = branchCastings(net, b.id);
      const input = q(`[data-branch-qty="${b.id}"]`);
      if (input && document.activeElement !== input) input.value = String(cs.length);
      const el = q(`[data-qty-summary="${b.id}"]`);
      if (!el) continue;
      if (!cs.length) {
        el.textContent = L('0 件', '0 pcs');
      } else if (info.mode === WEIGHT_MODE.UNIFORM) {
        const total = info.productWeightKg * cs.length;
        el.textContent = `${cs.length} × ${fmt(info.productWeightKg, 3)} kg = ${fmt(total, 3)} kg`;
      } else {
        const valid = cs.every((c) => Number.isFinite(Number(c.weightKg)) && Number(c.weightKg) > 0);
        const sum = valid ? cs.reduce((a, c) => a + Number(c.weightKg), 0) : null;
        el.textContent = valid
          ? `${cs.length} ${L('件', 'pcs')} · ${L('逐件合计', 'per-casting sum')} ${fmt(sum, 3)} kg`
          : `${cs.length} ${L('件', 'pcs')} · ${L('存在非法重量', 'invalid weight')}`;
      }
    }
  };

  const updateModeUI = () => {
    updateProductWeightUI();
    updateBranchQuantitySummaries();
  };

  const quantityIncreaseWeight = (branchId) => {
    const info = inspectWeightMode(net);
    if (info.mode === WEIGHT_MODE.UNIFORM) return info.productWeightKg;
    if (info.mode === WEIGHT_MODE.EMPTY) {
      return Number.isFinite(Number(emptyProductWeight)) && Number(emptyProductWeight) > 0 ? Number(emptyProductWeight) : null;
    }
    const inBranch = branchCastings(net, branchId);
    const last = inBranch[inBranch.length - 1] || net.castings[net.castings.length - 1];
    const w = Number(last?.weightKg);
    return Number.isFinite(w) && w > 0 ? w : null;
  };

  const syncQuantity = (branchId, raw) => {
    const next = Number(raw);
    const current = branchQuantity(net, branchId);
    if (!Number.isInteger(next) || next < 0) {
      const msg = L('铸件数量需为 ≥0 的整数。', 'Casting quantity must be an integer ≥ 0.');
      branchErrors.set(branchId, msg);
      showError(msg);
      renderRunnerList();
      return;
    }
    if (next === current) {
      branchErrors.delete(branchId);
      renderRunnerList();
      return;
    }
    const weightKg = next > current ? quantityIncreaseWeight(branchId) : null;
    if (next > current && weightKg == null) {
      const msg = L('当前没有可用的单件重量，无法新增铸件；请先填写产品重量或在混合模式中保留一件已有铸件。',
        'No usable casting weight is available to add castings. Enter a product weight first. ');
      branchErrors.set(branchId, msg);
      showError(msg);
      renderRunnerList();
      return;
    }
    const result = setBranchQuantity(net, branchId, next, { weightKg });
    if (!result.ok) {
      let msg = isEn() ? (result.errorEn || result.error) : result.error;
      if (result.code === 'FIXED_AREA_REFERENCE') {
        const maps = shortMaps(net);
        const refs = (result.blockedFixedAreas || [])
          .map((fa) => `${fa.id} → ${maps.label(fa.targetId) || fa.targetId}`)
          .join('、');
        msg = L(
          `数量未修改：固定截面约束 ${refs} 正在引用将被删除的内浇口。请先删除或改绑这些约束，再调整数量。`,
          `Quantity unchanged: fixed-section constraints ${refs} reference ingates that would be removed. Remove or retarget them before changing the quantity.`,
        );
      }
      branchErrors.set(branchId, msg);
      showError(msg);
      renderRunnerList();
      return;
    }
    branchErrors.delete(branchId);
    if (!net.castings.length) emptyProductWeight = null;
    markEdited();
    renderRunnerList();
    renderFixedList();
    update();
  };

  const storageWritable = () => !storageUnavailable && !storageBlocked;

  function setStorageNotice(kind, text, source = '') {
    storageNotice = text ? { kind, text, source } : null;
    updateStorageUI();
  }

  function updateStorageUI() {
    const stateEl = q('#vgn_saveState');
    const noticeEl = q('#vgn_storageNotice');
    const clearBtn = q('#vgn_clearDraft');
    const sourceEl = q('#vgn_sourceNote');
    if (!stateEl) return;
    let kind = '';
    let text = L('编辑后自动保存到本机', 'Auto-saved locally after editing');
    if (storageUnavailable) {
      kind = 'warn'; text = L('本地存储不可用', 'Local storage unavailable');
    } else if (storageBlocked) {
      kind = 'bad'; text = L('损坏/不支持草稿未覆盖，自动保存已暂停', 'Damaged/unsupported draft preserved; auto-save paused');
    } else if (saveError) {
      kind = 'bad'; text = L(`保存失败：${saveError}`, `Save failed: ${saveError}`);
    } else if (edited && !savedAt) {
      kind = 'warn'; text = L('修改尚未写入本地草稿', 'Edit not yet written to the local draft');
    } else if (savedAt) {
      kind = 'ok'; text = L(`已自动保存 ${formatTime(savedAt)}`, `Auto-saved ${formatTime(savedAt)}`);
    } else if (restoredDraft) {
      kind = 'ok'; text = L('已恢复本地草稿', 'Local draft restored');
    }
    stateEl.className = `vgn-save-state ${kind}`;
    stateEl.textContent = text;
    if (clearBtn) clearBtn.hidden = !(storageBlocked && !storageUnavailable);
    if (sourceEl) { sourceEl.hidden = !legacySourceLabel; sourceEl.textContent = legacySourceLabel; }
    if (noticeEl) {
      noticeEl.hidden = !storageNotice;
      noticeEl.className = `vgn-storage-notice ${storageNotice?.kind || ''}`;
      noticeEl.textContent = storageNotice?.text || '';
    }
  }

  function saveNow() {
    if (!storageWritable()) return { ok: false, code: 'STORAGE_DISABLED', error: storageUnavailable ? '本地存储不可用' : '本地草稿未启用' };
    const result = saveVerticalNetworkDraft(net, { savedAt: new Date().toISOString() });
    if (result.ok) {
      savedAt = result.savedAt;
      saveError = null;
      if (storageNotice?.source === 'save') storageNotice = null;
    } else {
      saveError = result.error || '本地保存失败';
      setStorageNotice('bad', L(`本地草稿保存失败：${saveError}。当前编辑仅保留在内存；请导出 JSON。`, `Local draft save failed: ${saveError}. The current edit exists only in memory; export JSON to preserve it.`), 'save');
    }
    updateStorageUI();
    return result;
  }

  function scheduleAutoSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!edited || !storageWritable()) { updateStorageUI(); return; }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!container.isConnected || !q('#vgn_sys')) return;
      saveNow();
    }, 350);
    updateStorageUI();
  }

  function flushBeforeLeave() {
    if (!edited || !container.isConnected || !q('#vgn_sys')) return;
    net.settings = cleanupSettings();
    clearTimeout(saveTimer);
    saveTimer = null;
    saveNow();
  }

  function exportCurrent() {
    net.settings = cleanupSettings();
    const out = createVerticalNetworkExport(net, { savedAt: new Date().toISOString() });
    if (!out.ok) {
      setStorageNotice('bad', L(`导出失败：${out.error || '当前数据不完整'}。当前方案未改变。`, `Export failed: ${out.error || 'current data is incomplete'}. The current structure was not changed.`), 'export');
      return;
    }
    try {
      saveFile(out.filename, out.text, 'application/json');
      setStorageNotice('ok', L(`已导出 ${out.filename}（仅输入数据，不含计算结果）。`, `Exported ${out.filename} (input data only, no computed results).`), 'export');
    } catch (e) {
      setStorageNotice('bad', L(`导出文件创建失败：${e.message || e}`, `Could not create the export file: ${e.message || e}`), 'export');
    }
  }

  async function handleImportFile() {
    const input = q('#vgn_importFile');
    const file = input?.files?.[0];
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) {
        setStorageNotice('bad', L('导入失败：JSON 文件超过 5 MB。当前方案未改变。', 'Import failed: JSON file exceeds 5 MB. The current structure was not changed.'), 'import');
        return;
      }
      let text;
      try { text = await file.text(); } catch (e) {
        setStorageNotice('bad', L('导入失败：无法读取文件。当前方案未改变。', 'Import failed: the file could not be read. The current structure was not changed.'), 'import');
        return;
      }
      const parsed = parseVerticalNetworkDocument(text, { mode: 'exchange' });
      if (thisRender !== renderInstance || !container.querySelector('#vgn_sys')) return;
      if (!parsed.ok) {
        const extra = parsed.issues && parsed.issues.length > 1 ? `（${parsed.issues.length} 项错误）` : '';
        setStorageNotice('bad', L(`导入失败：${parsed.error}${extra}。当前方案未改变。`, `Import failed: ${parsed.error}${extra}. The current structure was not changed.`), 'import');
        return;
      }
      // 只有完整校验通过后才替换内存数据；失败路径不 mount、不写存储。
      net = parsed.network;
      emptyProductWeight = null;
      branchErrors.clear();
      edited = true;
      restoredDraft = false;
      storageBlocked = false;
      savedAt = null;
      saveError = null;
      legacySourceLabel = '';
      clearLegacySourceLabel();
      setStorageNotice('ok', L(`已导入 ${file.name}；当前方案已替换，计算已重新执行。`, `Imported ${file.name}; the structure was replaced and recalculated.`), 'import');
      mount();
      clearTimeout(saveTimer); saveTimer = null;
      const saved = saveNow();
      if (!saved.ok) {
        setStorageNotice('bad', L(`已导入 ${file.name}，但本地草稿保存失败：${saved.error}。当前数据仍可使用，请导出 JSON。`, `Imported ${file.name}, but local draft save failed: ${saved.error}. The data is usable in memory; export JSON to preserve it.`), 'import');
      }
    } finally {
      if (input) input.value = '';
    }
  }

  function loadLegacyTemplate() {
    const input = readLegacyVerticalInput();
    if (!input) {
      setStorageNotice('warn', L('没有可用的旧模板输入。请先进入旧默认垂直造型线模板并完成一次有效计算。', 'No legacy template input is available. Open the legacy default vertical line template and complete a valid calculation first.'), 'legacy');
      return;
    }
    const ad = adaptLegacyVerticalNetwork(input);
    if (!ad.ok) {
      setStorageNotice('bad', L(`旧模板转换失败：${ad.error}。当前方案未改变。`, `Legacy conversion failed: ${ad.errorEn || ad.error}. The current structure was not changed.`), 'legacy');
      return;
    }
    const currentHasChanges = edited || restoredDraft;
    const msg = currentHasChanges
      ? L('载入旧模板将替换当前自由结构方案；当前本地草稿也会被覆盖。请先确认已保存/导出当前编辑。继续？', 'Loading the old template replaces the current free structure and overwrites the current local draft. Export/save any current work first. Continue?')
      : L('载入旧模板将替换当前示例结构。继续？', 'Loading the old template replaces the current example structure. Continue?');
    if (!window.confirm(msg)) return;

    const wasBlocked = storageBlocked;
    net = ad.network;
    emptyProductWeight = null;
    branchErrors.clear();
    edited = true;
    restoredDraft = false;
    savedAt = null;
    saveError = null;
    const actualGeometry = ad.meta?.geometrySource === 'legacy-geometry';
    legacySourceLabel = actualGeometry
      ? L('来源：旧默认垂直造型线模板（A/B/C 几何与 H 已验证一致）', 'Source: legacy default vertical line template (A/B/C geometry and H verified)')
      : L('来源：旧默认模板（仅历史 H 快照；A 为回放值，不是原始几何）', 'Source: legacy default template (historical H snapshot only; A is a replay value, not original geometry)');
    setLegacySourceLabel(legacySourceLabel);
    const baseNotice = actualGeometry
      ? L('已从旧默认模板载入；真实 A/B/C 几何已保留，进入自由结构后可继续编辑。', 'Loaded from the legacy default template; real A/B/C geometry was retained and can be edited freely.')
      : L('已从旧默认模板载入，但旧输入没有完整 A/B/C；当前 A 是历史 H 快照的回放值，不能当作真实几何。', 'Loaded from the legacy default template, but the old input has no full A/B/C. The current A values replay historical H and are not real geometry.');
    const noSave = wasBlocked || storageUnavailable;
    storageNotice = {
      kind: actualGeometry && !noSave ? 'ok' : 'warn',
      text: noSave
        ? `${baseNotice} ${L('本地自动保存当前未启用；请导出 JSON 保存方案。', 'Local auto-save is currently disabled; export JSON to preserve this structure.')}`
        : baseNotice,
      source: 'legacy',
    };
    mount();
    clearTimeout(saveTimer); saveTimer = null;
    if (!noSave) {
      const saved = saveNow();
      if (!saved.ok) setStorageNotice('bad', L(`旧模板已载入，但本地草稿保存失败：${saved.error}。请导出 JSON。`, `Legacy template loaded, but local draft save failed: ${saved.error}. Export JSON to preserve it.`), 'legacy');
    }
  }

  function clearDamagedDraft() {
    const result = clearVerticalNetworkDraft();
    if (!result.ok) {
      setStorageNotice('bad', L(`清除损坏草稿失败：${result.error}`, `Could not clear the damaged draft: ${result.error}`), 'draft');
      return;
    }
    storageBlocked = false;
    savedAt = null;
    saveError = null;
    restoredDraft = false;
    legacySourceLabel = '';
    clearLegacySourceLabel();
    setStorageNotice('ok', L('损坏/不支持的本地草稿已清除；当前内容仍保持不变，之后编辑会重新自动保存。', 'The damaged/unsupported local draft was cleared. The current content is unchanged; later edits will auto-save again.'), 'draft');
    updateStorageUI();
  }

  const renderSampleNotice = () => {
    const el = q('#vgn_sampleNotice');
    if (!el) return;
    if (!edited && restoredDraft) {
      el.className = 'vg-sample-notice done';
      el.innerHTML = `<b>${L('已恢复本地草稿', 'Local draft restored')}</b>：${L('当前结构与输入来自本机保存的草稿；结果已重新计算，未复用历史结果。', 'The structure and input were restored from this browser; results were recalculated, not reused.')}`;
      el.hidden = true;
    } else if (edited) {
      el.hidden = false;
      el.className = 'vg-sample-notice edited';
      el.innerHTML = `<b>${L('自由结构已修改', 'Free structure edited')}</b>：${L('结构、重量、几何或固定面积已不是示例值。请逐项复核后使用结果。', 'Structure, weights, geometry or fixed areas no longer match the example. Review every input before using results.')}`;
    } else {
      el.hidden = false;
      el.className = 'vg-sample-notice';
      el.innerHTML = `<b>${L('当前为示例结构', 'Current example structure')}</b>：${L('2 层、1 条垂直流道、每层 1 个分支、各 1 件 0.7 kg；不是你的实际生产参数。请增删结构并替换重量、层高后再使用结果。', '2 layers, 1 vertical runner, 1 branch per layer, one 0.7 kg casting each. These are not your production values; edit the structure and replace weights/heights before using results.')}`;
    }
  };

  const renderLayers = () => {
    const el = q('#vgn_layerStrip');
    if (!el) return;
    el.innerHTML = `
      <div class="vgn-layer-head">${L('层高 A（浇口杯液面 → 内浇口）', 'Layer A (cup level → ingate)')} <span>${L('结构共享；最多 8 层', 'shared; max 8')}</span></div>
      <div class="vgn-layer-chips">
        ${shortMaps(net).layers.map((l, i) => `
          <div class="vgn-layer-chip" data-layer-row="${esc(l.id)}">
            <span class="vgn-chip-name">L${i + 1}</span>
            <label class="vgn-sr">${L('层 A', 'Layer A')}</label>
            <input class="field-input" type="number" min="1" step="1" data-layer-a="${esc(l.id)}" value="${esc(l.aMm)}">
            <span class="vgn-unit">mm</span>
            <span class="vgn-layer-h" data-layer-h="${esc(l.id)}"></span>
            <button class="btn btn-ghost vgn-icon-btn" type="button" data-del-layer="${esc(l.id)}" title="${L('删除层', 'Remove layer')}" ${net.layers.length <= 1 ? 'disabled' : ''}>✕</button>
          </div>`).join('')}
      </div>`;
    qa('[data-layer-a]').forEach((inp) => inp.addEventListener('input', () => {
      const l = net.layers.find((x) => x.id === inp.dataset.layerA);
      if (l) l.aMm = num(inp.value);
      markEdited(); debounced();
    }));
    qa('[data-del-layer]').forEach((btn) => btn.addEventListener('click', () => removeLayer(btn.dataset.delLayer)));
  };

  const renderRunnerList = () => {
    const el = q('#vgn_runList');
    if (!el) return;
    if (!net.runners.length) {
      el.innerHTML = `<div class="vgn-empty">${L('还没有垂直流道。点击“添加垂直流道”开始。', 'No vertical runner yet. Use “Add vertical runner” to start.')}</div>`;
      updateModeUI();
      return;
    }
    const maps = shortMaps(net);
    const weightInfo = inspectWeightMode(net);
    const mixed = weightInfo.mode === WEIGHT_MODE.MIXED;
    el.innerHTML = net.runners.map((r, ri) => `
      <section class="vgn-runner-card" data-input-node="${esc(r.id)}">
        <div class="vgn-runner-head">
          <div class="vgn-runner-title"><b>R${ri + 1}</b><span>${L('垂直流道', 'Vertical runner')}</span></div>
          <div class="vgn-runner-meta" data-runner-readout="${esc(r.id)}"></div>
          <button class="btn btn-ghost vgn-icon-btn" type="button" data-del-runner="${esc(r.id)}" title="${L('删除流道', 'Remove runner')}">✕</button>
        </div>
        ${maps.layers.map((layer) => {
          const sg = net.segments.find((x) => x.runnerId === r.id && x.layerId === layer.id);
          if (!sg) return `<div class="vgn-warning-line">${L('缺少该层 Segment；请删除后重试或检查结构。', 'This layer has no segment; check the structure.')}</div>`;
          const branches = net.branches.filter((x) => x.segmentId === sg.id);
          return `
          <div class="vgn-segment" data-input-node="${esc(sg.id)}">
            <div class="vgn-segment-head">
              <span class="vgn-seg-name">${esc(maps.label(sg.id))}</span>
              <span class="vgn-readout" data-seg-readout="${esc(sg.id)}"></span>
              <button class="btn btn-ghost" type="button" data-add-branch="${esc(sg.id)}">＋ ${L('分支', 'Branch')}</button>
            </div>
            ${branches.length ? branches.map((b) => {
              const cs = branchCastings(net, b.id);
              const branchError = branchErrors.get(b.id);
              return `
              <div class="vgn-branch" data-input-node="${esc(b.id)}">
                <div class="vgn-branch-head">
                  <b>${esc(maps.label(b.id))}</b>
                  <label class="vgn-branch-qty">
                    <span>${L('数量', 'Qty')}</span>
                    <input class="field-input" type="number" min="0" step="1" inputmode="numeric" data-branch-qty="${esc(b.id)}" value="${cs.length}" aria-label="${L('铸件数量', 'Casting quantity')}">
                    <span>${L('件', 'pcs')}</span>
                  </label>
                  <span class="vgn-qty-summary" data-qty-summary="${esc(b.id)}"></span>
                  <span class="vgn-readout" data-branch-readout="${esc(b.id)}"></span>
                  <button class="btn btn-ghost vgn-icon-btn" type="button" data-del-branch="${esc(b.id)}" title="${L('删除分支', 'Remove branch')}">✕</button>
                </div>
                ${branchError ? `<div class="vgn-warning-line">${esc(branchError)}</div>` : ''}
                <details class="vgn-castings-details"${mixed && cs.length ? ' open' : ''}>
                  <summary data-castings-summary="${esc(b.id)}">${mixed ? L('逐件重量（混合，可编辑）', 'Per-casting weights (mixed, editable)') : L('逐件重量（高级）', 'Per-casting weights (advanced)')}</summary>
                  <div class="vgn-castings">
                    ${cs.length ? cs.map((c, ci) => `
                      <div class="vgn-casting-row" data-input-node="${esc(c.id)}">
                        <span class="vgn-cast-name">C${ci + 1}</span>
                        <label class="vgn-sr">${L('铸件重量', 'Casting weight')}</label>
                        <input class="field-input" type="number" min="0" step="0.1" data-casting-weight="${esc(c.id)}" value="${esc(c.weightKg)}">
                        <span class="vgn-unit">kg</span>
                        <span class="vgn-readout" data-casting-readout="${esc(c.id)}"></span>
                        <button class="btn btn-ghost vgn-icon-btn" type="button" data-del-casting="${esc(c.id)}" title="${L('删除铸件', 'Remove casting')}">✕</button>
                      </div>`).join('') : `<div class="vgn-empty-small">${L('该分支数量为 0；输入数量后自动生成铸件。', 'This branch has 0 castings; enter a quantity to generate them.')}</div>`}
                  </div>
                  <div class="vgn-castings-tools">
                    <button class="btn btn-ghost" type="button" data-add-casting="${esc(b.id)}">＋ ${L('铸件', 'Casting')}</button>
                    <span class="field-hint">${mixed
                      ? L('混合模式：新增件沿用该分支（或最近）已有铸件重量；不会自动统一已有重量。', 'Mixed mode: new castings copy this branch\'s (or the nearest existing) weight; existing weights are not unified.')
                      : L('逐件编辑会退出统一产品重量模式；请仅在确有不同重量时使用。', 'Per-casting edits leave uniform product-weight mode; use only when weights really differ.')}</span>
                  </div>
                </details>
              </div>`;
            }).join('') : `<div class="vgn-empty-small">${L('该层暂无分支；可添加一个或多个分支。', 'No branch on this layer yet; add one or more.')}</div>`}
          </div>`;
        }).join('')}
      </section>`).join('');

    qa('[data-branch-qty]').forEach((inp) => {
      inp.addEventListener('input', () => {
        inp.classList.toggle('vg-invalid', !Number.isInteger(Number(inp.value)) || Number(inp.value) < 0);
      });
      inp.addEventListener('change', () => syncQuantity(inp.dataset.branchQty, inp.value));
    });
    qa('[data-casting-weight]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const c = net.castings.find((x) => x.id === inp.dataset.castingWeight);
        if (!c) return;
        const w = Number(inp.value);
        if (!Number.isFinite(w) || w <= 0) { inp.classList.add('vg-invalid'); return; }
        inp.classList.remove('vg-invalid');
        c.weightKg = w;
        markEdited();
        updateProductWeightUI();
        updateBranchQuantitySummaries();
        debounced();
      });
      inp.addEventListener('change', () => {
        const c = net.castings.find((x) => x.id === inp.dataset.castingWeight);
        if (!c) return;
        const w = Number(inp.value);
        if (!Number.isFinite(w) || w <= 0) {
          inp.value = String(c.weightKg);
          inp.classList.remove('vg-invalid');
          showError(L('铸件重量需为 >0 的数字；本次输入未采用。', 'Casting weight must be > 0; the invalid input was not applied.'));
        }
      });
    });
    qa('[data-add-branch]').forEach((btn) => btn.addEventListener('click', () => addBranch(btn.dataset.addBranch)));
    qa('[data-add-casting]').forEach((btn) => btn.addEventListener('click', () => addCasting(btn.dataset.addCasting)));
    qa('[data-del-branch]').forEach((btn) => btn.addEventListener('click', () => removeBranch(btn.dataset.delBranch)));
    qa('[data-del-casting]').forEach((btn) => btn.addEventListener('click', () => removeCasting(btn.dataset.delCasting)));
    qa('[data-del-runner]').forEach((btn) => btn.addEventListener('click', () => removeRunner(btn.dataset.delRunner)));
    updateModeUI();
  };

  const targetOptions = (kind) => {
    const maps = shortMaps(net);
    if (kind === 'runner') return net.runners.map((x) => ({ id: x.id, label: maps.label(x.id) }));
    if (kind === 'segment') return net.segments.map((x) => ({ id: x.id, label: maps.label(x.id) }));
    if (kind === 'branch') return net.branches.map((x) => ({ id: x.id, label: maps.label(x.id) }));
    if (kind === 'ingate') return net.ingates.map((x) => ({ id: x.id, label: `${maps.label(x.castingId)} · ${L('内浇口', 'ingate')}` }));
    return [];
  };

  const renderFixedList = () => {
    const el = q('#vgn_fixedList');
    if (!el) return;
    const fas = net.fixedAreas || [];
    if (!fas.length) {
      el.innerHTML = `<div class="vgn-empty-small">${L('未设置固定截面。所有截面尺寸均未由本页自动给出。', 'No fixed section. This page does not auto-size any section.')}</div>`;
      return;
    }
    el.innerHTML = fas.map((fa) => {
      const opts = targetOptions(fa.targetKind);
      const limKind = fa.designLimit?.kind || 'none';
      return `
      <div class="vgn-fixed-row" data-fixed-row="${esc(fa.id)}">
        <label class="vgn-sr">${L('固定面积位置类型', 'Fixed-area target kind')}</label>
        <select class="field-select" data-fa-kind="${esc(fa.id)}">
          ${[['runner', L('整条垂直流道（同一截面）', 'Whole vertical runner (same section)')], ['segment', L('某一层段', 'One layer segment')], ['branch', L('某条分支', 'One branch')], ['ingate', L('某个内浇口', 'One ingate')]]
            .map(([k, lab]) => `<option value="${k}"${fa.targetKind === k ? ' selected' : ''}>${lab}</option>`).join('')}
        </select>
        <label class="vgn-sr">${L('具体位置', 'Specific target')}</label>
        <select class="field-select" data-fa-target="${esc(fa.id)}">
          ${opts.map((x) => `<option value="${esc(x.id)}"${fa.targetId === x.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}
        </select>
        <label class="vgn-sr">${L('固定面积', 'Fixed area')}</label>
        <span class="vgn-fixed-input"><input class="field-input" type="number" min="0" step="1" data-fa-geometry="${esc(fa.id)}" value="${esc(fa.geometryMm2)}"><span class="vgn-unit">mm²</span></span>
        <label class="vgn-sr">${L('设计上下限', 'Design limit')}</label>
        <select class="field-select" data-fa-limit-kind="${esc(fa.id)}">
          <option value="none"${limKind === 'none' ? ' selected' : ''}>${L('无', 'None')}</option>
          <option value="min"${limKind === 'min' ? ' selected' : ''}>${L('下限', 'Minimum')}</option>
          <option value="max"${limKind === 'max' ? ' selected' : ''}>${L('上限', 'Maximum')}</option>
        </select>
        <span class="vgn-fixed-input"><input class="field-input" type="number" min="0" step="1" data-fa-limit-area="${esc(fa.id)}" value="${esc(fa.designLimit?.areaMm2 ?? '')}" placeholder="${L('面积', 'area')}" ${limKind === 'none' ? 'disabled' : ''}><span class="vgn-unit">mm²</span></span>
        <button class="btn btn-ghost vgn-icon-btn" type="button" data-del-fa="${esc(fa.id)}" title="${L('删除固定截面', 'Remove fixed section')}">✕</button>
      </div>`;
    }).join('');
    qa('[data-fa-kind]').forEach((sel) => sel.addEventListener('change', () => {
      const fa = net.fixedAreas.find((x) => x.id === sel.dataset.faKind);
      const opts2 = targetOptions(sel.value);
      if (!fa || !opts2.length) return;
      fa.targetKind = sel.value; fa.targetId = opts2[0].id;
      renderFixedList(); update();
    }));
    qa('[data-fa-target]').forEach((sel) => sel.addEventListener('change', () => {
      const fa = net.fixedAreas.find((x) => x.id === sel.dataset.faTarget);
      if (fa) fa.targetId = sel.value;
      markEdited(); update();
    }));
    qa('[data-fa-geometry]').forEach((inp) => inp.addEventListener('input', () => {
      const fa = net.fixedAreas.find((x) => x.id === inp.dataset.faGeometry);
      if (fa) fa.geometryMm2 = num(inp.value);
      markEdited(); debounced();
    }));
    qa('[data-fa-limit-kind]').forEach((sel) => sel.addEventListener('change', () => {
      const fa = net.fixedAreas.find((x) => x.id === sel.dataset.faLimitKind);
      if (!fa) return;
      if (sel.value === 'none') fa.designLimit = null;
      else fa.designLimit = { kind: sel.value, areaMm2: Number(fa.geometryMm2) > 0 ? Number(fa.geometryMm2) : 100 };
      markEdited(); renderFixedList(); update();
    }));
    qa('[data-fa-limit-area]').forEach((inp) => inp.addEventListener('input', () => {
      const fa = net.fixedAreas.find((x) => x.id === inp.dataset.faLimitArea);
      if (!fa) return;
      if (!fa.designLimit) fa.designLimit = { kind: 'max', areaMm2: null };
      fa.designLimit.areaMm2 = num(inp.value);
      markEdited(); debounced();
    }));
    qa('[data-del-fa]').forEach((btn) => btn.addEventListener('click', () => {
      net.fixedAreas = net.fixedAreas.filter((x) => x.id !== btn.dataset.delFa);
      markEdited(); renderFixedList(); update();
    }));
  };

  const updateSState = (recOverride = null) => {
    const inp = q('#vgn_s');
    if (!inp) return;
    const wall = num(q('#vgn_wall')?.value);
    const rec = recOverride !== null ? recOverride : (wall > 0 ? recommendIngateSFree(wall) : null);
    if (sAuto) {
      inp.value = rec != null ? String(rec) : '';
      inp.dataset.sMode = 'auto';
    } else {
      inp.dataset.sMode = 'manual';
    }
    const badge = q('#vgn_sState');
    if (badge) {
      badge.textContent = sAuto ? L('自动推荐', 'Auto') : L('手动', 'Manual');
      badge.classList.toggle('is-manual', !sAuto);
    }
    const hint = q('#vgn_sHint');
    if (hint) {
      if (sAuto) {
        hint.textContent = rec != null
          ? L(`自动推荐 ${rec} mm（自动推荐下限 ${FREE_INGATE_S_MIN_MM} mm；按壁厚工程近似，实际参与计算；可直接修改）。`, `Auto recommendation ${rec} mm (automatic floor ${FREE_INGATE_S_MIN_MM} mm; wall-based engineering approximation, used in calculation and editable).`)
          : L('填写壁厚后给出自动推荐。', 'Enter wall thickness for an automatic suggestion.');
      } else {
        const current = num(inp.value);
        const low = current != null && current < FREE_INGATE_S_MIN_MM
          ? L(' 低于2mm自动推荐下限，请确认工艺要求。', ' Below the 2 mm automatic recommendation floor; confirm the process requirement.')
          : '';
        hint.textContent = L(
          `手动厚度 ${current != null ? `${fmt(current, 1)} mm` : '无效'}；当前系统推荐 ${rec != null ? `${fmt(rec, 1)} mm` : '—'}。手动值实际参与计算，点击“恢复推荐”可回到自动。${low}`,
          `Manual thickness ${current != null ? `${fmt(current, 1)} mm` : 'invalid'}; current recommendation ${rec != null ? `${fmt(rec, 1)} mm` : '—'}. The manual value is used in calculation; use “Restore recommendation” to return to auto.${low}`,
        );
      }
    }
  };

  const updateTState = () => {
    const inp = q('#vgn_t');
    if (!inp) return;
    const rec = autoCommonPourTime(
      net,
      q('#vgn_mat')?.value,
      num(q('#vgn_wall')?.value),
      num(q('#vgn_moldSpeed')?.value),
    );
    if (tAuto) {
      inp.value = rec != null ? String(rec) : '';
      inp.dataset.tMode = 'auto';
    } else {
      inp.dataset.tMode = 'manual';
    }
    const badge = q('#vgn_tState');
    if (badge) {
      badge.textContent = tAuto ? L('自动推荐', 'Auto') : L('手动', 'Manual');
      badge.classList.toggle('is-manual', !tAuto);
    }
    const hint = q('#vgn_tHint');
    if (!hint) return;
    if (tAuto) {
      hint.textContent = rec != null
        ? L(`自动推荐 ${fmt(rec, 1)} s（按最大铸件推荐，实际参与计算；可直接修改）。`, `Auto recommendation ${fmt(rec, 1)} s from the largest casting; used in calculation and editable.`)
        : L('填写产品重量与最薄壁厚后给出自动推荐。', 'Enter product weight and minimum wall for an automatic suggestion.');
    } else {
      const current = num(inp.value);
      hint.textContent = L(
        `手动时间 ${current != null ? `${fmt(current, 1)} s` : '无效'}；当前自动推荐 ${rec != null ? `${fmt(rec, 1)} s` : '—'}。手动值实际参与计算，点击“恢复推荐”可回到自动。`,
        `Manual time ${current != null ? `${fmt(current, 1)} s` : 'invalid'}; current auto recommendation ${rec != null ? `${fmt(rec, 1)} s` : '—'}. The manual value is used in calculation; use “Restore recommendation” to return to auto.`,
      );
    }
  };

  const updateHints = () => {
    const sys = q('#vgn_sys')?.value;
    if (!sys) return;
    q('#vgn_sysHint').textContent = L(VG_SYSTEMS[sys].desc, {
      pressurized: 'Ingates are the choke; each casting is sized from its own head.',
      decompressed: 'Recommended cumulative F1/F2/F3, F8 and a per-runner uniform F9 are shown; F8/F9 are engineering references.',
      mixed: 'Recommended pipe uses decompressed logic; each layer’s ingates use pressurized logic independently; overall balance is not auto-optimised.',
    }[sys]);
    const m = VG_MATERIALS[q('#vgn_mat')?.value];
    q('#vgn_matHint').textContent = m ? `k=${m.k} · ${L('口速上限', 'gate limit')} ${m.vGateMax} mm/s` : '';
    const matKey = q('#vgn_mat')?.value;
    const historyNotice = q('#vgn_materialNotice');
    if (historyNotice) {
      historyNotice.hidden = matKey !== '铜合金';
      historyNotice.textContent = matKey === '铜合金'
        ? L('历史铜合金数据保留；普通新方案建议选择灰铸铁、球铁或铝合金。铜合金目标速度仍待确认。',
          'Historical copper data is preserved; for new free structures prefer gray iron, ductile iron or aluminium. The copper target speed is still unconfirmed.')
        : '';
    }
    const suggestion = MATERIAL_SYSTEM_SUGGESTIONS[matKey];
    const sysSuggestion = q('#vgn_sysSuggestion');
    if (sysSuggestion) {
      sysSuggestion.textContent = suggestion
        ? L(
          `材料建议：${suggestion.map((k) => VG_SYSTEMS[k].name).join(' / ')}。当前选择${suggestion.includes(sys) ? '与建议一致' : '为用户选择'}，不会被自动切换；${matKey === '铜合金' ? '铜合金目标速度未确认。' : ''}`,
          `Material suggestion: ${suggestion.map((k) => VG_SYSTEMS[k].en).join(' / ')}. Current choice ${suggestion.includes(sys) ? 'matches' : 'is user-selected'} and is never auto-switched; ${matKey === '铜合金' ? 'copper target velocity is not confirmed.' : ''}`,
        )
        : '';
    }
    const pos = q('#vgn_pos')?.value || 'top';
    const cbField = q('#vgn_cbField');
    if (cbField) cbField.hidden = pos === 'top';
    q('#vgn_cbLabel').textContent = pos === 'bottom' ? L('C = 产品 + 冒口总高', 'C = product + riser height') : L('B = 入水口 → 产品+冒口最高点', 'B = ingate → top of product + riser');
    const hGuide = q('#vgn_hGuide');
    if (hGuide && hGuide.dataset.mode !== pos) {
      hGuide.innerHTML = verticalHGuideSvg(pos);
      hGuide.dataset.mode = pos;
    }
    const wall = num(q('#vgn_wall')?.value);
    const rec = wall > 0 ? recommendIngateSFree(wall) : null;
    updateSState(rec);
    updateTState();
    const posAdvice = q('#vgn_posRecommend');
    if (posAdvice) {
      const show = (sys === 'decompressed' || sys === 'mixed') && pos !== 'bottom';
      posAdvice.hidden = !show;
      if (show) {
        const c = num(q('#vgn_posRecommendC')?.value);
        const layers = Array.isArray(net.layers) ? net.layers : [];
        const validC = c > 0 && layers.length > 0
          && layers.every((l) => Number.isFinite(Number(l.aMm)) && Number(l.aMm) > c / 2);
        const hint = q('#vgn_posRecommendHint');
        if (hint) {
          hint.textContent = validC
            ? L(`当前 C=${fmt(c, 0)} mm；采用后 H=A−C/2，推荐尺寸将重新计算。`, `Current C=${fmt(c, 0)} mm; adopting bottom entry recalculates H=A−C/2 and recommendations.`)
            : L('需先填写有效的 C（产品及冒口总高），并确保每层 A > C/2。', 'Enter a valid C (product + riser height) and ensure A > C/2 on every layer.');
        }
      }
    }
    const posNote = q('#vgn_posChangeNote');
    if (posNote) {
      posNote.hidden = !positionSwitchNotice;
      posNote.textContent = positionSwitchNotice;
    }
  };

  const showError = (msg) => {
    const el = q('#vgn_formError');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg ? `⛔ ${msg}` : '';
  };
  const setAlert = (kind, msg) => {
    const el = q('#vgn_resultAlert');
    if (!el) return;
    el.hidden = !msg;
    el.className = `vg-result-alert ${kind || 'warn'}`;
    el.textContent = msg || '';
  };

  const renderDiagram = () => {
    const el = q('#vgn_diagram');
    if (!el) return;
    el.innerHTML = verticalNetworkDiagramSvg({ network: net, result: lastResult, lang: isEn() ? 'en' : 'zh' });
    qa('#vgn_diagram [data-node]').forEach((g) => {
      g.addEventListener('click', () => focusNode(g.dataset.node));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusNode(g.dataset.node); }
      });
    });
  };

  const focusNode = (id) => {
    const maps = shortMaps(net);
    const ig = net.ingates.find((x) => x.id === id);
    const targetInputId = ig ? ig.castingId : id;
    qa('.is-focus').forEach((el) => el.classList.remove('is-focus'));
    qa('#vgn_diagram [data-node]').filter((el) => el.dataset.node === id || el.dataset.node === targetInputId)
      .forEach((el) => el.classList.add('is-focus'));
    const input = qa('[data-input-node]').find((el) => el.dataset.inputNode === targetInputId);
    // 普通区节点定位不自动展开开发者折叠区；开发者信息只在明确操作时查看。
    const results = qa('[data-result-node], [data-result-ingate]')
      .filter((el) => !el.closest('#vgn_devDetails'))
      .filter((el) => el.dataset.resultNode === id || el.dataset.resultIngate === id || el.dataset.resultNode === targetInputId);
    results.forEach((el) => {
      let p = el.parentElement;
      while (p && p !== container) {
        if (p.tagName === 'DETAILS') p.open = true;
        p = p.parentElement;
      }
      el.classList.add('is-focus');
    });
    if (input) {
      let p = input.parentElement;
      while (p && p !== container) {
        if (p.tagName === 'DETAILS') p.open = true;
        p = p.parentElement;
      }
      input.classList.add('is-focus');
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (results[0]) {
      results[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const note = q('#vgn_focusNote');
    if (note) {
      note.textContent = input
        ? L(`已定位 ${maps.label(targetInputId)} 的输入；对应结果同步高亮。`, `Located the input for ${maps.label(targetInputId)}; matching results are highlighted.`)
        : L(`已高亮 ${maps.label(id)} 的对应结果。`, `Highlighted results for ${maps.label(id)}.`);
    }
  };

  const updateReadouts = (r) => {
    const maps = shortMaps(net);
    qa('[data-runner-readout]').forEach((el) => {
      const rr = r?.runners?.find((x) => x.id === el.dataset.runnerReadout);
      el.textContent = rr ? `${L('下游', 'downstream')} ${fmt(rr.weightKg)} kg · Q=${fmt(rr.demandFlowKgS, 2)} kg/s${rr.castingCount ? ` · ${rr.castingCount} ${L('件', 'pcs')}` : ''}` : '';
    });
    qa('[data-seg-readout]').forEach((el) => {
      const sg = r?.segments?.find((x) => x.id === el.dataset.segReadout);
      el.textContent = sg ? `${L('下游', 'down')} ${fmt(sg.weightKg)} kg · H=${fmt(sg.H, 0)} mm · Q=${fmt(sg.demandFlowKgS, 2)} kg/s` : '';
    });
    qa('[data-branch-readout]').forEach((el) => {
      const br = r?.branches?.find((x) => x.id === el.dataset.branchReadout);
      el.textContent = br ? `${L('下游', 'down')} ${fmt(br.weightKg)} kg · Q=${fmt(br.demandFlowKgS, 2)} kg/s` : '';
    });
    qa('[data-casting-readout]').forEach((el) => {
      const g = r?.gates?.find((x) => x.castingId === el.dataset.castingReadout);
      el.textContent = g?.Fsingle != null ? `F=${fmt(g.Fsingle)} mm² · ${statusText(g.status)}` : '';
    });
    maps.layers.forEach((l, i) => {
      const el = q(`[data-layer-h="${l.id}"]`);
      if (el) el.textContent = r ? `H=${fmt(r.layers?.find((x) => x.id === l.id)?.H, 0)}` : '';
    });
  };

  const gateTable = (r, maps) => {
    if (!r.gates.length) return `<div class="vgn-empty">${L('没有可计算的铸件。先在结构中添加铸件并填写重量。', 'No casting to calculate. Add castings and weights in the structure.')}</div>`;
    return `
      <div class="vgn-table-wrap">
        <table class="vgn-table">
          <thead><tr>
            <th>${L('状态', 'Status')}</th><th>${L('铸件', 'Casting')}</th><th>${L('分支 / 层', 'Branch / layer')}</th>
            <th>G kg</th><th>H mm</th><th>${L('单口面积', 'Ingate area')}</th><th>${L('建议尺寸', 'Suggested size')}</th>
            <th>${L('速度风险', 'Risk speed')}</th><th>${L('依据', 'Basis')}</th>
          </tr></thead>
          <tbody>
          ${r.gates.map((g) => {
            const b = r.branches.find((x) => x.id === g.branchId);
            const gl = GRADE_LABEL[g.speedGrade] || g.speedGrade || '—';
            return `<tr data-result-node="${esc(g.castingId)}" data-result-ingate="${esc(g.id)}" class="vgn-status-row is-${String(g.status).toLowerCase()}">
              <td>${statusBadge(g.status)}</td>
              <td><b>${esc(maps.label(g.castingId))}</b><div class="vgn-muted">${esc(g.castingId)}</div></td>
              <td>${esc(maps.label(g.branchId))} · L${g.layerIndex ?? '—'}</td>
              <td>${fmt(g.weightKg)}</td><td>${fmt(g.H, 0)}</td>
              <td>${g.Fsingle != null ? `${fmt(g.Fsingle)} mm²` : '—'}</td>
              <td>${g.dims ? `${g.dims.s}×${g.dims.l} mm` : '—'}</td>
              <td>${g.vRiskMs != null ? `${fmt(g.vRiskMs, 2)} m/s · ${L(gl, GRADE_LABEL_EN[g.speedGrade] || gl)}` : '—'}</td>
              <td class="vgn-basis-cell"><span title="${esc(isEn() ? (g.statusReasonEn || g.statusReason) : g.statusReason)}">${esc(isEn() ? (g.statusReasonEn || g.statusReason) : g.statusReason)}</span><div class="vgn-muted">s=${fmt(g.sMm, 1)} · M=${fmt(g.mUsed, 2)}${g.mRisk != null && g.mRisk !== g.mUsed ? ` / ${fmt(g.mRisk, 2)}` : ''}</div></td>
            </tr>`;
          }).join('')}
          </tbody>
        </table>
      </div>`;
  };

  const runnerResults = (r, maps) => {
    if (!r.runners.length) return `<div class="vgn-empty">${L('暂无垂直流道。', 'No vertical runner.')}</div>`;
    return r.runners.map((rr) => {
      const sgs = r.segments.filter((x) => x.runnerId === rr.id);
      const branches = r.branches.filter((x) => x.runnerId === rr.id);
      return `<details class="vgn-runner-result" data-result-node="${esc(rr.id)}">
        <summary>
          <b>${esc(maps.label(rr.id))}</b> ${statusBadge(rr.status)}
          <span>${L('下游', 'downstream')} ${fmt(rr.weightKg)} kg · Q=${fmt(rr.demandFlowKgS, 2)} kg/s · ${rr.castingCount} ${L('件', 'pcs')}</span>
        </summary>
        <div class="vgn-result-note">${L('下表为基础需求汇总；最终尺寸推荐见上方“全浇注系统尺寸推荐”。', 'The table below is the base demand summary; final dimensional recommendations are shown above.')}</div>
        <div class="vgn-table-wrap"><table class="vgn-table vgn-table-compact">
          <thead><tr><th>Segment</th><th>${L('层', 'Layer')}</th><th>A / H mm</th><th>${L('下游重量', 'Downstream G')}</th><th>Q kg/s</th><th>${L('参考面积', 'Reference area')}</th><th>${L('定尺寸状态', 'Sizing status')}</th></tr></thead>
          <tbody>${sgs.map((sg) => `<tr data-result-node="${esc(sg.id)}">
            <td>${esc(maps.label(sg.id))}</td><td>L${sg.layerIndex ?? '—'}</td><td>${fmt(sg.aMm, 0)} / ${fmt(sg.H, 0)}</td>
            <td>${fmt(sg.weightKg)} kg</td><td>${fmt(sg.demandFlowKgS, 2)}</td>
            <td>${sg.referenceUpstreamAreaMm2 != null ? `${fmt(sg.referenceUpstreamAreaMm2)} mm²` : '—'}</td><td>${statusBadge(sg.status)}</td>
          </tr>`).join('')}</tbody>
        </table></div>
        <div class="vgn-branch-results">
          ${branches.length ? branches.map((b) => {
            const gs = r.gates.filter((g) => g.branchId === b.id);
            return `<div class="vgn-branch-result" data-result-node="${esc(b.id)}">
              <div class="vgn-branch-result-head"><b>${esc(maps.label(b.id))}</b>${statusBadge(b.status)}<span>${fmt(b.weightKg)} kg · Q=${fmt(b.demandFlowKgS, 2)} kg/s · ${b.castingCount} ${L('件', 'pcs')}</span></div>
              <div class="vgn-casting-results">
                ${b.castingIds.map((cid) => {
                  const g = gs.find((x) => x.castingId === cid);
                  return `<span class="vgn-cast-chip" data-result-node="${esc(cid)}" data-result-ingate="${esc(g?.id || '')}">${esc(maps.label(cid))} · ${fmt(g?.weightKg)} kg · ${g?.Fsingle != null ? `${fmt(g.Fsingle)} mm²` : '—'} ${g ? statusBadge(g.status) : ''}</span>`;
                }).join('')}
              </div>
            </div>`;
          }).join('') : `<div class="vgn-empty-small">${L('该流道暂无分支。', 'No branch on this runner.')}</div>`}
        </div>
      </details>`;
    }).join('');
  };

  const recStatusLabel = (st) => ({
    [RECOMMEND_STATUS.FORMAL]: L('正式推荐', 'Formal recommendation'),
    [RECOMMEND_STATUS.REFERENCE]: L('工程参考', 'Engineering reference'),
    [RECOMMEND_STATUS.MISSING_INPUT]: L('缺少输入', 'Missing input'),
    [RECOMMEND_STATUS.BLOCKED]: L('已阻断', 'Blocked'),
  }[st] || L('未知状态', 'Unknown status'));

  const recBadge = (st) => `<span class="vgn-rec-badge is-${String(st || 'unknown').toLowerCase()}">${esc(recStatusLabel(st))}</span>`;
  const recStopped = (st) => st === RECOMMEND_STATUS.BLOCKED || st === RECOMMEND_STATUS.MISSING_INPUT;
  const recSectionText = (sec) => {
    if (!sec) return '—';
    if (sec.shape === 'simple-trapezoid') {
      return L(
        `上${fmt(sec.topWidthMm)} / 下${fmt(sec.bottomWidthMm)} × 高${fmt(sec.heightMm)} mm`,
        `top ${fmt(sec.topWidthMm)} / bottom ${fmt(sec.bottomWidthMm)} × height ${fmt(sec.heightMm)} mm`,
      );
    }
    if (sec.shape === 'ingate') {
      return L(`厚${fmt(sec.sMm)} × 长${fmt(sec.lengthMm)} mm`, `thickness ${fmt(sec.sMm)} × length ${fmt(sec.lengthMm)} mm`);
    }
    return '—';
  };
  const recReason = (kind, status) => {
    if (status === RECOMMEND_STATUS.BLOCKED) {
      return kind === 'runner'
        ? L('该垂直流道存在无效几何或上游阻断，暂不给出推荐尺寸。', 'This vertical runner has invalid geometry or an upstream block; no dimensions are recommended.')
        : L('上游存在无效几何，暂不给出推荐尺寸。', 'Invalid upstream geometry; no dimensions are recommended.');
    }
    if (status === RECOMMEND_STATUS.MISSING_INPUT) {
      return L('缺少必要输入，暂不生成推荐尺寸。', 'Required input is missing; no dimensions are generated.');
    }
    return '';
  };
  const recBranchCapacity = (node) => {
    const c = node?.capacity;
    if (!c) return '';
    const ok = c.ok === true;
    const text = ok
      ? L(`简化容量足够：${fmt(c.capacityKg, 2)} kg ≥ 下游 ${fmt(c.weightKg, 2)} kg`, `Simplified capacity sufficient: ${fmt(c.capacityKg, 2)} kg ≥ downstream ${fmt(c.weightKg, 2)} kg`)
      : L(`容量不足：${fmt(c.capacityKg, 2)} kg < 下游 ${fmt(c.weightKg, 2)} kg`, `Capacity insufficient: ${fmt(c.capacityKg, 2)} kg < downstream ${fmt(c.weightKg, 2)} kg`);
    return `<small class="vgn-rec-capacity ${ok ? 'is-ok' : 'is-short'}" data-branch-capacity="${ok ? 'ok' : 'short'}">${esc(text)}</small>`;
  };
  const recSpeed = (g) => {
    if (recStopped(g.status)) return '—';
    // P/M 使用风险速度，D 的风险速度字段就是实际流量速度。
    const shown = Number.isFinite(Number(g.riskSpeedMs)) ? g.riskSpeedMs : g.speedMs;
    let label = L('无法校核', 'Cannot check');
    let cls = 'unknown';
    if (g.targetStatus === 'PASS' && g.limitStatus !== 'ABOVE_LIMIT') {
      label = L('通过', 'Pass');
      cls = 'pass';
    } else if (g.targetStatus === 'PASS' && g.limitStatus === 'ABOVE_LIMIT') {
      label = L('高于手册上限', 'Above manual limit');
      cls = 'warn';
    } else if (g.targetStatus === 'ABOVE_TARGET') {
      label = L('超出目标', 'Above target');
      cls = 'warn';
    } else if (g.targetStatus === 'NO_TARGET') {
      label = g.limitStatus === 'ABOVE_LIMIT'
        ? L('高于手册上限', 'Above manual limit')
        : L('无法校核目标', 'No target to check');
      cls = g.limitStatus === 'ABOVE_LIMIT' ? 'warn' : 'reference';
    }
    const targetText = g.targetSpeedMs != null ? ` · ${L('目标', 'target')} ${fmt(g.targetSpeedMs, 2)}` : '';
    const limitText = g.limitStatus === 'ABOVE_LIMIT'
      ? ` · ${L('高于手册上限', 'above manual limit')} ${fmt(g.speedLimitMs, 2)}`
      : '';
    return `<span class="vgn-rec-speed is-${cls}">${esc(label)}</span><small>${fmt(shown, 2)} m/s${targetText}${limitText}</small>`;
  };

  const recWarningGroups = (rec, maps) => {
    const groups = new Map();
    const add = (key, label, text, nodes) => {
      if (!groups.has(key)) groups.set(key, { key, label, text, nodes: new Set() });
      const group = groups.get(key);
      for (const n of nodes) if (n) group.nodes.add(n);
    };
    for (const w of rec.warnings || []) {
      if (w.code === 'GATE_ABOVE_TARGET' || w.code === 'GATE_ABOVE_LIMIT') {
        const g = rec.ingates.find((x) => x.id === w.nodeId);
        const layer = g?.layerIndex != null ? `L${g.layerIndex}` : L('当前层', 'current layer');
        const key = `${w.code}|${layer}`;
        const label = layer;
        const text = w.code === 'GATE_ABOVE_TARGET'
          ? L(`${layer} 有内浇口风险速度超过目标上限。`, `${layer}: one or more ingates exceed the target speed.`)
          : L(`${layer} 有内浇口风险速度超过材料手册上限。`, `${layer}: one or more ingates exceed the manual material limit.`);
        add(key, label, text, [g ? maps.label(g.castingId) : w.nodeId]);
      } else if (w.code === 'F9_GT_F8') {
        const label = maps.label(w.nodeId);
        add(`${w.code}|${w.nodeId}`, label,
          L(`${label}：统一 F9 大于 F8，F8 可能成为限制截面；未自动修改。`, `${label}: uniform F9 exceeds F8; F8 may become limiting. No automatic change.`),
          [label]);
      } else if (w.code === 'MIXED_F9_GT_F8') {
        const g = rec.ingates.find((x) => x.id === w.nodeId);
        const b = g ? rec.branches.find((x) => x.id === g.branchId) : null;
        const label = b ? maps.label(b.id) : (g?.layerIndex != null ? `L${g.layerIndex}` : L('内浇口', 'ingate'));
        add(`${w.code}|${g?.branchId || w.nodeId}`, label,
          L(`${label}：内浇口面积大于上游 F8，节流点可能转移；未自动修改。`, `${label}: ingate area exceeds upstream F8; the choke may shift. No automatic change.`),
          [g ? maps.label(g.castingId) : w.nodeId]);
      } else if (w.code === 'MIXED_BRANCH_GATE_SUM') {
        const label = maps.label(w.nodeId);
        add(`${w.code}|${w.nodeId}`, label,
          L(`${label}：下游内浇口面积合计大于 F8，分支可能限制流量；仅提示。`, `${label}: total downstream ingate area exceeds F8; the branch may limit flow. Warning only.`),
          [label]);
      } else {
        const label = maps.label(w.nodeId) || w.nodeId;
        add(`${w.code}|${w.nodeId}`, label,
          L('该位置需要复核工程提示。', 'This location has an engineering warning requiring review.'),
          [label]);
      }
    }
    return [...groups.values()].map((g) => {
      const nodes = [...g.nodes];
      const range = nodes.length
        ? `${L('范围', 'Scope')}：${nodes.slice(0, 4).join('、')}${nodes.length > 4 ? ` ${L(`等${nodes.length}处`, `and ${nodes.length} total`)}` : ''}`
        : '';
      return `<div class="vgn-rec-warning" data-rec-warning="${esc(g.key)}"><b>⚠️ ${esc(g.text)}</b>${range ? `<small>${esc(range)}</small>` : ''}</div>`;
    });
  };

  const recommendationSection = (rec, maps) => {
    if (!rec || !rec.ok) {
      return `<div class="vgn-rec-empty">${L('推荐结果暂不可用。', 'Recommendation is not available yet.')}</div>`;
    }
    const statusCount = (st) => [
      ...(rec.runners || []), ...(rec.segments || []), ...(rec.branches || []), ...(rec.ingates || []),
    ].filter((x) => x.status === st).length;
    const warnings = recWarningGroups(rec, maps);
    const runners = (rec.runners || []).map((rr) => {
      const stopped = recStopped(rr.status);
      const segs = (rec.segments || []).filter((x) => x.runnerId === rr.id);
      const rows = [];
      const addRow = (node, kind) => {
        const stoppedNode = recStopped(node.status);
        const label = kind === 'ingate' ? maps.label(node.castingId) : maps.label(node.id);
        const typeLabel = {
          segment: 'Segment', branch: 'Branch', ingate: L('内浇口', 'Ingate'),
        }[kind];
        const area = node.recommendedAreaMm2 != null && !stoppedNode ? `${fmt(node.recommendedAreaMm2)} mm²` : '—';
        const section = node.section && !stoppedNode ? recSectionText(node.section) : '—';
        const reason = recReason(kind, node.status);
        const capacity = kind === 'branch' && !stoppedNode ? recBranchCapacity(node) : '';
        const attr = kind === 'segment' ? `data-rec-segment="${esc(node.id)}"`
          : kind === 'branch' ? `data-rec-branch="${esc(node.id)}"` : `data-rec-ingate="${esc(node.id)}"`;
        const ingateAttr = kind === 'ingate' ? ` data-result-ingate="${esc(node.id)}"` : '';
        rows.push(`<tr class="vgn-rec-row${stoppedNode ? ' is-stopped' : ''}${capacity.includes('is-short') ? ' is-capacity-short' : ''}" data-result-node="${esc(kind === 'ingate' ? node.castingId : node.id)}"${ingateAttr} ${attr}>
          <td><b>${esc(label)}</b><small>${esc(typeLabel)}</small>${capacity}${reason ? `<em>${esc(reason)}</em>` : ''}</td>
          <td>${area}</td><td>${section}</td><td>${recBadge(node.status)}</td><td>${kind === 'ingate' ? recSpeed(node) : '—'}</td>
        </tr>`);
      };
      if (!stopped) {
        for (const sg of segs) {
          addRow(sg, 'segment');
          if (recStopped(sg.status)) continue;
          const brs = (rec.branches || []).filter((x) => x.segmentId === sg.id);
          for (const b of brs) {
            addRow(b, 'branch');
            if (recStopped(b.status)) continue;
            const gs = (rec.ingates || []).filter((x) => x.branchId === b.id);
            for (const g of gs) addRow(g, 'ingate');
          }
        }
      }
      const runnerValue = rr.recommendedAreaMm2 != null && !stopped
        ? `<span>${fmt(rr.recommendedAreaMm2)} mm² · ${esc(recSectionText(rr.section))}</span>`
        : '';
      const runnerReason = recReason('runner', rr.status);
      return `<section class="vgn-rec-runner${stopped ? ' is-stopped' : ''}" data-rec-runner="${esc(rr.id)}">
        <div class="vgn-rec-runner-head">
          <div><b>${esc(maps.label(rr.id))}</b>${recBadge(rr.status)}<small>${L('下游', 'downstream')} ${fmt(rr.downstreamWeightKg)} kg</small></div>
          <div class="vgn-rec-runner-value">${runnerValue}${runnerReason ? `<em>${esc(runnerReason)}</em>` : ''}</div>
        </div>
        ${!stopped && rows.length ? `<div class="vgn-table-wrap"><table class="vgn-table vgn-rec-table">
          <thead><tr><th>${L('位置', 'Position')}</th><th>${L('推荐面积', 'Recommended area')}</th><th>${L('推荐截面', 'Recommended section')}</th><th>${L('状态', 'Status')}</th><th>${L('Ingate 速度', 'Ingate speed')}</th></tr></thead>
          <tbody>${rows.join('')}</tbody>
        </table></div>` : ''}
        ${!stopped && rec.system === 'decompressed' && (rec.ingates || []).some((g) => g.runnerId === rr.id && g.uniformF9)
          ? `<div class="vgn-rec-note">${L('该 Runner 内所有内浇口使用同一最终 F9 尺寸；这是手册统一内浇口原则。', 'All ingates in this runner use the same final F9 size, following the manual’s uniform-ingate principle.')}</div>` : ''}
      </section>`;
    }).join('');
    const recSegmentById = new Map((rec.segments || []).map((x) => [x.id, x]));
    const recBranchById = new Map((rec.branches || []).map((x) => [x.id, x]));
    const recRunnerById = new Map((rec.runners || []).map((x) => [x.id, x]));
    const recGateById = new Map((rec.ingates || []).map((x) => [x.id, x]));
    const fixedTargetBlocked = (fa) => {
      const g = fa.targetKind === 'ingate' ? recGateById.get(fa.targetId) : null;
      const b = fa.targetKind === 'branch' ? recBranchById.get(fa.targetId)
        : (g ? recBranchById.get(g.branchId) : null);
      const sg = fa.targetKind === 'segment' ? recSegmentById.get(fa.targetId)
        : (b ? recSegmentById.get(b.segmentId) : null);
      const rr = fa.targetKind === 'runner' ? recRunnerById.get(fa.targetId)
        : (sg ? recRunnerById.get(sg.runnerId) : null);
      return [rr, sg, b, g].some((x) => x && recStopped(x.status));
    };
    const fixedRows = (rec.fixedComparisons || []).map((fa) => {
      const g = fa.targetKind === 'ingate' ? recGateById.get(fa.targetId) : null;
      const label = g ? maps.label(g.castingId) : maps.label(fa.targetId);
      const kind = {
        runner: L('整条垂直流道', 'Whole runner'), segment: L('层段', 'Segment'),
        branch: L('分支', 'Branch'), ingate: L('内浇口', 'Ingate'),
      }[fa.targetKind] || fa.targetKind;
      const blocked = fixedTargetBlocked(fa);
      const text = blocked
        ? L(`固定 ${fmt(fa.geometryMm2)} mm²；上游已阻断，暂不作推荐对照。`, `Fixed ${fmt(fa.geometryMm2)} mm²; upstream is blocked, so no recommendation comparison is shown.`)
        : (fa.recommendedAreaMm2 != null && fa.geometryMm2 != null
          ? L(`固定 ${fmt(fa.geometryMm2)} mm² · 推荐 ${fmt(fa.recommendedAreaMm2)} mm²（不会自动修改）`, `Fixed ${fmt(fa.geometryMm2)} mm² · recommended ${fmt(fa.recommendedAreaMm2)} mm² (never auto-changed)`)
          : L('固定面积与推荐暂无法对照。', 'Fixed area and recommendation cannot be compared yet.'));
      return `<div class="vgn-rec-fixed-row${blocked ? ' is-stopped' : ''}" data-rec-fixed="${esc(fa.id)}"><b>${esc(label)}</b><span>${esc(kind)}</span><small>${esc(text)}</small></div>`;
    }).join('');
    const countLine = [
      `${L('正式推荐', 'Formal')} ${statusCount(RECOMMEND_STATUS.FORMAL)}`,
      `${L('工程参考', 'Reference')} ${statusCount(RECOMMEND_STATUS.REFERENCE)}`,
      `${L('已阻断', 'Blocked')} ${statusCount(RECOMMEND_STATUS.BLOCKED)}`,
      `${L('缺少输入', 'Missing')} ${statusCount(RECOMMEND_STATUS.MISSING_INPUT)}`,
    ].join(' · ');
    return `<div class="vgn-rec-panel" data-rec-root>
      <div class="vgn-rec-head">
        <div><b>${L('最终推荐尺寸', 'Final recommended dimensions')}</b><span>${esc(countLine)}</span></div>
        <small>${L('基础计算状态仍按上方显示；本节的正式推荐/工程参考独立标注，不自动修改固定面积或输入。', 'The base calculation status above remains unchanged; formal/reference labels here are independent, and fixed areas or inputs are never auto-changed.')}</small>
      </div>
      ${warnings.length ? `<div class="vgn-rec-warnings">${warnings.join('')}</div>` : ''}
      <div class="vgn-rec-runners">${runners || `<div class="vgn-rec-empty">${L('暂无推荐节点。', 'No recommendation nodes yet.')}</div>`}</div>
      ${fixedRows ? `<div class="vgn-rec-fixed"><div class="vgn-rec-fixed-title">${L('固定面积对照', 'Fixed-area comparison')}</div>${fixedRows}</div>` : ''}
      <div class="vgn-rec-note">${L('推荐结果为工艺参考，不证明实际流量分配或同时充满；工程参考状态必须结合现场工艺复核。', 'Recommendations are process references; they do not prove actual flow split or simultaneous filling. Engineering-reference status must be reviewed against shop practice.')}</div>
    </div>`;
  };

  const fixedAreaSummary = (r, maps) => {
    if (!r.fixedAreas.length) return `<div class="vgn-empty-small">${L('未设置固定面积。', 'No fixed area set.')}</div>`;
    return `<div class="vgn-fixed-summary">
      ${r.fixedAreas.map((fa) => {
        const ig = fa.targetKind === 'ingate' ? net.ingates.find((x) => x.id === fa.targetId) : null;
        const target = ig ? maps.label(ig.castingId) : maps.label(fa.targetId);
        const kind = {
          runner: L('整条垂直流道', 'Whole runner'), segment: L('层段', 'Segment'),
          branch: L('分支', 'Branch'), ingate: L('内浇口', 'Ingate'),
        }[fa.targetKind] || fa.targetKind;
        let conclusion;
        if (fa.blocked) {
          conclusion = fa.short
            ? L('理论容量不足', 'Theoretical capacity insufficient')
            : (fa.designLimitOk === false ? L('不满足设计上下限', 'Design limit not met') : L('目标位置几何无效', 'Target geometry invalid'));
        } else if (fa.missing) {
          conclusion = L('缺少输入，暂无法校核', 'Missing input; cannot check yet');
        } else {
          conclusion = L('理论通过能力足够，需复核实际分流', 'Theoretical capacity sufficient; actual flow split still needs review');
        }
        return `<div class="vgn-fixed-summary-row" data-result-node="${esc(fa.id)}">
          <div><b>${esc(target)}</b><span>${esc(kind)}</span></div>
          <b>${fmt(fa.geometryMm2)} mm²</b>
          <span>${statusBadge(fa.capacityStatus)}</span>
          <span class="vgn-fixed-summary-text">${esc(conclusion)}</span>
        </div>`;
      }).join('')}
      <div class="vgn-rec-note">${L('固定面积是您的输入，不会被推荐值自动修改；如需调整请直接修改上方固定面积设置。', 'Fixed areas are your input and are never auto-changed by recommendations; edit them in the fixed-area settings above if needed.')}</div>
    </div>`;
  };

  const fixedResults = (r, maps) => {
    if (!r.fixedAreas.length) return `<div class="vgn-empty-small">${L('未设置固定面积。', 'No fixed area set.')}</div>`;
    const kindText = (fa) => ({
      runner: L('整条垂直流道', 'Whole vertical runner'),
      segment: L('某一层段', 'One layer segment'),
      branch: L('某条分支', 'One branch'),
      ingate: L('某个内浇口', 'One ingate'),
    }[fa.targetKind] || fa.targetKind);
    const targetText = (fa) => {
      if (fa.targetKind === 'ingate') {
        const ig = net.ingates.find((x) => x.id === fa.targetId);
        return ig ? maps.label(ig.castingId) : (fa.targetLabel || fa.targetId);
      }
      return maps.label(fa.targetId) || fa.targetLabel || fa.targetId;
    };
    return `<div class="vgn-fa-intro">${L('这里只回答：按当前 H、m、t，固定面积在理论上能否通过其下游重量。它不计算实际分支流量分配，也不会自动修改固定面积。', 'This check only answers whether the fixed area can theoretically pass its downstream weight under the current H, m and t. It does not calculate actual branch flow split and never auto-changes the fixed area.')}</div>
    <div class="vgn-table-wrap"><table class="vgn-table vgn-fixed-table">
      <thead><tr>
        <th>${L('编号', 'ID')}</th>
        <th>${L('校核结论与下一步', 'Result and next step')}</th>
        <th>${L('校核位置', 'Check target')}</th>
        <th>${L('固定面积 / 设计限制', 'Fixed area / limit')}</th>
        <th>${L('理论可通过重量 / 下游重量', 'Theoretical capacity / downstream')}</th>
        <th>${L('实际分流', 'Actual flow split')}</th>
      </tr></thead>
      <tbody>${r.fixedAreas.map((fa) => {
        const reasons = [];
        const actions = [];
        if (fa.short) {
          reasons.push(L('理论可通过重量不足', 'theoretical capacity is insufficient'));
          actions.push(L('先核对下游重量与件数；若确实需要，增大固定面积后重算（本页不会自动修改）。', 'Check downstream weight and quantity first; if needed, enlarge the fixed area and recalculate (this page never auto-changes it).'));
        }
        if (fa.designLimitOk === false) {
          reasons.push(L('不满足设计上下限', 'the design limit is not met'));
          actions.push(L('调整固定面积或设计上下限，使固定面积落在允许范围内。', 'Adjust the fixed area or the design limit so the area falls within the allowed range.'));
        }
        if (fa.blocked && !fa.short && fa.designLimitOk !== false) {
          reasons.push(L('目标位置的有效压头 H 不成立', 'the target has no valid head H'));
          actions.push(L('检查层高 A 与中/底入的 B/C 设置，使目标位置能得到有效 H。', 'Check layer A and the B/C values for side/bottom entry so the target has a valid H.'));
        }
        let headline = '';
        let actionText = '';
        if (fa.blocked) {
          headline = reasons.length
            ? L(`未通过：${reasons.join('、')}`, `Not passed: ${reasons.join('; ')}`)
            : L('未通过校核', 'Check not passed');
          actionText = actions.length ? actions.join(' ') : L('请先检查校核位置和输入。', 'Check the target and inputs first.');
        } else if (fa.missing) {
          const missing = [];
          if (!(Number(fa.weightKg) > 0)) missing.push(L('下游重量', 'downstream weight'));
          if (!(Number(fa.t) > 0)) missing.push('t');
          if (!(Number(fa.mUsed) > 0)) missing.push('m');
          if (!(Number(fa.H) > 0)) missing.push('H');
          headline = missing.length
            ? L(`缺少 ${missing.join('、')}，暂时无法校核`, `Cannot check yet: missing ${missing.join(', ')}`)
            : L('所需输入不完整，暂时无法校核', 'Required input is incomplete; check is not available yet');
          actionText = L('补齐后会自动重新校核；本页不会猜测或填入缺省值。', 'The check will update automatically after the missing input is completed; this page does not guess or fill default values.');
        } else {
          headline = L('理论通过能力足够', 'Theoretical capacity is sufficient');
          actionText = L('仍需要确认实际流量分配和所有铸件是否同时充满。', 'Actual flow split and simultaneous filling of all castings still need confirmation.');
        }

        const limitText = fa.designLimit
          ? `${fa.designLimit.kind === 'min' ? L('设计下限', 'minimum') : L('设计上限', 'maximum')} ${fmt(fa.designLimit.areaMm2)} mm² ${fa.designLimitOk === true ? '✓' : fa.designLimitOk === false ? '✗' : ''}`
          : L('未设设计上下限', 'No design limit');
        const requiredLine = fa.short && Number.isFinite(Number(fa.requiredAreaMm2))
          ? `<div class="vgn-fa-need">${L('按当前条件估算所需面积约', 'Estimated required area under current conditions:')} ${fmt(fa.requiredAreaMm2)} mm² ${L('（仅参考，不自动修改）', '(reference only; never auto-changed)')}</div>`
          : '';
        const params = [
          `H=${Number(fa.H) > 0 ? fmt(fa.H, 0) : '—'} mm`,
          `m=${Number(fa.mUsed) > 0 ? fmt(fa.mUsed, 2) : '—'}`,
          `t=${Number(fa.t) > 0 ? fmt(fa.t, 1) : '—'} s`,
        ].join(' · ');
        const basis = fa.capacityBasis
          ? `<details class="vgn-fa-basis"><summary>${L('查看计算依据', 'View calculation basis')}</summary><span>${esc(isEn() ? (fa.capacityBasisEn || fa.capacityBasis) : fa.capacityBasis)}</span></details>`
          : '';

        return `<tr data-result-node="${esc(fa.id)}" class="${fa.blocked ? 'vgn-status-row is-blocked' : ''}">
          <td><b>${esc(fa.id)}</b></td>
          <td class="vgn-basis-cell vgn-fa-conclusion">${statusBadge(fa.capacityStatus)}<b>${esc(headline)}</b><div class="vgn-fa-advice">${esc(actionText)}</div><div class="vgn-fa-params">${params}</div></td>
          <td><b>${esc(kindText(fa))}</b><div class="vgn-muted">${esc(targetText(fa))}</div>${basis}</td>
          <td><b>${fmt(fa.geometryMm2)} mm²</b><div class="vgn-muted">${L('不会自动修改', 'never auto-changed')}</div><div class="vgn-fa-limit${fa.designLimitOk === false ? ' bad' : ''}">${esc(limitText)}</div>${requiredLine}</td>
          <td><b>${fa.capacityKg != null ? `${fmt(fa.capacityKg, 3)} kg` : '—'}</b><div class="vgn-muted">${L('下游', 'downstream')} ${fa.weightKg != null ? `${fmt(fa.weightKg, 3)} kg` : '—'}</div>${fa.short ? `<b class="vgn-danger">${L('不足', 'short')}</b>` : ''}</td>
          <td>${statusBadge(fa.flowSplitStatus)}<div class="vgn-muted">${L('本页不计算实际流量分配', 'Actual flow split is not calculated here')}</div></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>
    <div class="vgn-result-note">${L('理论可通过重量足够，不代表实际各分支流量分配合理，也不代表所有铸件同时充满；固定面积不会被自动扩大。', 'Sufficient theoretical capacity does not prove balanced actual branch flow or simultaneous filling of all castings; fixed geometry is never auto-enlarged.')}</div>`;
  };

  const renderResults = (r, rec = null) => {
    const maps = shortMaps(net);
    const fixedBlockedCount = r.fixedAreas.filter((x) => x.blocked).length;
    const fixedMissingCount = r.fixedAreas.filter((x) => x.missing).length;
    // 基础 GATE_SPEED 与推荐层 GATE_ABOVE_LIMIT 指向同一问题；普通摘要只保留推荐层的聚合提示。
    const otherWarnings = (r.warningsAll || []).filter((w) => !String(w.code || '').startsWith('FIXED_') && w.code !== 'GATE_SPEED');
    const noticeCount = otherWarnings.length + fixedBlockedCount + fixedMissingCount;
    const fixedSummary = fixedBlockedCount || fixedMissingCount
      ? L(
        `固定面积校核：${fixedBlockedCount ? `${fixedBlockedCount} 个未通过` : ''}${fixedBlockedCount && fixedMissingCount ? '，' : ''}${fixedMissingCount ? `${fixedMissingCount} 个缺少输入` : ''}；详见下方固定面积结论。`,
        `Fixed-area checks: ${fixedBlockedCount ? `${fixedBlockedCount} not passed` : ''}${fixedBlockedCount && fixedMissingCount ? ', ' : ''}${fixedMissingCount ? `${fixedMissingCount} missing input` : ''}; see the fixed-area conclusion below.`,
      )
      : '';
    q('#vgn_summary').innerHTML = `
      <div class="vgn-overall">
        <div class="vgn-overall-main">
          <span>${L('整体状态', 'Overall status')}</span>
          <b>${statusBadge(r.overallStatus)}</b>
          <small>${r.overallStatus === 'BLOCKED'
            ? L('存在硬约束违反（例如固定截面容量不足/设计限制），已阻断；固定面积未被自动修改。', 'A hard constraint is violated (e.g. insufficient fixed-section capacity or design limit); the result is blocked and fixed geometry was not auto-changed.')
            : r.overallStatus === 'MISSING_INPUT'
              ? L('结构或必要输入不完整；结果不能作为合格结论。', 'The structure or required input is incomplete; the result is not an approval.')
              : L('这不是工程合格结论：自由结构上游正式尺寸尚未建立。', 'This is not an engineering approval: formal upstream sizing for free structures is not established.')}</small>
        </div>
        <div class="vgn-kpis">
          <div><b>${L('铸件', 'Castings')}</b><span>${r.totals.castingCount} ${L('件', 'pcs')}</span></div>
          <div><b>${L('铸件总重', 'Casting weight')}</b><span>${fmt(r.totals.weightKg, 2)} kg</span></div>
          <div><b>${L('需求流量', 'Demand flow')}</b><span>${fmt(r.totals.demandFlowKgS, 3)} kg/s</span></div>
          <div><b>t / t0</b><span>${fmt(r.t, 1)} / ${fmt(r.t0, 1)} s</span><small>${r.tSource === 'auto-max-casting' ? L('自动：最大单件推荐', 'auto: largest casting') : L('用户输入', 'user input')}</small></div>
          <div><b>${L('流道 / 分支', 'Runners / branches')}</b><span>${r.runners.length} / ${r.branches.length}</span></div>
          <div><b>${L('内浇口 / 固定截面', 'Ingates / fixed')}</b><span>${r.gates.length} / ${r.fixedAreas.length}</span></div>
        </div>
      </div>
      ${r.tNote ? `<div class="vgn-result-note">${esc(isEn() ? (r.tNoteEn || r.tNote) : r.tNote)}</div>` : ''}
      ${noticeCount ? `<div class="vgn-result-warnings">
        ${fixedSummary ? `<div>⚠️ ${esc(fixedSummary)}</div>` : ''}
        ${otherWarnings.map((w) => `<div>⚠️ ${esc(isEn() ? (w.textEn || w.messageEn || w.message || w.text) : (w.text || w.message))}</div>`).join('')}
      </div>` : ''}`;
    q('#vgn_recommend').innerHTML = recommendationSection(rec, maps);
    q('#vgn_fixedSummary').innerHTML = fixedAreaSummary(r, maps);
    const rawWarnings = [
      ...(r.warningsAll || []).map((w) => ({ source: 'base', code: w.code, nodeId: w.nodeId, text: isEn() ? (w.textEn || w.messageEn || w.message || w.text) : (w.text || w.message) })),
      ...((rec && rec.warnings) || []).map((w) => ({ source: 'recommend', code: w.code, nodeId: w.nodeId, text: isEn() ? (w.textEn || w.text) : w.text })),
    ];
    q('#vgn_devWarnings').innerHTML = rawWarnings.length
      ? `<div class="vgn-dev-warning-list">${rawWarnings.map((w) => `<div><b>${esc(w.source)} · ${esc(w.code || 'WARNING')}</b> ${esc(w.nodeId || '')}<span>${esc(w.text || '')}</span></div>`).join('')}</div>`
      : `<div class="vgn-empty-small">${L('无原始警告。', 'No raw warnings.')}</div>`;
    const mixedAreaInfo = rec?.diagnostics?.mixedBranchAreaInfo || [];
    const areaRelations = rec?.diagnostics?.areaRelations || [];
    const diagRows = [
      ...mixedAreaInfo.map((x) => `<div><b>${esc(x.branchId)}</b><span>ΣIngate ${fmt(x.gateAreaSumMm2)} mm² / F8 ${fmt(x.f8AreaMm2)} mm²</span><span>${esc(isEn() ? (x.noteEn || x.note) : x.note)}</span></div>`),
      ...areaRelations.map((x) => `<div><b>${esc(x.code || 'AREA')}</b><span>${esc(x.runnerId || x.branchId || x.nodeId || '')} · F9 ${fmt(x.f9AreaMm2)} / F8 ${fmt(x.f8AreaMm2)} mm²</span><span>${esc(isEn() ? (x.noteEn || x.note) : x.note)}</span></div>`),
    ];
    q('#vgn_devDiagnostics').innerHTML = diagRows.length
      ? `<div class="vgn-dev-warning-list">${diagRows.join('')}</div>`
      : `<div class="vgn-empty-small">${L('无额外推荐诊断。', 'No additional recommendation diagnostics.')}</div>`;
    q('#vgn_gates').innerHTML = gateTable(r, maps);
    q('#vgn_runnerResults').innerHTML = runnerResults(r, maps);
    q('#vgn_fixedResults').innerHTML = fixedResults(r, maps);
    q('#vgn_limits').innerHTML = `
      <div class="vgn-limits">
        ${r.limits.map((x) => `<div class="vgn-limit-item"><b>${esc(x.id)}</b><span>${esc(isEn() ? x.textEn : x.text)}</span></div>`).join('')}
      </div>
      <details class="vgn-basis"><summary>${L('计算依据 / 状态定义', 'Basis / status definitions')}</summary>
        <div class="field-hint">
          <p>${esc(r.basis.gateFormula)}</p>
          <p>${esc(r.basis.upstreamRule)}</p>
          <p>${esc(r.basis.fixedArea)}</p>
          <p>${Object.values(VG_NET_STATUS).map((st) => `<b>${st}</b> = ${statusText(st)}`).join(' · ')}</p>
          <p>${L('状态规则：BLOCKED > MISSING_INPUT > UNVERIFIED；局部内浇口 CALCULATED 不会向父节点或整个 Network 提升。', 'Status rule: BLOCKED > MISSING_INPUT > UNVERIFIED. A local ingate CALCULATED status never propagates upward to a parent or the network.')}</p>
          <p>${L('BLOCKED：几何前提或固定截面设计约束被明确违反；MISSING_INPUT：结构/计算所需输入不完整；UNVERIFIED：输入完整但缺少工程依据；REFERENCE：理论参考值；CALCULATED：单个内浇口等叶节点计算。WARNING 只是提示样式，不是独立状态。', 'BLOCKED: a geometric premise or fixed-section design constraint is definitively violated. MISSING_INPUT: required structure/calculation input is incomplete. UNVERIFIED: input is complete but engineering evidence is missing. REFERENCE: theoretical reference value. CALCULATED: a leaf calculation such as one ingate. WARNING is only presentation styling, not a separate state.')}</p>
        </div>
      </details>`;
    qa('#vgn_summary [data-result-node], #vgn_recommend [data-result-node], #vgn_fixedSummary [data-result-node], #vgn_gates [data-result-node], #vgn_runnerResults [data-result-node], #vgn_fixedResults [data-result-node]').forEach((el) => {
      el.classList.add('vgn-result-node');
    });
  };

  const clearResults = (msg) => {
    lastResult = null;
    lastRecommendation = null;
    if (q('#vgn_summary')) q('#vgn_summary').innerHTML = '';
    if (q('#vgn_recommend')) q('#vgn_recommend').innerHTML = '';
    if (q('#vgn_fixedSummary')) q('#vgn_fixedSummary').innerHTML = '';
    if (q('#vgn_devWarnings')) q('#vgn_devWarnings').innerHTML = '';
    if (q('#vgn_devDiagnostics')) q('#vgn_devDiagnostics').innerHTML = '';
    if (q('#vgn_gates')) q('#vgn_gates').innerHTML = '';
    if (q('#vgn_runnerResults')) q('#vgn_runnerResults').innerHTML = '';
    if (q('#vgn_fixedResults')) q('#vgn_fixedResults').innerHTML = '';
    if (q('#vgn_limits')) q('#vgn_limits').innerHTML = '';
    if (msg) setAlert('bad', msg);
    updateReadouts(null);
    renderDiagram();
  };

  const update = () => {
    if (!container.isConnected || !q('#vgn_sys')) return;
    updateHints();
    renderSampleNotice();
    net.settings = cleanupSettings();
    scheduleAutoSave();
    const r = runVerticalNetwork(net);
    if (!r.ok) {
      showError(r.error || L('无法计算', 'Unable to calculate'));
      lastResult = null;
      lastRecommendation = null;
      setAlert('bad', L(`结构或输入尚未通过校验：${r.error || ''}`, `Structure/input failed validation: ${r.errorEn || r.error || ''}`));
      [ '#vgn_summary', '#vgn_recommend', '#vgn_fixedSummary', '#vgn_devWarnings', '#vgn_devDiagnostics', '#vgn_gates', '#vgn_runnerResults', '#vgn_fixedResults', '#vgn_limits' ].forEach((id) => { const el = q(id); if (el) el.innerHTML = ''; });
      updateReadouts(null);
      renderDiagram();
      return;
    }
    showError(null);
    lastResult = r;
    const recommendation = recommendVerticalNetwork(net, r);
    lastRecommendation = recommendation.ok ? recommendation : null;
    const otherWarnCount = (r.warningsAll || []).filter((w) => !String(w.code || '').startsWith('FIXED_') && w.code !== 'GATE_SPEED').length;
    const fixedIssueCount = r.fixedAreas.filter((x) => x.blocked || x.missing).length;
    const noticeCount = otherWarnCount + fixedIssueCount;
    const isBlocked = r.overallStatus === VG_NET_STATUS.BLOCKED;
    setAlert(isBlocked ? 'bad' : noticeCount ? 'warn' : '', isBlocked
      ? L('⛔ 结果已阻断：存在硬约束违反，请查看状态为“已阻断”的节点。', '⛔ Result blocked: a hard constraint is violated; review the nodes marked BLOCKED.')
      : (noticeCount ? L(`⚠️ 有 ${noticeCount} 项需要查看，请见结果与固定面积校核说明。`, `⚠️ ${noticeCount} item(s) need review; see results and fixed-area checks.`) : ''));
    renderResults(r, lastRecommendation);
    updateReadouts(r);
    renderDiagram();
  };

  const debounced = (() => {
    let timer;
    return () => { clearTimeout(timer); timer = setTimeout(update, 160); };
  })();

  function addRunner() {
    const id = newId(net, 'R');
    net.runners.push({ id, label: L(`垂直流道 ${net.runners.length + 1}`, `Vertical runner ${net.runners.length + 1}`) });
    for (const l of [...net.layers].sort((a, b) => a.index - b.index)) {
      net.segments.push({ id: newId(net, 'S'), runnerId: id, layerId: l.id });
    }
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function addLayer() {
    if (net.layers.length >= 8) return;
    const idx = Math.max(0, ...net.layers.map((x) => x.index)) + 1;
    const sorted = [...net.layers].sort((a, b) => a.index - b.index);
    const lastA = Number(sorted[sorted.length - 1]?.aMm) || 135;
    const id = newId(net, 'L');
    net.layers.push({ id, index: idx, aMm: Math.round(lastA + 125) });
    for (const r of net.runners) net.segments.push({ id: newId(net, 'S'), runnerId: r.id, layerId: id });
    markEdited(); renderLayers(); renderRunnerList(); renderFixedList(); update();
  }

  function fixedAreaTargetText(fa) {
    const maps = shortMaps(net);
    let target = maps.label(fa.targetId) || fa.targetId;
    if (fa.targetKind === 'ingate') {
      const ig = net.ingates.find((x) => x.id === fa.targetId);
      if (ig) target = maps.label(ig.castingId) || target;
    }
    return `${fa.id} → ${target}`;
  }

  function fixedAreasInRemoval(remove) {
    return (net.fixedAreas || []).filter((fa) => remove.has(fa.targetId));
  }

  function fixedRemovalMessage(blocked, subjectZh, subjectEn) {
    const refs = blocked.map(fixedAreaTargetText).join('、');
    return L(
      `${subjectZh}未删除：固定面积约束 ${refs} 正在引用将被删除的节点。请先删除这些约束或修改绑定目标，再删除${subjectZh}。`,
      `${subjectEn} not removed: fixed-area constraints ${refs} reference nodes that would be removed. Remove or retarget them before deleting this ${subjectEn.toLowerCase()}.`,
    );
  }

  function blockFixedRemoval(blocked, subjectZh, subjectEn, branchId = null) {
    const msg = fixedRemovalMessage(blocked, subjectZh, subjectEn);
    if (branchId) {
      branchErrors.set(branchId, msg);
      renderRunnerList();
    }
    showError(msg);
  }

  function layerRemovalSet(layerId) {
    const segments = net.segments.filter((x) => x.layerId === layerId);
    const segmentIds = segments.map((x) => x.id);
    const branches = net.branches.filter((x) => segmentIds.includes(x.segmentId));
    const branchIds = branches.map((x) => x.id);
    const castings = net.castings.filter((x) => branchIds.includes(x.branchId));
    const castingIds = castings.map((x) => x.id);
    const ingates = net.ingates.filter((x) =>
      branchIds.includes(x.branchId) || castingIds.includes(x.castingId));
    return {
      segments, branches, castings, ingates,
      ids: new Set([
        layerId, ...segmentIds, ...branchIds, ...castingIds,
        ...ingates.map((x) => x.id),
      ]),
    };
  }

  function removeLayer(layerId) {
    if (net.layers.length <= 1) return;
    const cascade = layerRemovalSet(layerId);
    const blocked = fixedAreasInRemoval(cascade.ids);
    if (blocked.length) {
      blockFixedRemoval(blocked, '该层', 'Layer');
      return;
    }
    const nb = cascade.branches.length;
    if (nb > 0 && !window.confirm(L(`删除该层会同时删除 ${nb} 个分支及其铸件，继续？`, `Removing this layer also removes ${nb} branch(es) and their castings. Continue?`))) return;
    net.layers = net.layers.filter((x) => x.id !== layerId);
    for (const sg of cascade.segments) cascade.ids.add(sg.id);
    removeNodes(net, cascade.ids);
    branchErrors.clear();
    if (!net.castings.length) emptyProductWeight = null;
    net.layers.sort((a, b) => a.index - b.index).forEach((x, i) => { x.index = i + 1; });
    markEdited(); renderLayers(); renderRunnerList(); renderFixedList(); update();
  }

  function removeRunner(runnerId) {
    const segs = net.segments.filter((x) => x.runnerId === runnerId).map((x) => x.id);
    const remove = new Set([runnerId, ...segs]);
    for (const b of net.branches.filter((x) => segs.includes(x.segmentId))) remove.add(b.id);
    for (const c of net.castings.filter((x) => remove.has(x.branchId))) remove.add(c.id);
    for (const ig of net.ingates.filter((x) => remove.has(x.branchId) || remove.has(x.castingId))) remove.add(ig.id);
    if (!window.confirm(L('删除这条垂直流道及其所有分支、铸件和固定截面约束？', 'Remove this vertical runner, all its branches, castings and fixed-section constraints?'))) return;
    removeNodes(net, remove);
    branchErrors.clear();
    if (!net.castings.length) emptyProductWeight = null;
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function addBranch(segmentId) {
    const id = newId(net, 'B');
    net.branches.push({ id, segmentId });
    const info = inspectWeightMode(net);
    const seedWeight = info.mode === WEIGHT_MODE.UNIFORM
      ? info.productWeightKg
      : (info.mode === WEIGHT_MODE.EMPTY && Number.isFinite(Number(emptyProductWeight)) && Number(emptyProductWeight) > 0
        ? Number(emptyProductWeight) : null);
    if (seedWeight != null) setBranchQuantity(net, id, 1, { weightKg: seedWeight });
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function removeBranch(branchId) {
    const remove = new Set([branchId]);
    for (const c of net.castings.filter((x) => x.branchId === branchId)) remove.add(c.id);
    for (const ig of net.ingates.filter((x) => x.branchId === branchId || remove.has(x.castingId))) remove.add(ig.id);
    const blocked = fixedAreasInRemoval(remove);
    if (blocked.length) {
      blockFixedRemoval(blocked, '该分支', 'branch', branchId);
      return;
    }
    if (!window.confirm(L('删除该分支及其铸件？', 'Remove this branch and its castings?'))) return;
    removeNodes(net, remove);
    branchErrors.delete(branchId);
    if (!net.castings.length) emptyProductWeight = null;
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function addCasting(branchId) {
    const current = branchQuantity(net, branchId);
    const weightKg = quantityIncreaseWeight(branchId);
    if (weightKg == null) {
      showError(L('当前没有可用的单件重量；请先填写产品重量，或保留一件已有铸件。',
        'No usable casting weight is available; enter a product weight or keep an existing casting first.'));
      return;
    }
    const result = setBranchQuantity(net, branchId, current + 1, { weightKg });
    if (!result.ok) {
      showError(isEn() ? (result.errorEn || result.error) : result.error);
      return;
    }
    branchErrors.delete(branchId);
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function removeCasting(castingId) {
    const c = net.castings.find((x) => x.id === castingId);
    if (!c) return;
    const ingates = net.ingates.filter((ig) => ig.castingId === castingId);
    const ingateIds = new Set(ingates.map((ig) => ig.id));
    const blocked = fixedAreasReferencingIngates(net, ingateIds);
    if (blocked.length) {
      const refs = blocked.map((fa) => `${fa.id} → ${fa.targetId}`).join('、');
      const msg = L(
        `该铸件未删除：固定截面约束 ${refs} 正在引用其内浇口。请先删除或改绑这些约束，再删除铸件。`,
        `Casting not removed: fixed-section constraints ${refs} reference its ingate. Remove or retarget them before deleting this casting.`,
      );
      branchErrors.set(c.branchId, msg);
      showError(msg);
      renderRunnerList();
      return;
    }
    if (!window.confirm(L('删除该铸件及其内浇口？', 'Remove this casting and its ingate?'))) return;
    net.castings = net.castings.filter((x) => x.id !== castingId);
    net.ingates = net.ingates.filter((x) => x.castingId !== castingId);
    branchErrors.delete(c.branchId);
    if (!net.castings.length) emptyProductWeight = null;
    markEdited(); renderRunnerList(); renderFixedList(); update();
  }

  function addFixed() {
    const kind = ['runner', 'segment', 'branch', 'ingate'].find((k) => targetOptions(k).length);
    if (!kind) return;
    const t = targetOptions(kind)[0];
    net.fixedAreas.push({ id: newId(net, 'FA'), targetKind: kind, targetId: t.id, geometryMm2: 100, designLimit: null });
    markEdited(); renderFixedList(); update();
  }

  function applyProductWeightInput({ commit = false } = {}) {
    const inp = q('#vgn_productWeight');
    if (!inp) return;
    const raw = String(inp.value).trim();
    const info = inspectWeightMode(net);
    if (raw === '') {
      if (commit) inp.value = info.mode === WEIGHT_MODE.UNIFORM ? String(info.productWeightKg)
        : (info.mode === WEIGHT_MODE.EMPTY && emptyProductWeight != null ? String(emptyProductWeight) : '');
      setProductWeightError('');
      return;
    }
    const w = Number(raw);
    if (!Number.isFinite(w) || w <= 0) {
      setProductWeightError(L('产品单件重量需为 >0 的数字；未修改任何铸件。', 'Product weight must be > 0; no casting was changed.'));
      if (commit) inp.value = info.mode === WEIGHT_MODE.UNIFORM ? String(info.productWeightKg)
        : (info.mode === WEIGHT_MODE.EMPTY && emptyProductWeight != null ? String(emptyProductWeight) : '');
      return;
    }
    if (info.mode === WEIGHT_MODE.MIXED) {
      setProductWeightError(L('混合重量数据不能由统一产品重量覆盖。', 'Mixed weights cannot be overwritten by a uniform product weight.'));
      return;
    }
    const result = applyUniformProductWeight(net, w);
    if (!result.ok) {
      setProductWeightError(isEn() ? (result.errorEn || result.error) : result.error);
      return;
    }
    setProductWeightError('');
    if (info.mode === WEIGHT_MODE.EMPTY) {
      emptyProductWeight = w;
      updateProductWeightUI();
      return;
    }
    markEdited();
    qa('[data-casting-weight]').forEach((el) => {
      if (document.activeElement === el) return;
      const c = net.castings.find((x) => x.id === el.dataset.castingWeight);
      if (c) el.value = String(c.weightKg);
    });
    updateProductWeightUI();
    updateBranchQuantitySummaries();
    update();
  }

  function unifyMixedWeights() {
    const inp = q('#vgn_unifyWeight');
    const w = Number(inp?.value);
    if (!Number.isFinite(w) || w <= 0) {
      showError(L('请输入 >0 的统一目标重量；当前逐件重量未修改。', 'Enter a target weight > 0; current per-casting weights were not changed.'));
      inp?.focus();
      return;
    }
    const count = net.castings.length;
    if (!count) {
      showError(L('当前没有铸件可统一。', 'There are no castings to unify.'));
      return;
    }
    const msg = L(
      `即将把当前 ${count} 个铸件的重量统一修改为 ${fmt(w, 3)} kg，是否继续？`,
      `This will set all ${count} castings to ${fmt(w, 3)} kg. Continue?`,
    );
    if (!window.confirm(msg)) return;
    const result = unifyCastingWeights(net, w);
    if (!result.ok) {
      showError(isEn() ? (result.errorEn || result.error) : result.error);
      return;
    }
    branchErrors.clear();
    if (inp) inp.value = '';
    markEdited();
    renderRunnerList();
    renderFixedList();
    update();
  }

  const applyBottomEntry = () => {
    const c = num(q('#vgn_posRecommendC')?.value);
    const layers = Array.isArray(net.layers) ? net.layers : [];
    const valid = c > 0 && layers.length > 0
      && layers.every((l) => Number.isFinite(Number(l.aMm)) && Number(l.aMm) > c / 2);
    if (!valid) {
      const hint = q('#vgn_posRecommendHint');
      if (hint) hint.textContent = L('需先填写有效的 C（产品及冒口总高），并确保每层 A > C/2。', 'Enter a valid C (product + riser height) and ensure A > C/2 on every layer.');
      q('#vgn_posRecommendC')?.focus();
      return;
    }
    positionSwitchNotice = L(
      '已切换为底入；H 按 A−C/2 重新计算，推荐尺寸已更新。可随时改回顶入/中入。',
      'Switched to bottom entry; H is recalculated as A−C/2 and recommendations have been updated. You can change back to top/side at any time.',
    );
    q('#vgn_pos').value = 'bottom';
    net.settings.position = 'bottom';
    net.settings.cbMm = c;
    if (q('#vgn_cb')) q('#vgn_cb').value = String(c);
    markEdited();
    updateHints();
    update();
  };

  const attachShell = () => {
    container.querySelector('[data-back]').addEventListener('click', () => { flushBeforeLeave(); location.hash = '#/calculators'; });
    container.querySelectorAll('[data-vgn-jump]').forEach((btn) => btn.addEventListener('click', () => {
      const target = q(`#${btn.dataset.vgnJump}`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    q('#vgn_toDefault').addEventListener('click', () => { flushBeforeLeave(); goDefault(); });
    q('#vgn_addRunner').addEventListener('click', addRunner);
    q('#vgn_addLayer').addEventListener('click', addLayer);
    q('#vgn_addFixed').addEventListener('click', addFixed);
    q('#vgn_export').addEventListener('click', exportCurrent);
    q('#vgn_loadLegacy').addEventListener('click', loadLegacyTemplate);
    q('#vgn_importBtn').addEventListener('click', () => q('#vgn_importFile').click());
    q('#vgn_importFile').addEventListener('change', handleImportFile);
    q('#vgn_clearDraft').addEventListener('click', clearDamagedDraft);
    q('#vgn_sys').addEventListener('change', () => {
      positionSwitchNotice = '';
      markEdited(); updateHints(); update();
    });
    q('#vgn_pos').addEventListener('change', () => {
      positionSwitchNotice = '';
      markEdited(); updateHints(); update();
    });
    q('#vgn_useBottom')?.addEventListener('click', applyBottomEntry);
    q('#vgn_mat').addEventListener('change', () => { markEdited(); updateHints(); update(); });
    q('#vgn_productWeight').addEventListener('input', () => applyProductWeightInput());
    q('#vgn_productWeight').addEventListener('change', () => applyProductWeightInput({ commit: true }));
    q('#vgn_unifyWeights').addEventListener('click', unifyMixedWeights);
    container.querySelectorAll('.section-card input, .section-card select').forEach((el) => {
      if (el.id === 'vgn_productWeight' || el.id === 'vgn_unifyWeight' || el.id === 'vgn_s' || el.id === 'vgn_t') return;
      el.addEventListener('input', () => { markEdited(); debounced(); });
      if (el.tagName === 'SELECT') el.addEventListener('change', () => { markEdited(); debounced(); });
    });
    const sInput = q('#vgn_s');
    if (sInput) {
      const onSInput = () => {
        const v = num(sInput.value);
        const wall = num(q('#vgn_wall')?.value);
        const autoRec = wall > 0 ? recommendIngateSFree(wall) : null;
        // 清空后 updateSState 会回填自动值；随后 change 不能把该自动值误判成手动。
        if (v == null || (sAuto && autoRec != null && Math.abs(v - autoRec) < 1e-9)) {
          sAuto = true;
          net.settings.sIngate = null;
        } else {
          sAuto = false;
          net.settings.sIngate = v;
        }
        markEdited();
        updateSState();
        debounced();
      };
      sInput.addEventListener('input', onSInput);
      sInput.addEventListener('change', onSInput);
    }
    const sReset = q('#vgn_sReset');
    if (sReset) sReset.addEventListener('click', () => {
      sAuto = true;
      net.settings.sIngate = null;
      markEdited();
      updateHints();
      update();
    });
    const tInput = q('#vgn_t');
    if (tInput) {
      const onTInput = () => {
        const v = num(tInput.value);
        const autoRec = autoCommonPourTime(
          net,
          q('#vgn_mat')?.value,
          num(q('#vgn_wall')?.value),
          num(q('#vgn_moldSpeed')?.value),
        );
        // 清空后 updateTState 会回填自动值；随后 change 不能把该自动值误判成手动。
        if (v == null || (tAuto && autoRec != null && Math.abs(v - autoRec) < 1e-9)) {
          tAuto = true;
          net.settings.t = null;
        } else {
          tAuto = false;
          net.settings.t = v;
        }
        markEdited();
        updateTState();
        debounced();
      };
      tInput.addEventListener('input', onTInput);
      tInput.addEventListener('change', onTInput);
    }
    const tReset = q('#vgn_tReset');
    if (tReset) tReset.addEventListener('click', () => {
      tAuto = true;
      net.settings.t = null;
      markEdited();
      updateHints();
      update();
    });
  };

  const mount = () => {
    // 重新 mount（语言切换、导入、旧模板载入）时从持久化设置恢复自动/手动状态。
    sAuto = !(Number(net?.settings?.sIngate) > 0);
    tAuto = !(Number(net?.settings?.t) > 0);
    positionSwitchNotice = '';
    container.innerHTML = shell();
    // 浏览器可能恢复 details 的 open 状态；普通模式每次新 mount 默认关闭开发者区。
    if (q('#vgn_devDetails')) q('#vgn_devDetails').open = false;
    if (q('#vgn_notes')) q('#vgn_notes').open = false;
    attachShell();
    renderLayers();
    renderRunnerList();
    renderFixedList();
    updateHints();
    updateModeUI();
    update();
    updateStorageUI();
    if (typeof opts.onReady === 'function') opts.onReady();
  };

  mount();
  pagehideHandler = flushBeforeLeave;
  window.addEventListener('pagehide', pagehideHandler);
  const thisPagehide = pagehideHandler;
  activeCleanup = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (pagehideHandler === thisPagehide) {
      window.removeEventListener('pagehide', thisPagehide);
      pagehideHandler = null;
    }
  };
  if (localeOff) localeOff();
  localeOff = onChange(() => {
    if (!container.isConnected || !container.querySelector('#vgn_sys')) return;
    mount();
  });
}

