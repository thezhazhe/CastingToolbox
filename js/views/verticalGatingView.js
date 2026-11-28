// ============================================================
// 垂直造型线小件浇注系统 · 视图（V1.3，用户评审第 4 轮）
//   ① 引入方式恢复三选【顶入/中入/底入】且全型一致；中入需 B；
//   ② 浇注时间"怎么定"二选一：以设备为主（填型/h）/ 以产品为主（自动按
//      浇注不满标准）——两者不再同时让用户填；
//   ③ C（产品+冒口总高）/B（口→最高点）全局单值，显眼独立行放置；
//   ④ 界面减法：材料提升到主输入、hint 精简、分层表 A→H 直填直看；
//   ⑤ 位置标注图三张（顶入 A / 中入 A+B / 底入 A+C），经典风格；
// ============================================================
import {
  runVerticalGating, VG_SYSTEMS, VG_MATERIALS, M_RUNNER,
  YIELD_DEFAULT, recommendIngateS, headFromPosition, gateLossMFromRatio, expIngateM, findAutoIngateS,
} from '../../calcs/verticalGating.js';
import { renderNextSteps } from './nextSteps.js';
import { verticalDiagramSvg } from './verticalDiagram.js';
import { renderVerticalNetwork } from './verticalNetworkView.js';
import { verticalHGuideSvg } from './verticalHGuide.js';
import { publishLegacyVerticalInput, clearLegacyVerticalInput } from '../model/verticalGatingLegacyBridge.js';
import { checkNum, parseNum } from './numcheck.js';
import { isEn, onChange, applyDom } from '../i18n/index.js';

const L = (zh, en) => (isEn() ? en : zh);
let localeOff = null;

const SYS = VG_SYSTEMS;
const fmt = (v, d) => (typeof v === 'number' && !isNaN(v) ? parseFloat(v.toFixed(d)).toString() : String(v));
const GRADE_LABEL = { normal: '正常', acceptable: '可接受', light: '轻微超限', severe: '严重超限' };
const GRADE_LABEL_EN = { normal: 'Normal', acceptable: 'Acceptable', light: 'Slightly over', severe: 'Severe' };
const row = (label, value, unit, cls = '', note = '') =>
  `<div class="rrow ${cls}"><span class="rl">${label}</span><span class="rv">${value}${unit ? `<span class="ru">${unit}</span>` : ''}${note ? `<span class="rf">${note}</span>` : ''}</span></div>`;

const SYS_UI = Object.fromEntries(Object.entries(SYS).filter(([k]) => k !== 'nonpressurized'));
const SYS_DESC_EN = {
  pressurized: 'Ingates are the choke; each layer is sized from its own head.',
  decompressed: 'Vertical runner is pressurized stage by stage; ingates are equal and bottom-entry.',
  mixed: 'Pipe follows decompressed sizing; ingates follow pressurized sizing by layer.',
  nonpressurized: 'Open system; top horizontal runner is the choke (engine only).',
};
const DEFAULT_SYSTEM_BY_MATERIAL = {
  '灰铸铁': 'pressurized', '球铁(QT)': 'decompressed',
  '铝合金': 'decompressed', '铜合金': 'decompressed',
};
const POS_OPT = [
  { v: 'top', name: '顶入' }, { v: 'side', name: '中入' }, { v: 'bottom', name: '底入' },
];
const POS_H = { top: 'H = A', side: 'H = A − B/2', bottom: 'H = A − C/2' };
const POS_TXT = {
  top: '顶入：内浇口在铸件（含冒口）顶部进入 → 只需填 A',
  side: '中入：内浇口在铸件侧面中部进入 → 填 A 和 B（B=入水口到产品+冒口最高点）',
  bottom: '底入：内浇口在铸件底部进入，自下而上充型 → 填 A 和 C（C=产品+冒口总高）',
};

// 216 §A：F 编号是“系统 + 位置”的编号，不是按层序统一编号。
// 手册示例为 3 层；非 3 层时没有可直接套用的 F 编号，显示层/段号，避免编造。
const fGateId = (sys, i, L) => {
  if (L !== 3) return `G${i + 1}`;
  if (sys === 'pressurized') return ['F3', 'F2', 'F1'][i] || `G${i + 1}`;
  if (sys === 'mixed') return ['F11', 'F10', 'F9'][i] || `G${i + 1}`;
  return 'F9';
};
const fSegId = (i, L) => (L === 3 ? (['F1', 'F2', 'F3'][i] || `S${i + 1}`) : `S${i + 1}`);
const gatePosName = (sys, i, L) => {
  if (L !== 3) return `第 ${i + 1} 层`;
  if (sys === 'pressurized') return ['顶层内浇口', '中层内浇口', '底层内浇口'][i];
  if (sys === 'mixed') return ['顶层内浇口', '中层内浇口', '底层内浇口'][i];
  return '各层内浇口（同尺寸）';
};
const segPosName = (i, L) => (L === 3 ? ['垂直流道底段', '垂直流道中段', '垂直流道上段'][i] : `垂直流道第 ${i + 1} 段`);
const gatePosNameEn = (sys, i, L) => {
  if (L !== 3) return `Layer ${i + 1}`;
  if (sys === 'pressurized' || sys === 'mixed') return ['Top ingate', 'Middle ingate', 'Bottom ingate'][i];
  return 'All layers (same size)';
};
const segPosNameEn = (i, L) => (L === 3 ? ['Bottom vertical segment', 'Middle vertical segment', 'Top vertical segment'][i] : `Vertical segment ${i + 1}`);


const DEF_LAYERS = [{ a: 135, n: 2 }, { a: 260, n: 2 }, { a: 385, n: 2 }];
const DEF_CB = 100; // 全局 C/B 示例值
// A4：示例状态只用于提示，不改变任何默认计算值。
const SAMPLE = {
  sys: 'pressurized', mat: '灰铸铁', gc: 0.7, wall: 20, tmode: 'device', moldspeed: 480,
  pos: 'top', cb: DEF_CB, yieldPct: YIELD_DEFAULT * 100, mi: '', mr: M_RUNNER,
  s: '', t: '', layers: DEF_LAYERS.map((x) => x.a), n: 2,
};

const layerRowHtml = (A, idx, canDel, n = 2) => `
  <div class="rrow" style="border-bottom:1px dashed #e2e8f0;align-items:center">
    <span class="rl" style="min-width:64px">${L('层', 'Layer')} ${idx + 1}</span>
    <span class="rv" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <span class="ru" style="margin-right:0">${L('A =', 'A =')}</span>
      <input class="field-input" type="number" step="1" min="1" style="width:82px;padding:2px 4px" data-la value="${A}">
      <span class="ru">mm</span>
      <span class="ru" style="margin-left:4px;margin-right:0">${L('每面 n =', 'n per face =')}</span>
      <input class="field-input" type="number" step="1" min="1" max="64" style="width:58px;padding:2px 4px" data-ln value="${n ?? 2}">
      <span class="ru">${L('件', 'pcs')}</span>
      <span class="field-hint" data-hs style="display:inline-block;min-width:130px;color:#0f766e"></span>
      ${canDel ? `<button class="btn btn-ghost" data-del style="padding:1px 7px;font-size:.72rem">✕</button>` : ''}
    </span>
  </div>`;

