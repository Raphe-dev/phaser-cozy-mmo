/**
 * Graceful sound playback — silently skips if the audio key was not loaded.
 * This lets the game run without audio assets while they are being added.
 *
 * @param {Phaser.Scene} scene
 * @param {string}       key
 * @param {object}       [config]  e.g. { volume: 0.5 }
 */
export function playSound(scene, key, config = {}) {
  try {
    if (scene?.cache?.audio?.exists(key)) {
      scene.sound.play(key, config);
      return true;
    }
  } catch (_) {
    // Sound not loaded — skip gracefully
  }
  return false;
}

/** Short procedural blip via Web Audio (no asset file required). */
function synthBlip(freq = 880, duration = 0.06, type = 'sine', volume = 0.12) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!synthBlip._ctx) synthBlip._ctx = new Ctx();
    const ctx = synthBlip._ctx;
    if (ctx.state === 'suspended') ctx.resume?.();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (_) { /* audio blocked */ }
}

/** Loot appears on ground — soft pop. */
export function playLootPop(scene, { chip = false } = {}) {
  if (playSound(scene, 'sfx_loot_pop', { volume: 0.45 })) return;
  // Procedural fallback: bright plink (chips slightly higher)
  synthBlip(chip ? 1200 : 880, 0.07, 'triangle', 0.1);
}

/** Magnet vacuum into bag — soft tick. */
export function playLootTick(scene) {
  if (playSound(scene, 'sfx_loot_tick', { volume: 0.35 })) return;
  const f = 700 + Math.random() * 200;
  synthBlip(f, 0.045, 'sine', 0.08);
}

