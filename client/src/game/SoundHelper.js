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
    }
  } catch (_) {
    // Sound not loaded — skip gracefully
  }
}

