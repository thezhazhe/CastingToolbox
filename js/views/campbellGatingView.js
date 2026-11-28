// ============================================================
// Campbell 浇注系统速算 · 视图（V2.1，259.txt）
// 输入：材料 / 单件重量 / 主体壁厚 / 一模件数 / 单件物理内浇口数
// 结果：设计流量（平均×1.95）→ 总内浇口目标面积 → 固定基础比例 1:1:4
//       物理口数只分配单口面积；目标面积与实际几何面积分开展示
// 三处重要工程提示（内浇口款式 / 直浇道 / 横浇道）平铺，不折叠。
// ============================================================
import { runCampbellGating, CAMPBELL_GATE_SPEED, CAMPBELL_RULE_MM2_PER_KGS, RULE_GROUP, MAX_TOTAL_GATES } from '../../calcs/campbellGating.js';
import { MATERIALS } from '../../calcs/gating.js';
import { renderNextSteps } from './nextSteps.js';
import { checkNum, firstErr, parseNum } from './numcheck.js';
import { installExampleTags } from './exampleTag.js';

const row = (label, value, unit, cls = '', note = '', hook = '', raw = null) => {
  const data = `${hook ? ` data-cg="${hook}"` : ''}${raw != null ? ` data-v="${typeof raw === 'number' ? +raw.toFixed(6) : raw}"` : ''}`;
  return `<div class="rrow ${cls}"${data}><span class="rl">${label}</span><span class="rv">${value}${unit ? `<span class="ru">${unit}</span>` : ''}${note ? `<span class="rf">${note}</span>` : ''}</span></div>`;
};
const fmt = (v, d) => (typeof v === 'number' && !isNaN(v) ? parseFloat(v.toFixed(d)).toString() : String(v));
const KB = (id, text) => `<a class="chip kb-chip" href="#/search/${id}" style="cursor:pointer;text-decoration:none">${text} ⓘ</a>`;

const DEFAULTS = { w: 10, wall: 20, cavity: 1, n: 4 };

const TIPS = `
  <div class="cg-tip" data-cg-tip="gate">
    <h4>🍕 内浇口款式</h4>
    <ul>
      <li>优先做<b>垂直扇形内浇口</b>：从横浇道<b>底部</b>向上扩张。从横浇道顶部扩张会先上冲再回落，效果差。</li>
      <li>书中实验：扇形口的拉伸试样威布尔模数约为缝隙口 4 倍；书中引用 Itamura（2002）：简单垂直口上限约 0.5 m/s，扇形口约 1.0 m/s（书中实验条件；具体材料仍按本工具限值）。代价是切割/清理成本。</li>
      <li>本工具按等截面矩形口算面积：厚度 ≤ 壁厚/2（T 形连接避免热节），长度 = 单口目标面积 ÷ 厚度（5mm 取整）。扇形展开角/长度按布置确定，本工具不算。</li>
    </ul>
  </div>
  <div class="cg-tip" data-cg-tip="sprue">
    <h4>🔻 直浇道形状与浇口窝</h4>
    <ul>
      <li><b>形状</b>：单一、光滑、接近垂直、上大下小的锥形，匹配下落流股（双曲线关系，不是抛物线）。平行或倒锥会卷气。</li>
      <li><b>入口</b>：直锥形入口面积 +20%（约直径 +10%）；高件用双曲线锥形，入口不再 +20%。</li>
      <li><b>自动线</b>：只能倒锥时，入口尺寸要正确、锥度尽量小、底部紧跟过滤器；底部会有湍流。</li>
      <li><b>浇口窝</b>：不设传统直浇道窝，尤其小件。传统研究的 2×/2× 窝会给金属液翻滚、卷气机会；直浇道与横浇道平滑过渡，不突然变截面。</li>
      <li>本工具只给出口目标/实际面积和直径；高度、锥度、入口按实际布置确定。</li>
    </ul>
  </div>
  <div class="cg-tip" data-cg-tip="runner">
    <h4>➡️ 横浇道连接与位置</h4>
    <ul>
      <li><b>连接</b>：直浇道→横浇道避免突变/尖角；内弯圆角取 1~2 倍通道厚度；横浇道尽量小，先充满再进内浇口。</li>
      <li><b>位置</b>：横浇道放下箱；上箱会让金属液爬升，违反无跌落，任何铸件不推荐。</li>
      <li><b>弯角补偿</b>：原著约 20% 补偿（×1.2）是可选方法；本工具默认关闭，基础仍 1:1。</li>
      <li><b>多口</b>：横浇道沿程逐渐减小截面（锥形）以均衡；本工具不算多口分配。</li>
      <li>本工具给目标/实际长×高；具体走向、位置、圆角按铸件和模板布置。</li>
    </ul>
  </div>
`;

