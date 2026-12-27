// ============================================================
// 301 · 主设计 Mc 一致性与热点状态安全回归
//
// 覆盖：
//   A1  UI / 项目保存 / runRiser 使用同一个“最大 design Mc”
//   B1  NO_HOTSPOT / ERROR 等非 ok 状态不能被残留 hsPick 绕过
//   B2  新 STL 导入前清除旧模型人工 Mc；项目重开/刷新不误删
//
// 只测选值与状态门禁，不修改/不重算热节算法、raw V/A、d/3、C+floor。
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF, defaultProject, mergeDeep } from '../js/model/CastingProject.js';
import { getCalcManifest, autoMainMc, reliabilityLevel } from '../calcs/calcManifest.js';
import { hsSourceInfo, HS_SRC_KIND } from '../js/views/hsSourceNote.js';
import { buildPage1Data } from '../js/views/processPage1.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const assert = (c, m) => { if (!c) throw new Error(m); };
const riser = () => getCalcManifest('riser').calculate();

function base() {
  proj.reset();
  proj.set('material.family', '球铁', SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('material.solidDensity', 7.1, SRC.SCENARIO, CONF.MEDIUM);
  proj.set('geometry.geomStatus', 'VALID', SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
  proj.set('geometry.netWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('geometry.blankWeightKg', 10, SRC.USER_INPUT, CONF.USER_CONFIRMED);
  proj.set('process.wallHot', 12, SRC.DERIVED, CONF.MEDIUM);
}
function seedHotspots(status, items, reason = '') {
  proj.set('hotspots.status', status, SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.reason', reason, SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.items', items, SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
}
function page1() {
  return buildPage1Data({
    v: (p) => proj.getV(p), ps: (p) => proj.get(p),
    sampling: null, bodyRef: null,
    hasStl: (proj.getV('hotspots.items') || []).length > 0,
    manual: false, geomStatus: proj.getV('geometry.geomStatus') || 'VALID',
  });
}
const mcRow = (d) => d.A.find(x => x.key === 'mc');

export const tests = [
  {
    name: '301-A1a 默认主设计 Mc = 最大 design（不是 peak 排序第一项），UI/保存/计算同值',
    fn: () => {
      // 300 审计的 T 形 100 形态：H1 design 12.8，H2 design 14.0（peak 顺序 H1 在前）。
      const items = [
        { id: 1, mc: 12.8, regionVolumeCm3: 400 },
        { id: 2, mc: 14.0, regionVolumeCm3: 300 },
        { id: 3, mc: 6.4, regionVolumeCm3: 40 },
      ];
      base();
      seedHotspots('ok', items);
      const maxDesign = autoMainMc(items);
      assert(maxDesign === 14, `自动主 Mc 应取最大 design 14（实际 ${maxDesign}）`);
      proj.set('process.mcHotspot', maxDesign, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);

      const r = riser();
      assert(r && !r.blocked, '正常热点不应阻断');
      assert(Math.abs(r.Mc - 14) < 1e-9, `runRiser 实际 Mc 应为 14（实际 ${r.Mc}）`);
      assert(proj.getV('process.mcHotspot') === 14, '项目保存值应为 14');

      const info = hsSourceInfo({
        status: 'ok', itemCount: items.length, itemIds: items.map(h => h.id),
        mcHotspot: proj.get('process.mcHotspot'), wallHot: proj.get('process.wallHot'),
        picks: [], geomStatus: 'VALID',
      });
      assert(info.kind === HS_SRC_KIND.STL && info.mc === 14, `UI 来源值应为 14（kind=${info.kind}, mc=${info.mc}）`);
      assert(!/最大热结 H1/.test(info.text), '来源文案不得再宣称“最大热结 H1”');

      const row = mcRow(page1());
      assert(row && parseFloat(row.value) === 14, `Page1 显示应为 14（实际 ${row?.value}）`);
    },
  },
  {
    name: '301-A1b 原先一致的标准模型（H1 同时是最大 design）行为不变',
    fn: () => {
      const items = [
        { id: 1, mc: 14.0, regionVolumeCm3: 100 },
        { id: 2, mc: 9.0, regionVolumeCm3: 50 },
      ];
      base(); seedHotspots('ok', items);
      proj.set('process.mcHotspot', autoMainMc(items), SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const r = riser();
      assert(r && Math.abs(r.Mc - 14) < 1e-9, 'H1 已是最大时结果仍为 14');
    },
  },
  {
    name: '301-A1c 有明确勾选时：主结果仍取已选热结最大 Mc，Page1/来源文案同步',
    fn: () => {
      const items = [
        { id: 1, mc: 12.8, regionVolumeCm3: 400 },
        { id: 2, mc: 14.0, regionVolumeCm3: 300 },
      ];
      base(); seedHotspots('ok', items);
      proj.set('process.mcHotspot', autoMainMc(items), SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('process.hsPick', [{ id: 2, mc: 14.0 }, { id: 1, mc: 12.8 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);

      const r = riser();
      assert(r && r.items && r.items.length === 2, '勾选后应逐热结计算');
      assert(Math.abs(r.Mc - 14) < 1e-9, `主结果应取已选最大 Mc 14（实际 ${r.Mc}）`);

      const info = hsSourceInfo({
        status: 'ok', itemCount: items.length, itemIds: items.map(h => h.id),
        mcHotspot: proj.get('process.mcHotspot'), wallHot: proj.get('process.wallHot'),
        picks: proj.getV('process.hsPick'), geomStatus: 'VALID',
      });
      assert(info.kind === HS_SRC_KIND.STL_MULTI && info.mc === 14, `来源文案应取 14（kind=${info.kind}, mc=${info.mc}）`);

      const row = mcRow(page1());
      assert(row && parseFloat(row.value) === 14, `Page1 勾选路径显示应为 14（实际 ${row?.value}）`);
      assert(/已勾选 2 个热结/.test(row.note || ''), 'Page1 应说明主冒口取已选热结最大 Mc');
    },
  },
  {
    name: '301-B1a NO_HOTSPOT + 非空 items + 非空 hsPick：残留勾选不能绕过阻断',
    fn: () => {
      base();
      seedHotspots('NO_HOTSPOT', [{ id: 1, mc: 20 }], 'uniform');
      proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH); // 旧自动值
      proj.set('process.hsPick', [{ id: 1, mc: 20 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r = riser();
      assert(r && r.blocked === true && r.reason === 'no_hotspot', `应阻断 no_hotspot（实际 ${r?.blocked}/${r?.reason}）`);
      assert(r.D === undefined || r.D === null, '阻断时不得给出冒口尺寸');

      const info = hsSourceInfo({
        status: 'NO_HOTSPOT', itemCount: 1, itemIds: [1],
        mcHotspot: proj.get('process.mcHotspot'), wallHot: proj.get('process.wallHot'),
        picks: proj.getV('process.hsPick'), geomStatus: 'VALID',
      });
      assert(info.kind === HS_SRC_KIND.BLOCKED_NO_HOTSPOT && info.blocked === true,
        `UI 也必须阻断（kind=${info.kind}, blocked=${info.blocked}）`);
    },
  },
  {
    name: '301-B1a2 NO_HOTSPOT 残留 picks + 人工 USER_INPUT：只认人工值，不采用残留勾选',
    fn: () => {
      base();
      seedHotspots('NO_HOTSPOT', [{ id: 1, mc: 20 }], 'uniform');
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.hsPick', [{ id: 1, mc: 20 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r = riser();
      assert(r && !r.blocked && Math.abs(r.Mc - 15) < 1e-9,
        `应只按人工 Mc 15 放行，不得采用残留 picks 的 20（实际 ${r?.Mc}）`);
      assert(!r.items || r.items.length === 0, 'NO_HOTSPOT 不得进入多热结计算路径');
    },
  },
  {
    name: '301-B1b ERROR + 非空 items + 非空 hsPick：不能回落 wallHot 计算',
    fn: () => {
      base();
      seedHotspots('ERROR', [{ id: 1, mc: 20 }], 'engine_error');
      proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('process.hsPick', [{ id: 1, mc: 20 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const r = riser();
      assert(r && r.blocked === true && r.reason === 'invalid_state', `异常状态应阻断 invalid_state（实际 ${r?.blocked}/${r?.reason}）`);
      assert(reliabilityLevel({ geomStatus: 'VALID', hsStatus: 'ERROR' }) === 'BLOCK_AUTO_RECOMMEND',
        '异常状态的可靠性等级也必须是 BLOCK');
    },
  },
  {
    name: '301-B1c 正常 ok 多选仍可用；NO_HOTSPOT 人工 Mc 仍可放行',
    fn: () => {
      base(); seedHotspots('ok', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }]);
      proj.set('process.mcHotspot', 18, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('process.hsPick', [{ id: 1, mc: 18 }, { id: 2, mc: 12 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      let r = riser();
      assert(r && !r.blocked && r.items?.length === 2 && Math.abs(r.Mc - 18) < 1e-9, '正常 ok 多选路径不得被门禁误伤');

      base(); seedHotspots('NO_HOTSPOT', [], 'uniform');
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      r = riser();
      assert(r && !r.blocked && Math.abs(r.Mc - 15) < 1e-9, 'NO_HOTSPOT 人工 USER_INPUT Mc 应继续放行');
    },
  },
  {
    name: '301-B1d ok 但无可用热结项：不得以 wallHot 兜底',
    fn: () => {
      base(); seedHotspots('ok', []);
      proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const r = riser();
      assert(r && r.blocked === true && r.reason === 'invalid_state', `ok+空 items 应视为异常并阻断（实际 ${r?.blocked}/${r?.reason}）`);
    },
  },
  {
    name: '301-B2a 新 STL 导入前清除旧人工 Mc / 旧版 wallHot；其他参数不动',
    fn: () => {
      base();
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.wallHot', 9, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('production.cavities', 2, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.pourPos', '底注', SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const cleared = proj.clearManualMcForNewModel();
      assert(cleared.includes('process.mcHotspot') && cleared.includes('process.wallHot'), `应清两个 Mc 入口（实际 ${cleared.join(',')}）`);
      assert(proj.getV('process.mcHotspot') === 0 && proj.get('process.mcHotspot').src === SRC.DEFAULT, '旧人工 mcHotspot 应归零');
      assert(proj.getV('process.wallHot') === 0, '旧版人工 wallHot 也应清');
      assert(proj.getV('production.cavities') === 2 && proj.getV('process.pourPos') === '底注', '其他工艺参数不得误删');
    },
  },
  {
    name: '301-B2b 通用 clearStlBoundData / 项目重开仍保留人工 Mc（不误删）',
    fn: () => {
      base();
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.wallHot', 9, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('meta.stlSession', { fingerprint: 'A', fileName: 'A.stl', importedAt: 1 }, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      // 刷新/会话清理路径仍按 18.txt 保留 USER_INPUT；B2 的清除只在 importFile 调用的新方法里。
      proj.clearStlBoundData();
      assert(proj.getV('process.mcHotspot') === 15, '通用 STL 会话清理不得误删人工 Mc');
      assert(proj.getV('process.wallHot') === 9, '通用 STL 会话清理不得误删人工 wallHot');
      // 项目重新打开 = 持久化对象与默认骨架深合并；不得清除 USER_INPUT。
      const saved = JSON.parse(JSON.stringify(proj.getProject()));
      const reopened = mergeDeep(defaultProject(), saved);
      assert(reopened.process.mcHotspot.v === 15 && reopened.process.mcHotspot.src === SRC.USER_INPUT,
        '项目重开应保留人工 Mc');
    },
  },
  {
    name: '301-B2c 模型 A 人工 Mc → 模型 B 新分析：旧值不沿用，B 的 OK/NO_HOTSPOT 各自正确',
    fn: () => {
      // 模型 A：人工 Mc 15
      base();
      seedHotspots('NO_HOTSPOT', [], 'uniform');
      proj.set('process.mcHotspot', 15, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(Math.abs(riser().Mc - 15) < 1e-9, '前置：模型 A 人工 Mc 生效');

      // 替换 STL：解析成功后 importFile 的清理顺序
      proj.clearManualMcForNewModel();
      proj.clearStlBoundData();
      assert(proj.getV('process.mcHotspot') === 0, '替换后旧人工 Mc 不得继续生效');

      // 模型 B 分析为 OK：自动写入最大 design（模拟 writeHotspotsToProject 的选值规则）
      seedHotspots('ok', [{ id: 1, mc: 12 }, { id: 2, mc: 14 }]);
      proj.set('process.mcHotspot', autoMainMc(proj.getV('hotspots.items')), SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      assert(Math.abs(riser().Mc - 14) < 1e-9, '模型 B 应按自身最大 design 14');

      // 当前模型重新人工输入 → 仍可用
      proj.set('process.mcHotspot', 16, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      assert(Math.abs(riser().Mc - 16) < 1e-9, '当前模型人工输入 Mc 应继续生效');

      // 模型 B 分析为 NO_HOTSPOT：旧自动值清掉，无人工值必须阻断
      proj.set('process.mcHotspot', 0, SRC.DEFAULT, CONF.LOW);
      seedHotspots('NO_HOTSPOT', [], 'uniform');
      const r = riser();
      assert(r && r.blocked === true && r.reason === 'no_hotspot', 'B 为 NO_HOTSPOT 且无人工 Mc 时必须阻断');
    },
  },
  {
    name: '301-B2d 导入路径确实先清旧人工 Mc，再走通用 STL 清理',
    fn: () => {
      const dc = readFileSync(join(__dirname, '..', 'js', 'views', 'designCenter.js'), 'utf8');
      assert(/clearManualMcForNewModel\(\)[\s\S]{0,260}clearStlBoundData\(\)/.test(dc),
        'importFile 必须在新 STL 解析成功后、clearStlBoundData 之前调用 clearManualMcForNewModel');
      assert(/proj\.set\('process\.mcHotspot', autoMainMc\(items\)/.test(dc),
        'ok 路径应使用 autoMainMc(items) 写入主 Mc（禁止回到 hotspots[0]）');
      assert(!/hs\.hotspots\[0\]\.mc/.test(dc), '源码中不得再以第一项 design 作为主 Mc');
    },
  },
];
