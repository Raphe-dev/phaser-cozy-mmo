/**
 * World / floating labels for a pixelArt Phaser game.
 *
 * IMPORTANT: `render.pixelArt: true` forces nearest-neighbour sampling on the
 * whole canvas, so Phaser Text objects always look chunky no matter how high
 * you set `resolution`. Transient loot/damage numbers therefore go through
 * the DOM (EventBus → FloatingTextLayer.vue) where system fonts stay crisp.
 *
 * makeWorldText() remains for persistent in-world labels (name tags, cast bar)
 * where embedding in the scene graph is required.
 */
import * as Phaser from 'phaser';
import { EventBus } from './EventBus.js';

const DEFAULTS = {
  fontFamily: 'Arial, Helvetica, sans-serif',
  fontSize: 12,
  fontStyle: 'bold',
  color: '#ffffff',
  stroke: '#000000',
  strokeThickness: 4,
  resolution: 8,
};

/**
 * Convert a world-space point to CSS pixels relative to the game canvas.
 * Works with a following camera + RESIZE scale mode (fullscreen canvas).
 */
export function worldToScreen(scene, worldX, worldY) {
  const cam = scene?.cameras?.main;
  if (!cam) return { x: worldX, y: worldY };

  // worldView is the axis-aligned world rect currently visible
  const x = (worldX - cam.worldView.x) * cam.zoom;
  const y = (worldY - cam.worldView.y) * cam.zoom;

  // If the canvas is letterboxed inside the window, offset by its DOM rect
  const canvas = scene.game?.canvas;
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    // Map camera viewport pixels → client pixels (handles device scaling)
    const scaleX = rect.width / cam.width;
    const scaleY = rect.height / cam.height;
    return {
      x: rect.left + x * scaleX,
      y: rect.top + y * scaleY,
    };
  }
  return { x, y };
}

/**
 * Persistent Phaser text (name tags, cast labels). Prefer DOM floatText for
 * temporary combat/loot popups.
 */
export function makeWorldText(scene, x, y, message, opts = {}) {
  const {
    fontFamily = DEFAULTS.fontFamily,
    fontSize = DEFAULTS.fontSize,
    fontStyle = DEFAULTS.fontStyle,
    color = DEFAULTS.color,
    stroke = DEFAULTS.stroke,
    strokeThickness = DEFAULTS.strokeThickness,
    resolution = DEFAULTS.resolution,
    originX = 0.5,
    originY = 0.5,
    depth = 5000,
    align = 'center',
  } = opts;

  const txt = scene.add.text(x, y, message, {
    fontFamily,
    fontSize: `${fontSize}px`,
    fontStyle,
    color,
    stroke,
    strokeThickness,
    resolution,
    align,
  }).setOrigin(originX, originY).setDepth(depth);

  // Best-effort: soften the text atlas (may still look chunky under pixelArt)
  const applyLinear = () => {
    if (txt.texture?.setFilter) {
      txt.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  };
  applyLinear();
  // Phaser regenerates the texture on first render — re-apply next frame
  scene.time?.delayedCall?.(0, applyLinear);

  return txt;
}

/**
 * Rising fade combat/loot text via crisp DOM overlay (not Phaser canvas).
 *
 * @param {Phaser.Scene} scene
 * @param {number} worldX
 * @param {number} worldY
 * @param {string} message
 * @param {object} [opts]
 */
export function floatText(scene, worldX, worldY, message, opts = {}) {
  const {
    color = '#ffffff',
    rise = 40,        // CSS px travel
    duration = 1100,  // ms
  } = opts;

  const { x, y } = worldToScreen(scene, worldX, worldY);

  EventBus.emit('float-text', {
    x,
    y,
    message,
    color,
    rise,
    duration,
  });

  return null; // no Phaser object to manage
}
