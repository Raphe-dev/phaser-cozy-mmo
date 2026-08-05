/**
 * In-world level-up fanfare (particles + ring + DOM float text).
 * Triggered from EventBus `skill-level-up` on gameplay scenes.
 */
import { floatText } from './WorldText.js';
import { SKILL_META } from '@shared/constants/skills.js';

const PARTICLE_KEY = 'fx_levelup_spark';

function ensureTexture(scene) {
  if (scene.textures.exists(PARTICLE_KEY)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffe066, 1);
  g.fillCircle(3, 3, 3);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(3, 3, 1.2);
  g.generateTexture(PARTICLE_KEY, 6, 6);
  g.destroy();
}

/**
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {{ skill?: string, newLevel?: number }} [payload]
 */
export function playLevelUpFx(scene, x, y, payload = {}) {
  if (!scene?.add) return;

  ensureTexture(scene);

  const skill = payload.skill ?? 'global';
  const lvl   = payload.newLevel ?? '?';
  const name  = skill === 'global'
    ? 'Character'
    : (SKILL_META[skill]?.label ?? skill);
  const icon  = skill === 'global' ? '✨' : (SKILL_META[skill]?.icon ?? '✨');

  // Expanding gold ring
  const ring = scene.add.circle(x, y, 6, 0xffd700, 0.0)
    .setStrokeStyle(2, 0xffe066, 0.95)
    .setDepth(y + 40);
  scene.tweens.add({
    targets: ring,
    scale: 4.5,
    alpha: 0,
    duration: 700,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });

  // Soft radial flash
  const flash = scene.add.circle(x, y, 18, 0xfff3a0, 0.45).setDepth(y + 39);
  scene.tweens.add({
    targets: flash,
    alpha: 0,
    scale: 2.2,
    duration: 420,
    ease: 'Quad.easeOut',
    onComplete: () => flash.destroy(),
  });

  // Sparkle burst
  try {
    const emitter = scene.add.particles(x, y, PARTICLE_KEY, {
      speed: { min: 40, max: 110 },
      angle: { min: 0, max: 360 },
      lifespan: { min: 350, max: 700 },
      scale: { start: 1.2, end: 0 },
      alpha: { start: 1, end: 0 },
      gravityY: 40,
      quantity: 14,
      emitting: false,
    });
    emitter.setDepth(y + 41);
    emitter.explode(18);
    scene.time.delayedCall(800, () => {
      try { emitter.destroy(); } catch (_) { /* scene torn down */ }
    });
  } catch (_) {
    // particles optional if API differs
  }

  // Crisp DOM float (pixelArt-safe)
  floatText(scene, x, y - 20, `${icon} ${name} Lv ${lvl}!`, {
    color: '#ffe066',
    rise: 52,
    duration: 1600,
  });
}
