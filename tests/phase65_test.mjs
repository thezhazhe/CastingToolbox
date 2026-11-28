// ============================================================
// Campbell 浇注系统速算器 · V2.1 测试（2026-11-28，259.txt）
// 语义：500/1000 规则使用**设计流量**（平均×1.95）；固定基础比例 1:1:4；
//       物理内浇口数只分配单口面积；默认无 1.2 弯角补偿；
//       5mm 取整后实际面积 ≥ 目标面积；目标/实际比例分开。
// 保留原有 18 项测试，按 V2.1 口径重写受影响断言。
// ============================================================
import {
  runCampbellGating, CAMPBELL_GATE_SPEED, CAMPBELL_RULE_MM2_PER_KGS, RULE_GROUP,
  velocityCheckSizing, ceil5, RHO_LIQUID, sprueCircular, runnerRect,
  DESIGN_FLOW_FACTOR, BASE_RATIO,
} from '../calcs/campbellGating.js';
import { calc_t, MATERIALS, V_TARGET } from '../calcs/gating.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const MATS = ['灰铁(HT)', '球铁(QT)', '铸钢(ZG)', '铝合金(Al)', '铜合金(Cu)'];
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

export const tests = [
  {
    name: '65.2-T1 材料→规则系数映射：灰铁/球铁/钢/铜=500，铝=1000；未知材料 fallback 500',
    fn: () => {
      const expect = { '灰铁(HT)': 500, '球铁(QT)': 500, '铸钢(ZG)': 500, '铜合金(Cu)': 500, '铝合金(Al)': 1000 };
      for (const [mat, v] of Object.entries(expect)) assert(CAMPBELL_RULE_MM2_PER_KGS[mat] === v, `${mat} 系数 ${CAMPBELL_RULE_MM2_PER_KGS[mat]}`);
      assert(RULE_GROUP['铝合金(Al)'] === '轻合金' && RULE_GROUP['灰铁(HT)'] === '重合金', '分组');
      const r = runCampbellGating({ mat: '未知合金(XX)', weightKg: 5, wallMm: 15 });
      assert(r && r.ruleMM2 === 500 && r.ruleGroup === '重合金', `未知材料 fallback: ${r && r.ruleMM2}`);
    },
  },
  {
    name: '65.2-T2 浇注时间仍来自 gating.calc_t（不变）；平均质量流率仍为 W/t',
    fn: () => {
      for (const mat of MATS) {
        const W = 8.5, wall = 15;
        const r = runCampbellGating({ mat, weightKg: W, wallMm: wall, gateCount: 4 });
        assert(r && near(r.pourTime, calc_t(mat, W, wall)), `${mat} 浇注时间未复用 calc_t`);
        assert(near(r.mdot, r.Wtotal / r.pourTime), `${mat} 平均质量流率口径漂移`);
      }
      const thin = runCampbellGating({ mat: '球铁(QT)', weightKg: 5, wallMm: 5 }).pourTime;
      const thick = runCampbellGating({ mat: '球铁(QT)', weightKg: 5, wallMm: 40 }).pourTime;
      assert(thick > thin && near(thin, calc_t('球铁(QT)', 5, 5)), 'K1 分档');
      assert(runCampbellGating({ mat: '铜合金(Cu)', weightKg: 3, wallMm: 10 }).pourTime > 0, 'Dietert 铜路径');
    },
  },
  {
    name: '65.2-T3 设计流量：ṁ_design = ṁ_avg × 1.95；A = ṁ_design × 规则值',
    fn: () => {
      assert(DESIGN_FLOW_FACTOR === 1.95, `设计系数 ${DESIGN_FLOW_FACTOR}`);
      for (const mat of MATS) {
        const r = runCampbellGating({ mat, weightKg: 8.5, wallMm: 15, gateCount: 4 });
        const A0 = r.mdotDesign * r.ruleMM2;
        assert(near(r.mdotDesign, r.mdot * 1.95), `${mat} ṁ_design ≠ ṁ_avg×1.95`);
        assert(!r.adjusted && near(r.A_mm2, A0), `${mat} 面积≠设计流量×规则（${r.A_mm2} vs ${A0}）`);
        assert(r.velocityOk && near(r.A0_mm2, A0), `${mat} velocityOk/A0`);
      }
    },
  },
  {
    name: '65.2-T4 速度：设计速度 ≤ 限值；平均速度 = 设计速度 ÷ 1.95；超限放大用设计流量',
    fn: () => {
      for (const mat of MATS) {
        const r = runCampbellGating({ mat, weightKg: 8.5, wallMm: 15, gateCount: 4 });
        assert(r.vDesign <= r.v + 1e-9, `${mat} vDesign ${r.vDesign} 超限 ${r.v}`);
        assert(near(r.vAvg, r.vDesign / 1.95), `${mat} vAvg ≠ vDesign/1.95`);
        assert(r.vDesign > r.vAvg, `${mat} 设计速度应大于平均速度`);
      }
      // 合成超速用例（函数直测，使用设计流速）：ṁ=10 kg/s、ρ=7、目标 0.5、初始 A=500
      const bad = velocityCheckSizing(500, 10, 7, 0.5);
      assert(bad.adjusted === true && bad.A_mm2 === ceil5(10000 / (7 * 0.5)), `应放大至 ${bad.A_mm2}`);
      assert(bad.vActual <= 0.5 + 1e-9, `放大后仍超速: ${bad.vActual}`);
      const good = velocityCheckSizing(5000, 10, 7, 0.5);
      assert(!good.adjusted && good.A_mm2 === 5000 && good.ok, '未超速不应动面积');
    },
  },
  {
    name: '65.2-T5 固定 1:1:4：n=1/4/64 不改变直浇道/横浇道目标；单口=A/n；实际面积≥目标',
    fn: () => {
      let baseA = null;
      for (const n of [1, 4, 64]) {
        const r = runCampbellGating({ mat: '灰铁(HT)', weightKg: 8.5, wallMm: 15, gateCount: n });
        assert(r.ratio === '1:1:4', `n=${n} 基础比例`);
        assert(near(r.A_sprue_target, r.A_mm2 / 4), `n=${n} 直浇道目标≠A/4`);
        assert(near(r.A_runner_base_target, r.A_mm2 / 4), `n=${n} 横浇道基础目标≠A/4`);
        assert(near(r.A_gate_single_target, r.A_mm2 / n), `n=${n} 单口≠A/n`);
        assert(r.sprue.area >= r.A_sprue_target - 1e-9, `n=${n} 直浇道实际<目标`);
        assert(r.runner.area >= r.A_runner_base_target - 1e-9, `n=${n} 横浇道实际<目标`);
        assert(r.slot.area >= r.A_gate_single_target - 1e-9, `n=${n} 单口实际<目标`);
        assert(r.squareEdge * r.squareEdge >= r.A_gate_single_target, `n=${n} 方形参考不足`);
        if (baseA == null) baseA = r.A_mm2;
        else assert(near(r.A_mm2, baseA), `n=${n} 物理口数不应改变总面积`);
      }
      const r4 = runCampbellGating({ mat: '灰铁(HT)', weightKg: 8.5, wallMm: 15, gateCount: 4 });
      assert(typeof r4.ratioActual === 'string' && r4.ratioActual !== '1:1:4', `实际比例不能标为 1:1:4：${r4.ratioActual}`);
    },
  },
  {
    name: '65.2-T6 非法输入全 null（空/0/负/NaN/±∞/小数/65 件数）',
    fn: () => {
      const bad = [
        { mat: '灰铁(HT)', weightKg: 0, wallMm: 15 }, { weightKg: -5, wallMm: 15 },
        { weightKg: 'abc', wallMm: 15 }, { weightKg: NaN, wallMm: 15 }, { weightKg: Infinity, wallMm: 15 },
        { weightKg: 5, wallMm: 0 }, { weightKg: 5, wallMm: -1 }, { weightKg: 5, wallMm: Infinity },
        { weightKg: 5, wallMm: 15, gateCount: 0 }, { weightKg: 5, wallMm: 15, gateCount: -2 },
        { weightKg: 5, wallMm: 15, gateCount: 2.5 }, { weightKg: 5, wallMm: 15, gateCount: 65 },
        { weightKg: 5, wallMm: 15, gateCount: Infinity }, { wallMm: 15 },
      ];
      for (const b of bad) assert(runCampbellGating(b) === null, `应 null: ${JSON.stringify(b)}`);
    },
  },
  {
    name: '65.2-T7 方法隔离：无 Ozan/fv/Hp/比例域；设计速度与 debug 层保留',
    fn: () => {
      const r = runCampbellGating({ mat: '球铁(QT)', weightKg: 8.5, wallMm: 15, gateCount: 4 });
      for (const k of ['fv', 'Hp', 'A_choke', 'chokePosition', 'ratioKey', 'systemType', 'sugs', 'A_rec', 'quickA_mm2', 'vSprue', 'impliedHeadMm']) {
        assert(!(k in r), `输出混入 ${k}`);
      }
      assert(r.A0_mm2 !== undefined && r.vDesign !== undefined && r.vAvg !== undefined && Array.isArray(r.process) && r.process.length >= 6, '校验层应保留供测试');
      assert(!('vActual' in r), '旧 vActual 字段应已清理');
      assert(r.v === 0.5 && V_TARGET['球铁(QT)'].t !== 0.5, '速算 v 与 V_TARGET 不串源');
    },
  },
  {
    name: '65.2-T8 证据矩阵：铜=工程参考；灰铁=项目上限；限值来源不伪装 Campbell',
    fn: () => {
      const provs = {};
      for (const mat of MATS) {
        const sp = CAMPBELL_GATE_SPEED[mat];
        assert(sp && sp.v === (mat === '灰铁(HT)' ? 1.0 : 0.5) && sp.provLabel && sp.provNote, `${mat} 证据字段`);
        provs[mat] = sp.prov;
      }
      assert(provs['灰铁(HT)'] === 'user' && provs['球铁(QT)'] === 'user', '灰铁/球铁=用户确认');
      assert(provs['铝合金(Al)'] === 'campbell', '铝=Campbell 明确');
      assert(provs['铸钢(ZG)'] === 'campbell-example', '钢=算例目标');
      assert(provs['铜合金(Cu)'] === 'reference', '铜=工程参考（文献）');
      const cu = CAMPBELL_GATE_SPEED['铜合金(Cu)'].provNote;
      assert(!cu.includes('未明确'), `铜不应再写"未明确": ${cu}`);
      assert(cu.includes('0.5 m/s 作为临界/控制速度') && cu.includes('工程参考') && !cu.includes('STANDARD'), '铜 note 口径');
      const fe = CAMPBELL_GATE_SPEED['灰铁(HT)'].provNote;
      assert(fe.includes('非 Campbell 原值'), '灰铁防伪装');
    },
  },
  {
    name: '65.2-T9 process 链完整性 & ρ 同源 gating',
    fn: () => {
      const r = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15, gateCount: 4 });
      assert(r.process.some(p => p.step.includes('1.95')) && r.process.some(p => p.step.includes('设计质量流率')), '平均→设计流量链');
      assert(r.process.some(p => p.step.includes('1:1:4')), '固定比例链尾');
      assert(RHO_LIQUID === MATERIALS, 'ρ 同源 gating');
      const r2 = runCampbellGating({ mat: '铝合金(Al)', weightKg: 2, wallMm: 10 });
      assert(r2 && r2.pourTime === calc_t('铝合金(Al)', 2, 10), '路径闭合');
    },
  },

  // ================= 65.3 / 70 =================
  {
    name: '65.3-T10 一模多件：W_total 进 t、N=件×口、单口=A/N、固定 1:1:4',
    fn: () => {
      const cav = 2, per = 4, W1 = 8.5, wall = 15;
      const r = runCampbellGating({ mat: '灰铁(HT)', weightKg: W1, wallMm: wall, cavity: cav, gateCount: per });
      assert(r, 'null');
      assert(r.cavity === 2 && r.gateCount === 4 && r.nTotal === 8, '件/口/总口');
      assert(near(r.Wtotal, W1 * cav), '一模总重');
      assert(near(r.pourTime, calc_t('灰铁(HT)', W1 * cav, wall)), '浇注时间用一模总重');
      assert(near(r.mdotDesign, r.mdot * 1.95), '设计流量×1.95');
      assert(near(r.A_mm2, r.mdotDesign * 500), 'A 按设计流量×500');
      assert(near(r.A_gate_single_target, r.A_mm2 / 8), '单口=总面积/总口数');
      assert(r.ratio === '1:1:4', '固定比例');
      assert(near(r.A_sprue_target, r.A_mm2 / 4) && near(r.A_runner_base_target, r.A_mm2 / 4), '直浇道/横浇道目标=A/4');
      assert(r.sprue.d >= 5 && r.sprue.area >= r.A_sprue_target - 1e-9 && r.sprue.d % 5 === 0, `sprue 圆 ${r.sprue.d}`);
      assert(r.runner.l >= r.runner.h && r.runner.area >= r.A_runner_base_target - 1e-9, `runner ${r.runner.l}x${r.runner.h}`);
      assert(r.slot.thickness === Math.floor(wall / 2) && r.slot.area >= r.A_gate_single_target - 1e-9, '缝隙式生成');
      // 259 关键案例：1件×1口 / 1件×4口 / 2件×4口 / 8件×4口 —— 固定比例不随物理口数变化
      for (const [c2, p2] of [[1, 1], [1, 4], [2, 4], [8, 4]]) {
        const rr = runCampbellGating({ mat: '灰铁(HT)', weightKg: W1, wallMm: wall, cavity: c2, gateCount: p2 });
        assert(rr.ratio === '1:1:4', `${c2}件×${p2}口 比例 ${rr.ratio}`);
        assert(near(rr.A_sprue_target, rr.A_mm2 / 4) && near(rr.A_runner_base_target, rr.A_mm2 / 4), `${c2}件×${p2}口 目标≠A/4`);
        assert(near(rr.A_gate_single_target, rr.A_mm2 / (c2 * p2)), `${c2}件×${p2}口 单口≠A/N`);
      }
    },
  },
  {
    name: '65.3-T11 回溯兼容：cavity=1 与显式 cavity=1/gateCount=4 一致',
    fn: () => {
      const a = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15 });
      const b = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15, cavity: 1, gateCount: 4 });
      assert(a && b, 'null');
      assert(a.pourTime === b.pourTime && a.A_mm2 === b.A_mm2 && a.Ai === b.Ai && a.ratio === '1:1:4' && a.nTotal === 4, '语义漂移');
      assert(near(a.A_sprue_target, b.A_sprue_target) && near(a.A_runner_base_target, b.A_runner_base_target), '目标面积口径');
    },
  },
  {
    name: '65.3-T12 缝隙式厚度恒 ≤ 壁厚/2（奇/偶壁厚），旧 thinNote 已清理',
    fn: () => {
      for (const wall of [5, 12, 15, 40]) {
        const r = runCampbellGating({ mat: '球铁(QT)', weightKg: 8.5, wallMm: wall, gateCount: 8 });
        assert(r.slot.thickness <= wall / 2 && r.slot.thickness === Math.floor(wall / 2), `wall=${wall} slot.thickness=${r.slot.thickness}`);
        assert(!('thinNote' in r), `thinNote 应已清理 wall=${wall}`);
      }
    },
  },
  {
    name: '65.3-T13 物理口数上限：件×口 >256 → null；=256 边界可算，比例仍 1:1:4',
    fn: () => {
      assert(runCampbellGating({ mat: '灰铁(HT)', weightKg: 1, wallMm: 10, cavity: 5, gateCount: 64 }) === null, '320 口应拒');
      const r = runCampbellGating({ mat: '灰铁(HT)', weightKg: 1, wallMm: 10, cavity: 64, gateCount: 4 });
      assert(r !== null && r.ratio === '1:1:4' && near(r.A_sprue_target, r.A_mm2 / 4), '256 口边界');
    },
  },
  {
    name: '65.3-T14 几何辅助函数：sprue/runner 实际面积 ≥ 需求 & 5mm 网格',
    fn: () => {
      for (const A of [100, 625, 900, 2500]) {
        const sp = sprueCircular(A);
        assert(sp.area >= A && sp.d % 5 === 0, `sprue ${A} -> d=${sp.d} area=${sp.area.toFixed(0)}`);
        const ru = runnerRect(A);
        assert(ru.area >= A && ru.l >= ru.h && ru.h >= 5, `runner ${A} -> ${ru.l}x${ru.h}`);
        if (A >= 200) assert(ru.l > ru.h && ru.l / ru.h <= 2.2, `runner 应近方错开 ${A}`);
      }
    },
  },
  {
    name: '65.3-T15 V2.1 语义回归：主方法/设计流量/证据矩阵不因多件扩展变化',
    fn: () => {
      const r = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15 });
      assert(!r.adjusted && near(r.A_mm2, r.mdotDesign * 1000) && r.velocityOk, '主方法漂移');
      assert(CAMPBELL_GATE_SPEED['铜合金(Cu)'].prov === 'reference' && !CAMPBELL_GATE_SPEED['铜合金(Cu)'].provNote.includes('未明确'), '铜口径漂移');
      for (const k of ['fv', 'Hp', 'A_choke', 'vSprue', 'impliedHeadMm', 'quickA_mm2']) assert(!(k in r), `隔离域漂移 ${k}`);
    },
  },

  {
    name: '70-T16 缝隙厚度可编辑：厚度自定义 → 长度=⌈单口目标/厚度⌉；超壁厚半 overThin 警告',
    fn: () => {
      const base = { mat: '灰铁(HT)', weightKg: 10, wallMm: 20, gateCount: 4 };
      const def = runCampbellGating(base);
      assert(def.slot.thickness === 10 && def.slot.minT === 10 && def.slot.overThin === false, '默认厚=⌊壁厚/2⌋');
      const thin = runCampbellGating({ ...base, gateThickness: 5 });
      assert(thin.slot.thickness === 5 && near(thin.slot.l, Math.max(5, Math.ceil(thin.A_gate_single_target / 5 / 5) * 5)) && thin.slot.overThin === false, `厚度=5 长=${thin.slot.l}`);
      assert(thin.slot.area >= thin.A_gate_single_target, '面积足');
      const thick = runCampbellGating({ ...base, gateThickness: 15 });
      assert(thick.slot.thickness === 15 && thick.slot.overThin === true, '厚度=15>10 应警告');
      assert(runCampbellGating({ ...base, gateThickness: 0 }) !== null && runCampbellGating({ ...base, gateThickness: 0 }).slot === null, '厚度≤0 → 无缝隙方案但主链可算');
    },
  },
  {
    name: '70-T17 基础等面积：直浇道/横浇道目标各=A/4；默认无 1.2 补偿；实际面积≥目标',
    fn: () => {
      for (const mat of MATS) {
        for (const n of [2, 4, 8]) {
          const r = runCampbellGating({ mat, weightKg: 8.5, wallMm: 15, gateCount: n });
          assert(r.ratio === '1:1:4', `${mat} n=${n} 比例`);
          assert(near(r.A_sprue_target, r.A_runner_base_target), `${mat} n=${n} 目标不等`);
          assert(r.runnerBendCompensation === false && r.runnerBendFactor === 1.0, `${mat} n=${n} 默认补偿应关闭`);
          assert(r.sprue.area >= r.A_sprue_target - 1e-9, `${mat} n=${n} sprue 实际<目标`);
          assert(r.runner.area >= r.A_runner_base_target - 1e-9, `${mat} n=${n} runner 实际<目标`);
          assert(r.runner.area >= r.sprue.area - 1e-9, `${mat} n=${n} runner 实际<直浇道实际`);
        }
      }
    },
  },

  {
    name: '70-T18 横浇道厚度可自定义：h 输入 → 长度联动；长<高 中性标记',
    fn: () => {
      const base = { mat: '灰铁(HT)', weightKg: 10, wallMm: 20, gateCount: 4 };
      const auto = runCampbellGating(base);
      assert(auto.runnerCustom === false && auto.runnerAutoH === auto.runner.h, '默认自动高');
      const h25 = runCampbellGating({ ...base, runnerH: 25 });
      assert(h25.runnerCustom && h25.runner.h === 25, '自定义高生效');
      const expL = Math.max(5, Math.ceil(h25.A_runner_geom_target / 25 / 5) * 5);
      assert(h25.runner.l === expL && h25.runner.area === 25 * expL, `h25 长度联动 ${h25.runner.l}`);
      assert(!('under' in h25.runner), '旧 under 字段应已删除');
      assert(h25.runner.lengthBelowHeight === true, `h=25 应长<高 ${h25.runner.l}x${h25.runner.h}`);
      const h10 = runCampbellGating({ ...base, runnerH: 10 });
      assert(h10.runner.lengthBelowHeight === false, `h=10 应长>高 ${h10.runner.l}x${h10.runner.h}`);
      const h100 = runCampbellGating({ ...base, runnerH: 100 });
      assert(h100.runner.lengthBelowHeight === true, `h=100 应长<高 ${h100.runner.l}x${h100.runner.h}`);
      for (const h of [5, 8, 12, 30, 50, 100]) {
        const rr = runCampbellGating({ ...base, runnerH: h });
        assert(rr.runner.area >= rr.A_runner_geom_target - 1e-9, `h=${h} 面积不足 ${rr.runner.area} vs ${rr.A_runner_geom_target}`);
        assert(rr.runner.l >= 5 && rr.runner.l % 5 === 0, `h=${h} 长度网格`);
      }
      assert(runCampbellGating({ ...base, runnerH: 0 }).runnerCustom === false, '非法高 → 自动回退');
    },
  },
];
