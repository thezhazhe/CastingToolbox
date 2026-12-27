// ============================================================
// 任务 348 / 349（显示尺寸）：热节可视化尺寸专项回归测试
// 覆盖：包围盒对角线比例半径、屏幕像素夹紧、标签像素尺寸、光晕/材质约束、
//       ModelView3D 接入点与"不改计算数据"不变量。
// 用法: node tests/phase349_test.mjs 或 node tests/runner.mjs phase349
// ============================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  DISPLAY_DEFAULTS, displayRadiusFor, clampCorePixelRadius, labelPixelsFor,
  regionEqRadius, modelDiagonalOf,
} from '../js/engine/hotspotDisplay.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const fitPxAtH = (radius, diag, H = 600, fovDeg = 40) =>
  radius / (diag * 1.19 * Math.tan(fovDeg * Math.PI / 360)) * (H / 2);

export const tests = [
  {
    name: 'D1 对角线比例半径：四类模型 + 大等比例件均在上下限内，适配视图核心半径约 15~18px',
    fn: () => {
      const cases = [
        // 名称, bounds, region volume mm³, 期望边界/比例
        ['small 40×20×6.8', { size: [40, 20, 6.8], diagonal: 45.235 }, 576.3535, 'max'],
        ['medium 400×200×68', { diagonal: 452.354 }, 505197, 'max'],
        ['large thin 1990×997×92', { diagonal: 2227.77 }, 1278130.1, 'belowMax'],
        ['tall aspect 120×120×180', { diagonal: 247.386 }, 85760, 'max'],
        ['large iso 2000×1000×340', { diagonal: 2261.769 }, 63149625, 'max'],
      ];
      for (const [name, bounds, vol, mode] of cases) {
        const diag = modelDiagonalOf(bounds);
        const hs = { mc: 10, regionVolumeMm3: vol };
        const before = JSON.stringify(hs);
        const d = displayRadiusFor(hs, bounds);
        assert(JSON.stringify(hs) === before, `${name}: displayRadiusFor 不得修改 hs`);
        assert(close(d.minR, diag * 0.004, 1e-9), `${name}: minR 应为 diag×0.004`);
        assert(close(d.maxR, diag * 0.022, 1e-9), `${name}: maxR 应为 diag×0.022`);
        assert(d.radius >= d.minR - 1e-9 && d.radius <= d.maxR + 1e-9, `${name}: radius 越界 ${d.radius}`);
        if (mode === 'max') assert(close(d.radius, d.maxR, 1e-9), `${name}: 应封顶 maxR，实际 ${d.radius}`);
        else {
          assert(d.radius < d.maxR && d.radius > d.minR, `${name}: 应落在上下限之间，实际 ${d.radius}`);
          assert(close(d.radius, 0.7 * regionEqRadius(vol), 1e-6), `${name}: 应为 k×r_eq`);
        }
        // 适配视图（fit 相机 1.19×diag, fov40, H=600）核心半径应可辨且不遮挡
        const px = fitPxAtH(d.radius, diag, 600);
        assert(px >= 12 && px <= 18, `${name}: 适配核心半径应约 12~18px，实际 ${px.toFixed(2)}px`);
      }
      // 小模型：最大显示半径必须小于最小包围盒边（不再出现旧 maxR=8mm > minSize=6.8mm）
      const small = displayRadiusFor({ mc: 10, regionVolumeMm3: 576.3535 }, { diagonal: 45.235 });
      assert(close(small.maxR, 0.995, 0.002) && small.maxR < 6.8, `小模型 maxR 应<6.8mm，实际 ${small.maxR}`);
      // 大薄件：显示半径应明显大于旧 minSize×0.25=23mm（可见性改善）
      const bigThin = displayRadiusFor({ mc: 14, regionVolumeMm3: 1278130.1 }, { diagonal: 2227.77 });
      assert(bigThin.radius > 40, `大薄件显示半径应>40mm，实际 ${bigThin.radius}`);
    },
  },
  {
    name: 'D2 小热结/大热结仍受上下限约束；无体积 mc 兜底；无效尺度不产生 NaN',
    fn: () => {
      const small = displayRadiusFor({ mc: 2, regionVolumeCm3: 0.1 }, 1000);
      assert(close(small.radius, 4, 1e-9), `小热结应抬到 minR=4，实际 ${small.radius}`);
      const big = displayRadiusFor({ mc: 100, regionVolumeCm3: 1e6 }, 10000);
      assert(close(big.radius, 220, 1e-9), `大热结应封顶 maxR=220，实际 ${big.radius}`);
      const noVol = displayRadiusFor({ mc: 12 }, 1000);
      assert(close(noVol.radius, 8.4, 1e-9), `mc 兜底应=0.7×12=8.4，实际 ${noVol.radius}`);
      const invalid = displayRadiusFor({ mc: 5 }, null);
      assert(Number.isFinite(invalid.radius) && invalid.radius > 0, '无效模型尺度不得产生 NaN/0');
      assert(modelDiagonalOf({ size: [3, 4, 12] }) === 13, 'size 数组应按三分量求对角线');
    },
  },
  {
    name: 'D3 屏幕像素夹紧：核心球屏幕半径限制在 [6, 20]px，并给出世界 scale',
    fn: () => {
      assert(DISPLAY_DEFAULTS.coreMinPx === 6 && DISPLAY_DEFAULTS.coreMaxPx === 20, '像素夹紧默认 6~20px');
      const mid = clampCorePixelRadius(15);
      assert(close(mid.radiusPx, 15, 1e-9) && close(mid.scale, 1, 1e-9) && mid.clamped === false, '中间值不变');
      const big = clampCorePixelRadius(30);
      assert(close(big.radiusPx, 20, 1e-9) && close(big.scale, 20 / 30, 1e-9) && big.clamped === true, '放大应封顶 20px');
      const small = clampCorePixelRadius(3);
      assert(close(small.radiusPx, 6, 1e-9) && close(small.scale, 2, 1e-9) && small.clamped === true, '缩小应保底 6px');
      const zero = clampCorePixelRadius(0);
      assert(zero.radiusPx === 0 && zero.scale === 1 && zero.clamped === false, '0 像素不产生 NaN');
    },
  },
  {
    name: 'D4 标签像素尺寸：按核心屏幕半径给宽，夹在 [34, 46]px，高宽比 2:1，不与核心球脱节',
    fn: () => {
      const atFit = labelPixelsFor(16.5);
      assert(close(atFit.widthPx, 42.9, 0.01) && close(atFit.heightPx, 21.45, 0.01), `适配标签应≈42.9×21.45，实际 ${atFit.widthPx}×${atFit.heightPx}`);
      assert(close(atFit.heightPx / atFit.widthPx, 0.5, 1e-9), '高宽比应为 0.5（canvas 96×48）');
      const far = labelPixelsFor(3);
      assert(close(far.widthPx, 34, 1e-9) && close(far.heightPx, 17, 1e-9), `远距标签应保底 34×17，实际 ${far.widthPx}×${far.heightPx}`);
      const near = labelPixelsFor(30);
      assert(close(near.widthPx, 46, 1e-9) && close(near.heightPx, 23, 1e-9), `近距标签应封顶 46×23，实际 ${near.widthPx}×${near.heightPx}`);
      // 标签宽度约为核心直径的 1.1~1.5 倍（适配视图），不会远大于核心/模型
      assert(atFit.widthPx / (16.5 * 2) >= 1.0 && atFit.widthPx / (16.5 * 2) <= 1.6, '标签/核心直径比例应合理');
      assert(DISPLAY_DEFAULTS.labelGapPx >= 0, '标签与核心之间应有非负间隙');
    },
  },
  {
    name: 'D5 光晕/材质默认收紧：haloScale≤1.4、opacity≤0.22，无旧绝对 mm 地板参数',
    fn: () => {
      assert(close(DISPLAY_DEFAULTS.haloScale, 1.4, 1e-9), 'haloScale 应为 1.4（原 1.6）');
      assert(DISPLAY_DEFAULTS.haloOpacity <= 0.22 + 1e-9, 'haloOpacity 应≤0.22（原 0.28）');
      assert(DISPLAY_DEFAULTS.minRadiusAbs === undefined && DISPLAY_DEFAULTS.maxRadiusAbs === undefined, '旧绝对地板参数应移除');
      assert(DISPLAY_DEFAULTS.minRadiusRatio === undefined && DISPLAY_DEFAULTS.maxRadiusRatio === undefined, '旧 minSize 比例参数应移除');
    },
  },
  {
    name: 'D6 ModelView3D 接入契约：包围盒对角线、已有相机 change/resize 同步、depthTest 保持 false',
    fn: () => {
      const mv = readFileSync(path.join(ROOT, 'js/views/components/modelView3D.js'), 'utf8');
      assert(mv.includes("const modelScale = this.bounds?.diagonal"), '必须使用包围盒对角线作为尺度基准');
      assert(!mv.includes('displayRadiusFor(hs, minSize)'), '不得再用 minSize 作为唯一尺寸基准');
      assert(mv.includes("controls.addEventListener('change', () => { this._needsRender = true; this._syncHotspotDisplayScale(); })"), '相机缩放/旋转应复用已有 change 事件同步');
      assert(/resize\(\)[\s\S]{0,600}_syncHotspotDisplayScale\(\)/.test(mv), 'resize 后应同步显示尺寸');
      assert(/setHotspots\(hsList\)[\s\S]*_syncHotspotDisplayScale\(\)/.test(mv), 'setHotspots/模型重新载入后应同步显示尺寸');
      // 光晕 depthWrite:false、FrontSide；核心/光晕/标签保持 depthTest:false（内部热节可见）
      assert(/depthTest: false, depthWrite: false, side: THREE\.FrontSide/.test(mv), '光晕应 depthWrite:false + 单面');
      assert(/SpriteMaterial\(\{ map: tex, depthTest: false, depthWrite: false, transparent: true \}\)/.test(mv), '标签应 depthTest:false + depthWrite:false');
      // 不新增 extra 监听器：controls 的 change 监听仍只有一处（matchMedia 的 change 不算）
      assert((mv.match(/controls\.addEventListener\('change'/g) || []).length === 1, '不得新增额外的相机 change 监听器');
    },
  },
];
