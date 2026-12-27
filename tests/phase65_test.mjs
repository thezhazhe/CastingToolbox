// ============================================================
// Campbell 浇注系统核心 · V2.3.0 新算法测试（任务343）
// 口径：产品占比反算 W_total；t=calc_t(产品本体重量)；G=K×W_total/t（无 1.95 修正）；
//       目标 1:1:4；几何取整后实际面积≥需求；速度仅按最终实际面积显示（不校验/不放大）。
// ============================================================
import * as CG from '../calcs/campbellGating.js';
import {
  runCampbellGating, CAMPBELL_RULE_MM2_PER_KGS, RULE_GROUP,
  RHO_LIQUID, sprueCircular, ceil5, BASE_RATIO,
  CAMPBELL_PRODUCT_RATIO_DEFAULT, SLOT_ASPECT_DEFAULT, INGATE_MIN_THICKNESS, MAX_TOTAL_GATES,
} from '../calcs/campbellGating.js';
import { calcTrapezoidRunner } from '../js/views/gatingReference.js';
import { calc_t, MATERIALS, V_TARGET } from '../calcs/gating.js';

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const MATS = ['灰铁(HT)', '球铁(QT)', '铸钢(ZG)', '铝合金(Al)', '铜合金(Cu)'];
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const base = (o = {}) => ({ mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20, cavity: 1, gateCount: 4, ...o });

