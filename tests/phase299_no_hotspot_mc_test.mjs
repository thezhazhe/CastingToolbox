// ============================================================
// 299 · NO_HOTSPOT 自动 Mc 风险处理回归
//
// 契约（命令文件 298 第一部分）：
//   - NO_HOTSPOT 无人工 Mc：不再自动使用 bodyRef/2（wallHot）生成冒口建议；
//   - 阻断时不得给出 D/H，也不得把旧自动值伪装成自动确认；
//   - 人工 mcHotspot 可放行；旧版人工 wallHot 仍作为历史人工值保留；
//   - 有热结（ok）路径完全不变；
//   - 状态切换 / 替换 STL 时自动 Mc 不残留，用户显式值不被误删。
//
// 只测行为与数据，不锁死所有中文措辞（除关键“人工填写”“不会使用主体壁厚”）。
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as proj from '../js/model/CastingProject.js';
import { SRC, CONF } from '../js/model/CastingProject.js';
import { getCalcManifest } from '../calcs/calcManifest.js';
import { hsSourceInfo, HS_SRC_KIND } from '../js/views/hsSourceNote.js';
import { buildPage1Data, page1Html } from '../js/views/processPage1.js';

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
function noHotspot() {
  base();
  proj.set('hotspots.status', 'NO_HOTSPOT', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.reason', 'uniform', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('hotspots.items', [], SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
  proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);   // 旧自动值
}
function page1() {
  return buildPage1Data({
    v: (p) => proj.getV(p),
    ps: (p) => proj.get(p),
    sampling: null, bodyRef: null, hasStl: true, manual: false,
    geomStatus: proj.getV('geometry.geomStatus') || 'VALID',
  });
}

