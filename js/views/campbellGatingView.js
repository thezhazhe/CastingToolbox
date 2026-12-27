// ============================================================
// Campbell 浇注系统速算 · 独立工具视图（V2.3.0 新算法，任务343/344/346/347）
// 与设计中心 Campbell 模式共用 calcs/campbellGating.js::runCampbellGating。
// 任务346（独立工具 UI 优化）：
//   · 局部壁厚必须由用户填写（不再自动采用主体壁厚）；设计中心调用/自动规则不受影响；
//   · 内浇口数量移到结果区内浇口区域，默认 4、可改；直浇道形状移到结果区直浇道区域；
//   · 按直浇道 / 横浇道 / 内浇口 / 总体结果卡片化分组，复杂说明默认折叠。
// 任务347（结果展示重点重做）：
//   · 参考设计中心 Campbell 结果：总体核心卡 → 产品重量占比独立卡（非浇道组成）→
//     直浇道 / 横浇道 / 内浇口三个组成卡片（单列纵向，不再三列等宽并排）→ 比例与结论；
//   · 复用设计中心 .dc-core-row/.dc-core-card/.dc-edit-box/.dc-edit-head/.dc-gating-metrics 风格；
//   · 卡片主体只保留关键尺寸/数量/警告，长解释与计算过程默认折叠；
//   · 警告按核心状态码在视图层转写并本地化（不改 calcs 核心）。
// 计算核心零改动：所有数值仍来自 runCampbellGating。
// ============================================================
import {
  runCampbellGating, CAMPBELL_RULE_MM2_PER_KGS, RULE_GROUP, MAX_TOTAL_GATES,
  CAMPBELL_PRODUCT_RATIO_DEFAULT, INGATE_MIN_THICKNESS, SPRUE_MIN_THICKNESS, SPRUE_MAX_THICKNESS,
} from '../../calcs/campbellGating.js';
import { MATERIALS } from '../../calcs/gating.js';
import { renderNextSteps } from './nextSteps.js';
/* 任务353：Campbell 工程参考图（共享图示注册表 / 折叠入口 / 单例弹窗复用 processFigures；仅本工具 Campbell 结果区使用）。 */
import { figureAccordion } from './processFigures.js';
import { checkNum, firstErr, parseNum } from './numcheck.js';
import { installExampleTags } from './exampleTag.js';
import { t as tr } from '../i18n/index.js';
import { setRecompute } from '../i18n/viewState.js';

const row = (label, value, unit, cls = '', note = '', hook = '', raw = null) => {
  const data = `${hook ? ` data-cg="${hook}"` : ''}${raw != null ? ` data-v="${typeof raw === 'number' ? +raw.toFixed(6) : raw}"` : ''}`;
  return `<div class="rrow ${cls}"${data}><span class="rl">${label}</span><span class="rv">${value}${unit ? `<span class="ru">${unit}</span>` : ''}${note ? `<span class="rf">${note}</span>` : ''}</span></div>`;
};
/** 任务347：设计中心同款紧凑指标行（label 左 / 数值右）；hook/raw 供既有测试/重算读取数值。 */
const metric = (label, value, hook = '', raw = null, cls = '') => {
  const data = `${hook ? ` data-cg="${hook}"` : ''}${raw != null ? ` data-v="${typeof raw === 'number' ? +raw.toFixed(6) : raw}"` : ''}`;
  return `<div${data}${cls ? ` class="${cls}"` : ''}><span>${esc(label)}</span><b>${value}</b></div>`;
};
const cgCoreCard = (label, value, unit, stateText, state, hook, raw) => `
  <div class="dc-core-card${state ? ' ' + state : ''}"${hook ? ` data-cg="${hook}"` : ''}${raw != null ? ` data-v="${typeof raw === 'number' ? +raw.toFixed(6) : raw}"` : ''}>
    <div class="dc-core-label">${esc(label)}</div>
    <div class="dc-core-value">${esc(value)}${unit ? `<span class="dc-core-unit">${esc(unit)}</span>` : ''}</div>
    ${stateText ? `<div class="dc-core-state${state ? ' ' + state : ''}">${esc(stateText)}</div>` : ''}
  </div>`;
