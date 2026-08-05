/**
 * Footstep dust (dry) and splash (wet weather) under the local player.
 */
import * as Phaser from 'phaser';
import { atmosphere } from './atmosphereState.js';
import { isWetWeather } from '@shared/constants/weather.js';

const STEP_MS = 280;

function ensureTextures(scene) {
  if (!scene.textures.exists('fx_dust')) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    for (let i = 3; i >= 1; i--) {
      g.fillStyle(0xc4a574, 0.2 * i);
      g.fillCircle(4, 4, i + 0.5);
    }
    g.generateTexture('fx_dust', 8, 8);
    g.destroy();
  }
  if (!scene.textures.exists('fx_splash')) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    for (let i = 3; i >= 1; i--) {
      g.fillStyle(0xa8d0e8, 0.22 * i);
      g.fillCircle(4, 4, i + 0.5);
    }
    g.generateTexture('fx_splash', 8, 8);
    g.destroy();
  }
}

/**
 * Lightweight per-player footstep FX.
 */
export class FootstepFx {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this._accum = 0;
    this._active = true;
    ensureTextures(scene);

    this._dust = scene.add.particles(0, 0, 'fx_dust', {
      lifespan: { min: 280, max: 480 },
      speedX: { min: -18, max: 18 },
      speedY: { min: -22, max: -6 },
      scale: { start: 0.7, end: 0.1 },
      alpha: { start: 0.35, end: 0 },
      quantity: 2,
      emitting: false,
      blendMode: 'NORMAL',
      tint: [0xc4a574, 0xb89868, 0xd0b080],
    }).setDepth(2);

    this._splash = scene.add.particles(0, 0, 'fx_splash', {
      lifespan: { min: 220, max: 400 },
      speedX: { min: -28, max: 28 },
      speedY: { min: -40, max: -12 },
      scale: { start: 0.55, end: 0.15 },
      alpha: { start: 0.4, end: 0 },
      quantity: 3,
      emitting: false,
      blendMode: 'ADD',
      tint: [0xb0d8f0, 0xd0ecff],
    }).setDepth(3);
  }

  /**
   * @param {number} delta
   * @param {boolean} moving
   * @param {number} x world
   * @param {number} y world (feet)
   */
  update(delta, moving, x, y) {
    if (!this._active) return;
    if (!moving) {
      this._accum = 0;
      return;
    }
    this._accum += delta;
    if (this._accum < STEP_MS) return;
    this._accum = 0;
    this._burst(x, y);
  }

  _burst(x, y) {
    const wet = isWetWeather(atmosphere.weather);
    const emitter = wet ? this._splash : this._dust;
    if (!emitter) return;
    // Feet are slightly below container origin (origin at feet for sprites, but
    // container origin is center of container — sprites origin 0.5,1 so feet ≈ y).
    emitter.emitParticleAt(x + Phaser.Math.Between(-3, 3), y - 1, wet ? 3 : 2);
  }

  destroy() {
    this._active = false;
    this._dust?.destroy();
    this._splash?.destroy();
    this._dust = this._splash = null;
  }
}