export function renderVerticalGating(container, calc, params = {}) {
  // 普通入口直接进入自由结构。旧 DISA 默认模板仍保留在
  // #/calculators/vertical_gating/legacy 供历史兼容/支持使用，但不再作为普通入口。
  if (params.sub !== 'legacy') {
    renderVerticalNetwork(container, calc, {
      onBack: () => { location.hash = '#/calculators/vertical_gating/legacy'; },
    });
    return;
  }
  container.innerHTML = `
    <div class="page-head" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
          <button class="btn btn-ghost" data-back>← 返回</button>
          <span class="tool-icon" style="width:36px;height:36px;font-size:1.05rem">${calc.icon}</span>
          <h1 class="page-title" style="font-size:1.2rem">${calc.name}</h1>
        </div>
        <p class="page-sub">${calc.desc}</p>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost" data-open-network style="font-size:.78rem">自由结构（基础版）→</button>
        <span class="badge-status badge-ready">✓ 可用</span>
      </div>
    </div>

    <div class="calc-single vg-layout">
      <div class="calc-col">
        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">1</span><span data-i18n="输入">📋 输入</span></div>
          <div id="vg_sampleNotice" class="vg-sample-notice" role="status" aria-live="polite">
            <b>当前为示例数据</b>：单件重量 0.7 kg、壁厚 20 mm、分层 A=135/260/385、每面 n=2、造型速度 480 型/h、C/B=100。这些不是你的实际生产参数；请逐项替换后再使用结果。
          </div>
          <div id="vg_formError" class="vg-form-error" role="alert" hidden></div>

          <div class="field-grid2" style="margin-bottom:10px">
            <div class="field"><label class="field-label" data-i18n="🧱 浇注系统">🧱 浇注系统</label>
              <div class="f-row"><select class="field-select" id="vg_sys">
                ${Object.entries(SYS_UI).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('')}
              </select></div>
              <div class="field-hint" id="vg_sysHint" style="margin-top:2px"></div>
            </div>
            <div class="field"><label class="field-label" data-i18n="🔩 材料">🔩 材料</label>
              <div class="f-row"><select class="field-select" id="vg_mat">
                ${Object.entries(VG_MATERIALS).map(([k, v]) => `<option value="${k}">${k}</option>`).join('')}
              </select></div>
              <div class="field-hint" style="margin-top:2px" id="vg_matHint"></div>
            </div>
          </div>
          <div class="field-grid2" style="margin-bottom:10px">
            <div class="field"><label class="field-label" data-i18n="⚖️ 单件铸件重量">⚖️ 单件铸件重量</label>
              <div class="f-row"><input class="field-input" type="number" id="vg_gc" value="0.7" step="0.1" min="0"><span class="f-unit">kg</span></div>
              <div class="field-hint" style="margin-top:2px">按该浇口实际要浇的单件金属重量填写——如果还带着冒口一起浇，请把冒口重量也算进去</div>
            </div>
            <div class="field"><label class="field-label" data-i18n="📐 最薄壁厚">📐 最薄壁厚</label>
              <div class="f-row"><input class="field-input" type="number" id="vg_wall" value="20" step="1" min="0"><span class="f-unit">mm</span></div>
            </div>
          </div>

          <!-- ⏱️ 时间依据：二选一（设备 vs 产品） -->
          <div class="group-title" style="font-size:.92rem;margin-top:2px">⏱️ 浇注时间怎么定（选一种，工具自动推荐，仍可手动改）</div>
          <div class="field-grid2" style="margin-bottom:6px">
            <div class="field"><label class="field-label" data-i18n="依据">依据</label>
              <div class="f-row"><select class="field-select" id="vg_tmode">
                <option value="device">以设备为主 —— 按造型节拍</option>
                <option value="product">以产品为主 —— 按铸件质量限制</option>
              </select></div>
              <div class="field-hint" id="vg_tmodeHint" style="margin-top:2px"></div>
            </div>
            <div class="field" id="vg_msField"><label class="field-label" data-i18n="🏭 造型速度">🏭 造型速度</label>
              <div class="f-row"><input class="field-input" type="number" id="vg_moldspeed" value="480" step="10" min="0"><span class="f-unit">型/h</span></div>
              <div class="field-hint" style="margin-top:2px">每型可浇时间 = 3600÷型数 − 3s（输送+浇道填充）；这是推荐 t 的上限之一</div>
            </div>
          </div>
          <div class="field" style="margin-bottom:10px">
            <label class="field-label"><span data-i18n="推荐浇注时间 t">推荐浇注时间 t</span> <small>（自动算好，可直接改成你的值）</small></label>
            <div class="f-row"><input class="field-input" type="number" id="vg_t" step="0.1" min="0" placeholder="自动推荐"><span class="f-unit">s</span><button class="btn btn-ghost" id="vg_tReset" style="padding:2px 8px;font-size:.75rem">恢复推荐</button></div>
            <div class="field-hint" id="vg_tHint" style="margin-top:2px"></div>
          </div>

          <!-- 🎯 引入方式（全型一致）＋ 标注图 ＋ 分层表 -->
          <div class="group-title" style="font-size:.92rem" data-i18n="🎯 内浇口从哪进（全型各层相同）">🎯 内浇口从哪进（全型各层相同）</div>
          <div class="field" style="margin:2px 0 6px">
            <div class="f-row"><select class="field-select" id="vg_pos" style="width:auto">
              ${POS_OPT.map((t) => `<option value="${t.v}">${t.name}</option>`).join('')}
            </select><span class="field-hint" id="vg_posHint" style="margin-left:8px"></span></div>
          </div>
          <div id="vg_guide" style="margin-bottom:10px"></div>

          <div class="group-title" style="font-size:.92rem" data-i18n="分层表（自上而下；A = 浇口杯液面 → 内浇口距离）">分层表（自上而下；A = 浇口杯液面 → 内浇口距离）</div>
          <div class="results" id="vg_layers" style="margin-bottom:4px"></div>
          <div style="display:flex;gap:10px;align-items:center;margin:4px 0 10px;flex-wrap:wrap">
            <button class="btn btn-ghost" id="vg_layerAdd" style="padding:3px 10px;font-size:.78rem" data-i18n="＋ 加一层">＋ 加一层</button>
            <span class="field-hint">${L('≤ 8 层；n = 每层每面件数，默认 2；每型总件数 = 2 × Σn。n 输入范围 1~64（现有引擎上限，不是手册工艺上限）', '≤8 layers; n = castings per face per layer, default 2; castings per mold = 2 × Σn. Input range 1–64 (existing engine limit, not a manual process limit)')}</span>
          </div>

          <!-- C / B 显眼输入（bottom→C；side→B；top 无） -->
          <div id="vg_cbWrap" style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:8px;padding:8px 12px;margin-bottom:10px">
            <label class="field-label" id="vg_cbLabel" style="font-size:.95rem"></label>
            <div class="f-row" style="margin-top:4px"><input class="field-input" type="number" id="vg_cb" step="1" min="1" style="width:130px;font-weight:700" value="${DEF_CB}"><span class="f-unit" style="font-weight:600">mm</span><span class="field-hint" id="vg_cbNote" style="margin-left:10px"></span></div>
          </div>

          <div class="field" style="margin-bottom:8px">
            <label class="field-label"><span data-i18n="📏 内浇口厚度 s">📏 内浇口厚度 s</span> <small>（自动推荐可改）</small></label>
            <div class="f-row"><input class="field-input" type="number" id="vg_s" step="0.5" min="1" placeholder="自动推荐"><span class="f-unit">mm</span><button class="btn btn-ghost" id="vg_sReset" style="padding:2px 8px;font-size:.75rem">恢复推荐</button></div>
            <div class="field-hint" id="vg_sHint" style="margin-top:2px"></div>
          </div>

          <details style="margin-top:4px" id="vg_sPerWrap">
            <summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:2px 0;user-select:none">⌄ 分层调整内浇口厚度（可选 —— 默认全部跟随上方统一值）</summary>
            <div class="field-hint" id="vg_sPerNote" style="padding:4px 2px"></div>
            <div class="results" id="vg_sPer" style="margin-top:2px"></div>
          </details>

          <details style="margin-top:6px">
            <summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:2px 0;user-select:none">⌄ 高级（出品率/损失因数 m）</summary>
            <div class="field-grid2" style="margin-top:6px">
              <div class="field"><label class="field-label">💰 出品率（金属液总重 = 铸件总重 ÷ 出品率）</label>
                <div class="f-row"><input class="field-input" type="number" id="vg_yield" value="${YIELD_DEFAULT * 100}" step="1" min="1" max="99" style="width:120px"><span class="f-unit">%</span></div>
              </div>
              <div class="field"><label class="field-label">内浇口损失因数 m <small>（留空 = 自动）</small></label>
                <div class="f-row"><input class="field-input" type="number" id="vg_mi" step="0.05" min="0.05" max="1" style="width:90px" placeholder="自动"><span class="f-unit" id="vg_miMeta"></span></div>
                <div class="field-hint">留空=按【各层内浇口厚度 s】取现场经验区间下限（m 小→面积大=安全侧，标记 V1 策略）；DISA 图 6.38 仅作形状比参考，见 U3</div></div>
              <div class="field"><label class="field-label">流道损失因数 m（宽流道，手册 0.7）</label>
                <div class="f-row"><input class="field-input" type="number" id="vg_mr" value="${M_RUNNER}" step="0.05" min="0.05" max="1" style="width:90px"></div></div>
            </div>
          </details>
        </div>

        <!-- ── 结果 ── -->
        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">2</span><span data-i18n="计算结果">📊 计算结果</span></div>
          <div id="vg_resultAlert" class="vg-result-alert" role="alert" hidden></div>
          <div id="vg_summary" class="vg-summary"></div>
          <div class="results" id="vg_head"></div>
          <div class="group-title" style="margin-top:14px" data-i18n="📐 浇注系统结构示意（编号与尺寸卡片对应；非实际型板）">📐 浇注系统结构示意（编号与尺寸卡片对应；非实际型板）</div>
          <div id="vg_diagram" class="vg-diagram-wrap"></div>
          <div class="group-title" style="margin-top:10px" data-i18n="尺寸卡片（F 编号 = 手册部位；状态区分正式/参考/未计算）">尺寸卡片（F 编号 = 手册部位；状态区分正式/参考/未计算）</div>
          <div id="vg_dimCards" class="vg-dim-cards"></div>
          <details class="vg-result-details">
            <summary data-i18n="⌄ 分层计算明细">⌄ 分层计算明细</summary>
            <div class="results" id="vg_gates"></div>
          </details>
          <details class="vg-result-details">
            <summary data-i18n="⌄ 流道计算明细">⌄ 流道计算明细</summary>
            <div class="group-title" id="vg_runTitle"></div>
            <div class="results" id="vg_runners"></div>
            <div class="group-title" id="vg_topTitle"></div>
            <div class="results" id="vg_topRunner"></div>
            <div class="group-title" id="vg_horizTitle"></div>
            <div class="results" id="vg_horiz"></div>
          </details>
          <div class="group-title" style="margin-top:14px" data-i18n="金属液总重（配料参考）">金属液总重（配料参考）</div>
          <div class="results" id="vg_cup"></div>
        </div>

        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">3</span><span data-i18n="说明">📖 说明</span></div>
          <div class="field-hint" style="line-height:1.8">
            · 方法：DISA 230 应用手册 §6.8~6.12 数字化（非自行设计）；适用于垂直造型线小件，非 DISA 设备专用。<br>
            · 加压/混合 = 各层按自身静压头 H 单独算口面积；减压 = 各层同尺寸口（同时浇注，手册明示）。<br>
            · 引入：顶入 H=A；中入 H=A−B/2；底入 H=A−C/2。不加压式已移除（手册评价最差）。<br>
            · 球铁 k 同灰铁（用户裁决）；限速 600mm/s 手册值。与"浇注系统设计"计算器为两套独立方法，勿混拼。<br>
            · 未决项（手册矛盾处）见结果页 UNRESOLVED 清单。
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('[data-back]').addEventListener('click', () => { location.hash = '#/calculators'; });
  container.querySelector('[data-open-network]').addEventListener('click', () => {
    // 先同步当前输入，确保桥发布的是用户最后看到的值，而不是 160 ms 前的旧值。
    update();
    location.hash = '#/calculators/vertical_gating/network';
  });
  const q = (id) => container.querySelector(id);
  let layers = DEF_LAYERS.map((x) => ({ ...x }));
  let sysTouched = false;
  const layerBox = () => q('#vg_layers');
  const modeVal = () => q('#vg_pos').value;
  const layerN = (i) => {
    const raw = layers[i]?.n;
    const v = Number(raw);
    return Number.isInteger(v) && v >= 1 && v <= 64 ? v : 2;
  };
  const modeBottom = () => modeVal() === 'bottom';
  const modeSide = () => modeVal() === 'side';

  // ── A4：示例数据提示（只比较当前输入，不改变默认值/计算）──
  const numEq = (raw, target) => {
    const s = String(raw ?? '').trim();
    if (s === '') return false;
    const n = Number(s);
    return Number.isFinite(n) && Math.abs(n - target) < 1e-9;
  };
  const emptyEq = (raw) => String(raw ?? '').trim() === '';
  // 隐藏/未启用的字段不参与当前计算，但若仍是示例值，提示里必须交代清楚。
  const hiddenSampleState = () => {
    const pos = modeVal();
    const tmode = q('#vg_tmode').value;
    const out = [];
    if (pos === 'top' && numEq(q('#vg_cb').value, SAMPLE.cb)) out.push('C/B');
    if (tmode !== 'device' && numEq(q('#vg_moldspeed').value, SAMPLE.moldspeed)) out.push('造型速度');
    return out;
  };
  const sampleState = () => {
    const pos = modeVal();
    const tmode = q('#vg_tmode').value;
    const layersSample = layers.length === SAMPLE.layers.length
      && layers.every((L, i) => numEq(L.a, SAMPLE.layers[i]) && numEq(L.n, SAMPLE.n));
    const items = [
      ['浇注系统', q('#vg_sys').value === SAMPLE.sys],
      ['材料', q('#vg_mat').value === SAMPLE.mat],
      ['单件重量', numEq(q('#vg_gc').value, SAMPLE.gc)],
      ['最薄壁厚', numEq(q('#vg_wall').value, SAMPLE.wall)],
      ['时间依据', tmode === SAMPLE.tmode],
      ...(tmode === 'device' ? [['造型速度', numEq(q('#vg_moldspeed').value, SAMPLE.moldspeed)]] : []),
      ['引入方式', pos === SAMPLE.pos],
      ...(pos !== 'top' ? [['C/B', numEq(q('#vg_cb').value, SAMPLE.cb)]] : []),
      ['分层 A', layersSample],
      ['出品率', numEq(q('#vg_yield').value, SAMPLE.yieldPct)],
      ['流道 m', numEq(q('#vg_mr').value, SAMPLE.mr)],
      ['内浇口 m', emptyEq(q('#vg_mi').value)],
      ['内浇口厚度 s', emptyEq(q('#vg_s').value)],
      ['浇注时间 t', emptyEq(q('#vg_t').value)],
      ['分层厚度覆盖', overrides.every((v) => v == null)],
    ];
    return items;
  };
  const refreshSampleNotice = () => {
    const el = q('#vg_sampleNotice');
    if (!el) return;
    const items = sampleState();
    const remain = items.filter(([, ok]) => ok).map(([name]) => name);
    const hidden = hiddenSampleState();
    const hiddenNote = hidden.length
      ? `<br>另有未启用的示例值：${hidden.join('、')}；启用对应输入后会重新检查。`
      : '';
    if (remain.length === 0) {
      el.className = 'vg-sample-notice done';
      el.innerHTML = `<b>当前启用的输入项已替换</b>：请复核所有输入，结果仅作为计算参考。${hiddenNote}`;
    } else if (remain.length < items.length) {
      const list = remain.slice(0, 6).join('、') + (remain.length > 6 ? ' 等' : '');
      el.className = 'vg-sample-notice edited';
      el.innerHTML = `<b>示例数据已修改</b>：当前启用的输入中仍有 ${remain.length} 项是示例值（${list}）。请替换为你的实际生产参数后再使用结果。${hiddenNote}`;
    } else {
      el.className = 'vg-sample-notice';
      el.innerHTML = `<b>当前为示例数据</b>：单件重量 0.7 kg、壁厚 20 mm、分层 A=135/260/385、造型速度 480 型/h、C/B=100。这些不是你的实际生产参数；请逐项替换后再使用结果。${hiddenNote}`;
    }
  };

  // ── A7：输入错误与结果阻断的可见性 ──
  const clearInvalid = () => {
    container.querySelectorAll('.vg-invalid').forEach((el) => {
      el.classList.remove('vg-invalid');
      el.removeAttribute('aria-invalid');
    });
  };
  const markInvalid = (el) => {
    if (!el) return;
    el.classList.add('vg-invalid');
    el.setAttribute('aria-invalid', 'true');
  };
  const setFormError = (msg) => {
    const el = q('#vg_formError');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg ? `⛔ 请先处理：${msg}` : '';
  };
  const setResultAlert = (kind, msg) => {
    const el = q('#vg_resultAlert');
    if (!el) return;
    el.hidden = !msg;
    el.className = `vg-result-alert ${kind || 'warn'}`;
    el.textContent = msg || '';
  };
  const resultSectionIds = ['vg_runTitle', 'vg_runners', 'vg_topTitle', 'vg_topRunner', 'vg_horizTitle', 'vg_horiz'];
  const showResultSections = (visible) => {
    for (const id of resultSectionIds) {
      const el = q('#' + id);
      if (el) el.hidden = !visible;
    }
  };

  const cbVal = () => Number(q('#vg_cb').value);
  const layerH = (A) => {
    if (modeBottom()) return headFromPosition('bottom', A, cbVal());
    if (modeSide()) return headFromPosition('side', A, cbVal());
    return headFromPosition('top', A, 0);
  };

  const renderGuide = () => {
    const pos = modeVal();
    q('#vg_guide').innerHTML = verticalHGuideSvg(pos);
    q('#vg_posHint').textContent = POS_H[pos] + '；' + (pos === 'top' ? '无需 C/B' : pos === 'bottom' ? '需填下面 C（全型一个值）' : '需填下面 B（全型一个值）');
    // C/B 显眼行
    const wrap = q('#vg_cbWrap');
    if (pos === 'top') { wrap.style.display = 'none'; return; }
    wrap.style.display = '';
    q('#vg_cbLabel').textContent = pos === 'bottom' ? '🅲 C = 产品 + 冒口总高（mm）——全型共用一个值' : '🅱 B = 入水口到产品+冒口最高点（mm）——全型共用一个值';
    q('#vg_cbNote').textContent = pos === 'bottom' ? '无冒口时填产品高度；H = A − C/2' : 'H = A − B/2';
    if (q('#vg_cb').dataset.v) q('#vg_cb').value = q('#vg_cb').dataset.v;
  };
  const updateHmarks = () => {
    const rows = Array.from(layerBox().querySelectorAll('.rrow'));
    rows.forEach((r0, idx) => {
      const hs = r0.querySelector('[data-hs]');
      if (!hs) return;
      const A = Number(layers[idx].a);
      if (!(A > 0)) { hs.textContent = ''; return; }
      const h = layerH(A);
      const tag = modeBottom() ? '（A−C/2）' : modeSide() ? '（A−B/2）' : '';
      hs.textContent = Number.isFinite(h) && h > 0 ? `→ H = ${fmt(h, 0)} mm${tag}` : '⚠️ 需 A > C/2（或 B/2）';
    });
  };
  const renderLayers = () => {
    layerBox().innerHTML = layers.map((L, i) => layerRowHtml(L.a, i, layers.length > 1, L.n)).join('');
    Array.from(layerBox().querySelectorAll('.rrow')).forEach((r0, idx) => {
      const st = layers[idx];
      r0.querySelector('[data-la]').addEventListener('input', (e) => { st.a = e.target.value === '' ? '' : Number(e.target.value); debounced(); });
      r0.querySelector('[data-ln]').addEventListener('input', (e) => { st.n = e.target.value === '' ? '' : Number(e.target.value); debounced(); });
      const del = r0.querySelector('[data-del]');
      if (del) del.addEventListener('click', () => { layers.splice(idx, 1); overrides.splice(idx, 1); renderLayers(); update(); });
    });
    q('#vg_layerAdd').style.display = layers.length >= 8 ? 'none' : '';
    updateHmarks();
  };

  const renderSummary = (r) => {
    const nText = r.nPerLevel.map((n, i) => `${L('层', 'L')}${i + 1}=${n}`).join(' / ');
    const gradeOrder = { normal: 0, acceptable: 1, light: 2, severe: 3 };
    const worst = r.gates.reduce((a, g) => (gradeOrder[g.speedGrade] > gradeOrder[a] ? g.speedGrade : a), 'normal');
    const nWarn = r.basis.warnings.length;
    const nConstraint = r.constraints.filter((c) => c.level === 'warn').length;
    q('#vg_summary').innerHTML = `
      <div class="vg-summary-title">${L('关键参数摘要', 'Key parameter summary')}</div>
      <div class="vg-summary-grid">
        <div><b>t</b><span>${fmt(r.t, 1)} s</span><small>${L('单腔充型时间', 'Cavity fill time')}</small></div>
        <div><b>t0</b><span>${fmt(r.t0, 1)} s</span><small>= t + 1.5 s</small></div>
        <div><b>${L('每层 n', 'n per layer')}</b><span>${nText}</span><small>${L('每层每面件数', 'castings per face per layer')}</small></div>
        <div><b>${L('每型件数', 'Castings per mold')}</b><span>${r.cup.nTotalMold} ${L('件', 'pcs')}</span><small>${L('两面 × 每面', 'two faces × per face')} ${r.nTotalFace} ${L('件', 'pcs')}</small></div>
        <div><b>${L('金属液总重', 'Total liquid metal')}</b><span>${fmt(r.cup.GpourTotal, 1)} kg</span><small>${L('铸件', 'castings')} ${fmt(r.cup.GcastMold, 1)} kg ÷ ${L('出品率', 'yield')}</small></div>
        <div><b>${L('浇口杯平均速度', 'Average pouring rate')}</b><span>${fmt(r.cup.wAvg, 2)} kg/s</span><small>${L('按 t0 计', 'based on t0')}</small></div>
        <div><b>${L('速度状态', 'Speed status')}</b><span>${GRADE_LABEL_EN[worst] || GRADE_LABEL[worst] || '—'}</span><small>${nWarn} ${L('项 warning', 'warning(s)')}${nConstraint ? ` · ${nConstraint} ${L('项约束提示', 'constraint(s)')}` : ''}</small></div>
      </div>
      <div class="field-hint vg-speed-basis">${isEn() ? r.speedBasis.noteEn : r.speedBasis.note}</div>`;
  };

  const renderDimCards = (r) => {
    const cards = [];
    const layerCount = r.L;
    const push = (id, title, status, cls, body, note = '') => cards.push({ id, title, status, cls, body, note });
    const status = (ok) => L(ok ? '正式计算' : '未计算 / 参考', ok ? 'Calculated' : 'Not calculated / reference');

    if (r.system === 'pressurized') {
      const f4 = r.runnerSegs[0];
      if (f4) push('F4', L('F4 垂直流道（单段）', 'F4 vertical runner (single section)'), r.optimization?.scope === 'speed-only' ? L('速度调整后重算 / 布置待校核', 'Recalculated after speed adjustment / layout not verified') : status(true), r.optimization?.scope === 'speed-only' ? 'warn' : 'ok',
        L(`需要 ${fmt(f4.req, 1)} mm² → ${fmt(f4.Fstd, 1)} mm²（梯形 ${f4.dims}）`, `Required ${fmt(f4.req, 1)} mm² → ${fmt(f4.Fstd, 1)} mm² (trapezoid ${f4.dims})`), L(f4.note || '', 'Vertical runner ≥ sum of gate areas ×1.15 (manual 6.11.3.2).'));
      push('F5', L('F5 上部水平流道', 'F5 upper horizontal runner'), L('工程参考 / 未计算正式尺寸', 'Engineering reference / no formal size'), 'warn',
        L('a≈1.25×F4 仅为手册示例比例；不是正式公式', 'a≈1.25×F4 is only a manual example ratio, not a formal formula'), L('与 F8 层横浇道不是同一部位', 'Not the same location as F8 layer runner'));
      r.gates.forEach((g, i) => {
        const fid = fGateId(r.system, i, layerCount);
        push(fid, `${fid} ${L(gatePosName(r.system, i, layerCount), gatePosNameEn(r.system, i, layerCount))}`, status(true), 'ok',
          `${fmt(g.Fsingle, 1)} mm² · ${g.dims.s}×${g.dims.l} mm · ${L('层总', 'layer total')} ${fmt(g.Flevel, 1)} mm²`,
          `H=${fmt(g.H, 0)} mm · v=${fmt(g.vMs, 2)}${g.vRiskMs != null ? ` ${L('(风险', '(risk')} ${fmt(g.vRiskMs, 2)})` : ''} m/s · ${L(GRADE_LABEL[g.speedGrade] || '—', GRADE_LABEL_EN[g.speedGrade] || '—')} · M=${fmt(g.mUsed, 2)}`);
      });
    } else {
      r.runnerSegs.forEach((sg, i) => {
        const fid = fSegId(i, layerCount);
        push(fid, `${fid} ${L(segPosName(i, layerCount), segPosNameEn(i, layerCount))}`, status(true), 'ok',
          L(`需要 ${fmt(sg.req, 1)} mm² → ${fmt(sg.Fstd, 1)} mm²（梯形 ${sg.dims}）`, `Required ${fmt(sg.req, 1)} mm² → ${fmt(sg.Fstd, 1)} mm² (trapezoid ${sg.dims})`), L(sg.note || '', 'Vertical runner segment from the standardized trapezoid selection.'));
      });
      push('F4-TOP', L('F4 垂直流道顶部 78mm 段', 'F4 top vertical section at 78 mm'), L('未计算 / 参考（需布置参数）', 'Not calculated / reference (layout data required)'), 'warn',
        L('手册示例为 230.9 mm²（选 9/18×18=243 mm²）；当前不自动套用', 'Manual example 230.9 mm² (selected 9/18×18=243 mm²); not applied automatically'), L('不得把 F1/F2/F3 的数值当作 F4', 'Do not use F1/F2/F3 values as F4'));
      push('F5', L('F5 上部水平流道', 'F5 upper horizontal runner'), L('未计算（布置相关）', 'Not calculated (layout dependent)'), 'warn',
        L('手册示例 322.5→330.8 mm²；需实际头比/布置参数', 'Manual example 322.5→330.8 mm²; actual head ratio/layout required'), L('与 F6/F7、F8 不是同一部位', 'Not the same location as F6/F7 or F8'));
      push('F6', L('F6 上部水平流道（另一方案）', 'F6 upper horizontal runner (alternative)'), L('未计算（布置相关）', 'Not calculated (layout dependent)'), 'warn',
        L('手册示例 337.5 mm²；方案相关，不推广为通用公式', 'Manual example 337.5 mm²; scheme-specific, not a general formula'), '');
      push('F7', L('F7 上部水平与垂直流道重叠段', 'F7 overlap of upper horizontal and vertical runner'), L('未计算（布置相关）', 'Not calculated (layout dependent)'), 'warn',
        L('手册示例 F7=½(F6+F4)=290 mm²；当前未实现', 'Manual example F7=½(F6+F4)=290 mm²; not implemented'), L('不是层横浇道 F8', 'Not the F8 layer runner'));
      if (r.horiz) push('F8', L('F8 层横浇道（每层两侧，同尺寸）', 'F8 layer runner (both sides, same size)'), status(true), 'ok',
        L(`${fmt(r.horiz.F8std, 0)} mm²（梯形 ${r.horiz.F8dims}）`, `${fmt(r.horiz.F8std, 0)} mm² (trapezoid ${r.horiz.F8dims})`), L(r.horiz.basis, 'Layer runner sized from the F1 branch requirement and the 1 m/s entry limit.'));
      if (r.system === 'decompressed') {
        const g = r.gates[0];
        if (g) push('F9', L('F9 内浇口（各层同尺寸）', 'F9 ingate (same size on all layers)'), status(true), 'ok',
          `${fmt(g.Fsingle, 1)} mm² · ${g.dims.s}×${g.dims.l} mm · ${L('层总', 'layer total')} ${fmt(g.Flevel ?? (g.n ?? 1) * g.Fsingle, 1)} mm²`,
          `H=${fmt(g.H, 0)} mm · v=${fmt(g.vMs, 2)} m/s · ${L(GRADE_LABEL[g.speedGrade] || '—', GRADE_LABEL_EN[g.speedGrade] || '—')}${L('；M 不参与减压口速', '; M is not used for decompressed gate velocity')}`);
      } else {
        r.gates.forEach((g, i) => {
          const fid = fGateId(r.system, i, layerCount);
          push(fid, `${fid} ${L(gatePosName(r.system, i, layerCount), gatePosNameEn(r.system, i, layerCount))}`, status(true), 'ok',
            `${fmt(g.Fsingle, 1)} mm² · ${g.dims.s}×${g.dims.l} mm · ${L('层总', 'layer total')} ${fmt(g.Flevel, 1)} mm²`,
            `H=${fmt(g.H, 0)} mm · v=${fmt(g.vMs, 2)} ${L('(风险', '(risk')} ${fmt(g.vRiskMs ?? g.vMs, 2)}) m/s · ${L(GRADE_LABEL[g.speedGrade] || '—', GRADE_LABEL_EN[g.speedGrade] || '—')} · M=${fmt(g.mUsed, 2)}`);
        });
      }
    }
    q('#vg_dimCards').innerHTML = cards.map((c) => `<button type="button" class="vg-dim-card ${c.cls}" data-mark="${c.id}"><span class="vg-dim-id">${c.id}</span><span class="vg-dim-title">${c.title}</span><span class="vg-dim-status">${c.status}</span><span class="vg-dim-body">${c.body}</span>${c.note ? `<span class="vg-dim-note">${c.note}</span>` : ''}</button>`).join('');
    q('#vg_dimCards').querySelectorAll('[data-mark]').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.mark;
      container.querySelectorAll('#vg_diagram [data-mark], #vg_dimCards [data-mark]').forEach((x) => x.classList.toggle('is-active', x.dataset.mark === id));
    }));
  };

  const sysMeta = () => {
    const sys = q('#vg_sys').value;
    q('#vg_sysHint').textContent = isEn()
      ? `${SYS[sys].en}: ${SYS_DESC_EN[sys] || ''} · ${sysTouched ? 'manually selected' : 'material default'}`
      : `${SYS[sys].name}：${SYS[sys].desc} · ${sysTouched ? '用户手动选择' : '按材质默认'}`;
    const deco = sys === 'decompressed' || sys === 'mixed';
    q('#vg_runTitle').textContent = deco ? L('垂直流道（F1/F2/F3 自下而上；F4 顶部段另列）', 'Vertical runner (F1/F2/F3 bottom-up; F4 top section separate)') : L('垂直流道（F4）', 'Vertical runner (F4)');
    q('#vg_topTitle').textContent = L('上部水平流道（F5，即顶部横浇道）', 'Upper horizontal runner (F5, top runner)');
    q('#vg_horizTitle').textContent = deco ? L('层横浇道（F8，每层两侧，限速 1 m/s）', 'Layer runner (F8, both sides, 1 m/s limit)') : L('层横浇道（F8）', 'Layer runner (F8)');
    showResultSections(true);
  };
  const matMeta = () => {
    const m = VG_MATERIALS[q('#vg_mat').value];
    q('#vg_matHint').textContent = m ? `k=${m.k} · 口速上限 ${m.vGateMax} mm/s` : '';
  };

  const update = () => {
    if (!container.isConnected || !q('#vg_sys')) return;
    sysMeta();
    matMeta();
    const pos = modeVal();
    renderGuide();
    updateHmarks();
    syncOverridesLen();
    renderSPer();
    refreshSampleNotice();
    // 时间依据
    const tmode = q('#vg_tmode').value;
    const wallRaw = q('#vg_wall').value;
    const wallNum = parseNum(wallRaw);
    q('#vg_msField').style.display = tmode === 'device' ? '' : 'none';
    q('#vg_tmodeHint').textContent = tmode === 'device'
      ? '先保证设备节拍：t ≤ 3600÷型数 − 3s；再与产品限制取小 → 推荐 t'
      : '只按铸件考虑：t = B×√重量（B 按最薄壁厚查表），防止浇不足/冷隔 → 推荐 t';
    const sRaw = String(q('#vg_s').value).trim();
    const sRec = wallNum > 0 ? recommendIngateS(wallNum) : null;
    if (sRec != null && sRaw === '') q('#vg_s').placeholder = `自动推荐 ${sRec} mm`;
    const sUsed = sRaw !== '' && Number.isFinite(Number(sRaw)) ? Number(sRaw) : sRec;
    q('#vg_sHint').textContent = sRec != null
      ? `工程化推荐（手册只给范围 s=模数 25~100%，6.10.12；本工具按板盘近似 模数≈壁厚/3 → s≈壁厚×15%，壁厚20→3mm 同手册例）${sRaw === '' ? '；可直接改或用"恢复推荐"' : `；已用你输入 ${fmt(Number(sRaw), 1)}mm`}`
      : '';
    const tRaw = String(q('#vg_t').value).trim();
    const needCB = pos === 'bottom' || pos === 'side';
    const cbRaw = q('#vg_cb').value;
    // M 自动依据提示（内浇口厚度 s → 现场经验区间下限）
    {
      const sMeta = sRaw !== '' ? Number(sRaw) : sRec;
      const eM = sMeta > 0 ? expIngateM(sMeta) : null;
      const miRaw2 = String(q('#vg_mi').value).trim();
      q('#vg_miMeta').textContent = miRaw2 === '' && eM
        ? `→ 按 s=${fmt(sMeta, 1)}mm 自动 M ${fmt(eM.lo, 2)}（逐层见结果）`
        : '';
    }

    const layerRows = Array.from(layerBox().querySelectorAll('.rrow'));
    const layerAEls = layerRows.map((r0) => r0.querySelector('[data-la]'));
    const layerNEls = layerRows.map((r0) => r0.querySelector('[data-ln]'));
    const checks = [
      { msg: checkNum(q('#vg_gc').value, { label: '单件铸件重量', gt: 0, required: true }), el: q('#vg_gc') },
      { msg: checkNum(wallRaw, { label: '最薄壁厚', gt: 0, required: true }), el: q('#vg_wall') },
      { msg: checkNum(q('#vg_yield').value, { label: '出品率', gt: 0, max: 99, required: true }), el: q('#vg_yield') },
      ...(String(q('#vg_mi').value).trim() !== '' ? [{ msg: checkNum(q('#vg_mi').value, { label: '内浇口 m', gt: 0, max: 1 }), el: q('#vg_mi') }] : []),
      { msg: checkNum(q('#vg_mr').value, { label: '流道 m', gt: 0, max: 1, required: true }), el: q('#vg_mr') },
      ...(tmode === 'device' ? [{ msg: checkNum(q('#vg_moldspeed').value, { label: '造型速度', min: 0, required: true }), el: q('#vg_moldspeed') }] : []),
      ...(needCB ? [{ msg: checkNum(cbRaw, { label: pos === 'bottom' ? 'C（产品+冒口总高）' : 'B（口→最高点）', gt: 0, required: true }), el: q('#vg_cb') }] : []),
      ...(sRaw !== '' ? [{ msg: checkNum(sRaw, { label: '内浇口厚度', gt: 0, max: 200 }), el: q('#vg_s') }] : []),
      ...layers.flatMap((L, i) => [
        { msg: checkNum(String(L.a), { label: `层${i + 1} A（液面→口）`, gt: 0, required: true }), el: layerAEls[i] },
        { msg: checkNum(String(L.n), { label: `层${i + 1} 每层每面件数 n`, min: 1, max: 64, int: true, required: true }), el: layerNEls[i] },
      ]),
      ...(tRaw !== '' ? [{ msg: checkNum(tRaw, { label: '浇注时间', gt: 0, required: true }), el: q('#vg_t') }] : []),
    ];
    const bad = checks.find((c) => c.msg);
    const err = bad ? bad.msg : null;
    clearInvalid();
    if (bad) markInvalid(bad.el);
    const head = q('#vg_head'), gates = q('#vg_gates'), runners = q('#vg_runners'), cup = q('#vg_cup');
    const blank = (msg) => {
      clearLegacyVerticalInput();
      // 阻断错误只保留两处：输入区定位 + 结果区摘要；空结果卡和空 F5/F8 区块不再重复。
      head.innerHTML = '';
      gates.innerHTML = runners.innerHTML = cup.innerHTML = '';
      q('#vg_summary').innerHTML = '';
      q('#vg_diagram').innerHTML = '';
      q('#vg_topRunner').innerHTML = '';
      q('#vg_horiz').innerHTML = '';
      showResultSections(false);
      setResultAlert('bad', `⛔ ${msg}`);
    };
    if (err) { setFormError(err); blank(err); return; }
    const Harr = layers.map((L) => layerH(Number(L.a)));
    if (Harr.some((h) => !Number.isFinite(h) || h <= 0)) {
      const msg = '某层几何不成立：需 A > C/2（或 B/2）';
      setFormError(msg); blank(msg); return;
    }
    const moldSpeed = tmode === 'device' ? parseNum(q('#vg_moldspeed').value) : undefined;
    const matVal = q('#vg_mat').value;
    const sysVal = q('#vg_sys').value;
    const mManual = String(q('#vg_mi').value).trim() !== '';
    const sManualGlobal = String(q('#vg_s').value).trim() !== '';
    const baseInput = {
      mat: matVal,
      system: sysVal,
      Gc: parseNum(q('#vg_gc').value),
      wallMm: wallNum,
      moldSpeed,
      H: Harr,
      n: layers.map((L) => Number(L.n)),
      t: tRaw !== '' ? parseNum(tRaw) : undefined,
      sIngate: sUsed,
      mIngate: mManual ? parseNum(q('#vg_mi').value) : undefined,
      mRunner: parseNum(q('#vg_mr').value),
      yieldRate: parseNum(q('#vg_yield').value) / 100,
      sPerLayer: overrides.some((v) => v != null)
        ? layers.map((_, i) => (overrides[i] != null ? overrides[i] : sUsed))
        : undefined,
    };
    let r = runVerticalGating(baseInput);
    if (!r.ok) {
      const msg = r.error || '无法计算';
      setFormError(msg); blank(msg); return;
    }
    // 自动优化：加压式且所有严重超速层的 s 均为自动、M 未手动指定时，才允许改自动 s。
    const severe = r.gates.filter((g) => g.speedGrade === 'severe');
    if (severe.length && (r.system === 'pressurized' || r.system === 'mixed')) {
      if (mManual) {
        r.optimization = { status: 'not-applied', reason: '用户已手动指定 M；自动调整 s 不会降低当前速度。', reasonEn: 'M is manually specified; changing s does not reduce the current velocity.' };
      } else if (r.system === 'mixed') {
        r.optimization = { status: 'not-applied', reason: '混合式 gate 调整会牵动 F4/F8 管道关系；当前模型未完成完整联动校核，仅显示分级与提示。', reasonEn: 'Changing mixed-system gates would affect the F4/F8 pipe relationship; the full interaction is not verified, so only grading and guidance are shown.' };
      } else if (severe.some((g) => sManualGlobal || overrides[g.level - 1] != null)) {
        r.optimization = { status: 'suggested', reason: '严重超速层包含用户手动厚度；不覆盖手动输入，请按结果建议人工确认。', reasonEn: 'A severe layer uses a manually entered thickness; the input is preserved. Please review the suggestion manually.' };
      } else {
        const target = r.vLimitMs * 1.25;
        const nextS = layers.map((_, i) => (overrides[i] != null ? overrides[i] : sUsed));
        const changes = [];
        let feasible = true;
        for (const g of severe) {
          const cand = findAutoIngateS({
            k: r.material.k, Gc: baseInput.Gc, t: r.t, H: g.H, limit: r.vLimitMs, sCurrent: nextS[g.level - 1],
          });
          if (!cand.ok) { feasible = false; changes.push({ level: g.level, ok: false }); break; }
          changes.push({ level: g.level, ok: true, from: nextS[g.level - 1], to: cand.s, m: cand.m, mRisk: cand.mRisk, v: cand.vMs });
          nextS[g.level - 1] = cand.s;
        }
        if (feasible) {
          const r2 = runVerticalGating({ ...baseInput, sIngate: nextS[0], sPerLayer: nextS });
          if (r2.ok) {
            r = r2;
            // 216 §F.1：只声明“速度已调整”，不宣称 F4/流道整体优化成功。
            r.optimization = { status: 'applied', scope: 'speed-only', f4Checked: false, target, changes };
          } else {
            r.optimization = { status: 'failed', reason: r2.error || '优化候选无法重算', reasonEn: r2.error || 'Optimisation candidate could not be recalculated', target };
          }
        } else {
          r.optimization = { status: 'failed', reason: '在 s≥1mm、M 区间上限速度仍无法降到 1.25×限值的范围内，无可行候选；保留原结果。', reasonEn: 'No feasible candidate: even with s≥1 mm and the M upper bound, speed risk cannot be reduced to 1.25× the limit; original result retained.', target, changes };
        }
      }
    } else if (severe.length && r.system === 'decompressed') {
      r.optimization = { status: 'not-applied', reason: '减压式需 F9 与 F8/F1 联动重算；当前模型不自动改 gate 尺寸，避免把局部 gate 优化误报为整系统优化。', reasonEn: 'Decompressed systems require linked F9/F8/F1 recalculation; the model does not auto-change gate size, avoiding a local-gate change being reported as whole-system optimisation.' };
    }
    // 发布当前旧模板的“有效输入快照”给自由结构载入桥。
    // 只发布输入/几何/时间/厚度，不发布计算结果；自动优化后的有效 s 也必须
    // 与旧结果一致，否则转换后的对照会失真。
    const legacyPosition = modeVal();
    const legacyCb = legacyPosition === 'top' ? null : cbVal();
    const effectiveS = (r.system === 'pressurized' || r.system === 'mixed')
      ? r.gates.map((g) => (g.dims && Number.isFinite(g.dims.s) ? g.dims.s : undefined))
      : undefined;
    publishLegacyVerticalInput({
      ...baseInput,
      t: r.t,
      position: legacyPosition,
      cbMm: legacyCb,
      aPerLayer: layers.map((x) => Number(x.a)),
      sIngate: effectiveS && effectiveS[0] != null ? effectiveS[0] : baseInput.sIngate,
      sPerLayer: effectiveS && effectiveS.some((x) => x != null) ? effectiveS : undefined,
      sourceLabel: 'DISA 默认模板',
    });

    setFormError(null);
    const warnCount = r.basis.warnings.length;
    const constraintWarn = r.constraints.filter((c) => c.level === 'warn').length;
    const alertParts = [];
    if (warnCount) alertParts.push(`${warnCount} 项速度/工程提示`);
    if (constraintWarn) alertParts.push(`${constraintWarn} 项截面约束提示`);
    setResultAlert(alertParts.length ? 'warn' : '', alertParts.length ? `⚠️ 有 ${alertParts.join('、')}，请查看下方结果。` : '');
    renderSummary(r);
    refreshSPer(r);

    q('#vg_diagram').innerHTML = verticalDiagramSvg({
      res: r, layers, mode: pos, C: modeBottom() ? cbVal() : 0, B: modeSide() ? cbVal() : 0, lang: isEn() ? 'en' : 'zh',
    });
    renderDimCards(r);
    if (r.tSource === 'auto') {
      q('#vg_t').value = '';
      q('#vg_t').placeholder = `自动推荐 ${r.t} s`;
      q('#vg_tHint').innerHTML = (r.tRec.note || []).map((x) => `· ${x}`).join('<br>');
    } else {
      // 用户手动输入 t 时引擎不返回 tRec；不能用 tRec.note 直接取值。
      const recNotes = r.tRec && Array.isArray(r.tRec.note) ? r.tRec.note : [];
      q('#vg_tHint').innerHTML = `已用你给的 t=${r.t}s${recNotes.length ? `（推荐过程：${recNotes.join('；')}）` : ''}`;
    }

    const modeName = isEn() ? ({ top: 'Top entry', side: 'Side entry', bottom: 'Bottom entry' }[pos] || pos) : POS_OPT.find((t) => t.v === pos).name;
    const optNote = r.optimization
      ? ((isEn() ? r.optimization.reasonEn : r.optimization.reason)
        || (r.optimization.changes
          ? r.optimization.changes.map((c) => c.ok ? `${L('层', 'Layer')}${c.level}: s ${c.from}→${c.to}` : `${L('层', 'Layer')}${c.level}: ${L('无解', 'no solution')}`).join(L('；', '; '))
          : ''))
        + (r.optimization.target ? `${L('；速度风险目标', '; speed-risk target')} ≤${fmt(r.optimization.target, 2)} m/s` : '')
        + (r.optimization.scope === 'speed-only' ? L('；F4/流道适用性尚未校核', '; F4/runner applicability not verified') : '')
      : '';
    const optApplied = r.optimization && r.optimization.status === 'applied';
    const optRow = r.optimization
      ? row(L('自动优化', 'Auto optimisation'), optApplied ? L('速度已调整（局部）', 'Speed adjusted (partial)') : L('未自动应用', 'Not auto-applied'), '', 'warn', optNote)
      : '';
    const constraintRows = r.constraints.map((c) => row(`🧭 ${c.id}`, '', '', c.level === 'warn' ? 'warn' : '', L(c.text, c.textEn || c.text))).join('');
    const warningRows = r.basis.warnings.map((w, wi) => {
      const d = r.warningDetails && r.warningDetails[wi];
      if (isEn() && d) {
        return row(`⚠️ Layer ${d.level}`, `${L('速度风险', 'Risk velocity')} ${fmt(d.vMs, 2)} m/s > ${fmt(d.limitMs, 2)} m/s (${d.mat}${d.mRisk != null && d.mRisk !== d.mArea ? `; M upper ${fmt(d.mRisk, 2)}` : ''})`, '', 'warn', 'Speed/engineering note');
      }
      const i = w.indexOf('：');
      return row('⚠️ ' + w.slice(0, i), w.slice(i + 1), '', 'warn', L('速度/工程提示', 'Speed/engineering note'));
    }).join('');
    head.innerHTML = `
      ${row(L('🧱 系统 · 🎯 引入', '🧱 System · 🎯 Entry'), `${isEn() ? SYS[r.system].en : SYS[r.system].name} · ${modeName}`, '', '',
        `${L('节流', 'Choke')}: ${r.summary.choke}；${pos === 'top' ? 'H=A' : pos === 'bottom' ? `H=A−C/2（C=${fmt(cbVal(), 0)}）` : `H=A−B/2（B=${fmt(cbVal(), 0)}）`}`)}
      ${warningRows}
      ${constraintRows}
      ${optRow}
      <details style="margin-top:6px"><summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:4px 0;user-select:none">⌄ 计算过程（M / k / G / t / H 均可查）</summary>
        <div class="results" style="margin-top:4px">
          ${row('M 内浇口损失系数', r.mInfo.appliesToGateSpeed ? r.mInfo.perLayer.map((x) => `层${x.level} 面积${fmt(x.used, 2)}/风险${fmt(x.risk, 2)}`).join(' / ') : '不参与减压口速', '', '',
            `${r.mInfo.srcLabel}；${r.mInfo.speedLabel}${r.mInfo.exp ? `；s=${fmt(r.mInfo.exp.s, 1)}mm 范围 ${r.mInfo.exp.lo.toFixed(2)}~${r.mInfo.exp.hi.toFixed(2)}` : ''}${r.mInfo.exp && r.mInfo.exp.over12 ? '；s>12mm 表外，保守沿用 0.52（U8）' : ''}`)}
          ${r.process.map((p) => row('Step · ' + p, '', '', '', '')).join('')}
        </div></details>
    `;

    const sameAll = r.gates.length > 0 && r.gates[0].sameForAllLevels;
    const ratioRef = r.mInfo.appliesToGateSpeed
      ? `M 面积用区间下限、速度风险用区间上限：${r.mInfo.perLayer.map((x) => `层${x.level}=${fmt(x.used, 2)}/${fmt(x.risk, 2)}`).join(' / ')}。DISA 图 6.38 仅作形状比参考。`
      : '减压式内浇口速度按流量计算，不直接使用内浇口 M；垂直段使用 mRunner。';
    gates.innerHTML = `
      <div class="rrow" style="border-bottom:1px solid #cbd5e1">
        <span class="rl"><b>编号 / 层</b></span>
        <span class="rv" style="display:flex;gap:14px;flex-wrap:wrap">
          <span style="min-width:70px"><b>H mm</b></span><span style="min-width:82px"><b>M 面积/风险</b></span><span style="min-width:86px"><b>单口面积</b></span>
          <span style="min-width:104px"><b>内浇口 厚×长</b></span><span style="min-width:78px"><b>层总</b></span>
          <span style="min-width:132px"><b>口速 · 分级</b></span>
        </span>
      </div>
      ${r.gates.map((g, i) => `<div class="rrow">
        <span class="rl">${fGateId(r.system, i, r.L)} · 层${g.level}</span>
        <span class="rv" style="display:flex;gap:14px;flex-wrap:wrap">
          <span style="min-width:70px">${fmt(g.H, 0)}</span>
          <span style="min-width:82px">${g.mUsed != null ? `${fmt(g.mUsed, 2)}/${fmt(g.mRiskUsed, 2)}` : '—'}</span>
          <span style="min-width:86px">${fmt(g.Fsingle, 1)} mm²</span>
          <span style="min-width:104px"><b>${g.dims.s}×${g.dims.l}</b><span style="font-size:.72rem;color:#94a3b8">（${fmt(g.dims.area, 0)} mm²）</span></span>
          <span style="min-width:78px">${fmt(g.Flevel ?? (g.n ?? 1) * g.Fsingle, 1)} mm²</span>
          <span style="min-width:132px">${fmt(g.vMs, 2)}${g.vRiskMs != null && g.vRiskMs !== g.vMs ? `（风险 ${fmt(g.vRiskMs, 2)}）` : ''} m/s · ${GRADE_LABEL[g.speedGrade] || '—'}</span>
        </span>
      </div>`).join('')}
      <div class="field-hint" style="padding:6px 4px 0">${sameAll ? '各层同尺寸（同时浇注，手册 6.11.4.6）；减压系统内浇口按手册布置于铸件底部。' : `各层按自身 H 独立计算（手册 6.11.3.1）；层总 = n_i × 单口。`} ${ratioRef}</div>
    `;

    const allRecs = r.basis.recommendations || [];
    const isTopRec = (x) => /(上部水平流道|顶部连接段|上横流道)/.test(x.text);
    const topRecs = allRecs.filter(isTopRec);
    const otherRecs = allRecs.filter((x) => !isTopRec(x));
    runners.innerHTML = r.runnerSegs.map((sg, i) => row(
      sg.segNo != null ? `${fSegId(i, r.L)} ${segPosName(i, r.L)}` : 'F4 垂直流道',
      `需要 ${fmt(sg.req, 1)} → ${fmt(sg.Fstd, 1)} mm²（梯形 ${sg.dims}）`, '', 'ok',
      sg.note + (sg.H != null ? `；该处 H=${fmt(sg.H, 0)}mm` : ''),
    )).join('')
      + otherRecs.map((x) => `<div class="field-hint" style="padding:4px 4px 0;color:#b45309">🔧 ${x.text}</div>`).join('');

    const topStatus = r.system === 'pressurized'
      ? L('工程参考 · 尚未计算正式尺寸', 'Engineering reference · no formal size')
      : L('未计算（布置相关）', 'Not calculated (layout dependent)');
    const topNote = r.system === 'pressurized'
      ? L('F5 与垂直流道 F4 不是同一部位；当前仅保留手册参考关系，不把它当作已完成的正式选型。', 'F5 is not the same location as the F4 vertical runner; only the manual reference relation is retained, not a completed formal selection.')
      : L('顶部 78mm 段 F4、F5/F6/F7 及“按实际头/平均头之比放大”属布置相关步骤，本阶段未实现；不补造数值。', 'The F4 top 78 mm section, F5/F6/F7 and the actual/mean head ratio scaling are layout-dependent and are not implemented; no values are fabricated.');
    q('#vg_topRunner').innerHTML = `
      <div class="vg-flow-legend">${r.system === 'pressurized'
        ? L('F1/F2/F3 = 三层内浇口 · F4 = 垂直流道 · F5 = 上部水平流道', 'F1/F2/F3 = three-layer ingates · F4 = vertical runner · F5 = upper horizontal runner')
        : L('F1/F2/F3 = 垂直流道段 · F4 = 顶部78mm段 · F5/F6/F7 = 上部水平/重叠 · F8 = 层横浇道 · F9/F10/F11 = 内浇口', 'F1/F2/F3 = vertical runner sections · F4 = top 78 mm section · F5/F6/F7 = upper horizontal/overlap · F8 = layer runner · F9/F10/F11 = ingates')}</div>
      ${row(L('F5 状态', 'F5 status'), topStatus, '', 'warn', topNote)}
      ${topRecs.map((x) => `<div class="vg-top-note">🔧 ${x.text}</div>`).join('')}
    `;
    q('#vg_horiz').innerHTML = r.horiz
      ? row(L('层横浇道 F8（每层两侧，同尺寸）', 'F8 layer runner (both sides, same size)'), L(`${fmt(r.horiz.F8std, 0)} mm²（梯形 ${r.horiz.F8dims}）`, `${fmt(r.horiz.F8std, 0)} mm² (trapezoid ${r.horiz.F8dims})`), '', '', r.horiz.basis)
      : `<div class="field-hint" style="padding:4px 2px;color:#64748b">加压式由内浇口节流，当前系统不计算独立的层横浇道 F8；上部水平流道 F5 见上。</div>`;

    cup.innerHTML = `
      ${row('🔢 每型铸件', `${r.cup.nTotalMold} 件`, '', '', `两面 × 每面 ${r.nTotalFace} 件`)}
      ${row('⚖️ 铸件总重 → 金属液总重', `${fmt(r.cup.GcastMold, 1)} → ${fmt(r.cup.GpourTotal, 1)}`, 'kg', '', `÷ 出品率 ${Math.round(r.yieldRate * 100)}%（高级可改）`)}
      <details style="margin-top:8px"><summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:4px 0;user-select:none">⚠️ UNRESOLVED / 手册差异（${r.basis.unresolved.length} 项）</summary>
        <div class="field-hint" style="padding:6px 4px;line-height:1.8">${r.basis.unresolved.map((u) => `· <b>${u.id}</b> ${u.text}`).join('<br>')}</div></details>
      <details style="margin-top:4px"><summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:4px 0;user-select:none">⌄ 计算依据（出处）</summary>
        <div class="field-hint" style="padding:6px 4px;line-height:1.8">${r.basis.formulas.map((f) => `· <b>${f.key}</b> ${f.desc} —— ${f.src}${f.note ? '（' + f.note + '）' : ''}`).join('<br>')}</div></details>
      <div class="field-hint" style="padding:8px 4px 0;font-size:.72rem;color:#94a3b8">依据：DISA 230 Application Manual（2003）§6.8~6.12；Calculation methodology based on the provided DISA technical/development manual. 结果为计算参考值，首次应用请以浇注试验复核。</div>
    `;
  };

  // ── Step4：分层厚度 override（null=跟随统一值）──
  let overrides = DEF_LAYERS.map(() => null);
  const syncOverridesLen = () => {
    while (overrides.length < layers.length) overrides.push(null);
    while (overrides.length > layers.length) overrides.pop();
  };
  const renderSPer = () => {
    const sys = q('#vg_sys').value;
    const pos = modeVal();
    const allow = sys === 'pressurized' || sys === 'mixed';
    const box = q('#vg_sPerWrap');
    if (!box) return;
    box.style.display = allow ? '' : 'none';
    if (!allow) return;
    const sUnifiedRaw = q('#vg_s').value;
    q('#vg_sPerNote').textContent = '本层厚度按现场经验表决定该层 M，并联动该层 Fsingle、vMs；会影响 F4 与 warning，但不改变他层。主计算 M 按【内浇口厚度 s】选择；DISA 图 6.38 仅为形状比参考。改某层即单独调整，点 ↺ 恢复统一。';
    q('#vg_sPer').innerHTML = `
      <div class="rrow" style="border-bottom:1px solid #cbd5e1">
        <span class="rl"><b>层</b></span>
        <span class="rv" style="display:flex;gap:10px;flex-wrap:wrap">
          <span style="min-width:56px"><b>H mm</b></span><span style="min-width:92px"><b>本层厚度 s</b></span>
          <span style="min-width:70px"><b>形状比</b></span><span style="min-width:112px"><b>主 M 面积/风险</b></span>
          <span style="min-width:84px"><b>单口面积</b></span><span style="min-width:96px"><b>建议尺寸</b></span><span style="min-width:44px"></span>
        </span>
      </div>
      ${layers.map((Lyr, i) => `
      <div class="rrow" style="border-bottom:1px dashed #e2e8f0">
        <span class="rl">${L('层', 'Layer')} ${i + 1}</span>
        <span class="rv" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <span style="min-width:56px" data-f="h">—</span>
          <span style="min-width:92px"><input class="field-input" type="number" step="0.5" min="1" style="width:76px;padding:1px 4px" data-ps value="${overrides[i] ?? ''}" placeholder="跟随 ${sUnifiedRaw || '自动'}"><span class="ru">mm</span></span>
          <span style="min-width:70px" data-f="r">—</span>
          <span style="min-width:92px" data-f="m">—</span>
          <span style="min-width:84px" data-f="f">—</span>
          <span style="min-width:96px" data-f="d">—</span>
          <span style="min-width:44px">${overrides[i] != null ? `<button class="btn btn-ghost" data-pr="${i}" style="padding:1px 6px;font-size:.7rem">↺</button>` : ''}</span>
        </span>
      </div>`).join('')}
      <div class="field-hint" style="padding:4px 2px">统一厚度（上方）= ${sUnifiedRaw || `自动 ${recommendIngateS(parseNum(q('#vg_wall').value) || 0)} mm`}；改动会在结果中即时生效。</div>`;
    q('#vg_sPer').querySelectorAll('[data-ps]').forEach((el, i) => {
      el.addEventListener('input', () => {
        const v = el.value.trim();
        overrides[i] = v === '' ? null : Number(v);
        update();
      });
    });
    q('#vg_sPer').querySelectorAll('[data-pr]').forEach((btn) => {
      btn.addEventListener('click', () => { overrides[Number(btn.dataset.pr)] = null; renderSPer(); update(); });
    });
  };
  /** 刷新分层调整表的只读列（在 update 有结果后调用） */
  const refreshSPer = (r) => {
    const sys = q('#vg_sys').value;
    if (!(sys === 'pressurized' || sys === 'mixed') || !r || !r.ok) return;
    const rows = Array.from(q('#vg_sPer').querySelectorAll('.rrow')).slice(1);
    rows.forEach((r0, i) => {
      const g = r.gates[i];
      const s_i = overrides[i] != null ? overrides[i] : (q('#vg_s').value.trim() !== '' ? Number(q('#vg_s').value) : (recommendIngateS(parseNum(q('#vg_wall').value) || 0)));
      const ratio = s_i > 0 ? g.Fsingle / (s_i * s_i) : NaN;
      r0.querySelector('[data-f=h]').textContent = fmt(g.H, 0);
      r0.querySelector('[data-f=r]').textContent = Number.isFinite(ratio) ? '宽:厚=' + fmt(ratio, 1) : '—';
      r0.querySelector('[data-f=m]').textContent = g.mUsed != null ? `${g.mUsed.toFixed(2)}/${g.mRiskUsed != null ? g.mRiskUsed.toFixed(2) : '—'}` : '—';
      r0.querySelector('[data-f=f]').textContent = fmt(g.Fsingle, 1) + ' mm²';
      r0.querySelector('[data-f=d]').textContent = `${g.dims.s}×${g.dims.l}（${fmt(g.dims.area, 0)}）`;
    });
  };

  let timer;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 160); };
  q('#vg_pos').addEventListener('change', () => { renderGuide(); renderLayers(); update(); });
  q('#vg_cb').addEventListener('input', (e) => { q('#vg_cb').dataset.v = e.target.value; debounced(); });
  q('#vg_tmode').addEventListener('change', update);
  q('#vg_tReset').addEventListener('click', () => { q('#vg_t').value = ''; update(); });
  q('#vg_sReset').addEventListener('click', () => { q('#vg_s').value = ''; update(); });
  q('#vg_layerAdd').addEventListener('click', () => {
    if (layers.length >= 8) return;
    const lastA = Number(layers[layers.length - 1].a) || 135;
    layers.push({ a: Math.round(lastA + 150), n: 2 });
    overrides.push(null);
    renderLayers(); update();
  });
  q('#vg_sys').addEventListener('change', () => { sysTouched = true; update(); });
  q('#vg_mat').addEventListener('change', () => {
    if (!sysTouched) {
      const wanted = DEFAULT_SYSTEM_BY_MATERIAL[q('#vg_mat').value];
      if (wanted && SYS_UI[wanted]) q('#vg_sys').value = wanted;
    }
    update();
  });
  container.querySelectorAll('.section-card input, .section-card select').forEach((el) => {
    el.addEventListener('input', debounced);
    if (el.tagName === 'SELECT') el.addEventListener('change', debounced);
  });
  renderGuide();
  renderLayers();
  sysMeta();
  matMeta();
  update();
  applyDom(container);
  if (localeOff) localeOff();
  localeOff = onChange(() => {
    if (!container.isConnected || !container.querySelector('#vg_sys')) return;
    renderGuide();
    renderLayers();
    renderSPer();
    update();
  });
  renderNextSteps(container, calc);
}