const fmt = (v, d) => (typeof v === 'number' && !isNaN(v) ? parseFloat(v.toFixed(d)).toString() : String(v));
const KB = (id, text) => `<a class="chip kb-chip" href="#/search/${id}" style="cursor:pointer;text-decoration:none">${tr(text)} ⓘ</a>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DEFAULTS = { w: 10, wall: 20, localWall: '', cavity: 1, n: 4 };

/** 任务347：内浇口警告展示层本地化（按核心状态码转写；只保留重要的设计限制/异常风险，措辞简短）。 */
const cgIngateWarnings = (r) => {
  const slot = r && r.slot;
  if (!slot) return [];
  const out = [];
  const t = fmt(slot.thickness, 3);
  const w = fmt(slot.localWallMm, 3);
  const half = fmt(slot.halfWallLimit, 3);
  if (slot.status === 'MANUAL_EXCEEDS_HALF') {
    out.push(tr('内浇口厚度 {t} mm 超过局部壁厚一半（{half} mm），可能形成内浇口下热节；建议不超过半壁厚或复核。', [t, half]));
  } else if (slot.status === 'MIN3_EXCEEDS_HALF') {
    out.push(tr('局部壁厚 {w} mm 较薄：内浇口厚度按最小 3 mm 取下限，已大于半壁厚（{half} mm），请复核。', [w, half]));
  }
  const code = slot.thinWall && slot.thinWall.applicable ? slot.thinWall.code : '';
  if (code === 'INGATE_THIN_WALL_BELOW_WALL') {
    out.push(tr('薄壁（局部壁厚 {w} mm）：内浇口厚度 {t} mm 小于局部壁厚，请复核。', [w, t]));
  } else if (code === 'INGATE_THIN_WALL_EQUAL_WALL') {
    out.push(tr('薄壁（局部壁厚 {w} mm）：内浇口厚度等于局部壁厚，请确认充型与补缩条件。', [w]));
  } else if (code === 'INGATE_THIN_WALL_EXCEEDS_WALL') {
    out.push(tr('局部壁厚 {w} mm 过小：内浇口厚度 {t} mm 已达到或超过局部壁厚，请复核浇口形式。', [w, t]));
  }
  return out;
};

/** checkNum 的文案本地化：label 已翻译，后缀（不能为空/需大于…）走 tr，英文界面不残留中文。 */
const cgCheck = (raw, opts = {}) => {
  const label = tr(opts.label || '数值');
  const e = checkNum(raw, { ...opts, label });
  if (!e) return null;
  if (e.startsWith(label)) {
    const tail = e.slice(label.length);
    return label + tr(tail);
  }
  return tr(e);
};

const tipsHtml = () => `
  <div class="cg-tip" data-cg-tip="gate">
    <h4>${tr('🍕 内浇口')}</h4>
    <ul>
      <li>${tr('第一版统一按 <b>T 形连接</b> 设计。局部壁厚由用户填写：填写内浇口连接铸件位置的实际壁厚，不是整件平均壁厚。')}</li>
      <li>${tr('内浇口厚度自动 = max(3mm, 局部壁厚 × 0.5)（项目规则，最小 3mm）；小于 6mm 的局部壁厚受 3mm 下限限制会超过半壁厚，界面会提示复核。')}</li>
      <li>${tr('长度沿用现有规则：单口目标面积 ÷ 厚度，按 5mm 向上取整，保证实际面积不低于目标。')}</li>
    </ul>
  </div>
  <div class="cg-tip" data-cg-tip="sprue">
    <h4>${tr('🔻 直浇道')}</h4>
    <ul>
      <li>${tr('<b>默认长条形</b>，可选择圆形。直浇道顶部截面积 = 底部截面积 × 1.20（项目设计规则，不是 Campbell 原著普遍定律）。')}</li>
      <li>${tr('长条形自动设计采用内部 <b>4:1</b> 工程默认宽厚比与最小厚度 <b>5mm</b>（项目工程默认/参考，不是 Campbell 原著统一规定）；底部厚度/宽度按 1mm 向上取整并按目标面积反算宽度，保证实际面积 ≥ 目标；可在结果区手动修改直浇道厚度。取整或手动改厚度后实际宽厚比不必等于 4:1，属正常现象。')}</li>
      <li>${tr('圆形直浇道保持原有 5mm 取整逻辑。宽度 >100mm 时给出非阻断工程提示（软件参考值，非标准限值）。')}</li>
      <li>${tr('本工具只计算底部/顶部截面；高度、锥度、浇口杯按实际布置确定。')}</li>
    </ul>
  </div>
  <div class="cg-tip" data-cg-tip="runner">
    <h4>${tr('➡️ 横浇道')}</h4>
    <ul>
      <li>${tr('默认跟随直浇道：长条形直浇道 → 扁梯形横浇道；圆形直浇道 → 圆形横浇道。')}</li>
      <li>${tr('可独立修改横浇道形状；手动修改后自动跟随暂停，可点「恢复跟随」。形状不匹配时只给简短建议，不阻止计算。')}</li>
      <li>${tr('扁梯形直接复用现有「浇注系统设计」的扁梯形比例（上底1.8a / 下底2a / 高a，面积1.9a²）；圆形复用现有圆形 5mm 取整逻辑。')}</li>
    </ul>
  </div>
