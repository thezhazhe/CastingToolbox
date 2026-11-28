// ============================================================
// 268.txt · A 冒口界面精简 + B 设计中心热节显示开关
// 只锁 UI/显示层；不改公式/数据/热节算法。
// ============================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, '..', p), 'utf8');
const assert = (c, m) => { if (!c) throw new Error(m); };

export const tests = [
  {
    name: '268-A1 颈卡只保留 M_F/建议范围；诊断与开发说明从普通界面移除',
    fn: () => {
      const ref = read('js/views/riserReference.js');
      assert(ref.includes("tr('建议取整范围')") || ref.includes("tr('建议取整 b')"), '建议取整范围必须保留');
      assert(ref.includes("tr('当前冒口模数 M_F')"), '当前 M_F 必须保留');
      for (const old of ['回算实际 M_N', '上限取整后超出', '颈模数参考范围 M_N', '不写入 CastingProject',
        '单侧经验参考', 'Pellini 4.5T']) {
        assert(!ref.includes(old), `普通界面残留：${old}`);
      }
      assert(ref.includes('经验参考，需结合材料、连接和工艺复核。'), '必须保留简短经验提醒');
      assert(ref.includes('无法计算：缺少冒口有效模数') && ref.includes('无法计算：请输入有效'), '必要输入错误提示必须保留');
      assert(ref.includes("tr('板状参考 2s')") && ref.includes("tr('杆状参考 1.2s')"), '补缩距离结果必须保留');
      assert(ref.includes('data-ref-wall') && ref.includes('calcFeedingReference({ wallThickness: wall.value })'), '补缩壁厚输入仍须工作');
    },
  },
  {
    name: '268-A2 两个入口共用同一精简实现，未改公式/计算',
    fn: () => {
      const rc = read('js/views/resultsCenter.js');
      const rv = read('js/views/riserView.js');
      const ref = read('js/views/riserReference.js');
      assert(rc.includes("from './riserReference.js'") && rv.includes("from './riserReference.js'"), '两入口必须共用');
      assert(rc.includes('renderRiserReferenceCards({ modulus: it.Mr_act') && rv.includes('renderRiserReferenceCards({ modulus: r.Mr_act'), 'M_F 仍取 Mr_act');
      assert(!/proj\.set\([^)]*wall/.test(ref), '参考卡不得写项目');
      const riser = read('calcs/riser.js');
      assert(riser.includes('MODULUS_TARGET_RATIO = 1.2'), '不得修改 1.2 模数规则');
    },
  },
  {
    name: '268-B1 ModelView3D：隐藏只控制 hsGroup，保留数据/拾取保护/重建状态',
    fn: () => {
      const mv = read('js/views/components/modelView3D.js');
      assert(mv.includes('this.hotspotsVisible = true'), '默认显示状态必须为 true');
      assert(mv.includes('setHotspotsVisible(visible)') && mv.includes('this.hsGroup.visible = this.hotspotsVisible'), '必须只切换 hsGroup');
      assert(mv.includes('this.hsGroup.visible = this.hotspotsVisible !== false') && mv.includes('this.hotspotsVisible = !!visible'), 'setHotspots 重建后必须保持开关状态');
      assert(mv.includes('if (!this.hsGroup?.visible || this.hotspotsVisible === false) return;'), '隐藏热节时 pick 必须跳过 Raycaster');
      assert(!/hotspots\s*=\s*\[\]/.test(mv.slice(mv.indexOf('setHotspotsVisible'), mv.indexOf('setHotspotsVisible') + 500)), '隐藏不得清空数据');
    },
  },
  {
    name: '268-B2 只在设计中心加开关；检验中心/独立冒口计算器不加',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      const ins = read('js/views/inspectionCenter.js');
      const rv = read('js/views/riserView.js');
      assert(dc.includes('id="dc_showHotspots"') && dc.includes("tr('显示热节')"), '设计中心必须有显示热节复选框');
      assert(dc.includes("hsToggle.addEventListener('change'") && dc.includes('state.view3d?.setHotspotsVisible'), '复选框必须只控制显示接口');
      assert(!ins.includes('dc_showHotspots') && !ins.includes('显示热节'), '检验中心不得增加开关');
      assert(!rv.includes('dc_showHotspots') && !rv.includes('显示热节'), '独立冒口计算器不得增加开关');
      assert(dc.includes('hsToggle.checked = state.showHotspots !== false'), '重建视图后复选框须与状态一致');
    },
  },
  {
    name: '268-B3 不透明滑杆/不改热节数据/不影响产品拾取链路',
    fn: () => {
      const dc = read('js/views/designCenter.js');
      const mv = read('js/views/components/modelView3D.js');
      assert(!/opacity.*滑杆|range.*opacity|透明度滑杆/.test(dc), '不得增加透明度滑杆');
      assert(!/setHotspotsVisible[\s\S]{0,400}hotspots\s*=\s*\[\]/.test(mv), '隐藏不得清空热节数组');
      assert(mv.includes('pickMesh(e)') && mv.includes('markerMeshes'), '产品网格拾取与 marker 拾取仍分离');
    },
  },
];
