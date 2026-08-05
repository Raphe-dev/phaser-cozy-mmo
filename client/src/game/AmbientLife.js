/**
 * Sparse ambient life: fireflies at clear night.
 * Kept separate from weather rain/clouds so profiles stay simple.
 */
import * as Phaser from 'phaser';
import { atmosphere } from './atmosphereState.js';

const WORLD_PX = 512;

export class AmbientLife {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this._active = true;
    this._ensureTextures();

    this._fireflies = scene.add.particles(0, 0, 'fx_firefly', {
      x: { min: 16, max: WORLD_PX - 16 },
      y: { min: 16, max: WORLD_PX - 16 },
      speedX: { min: -12, max: 12 },
      speedY: { min: -10, max: 10 },
      lifespan: { min: 2800, max: 5200 },
      scale: { start: 0.45, end: 0.15 },
      alpha: {
        onEmit: () => 0,
        onUpdate: (_p, _k, t) => Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 0.55,
      },
      quantity: 1,
      frequency: 700,
      blendMode: 'ADD',
      tint: [0xd8ff90, 0xffffa0, 0xc0ff80],
      emitting: false,
    });
    this._fireflies.setScrollFactor(1).setDepth(4);
  }

  _ensureTextures() {
    if (this.scene.textures.exists('fx_firefly')) return;
    const g = this.scene.make.graphics({ x: 0, y: 0, add: false });
    for (let i = 3; i >= 1; i--) {
      g.fillStyle(0xd0ff80, 0.25 * i);
      g.fillCircle(4, 4, i + 0.8);
    }
    g.fillStyle(0xffffcc, 0.9);
    g.fillCircle(4, 4, 1.2);
    g.generateTexture('fx_firefly', 8, 8);
    g.destroy();
  }

  /**
   * @param {number} timeOfDay
   */
  update(timeOfDay) {
    if (!this._active || !this._fireflies) return;
    const tod = ((Number(timeOfDay) % 1) + 1) % 1;
    const night = tod >= 0.82 || tod < 0.18;
    // Clear night only — no fireflies in rain/storm/clouds.
    const on = night && atmosphere.weather === 'sunny';
    if (on) {
      this._fireflies.emitting = true;
    } else {
      this._fireflies.emitting = false;
      try { this._fireflies.killAll(); } catch { /* ok */ }
    }
  }

  destroy() {
    this._active = false;
    try { this._fireflies?.killAll(); } catch { /* ok */ }
    this._fireflies?.destroy();
    this._fireflies = null;
  }
}