`;

export function renderCampbell(container, calc) {
  container.innerHTML = `
    <div class="page-head" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
          <button class="btn btn-ghost" data-back>${tr('← 返回')}</button>
          <span class="tool-icon" style="width:36px;height:36px;font-size:1.05rem">${calc.icon}</span>
          <h1 class="page-title" style="font-size:1.2rem">${tr(calc.name)}</h1>
        </div>
        <p class="page-sub">${calc.desc}</p>
      </div>
      <span class="badge-status badge-ready">✓ ${tr('可用')}</span>
    </div>

    <div class="calc-single">
      <div class="calc-col">
        <div class="card section-card" data-cg-input-card>
          <div class="section-card-title"><span class="step-badge">1</span>📋 ${tr('生产条件与参数')} <small>${tr('已填示例值，改成你的产品即自动重算')}</small></div>
          <div class="field-grid2" style="margin-bottom:12px">
            <div class="field"><label class="field-label">🔩 ${tr('材料')}</label>
              <div class="f-row"><select class="field-select" id="cg_mat">
                ${Object.keys(MATERIALS).map(k => `<option value="${esc(k)}">${esc(tr(k))}</option>`).join('')}
              </select><span class="f-unit" id="cg_rule" style="width:auto"></span></div>
            </div>
            <div class="field"><label class="field-label">📐 ${tr('主体（代表性）壁厚')} <span class="field-hint" style="display:inline">(${tr('calc_t 用')})</span></label>
              <div class="f-row"><input class="field-input" type="number" id="cg_wall" value="${DEFAULTS.wall}" step="0.5" min="0"><span class="f-unit">mm</span></div>
              <div class="field-hint" style="margin-top:2px">${tr('按平均壁厚取；只用于浇注时间。')}</div>
            </div>
          </div>
          <div class="field-grid2" style="margin-bottom:12px">
            <div class="field"><label class="field-label">⚖️ ${tr('单件铸件重量')}</label><div class="f-row"><input class="field-input" type="number" id="cg_w" value="${DEFAULTS.w}" step="0.1" min="0"><span class="f-unit">kg</span></div><div class="field-hint" style="margin-top:2px">${tr('产品本体重量，不含浇冒系统；含加工余量。')}</div></div>
            <div class="field"><label class="field-label">🔢 ${tr('一模件数')}</label><div class="f-row"><input class="field-input" type="number" id="cg_cav" value="${DEFAULTS.cavity}" step="1" min="1" max="64" style="width:120px"><span class="f-unit">${tr('件/模')}</span></div><div class="field-hint" style="margin-top:2px">${tr('W_product = 单件 × 件数。')}</div></div>
          </div>
          <div class="field-grid2" style="margin-bottom:0">
            <div class="field"><label class="field-label">📊 ${tr('产品重量占比')}</label><div class="f-row"><input class="field-input" type="number" id="cg_ratio" value="${+(CAMPBELL_PRODUCT_RATIO_DEFAULT['灰铁(HT)'] * 100).toFixed(2)}" step="0.1" min="0.1" max="100"><span class="f-unit">%</span><button type="button" class="btn btn-ghost" id="cg_ratioReset" style="padding:2px 6px;font-size:.72rem">${tr('默认')}</button></div><div class="field-hint" style="margin-top:2px">${tr('产品重量占产品与冒口总重量的比例，不包含浇道系统。尚未确定冒口重量时，可使用该比例估算浇注总重量。')}</div></div>
            <div class="field"><label class="field-label">📐 ${tr('内浇口连接处局部壁厚（mm）')} <span class="field-hint" style="display:inline">(${tr('必填')})</span></label><div class="f-row"><input class="field-input" type="number" id="cg_localWall" value="${DEFAULTS.localWall}" step="any" min="0" placeholder="${esc(tr('请输入局部壁厚'))}"><span class="f-unit">mm</span></div><div class="field-hint" style="margin-top:2px">${tr('用于确定内浇口厚度及相关尺寸。请填写内浇口连接位置的实际铸件壁厚。')}</div></div>
          </div>
        </div>

        <!-- 结果卡（任务347）：总体结果 → 产品重量占比独立卡 → 直/横/内浇口组成卡片 → 比例与结论 -->
        <div class="card section-card" data-cg-result-card>
          <input type="hidden" id="cg_tTouched" value="0">
          <input type="hidden" id="cg_ratioTouched" value="0">
          <input type="hidden" id="cg_sprueThkTouched" value="0">
          <div class="section-card-title"><span class="step-badge">2</span>📊 ${tr('计算结果')}</div>

          <div class="dc-edit-box cg-summary-card cg-block" data-cg-group="summary">
            <div class="dc-edit-head">${tr('总体结果')} <span class="chip">${tr('重量 / 浇注时间 / 目标面积 / 速度')}</span></div>
            <div class="dc-core-row cg-core-row" id="cg_head"></div>
            ${figureAccordion('fig7')}
          </div>

          <div class="dc-edit-box cg-weight-card cg-block" data-cg-group="product">
            <div class="dc-edit-head">${tr('产品重量占比')} <span class="chip">${tr('重量参数 · 不是浇道组成')}</span> <span class="chip" id="cg_ratioState"></span></div>
            <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_weightInfo"></div>
            <div class="field-hint" style="margin-top:6px">${tr('产品重量占比只含产品与冒口，不含浇道；不等同于整体出品率。可在上方输入区修改。')}</div>
          </div>

          <div class="dc-p1-parthead cg-comp-head">${tr('浇注系统组成部分')} <span class="chip">${tr('按直浇道 / 横浇道 / 内浇口组织')}</span></div>
          <div class="cg-groups">
            <section class="dc-edit-box dc-gating-area cg-group" data-cg-group="sprue">
              <div class="dc-edit-head">${tr('直浇道')} <span class="chip" id="cg_sprueShapeChip">${tr('长条形（默认）')}</span></div>
              <div class="field" id="cg_sprueShapeWrap" data-cg-sprue-shape-field style="margin:4px 0 8px">
                <label class="field-label">${tr('直浇道形状')}</label>
                <div class="f-row"><select class="field-select" id="cg_sprueShape" style="width:auto;min-width:128px"><option value="slot">${tr('长条形（默认）')}</option><option value="circle">${tr('圆形')}</option></select></div>
                <div class="field-hint" style="margin-top:2px">${tr('顶部面积 = 底部实际面积 × 1.20（项目规则，非原著普遍定律）。')}</div>
              </div>
              <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_sprue"></div>
              <div class="field" id="cg_sprueThkWrap" style="margin:8px 0 0" data-cg-sprue-thk-field>
                <label class="field-label">${tr('直浇道厚度（长条形）')} <span class="field-hint" style="display:inline">(${tr('可改，≥5mm')})</span></label>
                <div class="f-row"><input class="field-input" type="number" id="cg_sprueThk" step="any" min="${SPRUE_MIN_THICKNESS}" max="${SPRUE_MAX_THICKNESS}" style="width:110px"><span class="f-unit">mm</span><span class="f-unit" style="width:auto" id="cg_sprueThkMeta"></span><button type="button" class="btn btn-ghost" id="cg_sprueThkReset" style="padding:2px 6px;font-size:.72rem" hidden>${tr('用自动推荐值')}</button></div>
                <div class="field-hint" id="cg_sprueThkHint" style="margin-top:2px">${tr('自动推荐：内部4:1工程默认、最小厚度5mm、1mm向上取整；手动修改后宽度按目标面积重算。')}</div>
                <div class="field-hint" data-cg-sprue-warn style="margin-top:2px;color:var(--danger,#DC2626)" hidden></div>
              </div>
              <details class="dc-dlg-help" data-cg-sprue-help>
                <summary>${tr('直浇道取整与宽厚比说明')}</summary>
                <div class="dc-dlg-help-body field-hint">
                  <div>${tr('长条形自动推荐：厚度 = max(5, ceil1(√(S/4)))，宽度 = max(厚度, ceil1(S/厚度))（1mm向上，保证 W×T ≥ S）；手动修改厚度后宽度按目标面积重算，实际宽厚比可能不再等于4:1，属正常现象。4:1与最小厚度5mm为项目工程默认/参考，非Campbell原著统一规定。')}</div>
                  <div>${tr('圆形直浇道保持原有5mm取整逻辑；不受长条形4:1宽厚比与手动厚度影响。')}</div>
                  <div>${tr('默认长条形，可选择圆形。直浇道顶部截面积 = 底部截面积 × 1.20（项目设计规则，不是 Campbell 原著普遍定律）。')}</div>
                </div>
              </details>
              ${figureAccordion('fig8')}
            </section>

            <section class="dc-edit-box dc-gating-area cg-group" data-cg-group="runner">
              <div class="dc-edit-head">${tr('横浇道')} <span class="chip" id="cg_runnerShapeChip"></span> <span class="chip" id="cg_runnerStateChip"></span></div>
              <div class="field" id="cg_runnerShapeWrap" data-cg-runner-shape-field style="margin:4px 0 8px">
                <label class="field-label">${tr('横浇道形状')}</label>
                <div class="f-row"><select class="field-select" id="cg_runnerShape" style="width:auto;min-width:128px">
                  <option value="">${tr('自动跟随直浇道')}</option>
                  <option value="flat">${tr('扁梯形')}</option>
                  <option value="circle">${tr('圆形')}</option>
                </select><button type="button" class="btn btn-ghost" id="cg_runnerFollow" style="padding:2px 6px;font-size:.72rem" hidden>${tr('恢复跟随')}</button></div>
                <div class="field-hint" id="cg_mismatch" data-cg-mismatch style="margin-top:2px;color:var(--danger,#DC2626)" hidden>${tr('建议直浇道与横浇道采用相匹配的形状，有利于金属液平稳过渡。')}</div>
              </div>
              <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_runner"></div>
              <details class="dc-dlg-help" data-cg-runner-help>
                <summary>${tr('横浇道尺寸说明')}</summary>
                <div class="dc-dlg-help-body field-hint">
                  <div>${tr('扁梯形复用现有 calcTrapezoidRunner（上底1.8a / 下底2a / 高a，面积1.9a²）；目标面积 = 直浇道下口实际面积。')}</div>
                  <div>${tr('圆形横浇道复用现有圆形 5 mm 网格取整逻辑；目标面积 = 直浇道下口实际面积。')}</div>
                  <div>${tr('默认跟随直浇道：长条形直浇道 → 扁梯形横浇道；圆形直浇道 → 圆形横浇道。手动修改后自动跟随暂停，可点「恢复跟随」。')}</div>
                </div>
              </details>
            </section>

            <section class="dc-edit-box dc-gating-area cg-group" data-cg-group="ingate">
              <div class="dc-edit-head">${tr('内浇口')} <span class="chip">${tr('数量 / 厚度 / 尺寸')}</span></div>
              <div class="dc-edit-row cg-ingate-edit" style="margin:4px 0 8px">
                <label class="dc-edit-fld">${tr('内浇口数量')}
                  <input class="dc-edit-inp" type="number" id="cg_n" value="${DEFAULTS.n}" step="1" min="1" max="64" style="width:66px"><span class="dc-edit-unit">${tr('个/件')}</span>
                </label>
                <label class="dc-edit-fld">${tr('内浇口厚度')}
                  <input class="dc-edit-inp" type="number" id="cg_t" step="0.1" min="3" max="200" style="width:74px"><span class="dc-edit-unit">mm</span>
                </label>
                <span class="dc-edit-unit" id="cg_tMeta"></span>
              </div>
              <div class="field-hint" style="margin-top:0">${tr('数量默认 4、可修改；厚度自动 = max(3 mm, 局部壁厚 ÷ 2)，可手动修改。')}</div>
              <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_gateInfo"></div>
              <div id="cg_gateActual"></div>
              <details class="dc-dlg-help" data-cg-ingate-help>
                <summary>${tr('内浇口厚度与薄壁规则')}</summary>
                <div class="dc-dlg-help-body field-hint">
                  <div>${tr('内浇口厚度自动 = max(3mm, 局部壁厚 × 0.5)（项目规则，最小 3mm）；可在上方厚度框手动修改。')}</div>
                  <div>${tr('局部壁厚小于 6 mm 时，3 mm 最小厚度会大于半壁厚；局部壁厚 ≤ 4 mm 属薄壁情况，需按工艺复核内浇口厚度。')}</div>
                  <div>${tr('第一版统一按 T 形连接设计。局部壁厚由用户填写：填写内浇口连接铸件位置的实际壁厚，不是整件平均壁厚。')}</div>
                  <div>${tr('长度沿用现有规则：单口目标面积 ÷ 厚度，按 5mm 向上取整，保证实际面积不低于目标。')}</div>
                </div>
              </details>
            </section>
          </div>

          <div class="dc-edit-box cg-summary-card cg-block" data-cg-group="conclusion">
            <div class="dc-edit-head">${tr('比例与结论')} <span class="chip">${tr('1:1:4 / 实际比例 / 说明')}</span></div>
            <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_ratioInfo"></div>
            <div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid" id="cg_ratioActual" style="margin-top:6px"></div>
            <div id="cg_conclusion"></div>
          </div>

          <details class="dc-dlg-help cg-process-fold" style="margin-top:10px">
            <summary>⌄ ${tr('计算过程（工程师可查）')}</summary>
            <div class="dc-dlg-help-body">
              <div class="results" id="cg_process"></div>
              <div class="field-hint" style="padding:6px 4px">${tr('注：G = K × W_total ÷ t；速度仅按最终实际内浇口面积显示，不参与面积修正。')}</div>
            </div>
          </details>

          <details class="dc-dlg-help cg-help-fold" style="margin-top:8px" data-cg-help>
            <summary>📖 ${tr('设计要点与说明')}</summary>
            <div class="dc-dlg-help-body">
              ${tipsHtml()}
              <div class="field-hint" style="line-height:1.8">
                · <b>${tr('定位')}</b>：${tr('快速估算，不是完整设计器。')}<br>
                · <b>${tr('重量')}</b>：${tr('产品本体总重 W_product = 单件 × 型腔数；产品重量占比 R = 产品 / (产品 + 冒口)，不包含浇道系统；W_total = W_product ÷ R，反算冒口重量 = W_total − W_product。尚未确定冒口重量时，可使用该比例估算浇注总重量；产品重量占比不等同整体出品率。')}<br>
                · <b>${tr('面积')}</b>：${tr('G = K × W_total ÷ t；t 用 calc_t 且只传产品本体重量；K：铝 1000，其余 500 mm²/(kg/s)。')}<br>
                · <b>${tr('比例')}</b>：${tr('目标 1:1:4（S 直浇道下口 = R 横浇道 = G/4；全部内浇口 = G）；实际比例按最终几何面积重算。')}<br>
                · <b>${tr('几何')}</b>：${tr('直浇道默认长条形/可改圆形，顶部面积 = 底部实际面积×1.20（项目规则，非原著普遍定律）；长条形自动设计采用内部4:1工程默认、最小厚度5mm、底部1mm向上取整并按目标面积反算宽度，可在结果区手动修改厚度；圆形保持原有5mm取整；横浇道默认跟随（扁梯形/圆形），可独立修改；顶部与扁梯形按现有0.01mm精度由实际尺寸回算；宽度>100mm为软件工程参考提示（非标准限值），不阻断。')}<br>
                · <b>${tr('内浇口')}</b>：${tr('T 形连接；局部壁厚必须由用户填写（连接处实际壁厚）；厚度自动 = max(3mm, 局部壁厚×0.5)（项目规则最小 3mm）；局部壁厚<6mm时受3mm下限限制会提示未满足半壁厚条件。')}<br>
                · <b>${tr('速度')}</b>：${tr('v = 1000 × ṁ ÷ (ρ × G_实际)，只按最终实际面积显示；速度不参与面积修正，无超限警告。')}<br>
                · <b>${tr('边界')}</b>：${tr('不含压头/锥度/浇口杯/过滤器/多口分配；直浇道高度按布置；结果需试浇或常规计算复核。')}<br>
                · ${tr('证据：ENGINEERING REFERENCE；不要与常规浇注系统或垂直造型线结果混拼。')}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
                <span class="kb-chip-label">${tr('继续了解：')}</span>${KB('campbell_quick_rule_500_1000', '流量与面积规则')} ${KB('campbell_ratio_is_result', '比例原则')} ${KB('campbell_runner_sprue', '横浇道/直浇道说明')}
              </div>
            </div>
          </details>
          <div class="field-hint" style="padding:8px 4px 0;font-size:.72rem;color:#94a3b8">${tr('证据等级：ENGINEERING REFERENCE；不要与常规浇注系统或垂直造型线结果混拼。')}</div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('[data-back]').addEventListener('click', () => { location.hash = '#/calculators'; });
  const q = (id) => container.querySelector(id);
  installExampleTags(container, ['cg_w', 'cg_wall', 'cg_cav', 'cg_n']);
  q('#cg_t').addEventListener('input', () => { const h = q('#cg_tTouched'); if (h) h.value = '1'; });
  q('#cg_ratio').addEventListener('input', () => { const h = q('#cg_ratioTouched'); if (h) h.value = '1'; });
  q('#cg_sprueThk').addEventListener('input', () => { const h = q('#cg_sprueThkTouched'); if (h) h.value = '1'; });
  const defaultRatioPct = (mat) => +((CAMPBELL_PRODUCT_RATIO_DEFAULT[mat] ?? CAMPBELL_PRODUCT_RATIO_DEFAULT['灰铁(HT)']) * 100).toFixed(2);
  const OUT_IDS = ['#cg_head', '#cg_weightInfo', '#cg_ratioState', '#cg_gateInfo', '#cg_gateActual', '#cg_ratioInfo', '#cg_sprue', '#cg_runner', '#cg_ratioActual', '#cg_conclusion', '#cg_process'];
  const clearOutputs = () => OUT_IDS.forEach(id => { const el = q(id); if (el) el.innerHTML = ''; });

  const syncMeta = () => {
    const mat = q('#cg_mat').value;
    const rule = CAMPBELL_RULE_MM2_PER_KGS[mat] ?? 500;
    const pct = CAMPBELL_PRODUCT_RATIO_DEFAULT[mat] ?? CAMPBELL_PRODUCT_RATIO_DEFAULT['灰铁(HT)'];
    q('#cg_rule').textContent = `${tr(RULE_GROUP[mat] || '重合金')} · ${rule} mm²/(kg/s) · ${tr('默认产品重量占比')} ${+(pct * 100).toFixed(2)}%`;
  };
  const syncShapeUi = () => {
    const sp = q('#cg_sprueShape').value === 'circle' ? 'circle' : 'slot';
    const rsel = q('#cg_runnerShape').value;
    const auto = sp === 'circle' ? 'circle' : 'flat';
    const eff = rsel || auto;
    const opt0 = q('#cg_runnerShape').querySelector('option[value=""]');
    if (opt0) opt0.textContent = tr('自动跟随直浇道（当前：{s}）', [auto === 'circle' ? tr('圆形') : tr('扁梯形')]);
    const spChip = q('#cg_sprueShapeChip');
    if (spChip) spChip.textContent = sp === 'circle' ? tr('圆形') : tr('长条形（默认）');
    const rChip = q('#cg_runnerShapeChip');
    if (rChip) rChip.textContent = eff === 'circle' ? tr('圆形') : tr('扁梯形');
    const rState = q('#cg_runnerStateChip');
    if (rState) rState.textContent = rsel === '' ? tr('自动跟随直浇道') : tr('用户设置');
    const thkWrap = q('#cg_sprueThkWrap');
    if (thkWrap) thkWrap.style.display = sp === 'circle' ? 'none' : '';
    q('#cg_runnerFollow').hidden = rsel === '';
    q('#cg_mismatch').hidden = !((sp === 'slot' && eff !== 'flat') || (sp === 'circle' && eff !== 'circle'));
  };

  const renderSprueErr = (msg) => {
    const el = q('[data-cg-sprue-warn]');
    if (el) { el.hidden = !msg; el.textContent = msg ? '⚠️ ' + msg : ''; }
    const inp = q('#cg_sprueThk');
    if (inp) inp.classList.toggle('bad', !!msg);
  };

  const update = () => {
    syncMeta();
    syncShapeUi();
    /* 任务346：touched 状态放入隐藏表单控件，语言切换 relocalize 重渲染后可经 captureForm/restoreForm 保留。 */
    const tTouched = q('#cg_tTouched')?.value === '1';
    const ratioTouched = q('#cg_ratioTouched')?.value === '1';
    const sprueThkTouched = q('#cg_sprueThkTouched')?.value === '1';
    const wallRaw = q('#cg_wall').value;
    const wallNum = parseNum(wallRaw);
    /* 任务346：独立工具局部壁厚必须由用户填写，不再以主体壁厚自动补位；
       设计中心仍按自身流程（自动主体壁厚/用户手填）传入核心。 */
    const localWallRaw = q('#cg_localWall').value.trim();
    const localWallNum = parseNum(localWallRaw);
    if (!tTouched && localWallNum > 0) {
      const aut = Math.max(INGATE_MIN_THICKNESS, localWallNum * 0.5);
      const autTxt = String(parseFloat(aut.toFixed(3)));
      if (String(q('#cg_t').value).trim() !== autTxt) q('#cg_t').value = autTxt;
    }
    const sprueShape = q('#cg_sprueShape').value === 'circle' ? 'circle' : 'slot';
    let sprueThkNum = undefined;
    let sprueThkErr = '';
    if (sprueShape === 'slot' && sprueThkTouched) {
      const raw = q('#cg_sprueThk').value.trim();
      const n = Number(raw);
      if (raw === '') sprueThkErr = tr('直浇道厚度不能为空；如需自动推荐请点击“用自动推荐值”');
      else if (!Number.isFinite(n) || n < SPRUE_MIN_THICKNESS || n > SPRUE_MAX_THICKNESS) sprueThkErr = tr('直浇道厚度必须为 {min}~{max} mm 的数值（项目最小厚度 {min} mm）', [SPRUE_MIN_THICKNESS, SPRUE_MAX_THICKNESS]);
      else sprueThkNum = n;
    }
    const err = firstErr([
      cgCheck(q('#cg_w').value, { label: tr('单件铸件重量'), gt: 0, required: true }),
      cgCheck(wallRaw, { label: tr('主体（代表性）壁厚'), gt: 0, required: true }),
      cgCheck(localWallRaw, { label: tr('内浇口连接处局部壁厚'), gt: 0, required: true }),
      cgCheck(q('#cg_ratio').value, { label: tr('产品重量占比'), gt: 0, max: 100, required: true }),
      cgCheck(q('#cg_cav').value, { label: tr('一模件数'), gt: 0, max: 64, int: true, required: true }),
      cgCheck(q('#cg_n').value, { label: tr('内浇口数量'), gt: 0, max: 64, int: true, required: true }),
      cgCheck(q('#cg_t').value, { label: tr('内浇口厚度'), min: 3, max: 200, required: true }),
      ...(sprueThkErr ? [sprueThkErr] : []),
    ]);
    const head = q('#cg_head');
    if (err) {
      clearOutputs();
      if (sprueShape === 'slot') renderSprueErr(sprueThkErr);
      head.innerHTML = `<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ ${err}</span></div>`;
      q('#cg_tMeta').textContent = localWallNum > 0 ? tr('自动 max(3, 局部壁厚/2) = {v}mm', [fmt(Math.max(3, localWallNum / 2), 3)]) : tr('请先填写局部壁厚');
      return;
    }
    renderSprueErr('');
    const cav = parseInt(q('#cg_cav').value, 10);
    const nPer = parseInt(q('#cg_n').value, 10);
    if (cav * nPer > MAX_TOTAL_GATES) {
      clearOutputs();
      head.innerHTML = `<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ ${tr('内浇口总数过大（一模件数 × 单件内浇口数量 = {a}×{b} > {max}），请减少件数或数量', [cav, nPer, MAX_TOTAL_GATES])}</span></div>`;
      return;
    }
    const r = runCampbellGating({
      mat: q('#cg_mat').value,
      weightKg: parseNum(q('#cg_w').value),
      wallMm: wallNum,
      cavity: cav,
      gateCount: nPer,
      productRatio: parseNum(q('#cg_ratio').value) / 100,
      gateThickness: tTouched ? parseNum(q('#cg_t').value) : undefined,
      localWallMm: localWallNum,
      sprueShape,
      runnerShapeSelection: q('#cg_runnerShape').value,
      ...(sprueShape === 'slot' && sprueThkTouched && sprueThkNum !== undefined ? { sprueThickness: sprueThkNum } : {}),
    });
    if (!r) {
      clearOutputs();
      head.innerHTML = `<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ ${tr('参数无法计算，请检查输入')}</span></div>`;
      return;
    }
    // 长条形厚度输入：自动时显示算法推荐厚度；手动时保留用户值（切换回自动不残留旧值）
    if (sprueShape === 'slot' && r.sprue) {
      const thkInp = q('#cg_sprueThk');
      if (!sprueThkTouched) {
        const autoTxt = String(parseFloat(r.sprue.bottom.thickness.toFixed(3)));
        if (thkInp.value !== autoTxt) thkInp.value = autoTxt;
        q('#cg_sprueThkReset').hidden = true;
        q('#cg_sprueThkMeta').textContent = tr('自动推荐（内部4:1工程默认，最小5mm）');
      } else {
        q('#cg_sprueThkReset').hidden = false;
        q('#cg_sprueThkMeta').textContent = tr('用户手动指定（自动推荐 {v}mm）', [fmt(r.sprue.thicknessAuto, 3)]);
      }
    }
    q('#cg_tMeta').textContent = tr('自动 max(3, 局部壁厚/2)={v}mm', [fmt(r.slot.thicknessAuto, 3)]) + (tTouched ? tr('（已用你修改的厚度）') : tr('（厚度随局部壁厚自动，可改）'));

    /* ---- 总体结果：4 张核心卡（t / G / 单口目标 / 最终速度），与设计中心 Campbell 一致 ---- */
    head.innerHTML = [
      cgCoreCard(tr('浇注时间 t'), fmt(r.pourTime, 2), 's', tr('按产品本体重量 {w} kg 计算', [fmt(r.Wproduct, 2)]), '', 'pourtime', r.pourTime),
      cgCoreCard(tr('总内浇口目标面积 G'), fmt(r.G_theory_mm2, 1), 'mm²', tr('K={k} · 总重 {w} kg（产品+冒口）', [r.ruleMM2, fmt(r.Wtotal, 2)]), '', 'area-target', r.G_theory_mm2),
      cgCoreCard(tr('单口目标面积'), fmt(r.A_gate_single_target, 1), tr('mm²/口'), tr('整模 {n} 口分配', [r.nTotal]), '', 'gate-target', r.A_gate_single_target),
      cgCoreCard(tr('最终速度 v'), fmt(r.v, 3), 'm/s', tr('按实际内浇口面积', []), '', 'v', r.v),
    ].join('');

    /* ---- 产品重量占比独立卡（非浇道组成） ---- */
    q('#cg_ratioState').textContent = r.productRatioIsDefault ? tr('材料默认') : tr('用户设置');
    q('#cg_weightInfo').innerHTML = [
      metric(tr('当前产品重量占比'), `${fmt(r.productRatioPct, 2)}%`),
      metric(tr('产品本体总重 W_product'), `${fmt(r.Wproduct, 2)} kg`),
      metric(tr('产品+冒口总重 W_total'), `${fmt(r.Wtotal, 2)} kg`, 'wtotal', r.Wtotal),
      metric(tr('反算冒口重量 W_riser'), `${fmt(r.Wriser, 2)} kg`, 'wriser', r.Wriser),
    ].join('');

    /* ---- 直浇道 ---- */
    const sp = r.sprue;
    if (sp.shape === 'circle') {
      q('#cg_sprue').innerHTML = [
        metric(tr('目标底部截面积 S = G/4'), `${fmt(r.A_sprue_target, 1)} mm²`, 'sprue-target', r.A_sprue_target),
        metric(tr('底部实际截面'), `⌀${fmt(sp.bottom.diameter, 2)} mm → ${fmt(sp.bottom.areaActual, 2)} mm²`, 'sprue-actual', sp.bottom.areaActual),
        metric(tr('顶部实际截面'), `⌀${fmt(sp.top.diameter, 2)} mm → ${fmt(sp.top.areaActual, 2)} mm²`),
        metric(tr('顶部/底部面积实际比'), fmt(sp.areaRatioActual, 4)),
        `<div class="cg-inline-note" id="cg_sprueNote" style="grid-column:1/-1">${esc(tr('圆形直浇道按原有 5 mm 取整逻辑（实际比 {r}）；不受长条形宽厚比与手动厚度影响。', [fmt(sp.areaRatioActual, 4)]))}</div>`,
      ].join('');
    } else {
      const thkSrcTxt = sp.thicknessSource === 'user' ? tr('用户手动指定') : tr('自动推荐');
      const widthWarn = sp.widthWarning === 'sprue_wide'
        ? `<div class="cg-warning" data-cg-sprue-width-warning style="grid-column:1/-1">⚠️ ${esc(tr('直浇道宽度 {w} mm > {limit} mm（工程参考提示，非标准限值）：请检查砂型、模样及布置条件；不会自动改变直浇道数量。', [fmt(sp.bottom.width, 1), sp.widthLimitMm]))}</div>`
        : '';
      q('#cg_sprue').innerHTML = [
        metric(tr('直浇道（长条形）'), `${tr('宽')} ${fmt(sp.bottom.width, 2)} × ${tr('厚')} ${fmt(sp.bottom.thickness, 2)} mm`),
        metric(tr('目标底部截面积 S = G/4'), `${fmt(r.A_sprue_target, 1)} mm²`, 'sprue-target', r.A_sprue_target),
        metric(tr('当前采用厚度'), `${fmt(sp.bottom.thickness, 3)} mm（${esc(thkSrcTxt)}）`, 'sprue-thickness', sp.bottom.thickness),
        metric(tr('最终宽度'), `${fmt(sp.bottom.width, 2)} mm`, 'sprue-width', sp.bottom.width),
        metric(tr('底部实际截面积'), `${fmt(sp.bottom.areaActual, 2)} mm²`, 'sprue-actual', sp.bottom.areaActual),
        metric(tr('实际宽厚比 W/T'), fmt(sp.bottom.aspectActual, 3), 'sprue-aspect', sp.bottom.aspectActual),
        metric(tr('顶部尺寸（1.20 倍）'), `${tr('宽')} ${fmt(sp.top.width, 2)} × ${tr('厚')} ${fmt(sp.top.thickness, 2)} mm`),
        metric(tr('顶部实际截面积'), `${fmt(sp.top.areaActual, 2)} mm²`),
        `<div class="cg-inline-note" id="cg_sprueNote" style="grid-column:1/-1">${esc(tr('自动推荐：内部4:1工程默认、最小厚度5mm、1mm向上取整（当前自动值 {v} mm）；顶部面积 = 底部实际面积×1.20（项目规则），实际比 {r}。', [fmt(sp.thicknessAuto, 3), fmt(sp.areaRatioActual, 4)]))}</div>`,
        widthWarn,
      ].join('');
    }

    /* ---- 横浇道 ---- */
    const rn = r.runner;
    const rnTxt = rn.shape === 'circle'
      ? tr('圆形 ⌀{d} mm', [fmt(rn.diameter, 2)])
      : tr('扁梯形 上底 {t} / 下底 {b} / 高 {h} mm', [fmt(rn.top, 2), fmt(rn.bottom, 2), fmt(rn.height, 2)]);
    q('#cg_runner').innerHTML = [
      metric(tr('横浇道目标面积'), `${fmt(r.A_runner_base_target, 1)} mm²`, 'runner-target', r.A_runner_base_target),
      metric(tr('实际尺寸'), esc(rnTxt)),
      metric(tr('实际面积'), `${fmt(rn.area, 2)} mm²`, 'runner-actual', rn.area),
      metric(tr('目标基准 R = S_实际'), `${fmt(rn.target, 2)} mm²`),
      metric(tr('跟随方式'), r.runnerFollowActive ? tr('自动跟随直浇道') : tr('用户独立选择')),
    ].join('');

    /* ---- 内浇口（数量 / 厚度 / 尺寸 + 必要警告） ---- */
    q('#cg_gateInfo').innerHTML = [
      metric(tr('内浇口总数'), tr('{n} 个（{c} 件 × {g} 口/件）', [r.nTotal, r.cavity, r.gateCount]), 'n-gate', r.nTotal),
    ].join('');
    const warnHtml = cgIngateWarnings(r).map(w => `<div class="cg-warning" data-cg-warning>⚠️ ${esc(w)}</div>`).join('');
    q('#cg_gateActual').innerHTML = `<div class="dc-gating-metrics dc-cg-metrics cg-metrics-grid">
      ${metric(tr('内浇口长度 L'), `${r.slot.length} mm`, 'gate-length', r.slot.length)}
      ${metric(tr('内浇口厚度'), `${fmt(r.slot.thickness, 3)} mm`, 'gate-thickness', r.slot.thickness)}
      ${metric(tr('局部壁厚（用户填写）'), `${fmt(r.slot.localWallMm, 3)} mm`)}
      ${metric(tr('实际单口面积'), `${fmt(r.slot.area, 1)} mm²`, 'gate-actual', r.slot.area)}
      ${metric(tr('实际内浇口总面积 G_实际'), `${fmt(r.G_actual_mm2, 1)} mm²`, 'gate-total-actual', r.G_actual_mm2)}
    </div>${warnHtml}`;

    /* ---- 比例与结论 ---- */
    q('#cg_ratioInfo').innerHTML = [
      metric(tr('目标面积比例'), '1 : 1 : 4', 'ratio-target', '1:1:4'),
    ].join('');
    q('#cg_ratioActual').innerHTML = [
      metric(tr('实际取整比例 S:R:G'), esc(r.ratioActual || '—'), 'ratio-actual', r.ratioActual),
    ].join('') + `<div class="field-hint" style="margin-top:4px;grid-column:1/-1">${esc(tr('按最终几何实际面积重算；内浇口实际合计 {a} mm² ≥ 理论需求 G {g} mm²。', [fmt(r.G_actual_mm2, 1), fmt(r.G_theory_mm2, 1)]))}</div>`;
    q('#cg_conclusion').innerHTML = `<div class="field-hint" style="padding:6px 0 0;line-height:1.7"><b>${tr('结论')}</b>：${esc(tr('目标 1:1:4，实际比例 {ratio}；内浇口实际合计 {a} mm² ≥ 理论目标 {g} mm²；最终速度 {v} m/s。', [r.ratioActual || '—', fmt(r.G_actual_mm2, 1), fmt(r.G_theory_mm2, 1), fmt(r.v, 3)]))}</div>`;

    /* ---- 计算过程（折叠）：保留 mdot 等中间量以便工程复核 ---- */
    q('#cg_process').innerHTML = [
      row(tr('质量流率 ṁ'), fmt(r.mdot, 3), 'kg/s', '', tr('= W_total ÷ t'), 'mdot', r.mdot),
      ...r.process.map(p => row(`Step · ${tr(p.step)}`,
        typeof p.value === 'number' ? fmt(p.value, p.unit === 'kg/s' || p.unit === 's' || p.unit === 'kg' || p.unit === 'm/s' ? 3 : (p.unit === '%' ? 2 : 1)) : p.value,
        p.unit || '', '', '')),
    ].join('');
  };
  let timer;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 120); };
  q('#cg_mat').addEventListener('change', () => {
    const h = q('#cg_ratioTouched');
    if (!h || h.value !== '1') q('#cg_ratio').value = defaultRatioPct(q('#cg_mat').value);
    syncMeta(); debounced();
  });
  q('#cg_ratioReset').addEventListener('click', () => {
    const h = q('#cg_ratioTouched'); if (h) h.value = '0';
    q('#cg_ratio').value = defaultRatioPct(q('#cg_mat').value);
    debounced();
  });
  q('#cg_runnerFollow').addEventListener('click', () => {
    q('#cg_runnerShape').value = '';
    syncShapeUi(); debounced();
  });
  q('#cg_sprueThkReset').addEventListener('click', () => {
    const h = q('#cg_sprueThkTouched'); if (h) h.value = '0';
    q('#cg_sprueThk').value = '';
    renderSprueErr('');
    debounced();
  });
  ['#cg_sprueShape', '#cg_runnerShape'].forEach(id => q(id).addEventListener('change', () => { syncShapeUi(); debounced(); }));
  container.querySelectorAll('.section-card input, .section-card select').forEach(el => {
    el.addEventListener('input', debounced);
    if (el.tagName === 'SELECT') el.addEventListener('change', debounced);
  });
  syncMeta();
  syncShapeUi();
  update();
  setRecompute(update);   // 语言切换后原地重算显示（只换文案，不改输入/计算值）
  renderNextSteps(container, calc);
}