export const tests = [
  {
    name: '299-N1 NO_HOTSPOT 无人工 Mc：阻断自动冒口，旧 wallHot/mcHotspot 自动值都不使用',
    fn: () => {
      noHotspot();
      const r = riser();
      assert(r && r.blocked === true, '应阻断');
      assert(r.reason === 'no_hotspot', `reason 应为 no_hotspot（实际 ${r.reason}）`);
      assert(r.level === 'BLOCK_AUTO_RECOMMEND', '等级应为自动建议已阻止');
      assert(r.D === undefined && r.H === undefined, '阻断时不得给出冒口尺寸');
      assert(/人工填写/.test(r.note) && /不会使用主体壁厚/.test(r.note), `阻断说明不得含糊（实际 ${r.note}）`);

      const n = hsSourceInfo({
        status: 'NO_HOTSPOT', reasonText: '模型壁厚均匀',
        itemCount: 0, mcHotspot: proj.get('process.mcHotspot'), wallHot: proj.get('process.wallHot'),
        picks: [], geomStatus: 'VALID',
      });
      assert(n.kind === HS_SRC_KIND.BLOCKED_NO_HOTSPOT, `文案 kind=${n.kind}`);
      assert(n.blocked === true && n.mc === null, '文案必须阻断且不给出自动 Mc');
      assert(/人工填写/.test(n.text) && /不会使用主体壁厚/.test(n.text), '文案必须说明人工入口与停用兜底');

      const p1 = page1();
      assert(p1.level === 'BLOCK_AUTO_RECOMMEND', `Page1 等级应同步阻断（实际 ${p1.level}）`);
      assert(p1.mcManual === false, 'Page1 不得把自动值当人工值');
      const mcRow = p1.A.find(x => x.key === 'mc');
      assert(mcRow && /需人工填写/.test(mcRow.value), `Page1 Mc 行应提示需人工填写（实际 ${mcRow?.value}）`);
      const html = page1Html(p1);
      assert(/自动冒口建议已阻止/.test(html) && /人工填写/.test(html), 'Page1 应有明确的阻断+人工入口提示');
    },
  },
  {
    name: '299-N2 NO_HOTSPOT + 人工 mcHotspot：放行、来源用户、Page1 同步',
    fn: () => {
      noHotspot();
      proj.set('process.mcHotspot', 15, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);
      const r = riser();
      assert(r && !r.blocked, '人工 Mc 应放行');
      assert(Math.abs(r.Mc - 15) < 1e-9, `Mc 应为 15（实际 ${r.Mc}）`);
      assert(r.mcSrc === SRC.USER_OVERRIDE, '来源应为用户');
      assert(/用户确认的热节模数/.test(r.note || ''), `应注明人工放行（实际 ${r.note}）`);
      assert(r.D > 0 && r.H > 0, '人工 Mc 后应有完整冒口结果');

      const n = hsSourceInfo({
        status: 'NO_HOTSPOT', itemCount: 0,
        mcHotspot: proj.get('process.mcHotspot'), wallHot: proj.get('process.wallHot'),
        picks: [], geomStatus: 'VALID',
      });
      assert(n.kind === HS_SRC_KIND.USER && !n.blocked && n.mc === 15, `文案应走用户值（kind=${n.kind}）`);

      const p1 = page1();
      assert(p1.level === 'WARNING_REVIEW', `人工 Mc 后 Page1 不应再阻断（实际 ${p1.level}）`);
      assert(p1.mcManual === true, 'Page1 应识别人工 Mc');
      assert(page1Html(p1).includes('15'), 'Page1 应展示人工 Mc 数值');
    },
  },
  {
    name: '299-N3 NO_HOTSPOT + 旧版人工 wallHot：保留历史人工值；新 mcHotspot 优先',
    fn: () => {
      noHotspot();
      proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);   // 自动值，不是人工
      proj.set('process.wallHot', 21, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);   // 旧版人工入口
      const r = riser();
      assert(r && !r.blocked && Math.abs(r.Mc - 21) < 1e-9, `旧版人工 wallHot 应放行（实际 ${r?.Mc}）`);
      assert(r.mcSrc === SRC.USER_OVERRIDE, '旧版人工值仍按用户来源');
      // 当前入口 mcHotspot 也人工时，优先当前入口
      proj.set('process.mcHotspot', 12.5, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);
      const r2 = riser();
      assert(Math.abs(r2.Mc - 12.5) < 1e-9, `mcHotspot 应优先于旧版 wallHot（实际 ${r2?.Mc}）`);
    },
  },
  {
    name: '299-N4 正式热点路径不变：自动 Mc / 用户 Mc / 多热结',
    fn: () => {
      base();
      proj.set('hotspots.status', 'ok', SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('hotspots.items', [{ id: 1, mc: 14 }, { id: 2, mc: 12 }], SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('process.mcHotspot', 14, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      const auto = riser();
      assert(auto && !auto.blocked && Math.abs(auto.Mc - 14) < 1e-9, `正式热点自动 Mc 应保持（实际 ${auto?.Mc}）`);
      assert(auto.mcSrc === SRC.STL_GEOMETRY_ANALYSIS, '正式热点自动来源不变');
      proj.set('process.mcHotspot', 20, SRC.USER_OVERRIDE, CONF.USER_CONFIRMED);
      const user = riser();
      assert(user && !user.blocked && Math.abs(user.Mc - 20) < 1e-9, '正式热点用户 Mc 不变');
      proj.set('process.hsPick', [{ id: 1, mc: 20 }, { id: 2, mc: 13 }], SRC.USER_INPUT, CONF.USER_CONFIRMED);
      const multi = riser();
      assert(multi && multi.items && multi.items.length === 2, '多热结仍逐项计算');
      assert(Math.abs(multi.Mc - 20) < 1e-9, '多热结主结果仍取最大 Mc');
    },
  },
  {
    name: '299-N5 替换 STL / 会话清理：自动 Mc 清掉，用户显式 Mc 保留',
    fn: () => {
      // 自动来源 → 清理
      base();
      proj.set('hotspots.status', 'NO_HOTSPOT', SRC.STL_GEOMETRY_ANALYSIS, CONF.MEDIUM);
      proj.set('process.mcHotspot', 30, SRC.STL_GEOMETRY_ANALYSIS, CONF.HIGH);
      proj.set('process.wallHot', 12, SRC.DERIVED, CONF.MEDIUM);
      proj.clearStlBoundData();
      assert(proj.getV('process.mcHotspot') === 0, '自动 mcHotspot 应被清空');
      assert(proj.getV('process.wallHot') === 0, '自动 wallHot 应被清空');
      // USER_INPUT → 保留（手动模式历史输入，与 STL 无关）
      base();
      proj.set('process.mcHotspot', 18, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.set('process.wallHot', 9, SRC.USER_INPUT, CONF.USER_CONFIRMED);
      proj.clearStlBoundData();
      assert(proj.getV('process.mcHotspot') === 18, 'USER_INPUT mcHotspot 应保留');
      assert(proj.getV('process.wallHot') === 9, 'USER_INPUT wallHot 应保留');
    },
  },
  {
    name: '299-N6 源头守卫：NO_HOTSPOT 分支不再写自动兜底，状态切换清旧自动 Mc',
    fn: () => {
      const dc = readFileSync(join(__dirname, '..', 'js', 'views', 'designCenter.js'), 'utf8');
      // NO_HOTSPOT 的自动 Mc 显示必须返回 blocked + value:null（而不是 wallHot 值）
      assert(/hsStatus === 'NO_HOTSPOT'/.test(dc), 'mcAutoInfo 应有 NO_HOTSPOT 分支');
      assert(/return \{[\s\S]{0,300}?value: null[\s\S]{0,300}?blocked: true[\s\S]{0,300}?noHotspot: true/.test(dc),
        'NO_HOTSPOT 的 mcAutoInfo 应返回空值 + blocked');
      // 状态离开 ok 时清理自动 mcHotspot（保留用户来源）
      assert(/process\.mcHotspot', 0, SRC\.DEFAULT, CONF\.LOW/.test(dc),
        'writeHotspotsToProject 应把旧自动 mcHotspot 归零');
      assert(/process\.hsPick', \[\], SRC\.DEFAULT, CONF\.LOW/.test(dc),
        '无热结项时应清理旧 hsPick');
      // 参数面板不再用 wallHot 作为 NO_HOTSPOT 的 placeholder
      assert(/noHotspot/.test(dc), 'Mc 输入应识别 noHotspot，避免显示旧自动占位值');
    },
  },
];