export function renderCampbell(container, calc) {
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
      <span class="badge-status badge-ready">✓ 可用</span>
    </div>

    <div class="calc-single">
      <div class="calc-col">
        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">1</span>📋 输入 <small>已填示例值，改成你的产品即自动重算</small></div>
          <div class="field" style="margin-bottom:12px">
            <label class="field-label">🔩 材料</label>
            <div class="f-row"><select class="field-select" id="cg_mat">
              ${Object.keys(MATERIALS).map(k => `<option>${k}</option>`).join('')}
            </select><span class="f-unit" id="cg_rule" style="width:auto"></span></div>
            <div class="field-hint" id="cg_speedNote" style="margin-top:2px"></div>
          </div>
          <div class="field-grid2" style="margin-bottom:12px">
            <div class="field"><label class="field-label">⚖️ 单件铸件重量</label><div class="f-row"><input class="field-input" type="number" id="cg_w" value="${DEFAULTS.w}" step="0.1" min="0"><span class="f-unit">kg</span></div><div class="field-hint" style="margin-top:2px">不含浇冒系统，含加工余量</div></div>
            <div class="field"><label class="field-label">📐 主体（代表性）壁厚 <span class="field-hint" style="display:inline">（≈ 平均壁厚）</span></label><div class="f-row"><input class="field-input" type="number" id="cg_wall" value="${DEFAULTS.wall}" step="0.5" min="0"><span class="f-unit">mm</span></div><div class="field-hint" style="margin-top:2px">按平均壁厚取；用于浇注时间</div></div>
          </div>
          <div class="field-grid2">
            <div class="field"><label class="field-label">🔢 一模件数</label><div class="f-row"><input class="field-input" type="number" id="cg_cav" value="${DEFAULTS.cavity}" step="1" min="1" max="64" style="width:120px"><span class="f-unit">件/模</span></div><div class="field-hint" style="margin-top:2px">一模浇几件；浇注重量 = 单件 × 件数</div></div>
            <div class="field"><label class="field-label">🔢 物理内浇口数 <span class="field-hint" style="display:inline">（单件）</span></label><div class="f-row"><input class="field-input" type="number" id="cg_n" value="${DEFAULTS.n}" step="1" min="1" max="64" style="width:120px"><span class="f-unit">个/件</span></div><div class="field-hint" style="margin-top:2px">只分配单口面积；不改变 1:1:4</div></div>
          </div>
        </div>

        <!-- 结果卡：固定骨架 + 分区刷值（编辑行不随重算重建，输入不丢焦点） -->
        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">2</span>📊 计算结果</div>
          <div class="results" id="cg_head"></div>

          <div class="group-title" style="margin-top:14px">内浇口</div>
          <div class="results" id="cg_gateInfo"></div>
          <div class="field" style="margin:8px 0">
            <label class="field-label">📐 内浇口厚度 <span class="field-hint" style="display:inline">（可改）</span></label>
            <div class="f-row"><input class="field-input" type="number" id="cg_t" step="1" min="1" style="width:110px"><span class="f-unit">mm</span><span class="f-unit" style="width:auto" id="cg_tMeta"></span></div>
          </div>
          <div class="results" id="cg_gateActual"></div>

          <div class="group-title" style="margin-top:14px">浇注系统</div>
          <div class="results" id="cg_ratioInfo"></div>
          <div class="results" id="cg_sprue"></div>
          <div class="field" style="margin:10px 0 8px">
            <label class="field-label">📐 横浇道高度 h <span class="field-hint" style="display:inline">（可改）</span></label>
            <div class="f-row"><input class="field-input" type="number" id="cg_rh" step="1" min="1" style="width:110px"><span class="f-unit">mm</span><span class="f-unit" style="width:auto" id="cg_rhMeta"></span></div>
          </div>
          <div class="results" id="cg_runner"></div>
          <div class="results" id="cg_ratioActual"></div>

          <div class="group-title" style="margin-top:14px">工程结论与提示</div>
          <div class="results" id="cg_conclusion"></div>
          ${TIPS}
          <div class="field-hint" style="margin-top:10px;padding:8px 10px;border-left:3px solid #94a3b8;line-height:1.75">
            <b>独立减速不可省</b>：1:1:4 不减速；过滤器（首选，降速约 1/4~1/5）、涌流/旁通冒口、扇形内浇口等是独立减速件；本工具不计算。高速、薄壁或夹杂敏感工艺需进一步评估。${KB('campbell_deceleration_independent', '减速方法')}
          </div>
          <details style="margin-top:12px">
            <summary style="cursor:pointer;font-size:.82rem;color:#475569;padding:4px 0;user-select:none">⌄ 计算过程（工程师可查）</summary>
            <div class="results" id="cg_process" style="margin-top:4px"></div>
            <div class="field-hint" style="padding:6px 4px">注：500/1000 为经验规则；设计速度用于校验；平均速度仅参考。</div>
          </details>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <span class="kb-chip-label">继续了解：</span>${KB('campbell_speed_critical', '速度思想')} ${KB('campbell_continuous_throttle', '摩擦/持续节流')} ${KB('campbell_gating_flow_area', '流量与进浇面积')} ${KB('campbell_runner_sprue', '横浇道补偿说明')}
          </div>
          <div class="field-hint" style="padding:8px 4px 0;font-size:.72rem;color:#94a3b8">证据等级：ENGINEERING REFERENCE；不要与常规浇注系统或垂直造型线结果混拼。</div>
        </div>

        <div class="card section-card">
          <div class="section-card-title"><span class="step-badge">3</span>📖 说明与依据</div>
          <div class="field-hint" style="line-height:1.8">
            · <b>定位</b>：快速估算，不是完整设计器。<br>
            · <b>计算</b>：设计流量 = 平均流量 × 1.95；总内浇口面积 = 设计流量 × 500/1000 规则；5mm 取整。${KB('campbell_quick_rule_500_1000', '规则说明')}<br>
            · <b>速度</b>：设计速度用于校验；平均速度仅参考。限值：灰铁 1.0 项目上限（原著 0.4 参考）；球铁 0.5 项目/工程参考；钢 0.5 Campbell 算例；铝 0.5 Campbell 明确；铜 0.5 工程参考。${KB('campbell_speed_critical', '速度说明')}<br>
            · <b>比例</b>：基础 1:1:4；物理口数只分配单口；横浇道基础 = 直浇道；20% 弯角补偿默认关闭。实际几何比例按 5mm 取整另列。${KB('campbell_ratio_is_result', '原著比例原则')}<br>
            · <b>边界</b>：不含压头/锥度/浇口杯/过滤器/多口分配；直浇道高度按布置；结果需试浇或常规计算复核。<br>
            · 证据：ENGINEERING REFERENCE；不要与常规浇注系统或垂直造型线结果混拼。
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('[data-back]').addEventListener('click', () => { location.hash = '#/calculators'; });
  const q = (id) => container.querySelector(id);
  const ex = installExampleTags(container, ['cg_w', 'cg_wall', 'cg_cav', 'cg_n']);
  let tTouched = false, rhTouched = false;
  q('#cg_t').addEventListener('input', () => { tTouched = true; });
  q('#cg_rh').addEventListener('input', () => { rhTouched = true; });
  const tMin = (wall) => Math.max(1, Math.floor(wall / 2));
  const OUT_IDS = ['#cg_head', '#cg_gateInfo', '#cg_gateActual', '#cg_ratioInfo', '#cg_sprue', '#cg_runner', '#cg_ratioActual', '#cg_conclusion', '#cg_process'];
  const clearOutputs = () => OUT_IDS.forEach(id => { const el = q(id); if (el) el.innerHTML = ''; });

  const shortLimit = (mat, sp) => {
    if (mat === '灰铁(HT)') return '项目上限 1.0 m/s；原著临界约 0.4（参考）';
    if (mat === '球铁(QT)') return '项目/工程参考 0.5 m/s';
    return `${sp.provLabel} ${sp.v.toFixed(1)} m/s`;
  };

  const syncMeta = () => {
    const mat = q('#cg_mat').value;
    const rule = CAMPBELL_RULE_MM2_PER_KGS[mat] ?? 500;
    const sp = CAMPBELL_GATE_SPEED[mat] || CAMPBELL_GATE_SPEED['灰铁(HT)'];
    q('#cg_rule').textContent = `${RULE_GROUP[mat] || '重合金'} · ${rule} mm²/(kg/s) · 目标 ${sp.v.toFixed(1)} m/s`;
    q('#cg_speedNote').textContent = `速度限值：${shortLimit(mat, sp)}`;
  };

  const limitText = (r) => shortLimit(r.mat, { v: r.v, provLabel: r.provLabel });

  const update = () => {
    syncMeta();
    const wallRaw = q('#cg_wall').value;
    const wallNum = parseNum(wallRaw);
    if (!tTouched && wallNum > 0) {
      const m = tMin(wallNum);
      if (String(q('#cg_t').value).trim() !== String(m)) q('#cg_t').value = m;
    }
    const rhRaw = String(q('#cg_rh').value).trim();
    const err = firstErr([
      checkNum(q('#cg_w').value, { label: '单件铸件重量', gt: 0, required: true }),
      checkNum(wallRaw, { label: '主体（代表性）壁厚', gt: 0, required: true }),
      checkNum(q('#cg_cav').value, { label: '一模件数', gt: 0, max: 64, int: true, required: true }),
      checkNum(q('#cg_n').value, { label: '物理内浇口数', gt: 0, max: 64, int: true, required: true }),
      checkNum(q('#cg_t').value, { label: '内浇口厚度', gt: 0, max: 200, int: true, required: true }),
      ...(rhRaw !== '' ? [checkNum(rhRaw, { label: '横浇道高度', gt: 0, int: true })] : []),
    ]);
    const head = q('#cg_head');
    if (err) {
      clearOutputs();
      head.innerHTML = `<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ ${err}</span></div>`;
      q('#cg_tMeta').textContent = wallNum > 0 ? `默认 ⌊壁厚/2⌋ = ${tMin(wallNum)}mm` : '';
      q('#cg_rhMeta').textContent = '';
      return;
    }
    const cav = parseInt(q('#cg_cav').value, 10);
    const nPer = parseInt(q('#cg_n').value, 10);
    if (cav * nPer > MAX_TOTAL_GATES) {
      clearOutputs();
      head.innerHTML = `<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ 物理内浇口总数过大（一模件数 × 单件口数 = ${cav}×${nPer} > ${MAX_TOTAL_GATES}），请减少件数或口数</span></div>`;
      return;
    }
    const r = runCampbellGating({
      mat: q('#cg_mat').value,
      weightKg: parseNum(q('#cg_w').value),
      wallMm: wallNum,
      cavity: cav,
      gateCount: nPer,
      gateThickness: parseInt(q('#cg_t').value, 10),
      runnerH: rhRaw !== '' ? parseNum(rhRaw) : undefined,
    });
    if (!r) {
      clearOutputs();
      head.innerHTML = '<div class="empty" style="padding:16px"><span class="empty-sub">⚠️ 参数无法计算，请检查输入</span></div>';
      return;
    }
    q('#cg_tMeta').textContent = `默认 ⌊壁厚/2⌋=${r.slot ? r.slot.minT : tMin(wallNum)}mm${tTouched ? '（已用你修改的厚度）' : '（随壁厚自动，可改）'}`;
    if (!rhTouched || rhRaw === '') q('#cg_rh').value = r.runnerAutoH;
    q('#cg_rhMeta').textContent = rhTouched && rhRaw !== ''
      ? `已用你修改的高度 ${r.runner.h}mm（长度已联动）`
      : `自动参考 ${r.runnerAutoH}mm（可改，长度自动更新）`;

    const speedOk = r.velocityOk && r.vDesign <= r.v + 1e-9;
    head.innerHTML = `
      ${ex.exampleNote()}
      <div class="group-title">推荐结果 ${KB('campbell_ratio_1_1_n', '为什么固定 1:1:4')}</div>
      ${row('⏱️ 浇注时间', fmt(r.pourTime, 2), 's', '', `一模总重 ${fmt(r.Wtotal, 1)}kg`, 'pourtime', r.pourTime)}
      ${row('⚖️ 平均质量流率 ṁ_avg', fmt(r.mdot, 2), 'kg/s', '', '= 一模总重 ÷ 浇注时间', 'mdot-avg', r.mdot)}
      ${row('🎯 设计质量流率 ṁ_design', fmt(r.mdotDesign, 2), 'kg/s', 'ok', '= 平均流量 × 1.95', 'mdot-design', r.mdotDesign)}
      ${row('🧮 总内浇口目标面积', fmt(r.A0_mm2, 0), 'mm²', 'ok', `= 设计流量 × ${r.ruleMM2}（${r.ruleGroup}规则）`, 'area-target', r.A0_mm2)}
      ${row('🧮 最终采用面积', fmt(r.A_mm2, 0), 'mm²', 'ok', r.adjusted ? '设计速度超限，已放大' : '未触发放大', 'area-final', r.A_mm2)}
      ${row(speedOk ? '✅ 设计速度' : '⚠️ 设计速度', `${fmt(r.vDesign, 2)} m/s ≤ ${r.v.toFixed(1)} m/s`, '', speedOk ? 'ok' : 'warn', '按设计流量计算；限值见下', 'vdesign', r.vDesign)}
      ${row('📊 平均速度（参考）', `${fmt(r.vAvg, 2)} m/s`, '', '', '设计速度 ÷ 1.95，仅参考', 'vavg', r.vAvg)}
      <div class="field-hint" style="padding:4px 4px 0">限值：${limitText(r)}。</div>
    `;

    q('#cg_gateInfo').innerHTML = `
      ${row('🔢 物理内浇口数量', `${r.nTotal} 个（${r.cavity} 件 × ${r.gateCount} 口/件）`, '', '', '只分配单口面积；不改变 1:1:4', 'n-gate', r.nTotal)}
      ${row('📐 单口目标面积', fmt(r.A_gate_single_target, 0), 'mm²/口', '', `= 总内浇口面积 ÷ ${r.nTotal}`, 'gate-target', r.A_gate_single_target)}
    `;

    q('#cg_gateActual').innerHTML = r.slot ? `
      ${row('📏 内浇口长度 L', r.slot.l, 'mm', 'ok', '= 单口目标面积 ÷ 厚度（5mm 取整）', 'gate-length', r.slot.l)}
      ${row('📐 内浇口厚度 W', r.slot.thickness, 'mm', '', '可改；默认 ⌊壁厚/2⌋', 'gate-thickness', r.slot.thickness)}
      ${row('📐 实际单口面积', fmt(r.slot.area, 0), 'mm²', '', `长 × 厚 ≥ 目标 ${fmt(r.A_gate_single_target, 0)}`, 'gate-actual', r.slot.area)}
      ${row('Σ 实际内浇口总面积', fmt(r.gateActualTotal, 0), 'mm²', '', '口数 × 单口实际面积', 'gate-total-actual', r.gateActualTotal)}
      ${r.slot.overThin
        ? `<div class="field-hint" style="padding:4px 4px 0;color:var(--danger,#DC2626)">⚠️ 厚度 ${r.slot.thickness}mm 超过壁厚一半（${(r.wall / 2).toFixed(1)}mm），可能形成内浇口下热节；建议改回 ≤ ${r.slot.minT}mm。</div>`
        : `<div class="field-hint" style="padding:4px 4px 0">厚度 ≤ 壁厚/2 可避免 T 形热节；改厚度，长度自动更新。</div>`}
    ` : '<div class="field-hint" style="padding:4px 4px 0">内浇口厚度无效，无法给出实际尺寸；总面积仍保留。</div>';

    q('#cg_ratioInfo').innerHTML = `
      ${row('🧩 基础面积比例', '1 : 1 : 4', '', 'ok', '直浇道 : 横浇道 : 全部内浇口（目标）', 'ratio-target', '1:1:4')}
      ${row('⏬ 直浇道目标面积', fmt(r.A_sprue_target, 0), 'mm²', '', '= 总内浇口面积 ÷ 4', 'sprue-target', r.A_sprue_target)}
      ${row('➡️ 横浇道基础目标面积', fmt(r.A_runner_base_target, 0), 'mm²', '', '= 直浇道目标；弯角补偿默认关闭', 'runner-target', r.A_runner_base_target)}
    `;

    q('#cg_sprue').innerHTML = row('⏬ 直浇道（Sprue 出口）',
      `目标 ${fmt(r.A_sprue_target, 0)} mm² · 实际 ${fmt(r.sprue.area, 0)} mm² · ⌀${r.sprue.d} mm`, '', 'ok',
      '目标 A/4；实际 5mm 取整 ≥ 目标；高度/锥度按布置', 'sprue-actual', r.sprue.area);

    q('#cg_runner').innerHTML = `
      ${row('➡️ 横浇道（Runner）',
        `基础目标 ${fmt(r.A_runner_base_target, 0)} mm² · 实际 ${fmt(r.runner.area, 0)} mm² · ${r.runner.l} × ${r.runner.h} mm（长 × 高）`, '', 'ok',
        `${r.runnerCustom ? '高度：你输入的值' : '高度：自动值（可改）'}；实际按 max(A/4, 直浇道实际) 取整，保证横浇道不小于直浇道`, 'runner-actual', r.runner.area)}
      ${r.runner.lengthBelowHeight
        ? `<div class="field-hint" data-cg-runner-shape style="padding:4px 4px 0">当前横浇道截面为 ${r.runner.l} × ${r.runner.h} mm（长 × 高），长边小于高度；如无布置限制，建议减小自定义高度或改回自动值（${r.runnerAutoH}mm）。</div>`
        : ''}
    `;

    q('#cg_ratioActual').innerHTML = `
      ${row('📐 实际取整比例', r.ratioActual || '—', '', '', '实际几何面积；5mm 取整，非目标 1:1:4', 'ratio-actual')}
      <div class="field-hint" style="padding:4px 4px 0">目标 1:1:4；实际面积均 ≥ 目标；偏差来自 5mm 取整。</div>
    `;

    q('#cg_conclusion').innerHTML = `
      <div class="field-hint" style="padding:2px 4px;line-height:1.8">
        <b>结论</b>：设计速度 ${fmt(r.vDesign, 2)} m/s ${speedOk ? '≤' : '超过'} 限值 ${r.v.toFixed(1)} m/s${r.adjusted ? '（已放大）' : ''}；基础 1:1:4；${r.nTotal} 口，单口 ${fmt(r.A_gate_single_target, 0)} mm²；实际比例 ${r.ratioActual || '—'}。见下方三处提示。
      </div>`;

    q('#cg_process').innerHTML = r.process.map(p => p.pass === undefined
      ? row(`Step · ${p.step}`, typeof p.value === 'number' ? fmt(p.value, p.unit === 'kg/s' || p.unit === 's' || p.unit === 'kg' ? 3 : 0) : p.value, p.unit || '', '', '')
      : row(`Step · ${p.step}`, p.pass ? '通过 ✓' : '超目标 → 自动放大', '', p.pass ? 'ok' : 'warn')).join('');
  };
  let timer;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 160); };
  container.querySelectorAll('.section-card input, .section-card select').forEach(el => {
    el.addEventListener('input', debounced);
    if (el.tagName === 'SELECT') el.addEventListener('change', debounced);
  });
  syncMeta();
  update();
  renderNextSteps(container, calc);
}
