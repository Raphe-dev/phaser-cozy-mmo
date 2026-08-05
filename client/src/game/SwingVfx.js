/**
 * Shared attack swipe arc (local + remote players).
 * Drawn as a growing trail polyline near the torso.
 */
import { PLAYER_SCALE } from './visualConfig.js';

/**
 * @param {Phaser.Scene} scene
 * @param {number} originX  player feet world X
 * @param {number} originY  player feet world Y
 * @param {{ target?: {x:number,y:number}|null, dir?: string }} [opts]
 */
export function playSwingVfx(scene, originX, originY, opts = {}) {
  if (!scene?.add) return;

  const { target = null, dir = 'right' } = opts;
  const cx = originX;
  const cy = originY - 16 * PLAYER_SCALE;
  const r = 13;
  const half = 0.9;

  let mid;
  if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) {
    mid = Math.atan2(target.y - cy, target.x - cx);
  } else {
    mid = dir === 'left' ? Math.PI : 0;
  }

  const start = mid - half;
  const end   = mid + half;
  const steps = 16;
  const angles = [];
  for (let i = 0; i <= steps; i++) {
    angles.push(start + (end - start) * (i / steps));
  }

  const g = scene.add.graphics().setDepth(originY + 4);
  const proxy = { p: 0 };

  scene.tweens.add({
    targets: proxy,
    p: 1,
    duration: 63,
    ease: 'Cubic.easeOut',
    onUpdate: () => {
      g.clear();
      const count = Math.max(2, Math.floor(proxy.p * steps) + 1);
      for (let i = 1; i < count; i++) {
        const trail = i / count;
        const a0 = angles[i - 1];
        const a1 = angles[i];
        const x0 = cx + Math.cos(a0) * r;
        const y0 = cy + Math.sin(a0) * r;
        const x1 = cx + Math.cos(a1) * r;
        const y1 = cy + Math.sin(a1) * r;
        const alpha = 0.12 + 0.88 * trail;
        const width = 1.2 + 2.2 * trail;

        g.lineStyle(width + 3.5, 0xaaddff, alpha * 0.28);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.strokePath();

        g.lineStyle(width, 0xffffff, alpha);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.strokePath();
      }
    },
    onComplete: () => {
      scene.tweens.add({
        targets: g,
        alpha: 0,
        duration: 45,
        ease: 'Quad.easeIn',
        onComplete: () => g.destroy(),
      });
    },
  });
}