export const tests = [
  {
    name: '343-C1 K 值映射：灰铁/球铁/铸钢/铜=500，铝=1000；RULE_GROUP；未知材料 fallback 500',
    fn: () => {
      const expect = { '灰铁(HT)': 500, '球铁(QT)': 500, '铸钢(ZG)': 500, '铜合金(Cu)': 500, '铝合金(Al)': 1000 };
      for (const [mat, v] of Object.entries(expect)) assert(CAMPBELL_RULE_MM2_PER_KGS[mat] === v, `${mat} K=${CAMPBELL_RULE_MM2_PER_KGS[mat]}`);
      assert(RULE_GROUP['铝合金(Al)'] === '轻合金' && RULE_GROUP['灰铁(HT)'] === '重合金', '分组');
      const r = runCampbellGating(base({ mat: '未知合金(XX)', weightKg: 5, wallMm: 15, localWallMm: 15 }));
      assert(r && r.ruleMM2 === 500 && r.ruleGroup === '重合金', `未知材料 fallback ${r && r.ruleMM2}`);
      assert(r.productRatio === 0.8, '未知材料产品占比 fallback 80%（灰铁默认）');
    },
  },
  {
    name: '343-C2 calc_t 只按产品本体重量计算：W_product = 单件×型腔，不得传入 W_total',
    fn: () => {
      for (const mat of MATS) {
        const r = runCampbellGating(base({ mat, cavity: 2, weightKg: 8.5, wallMm: 15, localWallMm: 15, productRatio: 0.7 }));
        assert(r && near(r.Wproduct, 17), `${mat} W_product=17`);
        assert(near(r.Wtotal, 17 / 0.7), `${mat} W_total=W_product/p`);
        assert(near(r.Wriser, r.Wtotal - r.Wproduct), `${mat} W_riser`);
        assert(near(r.pourTime, calc_t(mat, 17, 15)), `${mat} t 必须用产品本体总重 17kg`);
        assert(!near(r.pourTime, calc_t(mat, r.Wtotal, 15), 1e-6), `${mat} t 不得用 W_total`);
        assert(near(r.mdot, r.Wtotal / r.pourTime), `${mat} mdot=W_total/t`);
      }
      const thin = runCampbellGating(base({ mat: '球铁(QT)', weightKg: 5, wallMm: 5, localWallMm: 5 })).pourTime;
      const thick = runCampbellGating(base({ mat: '球铁(QT)', weightKg: 5, wallMm: 40, localWallMm: 40 })).pourTime;
      assert(thick > thin && near(thin, calc_t('球铁(QT)', 5, 5)), '球铁 K1 分档');
      assert(runCampbellGating(base({ mat: '铜合金(Cu)', weightKg: 3, wallMm: 10, localWallMm: 10 })).pourTime > 0, '铜 Dietert 路径');
    },
  },
  {
    name: '343-C3 面积公式 G=K×W_total/t：不再含 1.95 导出/字段；G 与 W_total 成正比',
    fn: () => {
      assert(CG.DESIGN_FLOW_FACTOR === undefined, 'DESIGN_FLOW_FACTOR/1.95 应彻底删除');
      assert(CG.CAMPBELL_GATE_SPEED === undefined, '旧速度限值表/校验口径应删除');
      assert(CG.velocityCheckSizing === undefined, '速度校验/自动放大函数应删除');
      for (const mat of MATS) {
        const r = runCampbellGating(base({ mat, weightKg: 8.5, wallMm: 15, localWallMm: 15 }));
        const expectG = r.ruleMM2 * r.Wtotal / r.pourTime;
        assert(near(r.G_theory_mm2, expectG), `${mat} G=K×W_total/t`);
        assert(near(r.G_theory_mm2, r.A_mm2) && near(r.A0_mm2, expectG), 'A0/A 兼容字段=G 理论目标');
        for (const oldKey of ['mdotDesign', 'designFactor', 'vDesign', 'vAvg', 'velocityOk', 'adjusted', 'v_target', 'vTarget']) {
          assert(!(oldKey in r), `${mat} 不应再输出旧字段 ${oldKey}`);
        }
        assert(!('v' in r && Array.isArray(r.v)), '无旧速度限值数组');
      }
      const a = runCampbellGating(base({ weightKg: 10, productRatio: 0.8 }));
      const b = runCampbellGating(base({ weightKg: 10, productRatio: 0.4 }));
      assert(near(b.G_theory_mm2 / a.G_theory_mm2, 2, 1e-9), 'p 减半 → W_total×2 → G×2（t 不变）');
      assert(near(a.ruleMM2, 500) && a.A_sprue_target === a.G_theory_mm2 / 4, 'S=G/4');
    },
  },
  {
    name: '343-C4 产品占比：五材料默认 80/70/70/67/63；可改 70/75/80/90/100；反算 W_total/W_riser',
    fn: () => {
      const exp = { '灰铁(HT)': 0.80, '球铁(QT)': 0.70, '铝合金(Al)': 0.70, '铜合金(Cu)': 0.67, '铸钢(ZG)': 0.63 };
      for (const [mat, p] of Object.entries(exp)) {
        assert(CAMPBELL_PRODUCT_RATIO_DEFAULT[mat] === p, `${mat} 默认产品占比 ${CAMPBELL_PRODUCT_RATIO_DEFAULT[mat]}`);
        const r = runCampbellGating(base({ mat }));
        assert(near(r.productRatio, p) && near(r.productRatioPct, p * 100), `${mat} 默认带入`);
        assert(r.productRatioIsDefault === true, '缺省标记默认');
      }
      for (const p of [0.70, 0.75, 0.80, 0.90, 1.0]) {
        const r = runCampbellGating(base({ weightKg: 20, cavity: 2, productRatio: p }));
        assert(near(r.productRatio, p) && r.productRatioIsDefault === false, `p=${p}`);
        assert(near(r.Wproduct, 40) && near(r.Wtotal, 40 / p) && near(r.Wriser, 40 / p - 40), `p=${p} 重量反算`);
        if (p === 1) assert(near(r.Wriser, 0), '100% → 冒口重量 0');
      }
    },
  },
  {
    name: '343-C5 产品占比/局部壁厚/厚度/形状非法输入全部返回 null（不猜、不夹取）',
    fn: () => {
      for (const p of [0, -0.1, 1.01, 1.5, NaN, Infinity, 'abc', '']) {
        const r = runCampbellGating(base({ productRatio: p }));
        if (p === '') { assert(r !== null, '空串按缺省默认'); continue; }
        assert(r === null, `非法比例 ${String(p)} 应 null`);
      }
      const bad = [
        { weightKg: 0 }, { weightKg: -5 }, { weightKg: 'abc' }, { weightKg: Infinity }, { wallMm: 0 }, { wallMm: -1 },
        { cavity: 0 }, { cavity: 2.5 }, { cavity: 65 }, { gateCount: 0 }, { gateCount: 2.5 }, { gateCount: 65 },
        { localWallMm: undefined }, { localWallMm: 0 }, { localWallMm: -2 }, { localWallMm: NaN },
        { gateThickness: 0 }, { gateThickness: 2.99 }, { gateThickness: 200.01 }, { gateThickness: NaN },
        { sprueShape: 'rect' }, { runnerShapeSelection: 'rect' },
        { sprueThickness: 0 }, { sprueThickness: -1 }, { sprueThickness: 4.999 }, { sprueThickness: 500.01 }, { sprueThickness: NaN }, { sprueThickness: 'abc' },
        { rho: 0 }, { rho: -1 }, { rho: NaN },
      ];
      for (const b of bad) assert(runCampbellGating(base(b)) === null, `应 null: ${JSON.stringify(b)}`);
      assert(runCampbellGating(base({ gateThickness: 3 })) !== null && runCampbellGating(base({ gateThickness: 200 })) !== null, '厚度 3/200 边界');
      // 任务344：旧宽厚比入参彻底忽略，不再校验/影响结果（长条形内部固定4:1；圆形保持5mm）
      const ref = JSON.stringify(runCampbellGating(base()));
      for (const asp of [0.5, 1, 10, 10.5, NaN, 'abc']) {
        assert(JSON.stringify(runCampbellGating(base({ sprueAspectRatio: asp }))) === ref, `旧宽厚比入参应被忽略: ${String(asp)}`);
      }
      assert(runCampbellGating(base({ sprueThickness: 5 })) !== null && runCampbellGating(base({ sprueThickness: 500 })) !== null, '长条形手动厚度 5/500 边界');
    },
  },
  {
    name: '343-C6 目标比例 1:1:4 与几何实际：S 目标=G/4、R 目标=S；实际面积≥目标；G_实际≥理论G；N≥4',
    fn: () => {
      for (const mat of MATS) {
        for (const n of [1, 2, 4, 8]) {
          for (const [sp, rs] of [['slot', ''], ['circle', ''], ['slot', 'circle'], ['circle', 'flat']]) {
            const r = runCampbellGating(base({ mat, weightKg: 20, wallMm: 15, localWallMm: 12, gateCount: n, sprueShape: sp, runnerShapeSelection: rs }));
            assert(r, `${mat}/${n}/${sp}/${rs} 应可算`);
            assert(r.ratio === '1:1:4', '目标比例字符串');
            assert(r.A_sprue_target === r.G_theory_mm2 / 4 && r.A_runner_base_target === r.G_theory_mm2 / 4, 'S=R=G/4 目标');
            assert(r.sprue.bottom.areaActual >= r.A_sprue_target - 1e-9, '直浇道下口实际≥目标');
            assert(r.runner.area >= r.A_runner_base_target - 1e-9 && r.runner.area >= r.sprue.bottom.areaActual - 1e-9, '横浇道实际≥S_实际≥目标');
            assert(r.slot.area >= r.A_gate_single_target - 1e-9, '单口实际≥单口目标');
            assert(r.G_actual_mm2 >= r.G_theory_mm2 - 1e-9, '实际内浇口总面积≥理论需求 G');
            assert(r.G_actual_mm2 >= 4 * r.sprue.bottom.areaActual - 1e-9, '实际 G≥4×S_实际（N≥4）');
            assert(/^1 : \d+\.\d{2} : \d+\.\d{2}$/.test(r.ratioActual), `实际比例格式 ${r.ratioActual}`);
            assert(r.ratioActual !== '1:1:4', '实际比例不得冒充目标 1:1:4');
            assert(near(r.gateActualTotal, r.slot.area * r.nTotal), 'gateActualTotal=n×单口');
          }
        }
      }
    },
  },
  {
    name: '343-C7 最终速度：v=1000×mdot/(rho×G_实际)，使用最终实际面积；理论极限 1000/(rho×K)',
    fn: () => {
      for (const mat of MATS) {
        const r = runCampbellGating(base({ mat, weightKg: 50, wallMm: 20, localWallMm: 20, productRatio: 0.75 }));
        const expect = 1000 * r.mdot / (r.rhoUsed * r.G_actual_mm2);
        assert(near(r.v, expect), `${mat} 速度公式/单位`);
        assert(near(r.v, 1000 * r.Wtotal / (r.pourTime * r.rhoUsed * r.G_actual_mm2)), `${mat} 展开口径`);
        const vIdeal = 1000 / (r.rhoUsed * r.ruleMM2);
        assert(r.v <= vIdeal + 1e-9, `${mat} 实际面积取整向上 → 速度≤理论极限`);
        assert(!near(r.v, 1000 * (r.Wtotal / r.pourTime) * 1.95 / (r.rhoUsed * r.G_actual_mm2)), '不得使用旧 1.95 流量口径');
      }
      // 实际面积变大 → 速度同步变小
      const r1 = runCampbellGating(base({ localWallMm: 20, gateThickness: 3 }));
      const r2 = runCampbellGating(base({ localWallMm: 20, gateThickness: 20 }));
      assert(r2.G_actual_mm2 >= r1.G_actual_mm2 && r2.v <= r1.v + 1e-9, '面积变化后速度同步变化');
      // rho 覆盖：rho 翻倍 → 速度减半
      const d = runCampbellGating(base({ rho: 14 }));
      const d0 = runCampbellGating(base());
      assert(near(d.v, d0.v / 2) && near(d.G_theory_mm2, d0.G_theory_mm2), 'rho 覆盖只影响速度');
    },
  },
  {
    name: '343-C8 方法隔离：无经典 Ozan/Hp/比例域字段；无速度校验/自动放大状态；process 链完整',
    fn: () => {
      const r = runCampbellGating(base());
      for (const k of ['fv', 'Hp', 'A_choke', 'chokePosition', 'ratioKey', 'systemType', 'sugs', 'A_rec', 'quickA_mm2', 'vSprue', 'impliedHeadMm', 'velocityOk', 'adjusted', 'vDesign', 'vAvg']) {
        assert(!(k in r), `不应输出 ${k}`);
      }
      assert(!('vActual' in r), '旧 vActual 清理');
      assert(Array.isArray(r.process) && r.process.length >= 8, 'process 链');
      assert(r.process.some(p => p.step.includes('W_total')), 'process 含 W_total');
      assert(r.process.some(p => p.step.includes('W_riser')), 'process 含反算冒口');
      assert(r.process.some(p => p.step.includes('1:1:4')), 'process 含目标比例');
      assert(!r.process.some(p => p.step.includes('1.95') || p.step.includes('速度校验')), 'process 不含 1.95/速度校验');
      assert(RHO_LIQUID === MATERIALS, 'rho 与 gating 同源');
    },
  },
  {
    name: '343-C9 一模多件与总口数：W_product=单件×型腔；nTotal=件×口；单口=4S_actual/N；上限 256',
    fn: () => {
      const r = runCampbellGating(base({ cavity: 2, gateCount: 4, weightKg: 8.5, wallMm: 15, localWallMm: 15 }));
      assert(r.cavity === 2 && r.gateCount === 4 && r.nTotal === 8, '件/口/总口');
      assert(near(r.Wproduct, 17) && near(r.Wtotal, 17 / 0.8), '整模产品重/总重');
      assert(near(r.pourTime, calc_t('灰铁(HT)', 17, 15)), 't 用整模产品总重');
      assert(near(r.A_gate_single_target, r.sprue.bottom.areaActual * 4 / 8), '单口=4S/N');
      assert(runCampbellGating(base({ cavity: 5, gateCount: 64, weightKg: 1 })) === null, '320>256 拒');
      const edge = runCampbellGating(base({ cavity: 64, gateCount: 4, weightKg: 1 }));
      assert(edge && edge.nTotal === 256 && MAX_TOTAL_GATES === 256, '256 边界');
    },
  },
  {
    name: '343-C10 内浇口厚度：自动 max(3, 局部壁厚/2)；手动 ≥3 且 ≤200；长度 5mm 向上取整且面积足',
    fn: () => {
      for (const [w, expT] of [[20, 10], [37.5, 18.75], [10, 5], [6, 3], [5.9, 3], [3, 3], [2, 3]]) {
        const r = runCampbellGating(base({ mat: '球铁(QT)', weightKg: 10, wallMm: 20, localWallMm: w }));
        assert(near(r.slot.thicknessAuto, expT) && near(r.slot.thickness, expT) && r.slot.thicknessSource === 'auto', `w=${w} 自动厚 ${r.slot.thickness}`);
        assert(r.slot.length >= 5 && r.slot.length % 5 === 0 && r.slot.area >= r.A_gate_single_target - 1e-9, `w=${w} 长度/面积`);
      }
      const baseInput = base({ mat: '灰铁(HT)', weightKg: 10, wallMm: 20, localWallMm: 20 });
      const auto = runCampbellGating(baseInput);
      assert(auto.slot.status === 'AT_HALF_LIMIT' && auto.slot.warnings.length === 0, 'w=20 自动 10=半壁厚，等于上限不告警');
      const thin = runCampbellGating({ ...baseInput, gateThickness: 5 });
      assert(thin.slot.thickness === 5 && thin.slot.status === 'HALF_OK' && thin.slot.warnings.length === 0, '手动 5 ≤半壁厚');
      assert(near(thin.slot.length, Math.max(5, ceil5(thin.A_gate_single_target / 5))) && thin.slot.area >= thin.A_gate_single_target, '手动厚度长度联动');
      const thick = runCampbellGating({ ...baseInput, gateThickness: 15 });
      assert(thick.slot.status === 'MANUAL_EXCEEDS_HALF' && thick.slot.warnings.some(w => w.includes('超过局部壁厚一半')), '手动 15>10 警告');
      assert(INGATE_MIN_THICKNESS === 3 && SLOT_ASPECT_DEFAULT === 4, '常量');
    },
  },
  {
    name: '343-C11 薄壁/3mm 下限处理：w<6 自动 3mm 超半壁厚必须提示；w≤4 薄壁提示；w=6 不误报',
    fn: () => {
      for (const w of [5.9, 5, 4, 3, 2.5, 2]) {
        const r = runCampbellGating(base({ localWallMm: w }));
        assert(r.slot.thickness === 3, `w=${w} 自动 3mm`);
        assert(r.slot.status === 'MIN3_EXCEEDS_HALF', `w=${w} 状态 ${r.slot.status}`);
        assert(r.slot.warnings.some(x => x.includes('受3mm最小尺寸限制，未满足通常小于半壁厚的条件')), `w=${w} 必须含指定句`);
      }
      const w4 = runCampbellGating(base({ localWallMm: 4 }));
      assert(w4.slot.warnings.some(x => x.includes('薄壁') && x.includes('不宜薄于局部壁厚')), 'w=4 薄壁低于壁厚提示');
      const w3 = runCampbellGating(base({ localWallMm: 3 }));
      assert(w3.slot.warnings.some(x => x.includes('等于局部壁厚')), 'w=3 等于壁厚提示');
      const w2 = runCampbellGating(base({ localWallMm: 2 }));
      assert(w2.slot.warnings.some(x => x.includes('已达到/超过局部壁厚')), 'w=2 超过壁厚提示');
      const w6 = runCampbellGating(base({ localWallMm: 6 }));
      assert(w6.slot.status === 'AT_HALF_LIMIT' && w6.slot.warnings.length === 0, 'w=6 边界不误报');
      const man5 = runCampbellGating(base({ localWallMm: 20, gateThickness: 5 }));
      assert(man5.slot.status === 'HALF_OK' && man5.slot.warnings.length === 0, '手动 5 不告警');
    },
  },
  {
    name: '343-C12 形状联动：默认槽形+扁梯形；槽改圆自动跟随圆；手动不覆盖；恢复跟随；不匹配标记',
    fn: () => {
      const d = runCampbellGating(base());
      assert(d.sprueShape === 'slot' && d.runnerShapeSelection === '' && d.runnerShape === 'flat' && d.runnerFollowActive && d.runnerShapeSource === 'auto-follow' && !d.shapeMismatch, '默认 slot→flat 跟随');
      const c = runCampbellGating(base({ sprueShape: 'circle' }));
      assert(c.sprueShape === 'circle' && c.runnerShapeSelection === '' && c.runnerShape === 'circle' && c.runnerFollowActive && !c.shapeMismatch, '圆→圆跟随');
      const m1 = runCampbellGating(base({ sprueShape: 'circle', runnerShapeSelection: 'flat' }));
      assert(m1.runnerShape === 'flat' && !m1.runnerFollowActive && m1.runnerShapeSource === 'user' && m1.runnerFollowBroken && m1.shapeMismatch, '手动 flat 不被覆盖+不匹配');
      const m2 = runCampbellGating(base({ sprueShape: 'slot', runnerShapeSelection: 'circle' }));
      assert(m2.runnerShape === 'circle' && m2.shapeMismatch, '槽+圆不匹配');
      const same = runCampbellGating(base({ sprueShape: 'slot', runnerShapeSelection: 'flat' }));
      assert(same.runnerShape === 'flat' && !same.runnerFollowActive && same.runnerShapeSource === 'user' && !same.shapeMismatch, '显式选 flat → 用户设置但匹配');
      const restored = runCampbellGating(base({ sprueShape: 'circle', runnerShapeSelection: '' }));
      assert(restored.runnerFollowActive && restored.runnerShape === 'circle', '恢复跟随');
    },
  },
  {
    name: '344-C13 直浇道几何：长条形内部固定4:1/最小5mm/底部1mm向上取整/宽度按面积反算；手动厚度；圆形保持5mm；顶部=底部×1.20',
    fn: () => {
      for (const [sp, rs] of [['slot', ''], ['circle', '']]) {
        for (const mat of MATS) {
          const r = runCampbellGating(base({ mat, weightKg: 20, wallMm: 15, localWallMm: 12, sprueShape: sp, runnerShapeSelection: rs }));
          const s = r.sprue;
          assert(s.bottom.areaActual >= s.bottom.areaTarget - 1e-9, `${mat}/${sp} 底部实际≥目标`);
          assert(s.top.areaActual >= s.top.areaTarget - 1e-9, '顶部实际≥1.20×底部实际');
          assert(Math.abs(s.areaRatioActual - 1.20) <= 0.002, `${mat}/${sp} 顶底实际面积比≈1.20（实际 ${s.areaRatioActual}）`);
          assert(s.top.areaTarget === 1.20 * s.bottom.areaActual, '顶部目标=底部实际×1.20');
          if (sp === 'circle') {
            assert(s.bottom.diameter % 5 === 0 && s.top.diameter > 0 && s.aspectRatio === null, '圆形底部 5mm 网格且不适用宽厚比');
          } else {
            const autoT = Math.max(5, Math.ceil(Math.sqrt(r.A_sprue_target / 4) - 1e-12));
            const autoW = Math.max(autoT, Math.ceil(r.A_sprue_target / autoT - 1e-12));
            assert(Number.isInteger(s.bottom.thickness) && Number.isInteger(s.bottom.width), '长条形底部厚度/宽度为整数');
            assert(s.bottom.thickness === autoT && s.bottom.width === autoW, '长条形自动推荐精确公式');
            assert(s.bottom.thickness >= 5 && s.bottom.width >= s.bottom.thickness, '最小厚度5mm且宽度不小于厚度');
            assert(s.bottom.areaActual >= r.A_sprue_target - 1e-9 && s.bottom.areaActual === s.bottom.width * s.bottom.thickness, 'W×T≥S');
            assert(s.aspectRatio === 4 && s.bottom.aspectActual === s.bottom.width / s.bottom.thickness, '内部工程默认4:1且输出实际宽厚比');
            assert(s.widthWarning === (s.bottom.width > 100 ? 'sprue_wide' : null), '宽度>100mm提示标记');
          }
        }
      }
      const rDefault = runCampbellGating(base());
      const rAsp6 = runCampbellGating(base({ sprueAspectRatio: 6 }));
      assert(rDefault.sprue.aspectRatio === 4 && JSON.stringify(rDefault) === JSON.stringify(rAsp6), '宽厚比不再可改（旧入参忽略）');
      // 手动厚度：≥5mm；宽度按目标面积 1mm 向上取整；顶部同步；来源标记
      const rManual = runCampbellGating(base({ weightKg: 10, wallMm: 20, localWallMm: 20, sprueThickness: 6 }));
      const S = rManual.A_sprue_target;
      assert(rManual.sprue.bottom.thickness === 6 && rManual.sprue.thicknessSource === 'user', '手动厚度生效/来源user');
      assert(rManual.sprue.bottom.width === Math.max(6, Math.ceil(S / 6 - 1e-12)), '手动厚度下宽度按面积1mm向上取整');
      assert(rManual.sprue.bottom.areaActual >= S && rManual.sprue.top.areaTarget === 1.20 * rManual.sprue.bottom.areaActual, '面积足/顶部同步');
      assert(Math.abs(rManual.sprue.areaRatioActual - 1.20) < 0.002, '手动厚度顶部面积比≈1.20');
      // 手动厚度小数：面积仍≥目标，宽度整数且≥厚度
      const rFrac = runCampbellGating(base({ sprueThickness: 6.5 }));
      assert(rFrac && rFrac.sprue.bottom.thickness === 6.5 && Number.isInteger(rFrac.sprue.bottom.width) && rFrac.sprue.bottom.width >= 6.5 && rFrac.sprue.bottom.areaActual >= rFrac.A_sprue_target - 1e-9, '手动小数厚度合法');
      // 圆形忽略长条形手动厚度/旧宽厚比（保持5mm逻辑）
      const rc0 = runCampbellGating(base({ sprueShape: 'circle' }));
      const rc1 = runCampbellGating(base({ sprueShape: 'circle', sprueThickness: 6, sprueAspectRatio: 99 }));
      assert(JSON.stringify(rc0) === JSON.stringify(rc1), '圆形不受长条形手动厚度/残留宽厚比影响');
    },
  },
  {
    name: '343-C14 横浇道几何：扁梯形复用 calcTrapezoidRunner（逐字段相等）；圆形复用 sprueCircular（5mm）',
    fn: () => {
      const r = runCampbellGating(base({ weightKg: 10, wallMm: 20, localWallMm: 20 }));
      const direct = calcTrapezoidRunner({ area: r.sprue.bottom.areaActual, kind: 'flat', count: 1 });
      assert(direct.ok && r.runner.shape === 'flat' && r.runner.area === direct.actualEach && r.runner.top === direct.top && r.runner.bottom === direct.bottom && r.runner.height === direct.height, '扁梯形逐字段等于现有函数输出');
      assert(r.runner.area >= r.runner.target - 1e-9 && r.runner.target === r.sprue.bottom.areaActual, '扁梯形实际≥目标 S_实际');
      const rc = runCampbellGating(base({ sprueShape: 'circle' }));
      const c = sprueCircular(rc.sprue.bottom.areaActual);
      assert(rc.runner.shape === 'circle' && rc.runner.diameter === c.d && rc.runner.area === c.area, '圆形横浇道复用 sprueCircular');
      assert(rc.runner.diameter % 5 === 0 && rc.runner.area >= rc.sprue.bottom.areaActual - 1e-9, '圆形 5mm 且面积足');
      assert(near(r.A_runner_geom_target, r.sprue.bottom.areaActual), '横浇道基准=S_实际');
    },
  },
  {
    name: '343-C15 几何辅助函数：sprueCircular 5mm 网格；ceiling 方向不导致面积不足',
    fn: () => {
      for (const A of [10, 100, 625, 900, 2500]) {
        const sp = sprueCircular(A);
        assert(sp.area >= A && sp.d % 5 === 0 && sp.d >= 5, `sprue ${A} -> d=${sp.d}`);
      }
      for (const [w, t] of [[20, 10], [37.5, 18.75], [3, 3], [4, 3], [13, 6.5]]) {
        const r = runCampbellGating(base({ localWallMm: w, gateThickness: t, mat: '铸钢(ZG)', weightKg: 500, wallMm: 60 }));
        assert(r.slot.area >= r.A_gate_single_target - 1e-9 && r.slot.length % 5 === 0, `w=${w} t=${t} 面积足/5mm`);
        assert(r.slot.length >= Math.max(5, ceil5(r.A_gate_single_target / t)) - 1e-9, '长度向上取整');
      }
    },
  },
  {
    name: '343-C16 回溯兼容：cavity=1/缺省 gateCount 与显式同值结果一致；结果无 undefined/NaN',
    fn: () => {
      const a = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15, localWallMm: 15 });
      const b = runCampbellGating({ mat: '铝合金(Al)', weightKg: 8.5, wallMm: 15, localWallMm: 15, cavity: 1, gateCount: 4 });
      assert(JSON.stringify(a) === JSON.stringify(b), '缺省与显式一致');
      const txt = JSON.stringify(a);
      assert(!/undefined|NaN/.test(txt), '无 undefined/NaN');
      assert(!/null/.test(txt.replace(/"(?:diameter|widthWarning)":null/g, '')), '仅允许已知圆形/提示字段为 null');
      assert(a.nTotal === 4 && a.ratio === '1:1:4' && a.sprueShape === 'slot' && a.runnerShape === 'flat', '默认语义');
    },
  },
  {
    name: '343-C17 旧速度目标 V_TARGET 与 Campbell 不再串源；P=100% 无冒口可算且 W_riser=0',
    fn: () => {
      const r = runCampbellGating(base({ productRatio: 1 }));
      assert(near(r.Wriser, 0) && r.productRatioPct === 100 && r.G_theory_mm2 > 0 && r.v > 0, '100% 可算');
      assert(V_TARGET['球铁(QT)'].t === 0.45 && V_TARGET['球铁(QT)'].t !== 0.5, 'V_TARGET 与 Campbell 无关');
      for (const k of ['velocityOk', 'adjusted', 'vDesign', 'mdotDesign']) assert(!(k in r), `无旧字段 ${k}`);
    },
  },
];
