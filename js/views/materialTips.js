// ============================================================
// 工艺设计中心 · 材料提示卡片（PHASE V2.1-P1）
// 纯展示：只根据材料与已检出热点数据决定是否显示；不参与计算。
// ============================================================
import { t } from '../i18n/index.js';

export const DUCTILE_MC_LIMIT_MM = 4.8;

/** 已检出热点的最大 Mc（mm）；无有效数据返回 null。 */
export function maxDetectedHotspotMc(items) {
  const vals = (Array.isArray(items) ? items : [])
    .map(h => Number(h && h.mc))
    .filter(v => Number.isFinite(v) && v > 0);
  return vals.length ? Math.max(...vals) : null;
}

/** 卡片类型：gray / ductile / null。球铁必须同时有 ok 状态与有效最大 Mc。 */
export function materialTipState(family, status, items) {
  if (family === '灰铁') return { kind: 'gray', maxMc: maxDetectedHotspotMc(items) };
  if (family !== '球铁' || status !== 'ok') return { kind: null, maxMc: null };
  const maxMc = maxDetectedHotspotMc(items);
  if (maxMc == null || maxMc > DUCTILE_MC_LIMIT_MM + 1e-9) return { kind: null, maxMc };
  return { kind: 'ductile', maxMc };
}

/**
 * PHASE188-B：分析条件区只保留球铁条件卡。
 * 灰铁知识提示已移到冒口结果区（见 grayIronRiserTipHtml），避免同一信息两处显示。
 */
export function conditionMaterialTipHtml(family, status, items) {
  const s = materialTipState(family, status, items);
  return s.kind === 'ductile' ? materialTipHtml(family, status, items) : '';
}

/** PHASE188-B：冒口结果区的灰铁提示；只复用 gray 判断与同一文案，不输出球铁条件卡。 */
export function grayIronRiserTipHtml(family, status, items) {
  const s = materialTipState(family, status, items);
  return s.kind === 'gray' ? materialTipHtml(family, status, items) : '';
}

/** 材料提示卡片的 HTML；无适用提示时返回空字符串。 */
export function materialTipHtml(family, status, items) {
  const s = materialTipState(family, status, items);
  if (!s.kind) return '';
  if (s.kind === 'gray') {
    return `<div class="dc-material-tip" data-material-tip data-tip-kind="gray" role="note">
      <div class="dc-material-tip-title">🧊 ${t('灰铸铁提示')}</div>
      <p>${t('灰铸铁凝固过程中会产生石墨化膨胀，在一定条件下可以补偿凝固收缩。因此，部分灰铁铸件可以减少冒口，甚至采用无冒口工艺。是否需要设置冒口，请结合铸件结构和实际生产条件综合判断。')}</p>
    </div>`;
  }
  return `<div class="dc-material-tip" data-material-tip data-tip-kind="ductile" role="note">
    <div class="dc-material-tip-title">🧊 ${t('球墨铸铁提示')}</div>
    <p>${t('部分小型薄壁球铁铸件在特定工艺条件下，可以利用浇注系统进行补缩，减少冒口设置。相关研究中存在约 4.8 mm 模数条件下的应用案例，但不能作为通用判断标准，请结合实际工艺条件综合判断。')}</p>
    <div class="dc-material-tip-meta">${t('当前检出最大热点 Mc')}：${s.maxMc.toFixed(1)} mm（${t('研究案例条件，不是标准')}）</div>
  </div>`;
}
