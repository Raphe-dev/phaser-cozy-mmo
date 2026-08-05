/**
 * Gentle prop sway driven by global wind (atmosphere.wind).
 * Register trees/scarecrows; call update each frame; clear on scene shutdown.
 */
import { atmosphere } from './atmosphereState.js';

/** @type {{ sprite: any, baseRot: number, phase: number, amp: number, scene: any }[]} */
const _entries = [];

/**
 * @param {Phaser.GameObjects.Image|Phaser.GameObjects.Sprite} sprite
 * @param {{ amp?: number }} [opts]  max sway radians at full wind (default ~0.04)
 */
export function registerWindSway(sprite, opts = {}) {
  if (!sprite) return sprite;
  _entries.push({
    sprite,
    baseRot: sprite.rotation || 0,
    phase: Math.random() * Math.PI * 2,
    amp: opts.amp ?? 0.045,
    scene: sprite.scene,
  });
  return sprite;
}

/**
 * @param {Phaser.Scene} [scene]  if given, only update entries for that scene
 * @param {number} delta
 */
export function updateWindSway(scene, delta) {
  const wind = Number(atmosphere.wind) || 0;
  const mag = Math.min(1.2, Math.abs(wind));
  const dir = wind >= 0 ? 1 : -1;
  const dt = Math.min(0.05, (delta || 16) / 1000);

  for (let i = _entries.length - 1; i >= 0; i--) {
    const e = _entries[i];
    if (!e.sprite?.active || (scene && e.scene !== scene)) {
      if (!e.sprite?.active) _entries.splice(i, 1);
      continue;
    }
    if (scene && e.scene !== scene) continue;

    // Idle micro-sway + wind lean
    e.phase += dt * (1.1 + mag * 1.8);
    const flutter = Math.sin(e.phase) * e.amp * (0.25 + mag * 0.9);
    const lean = dir * mag * e.amp * 0.85;
    e.sprite.setRotation(e.baseRot + lean + flutter);
  }
}

/** Remove all sway entries for a scene (call from shutdown). */
export function clearWindSway(scene) {
  for (let i = _entries.length - 1; i >= 0; i--) {
    if (!scene || _entries[i].scene === scene) _entries.splice(i, 1);
  }
}
