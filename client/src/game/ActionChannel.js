/**
 * Client-side cast / channel for timed world actions (harvest, till, gather…).
 * Completes → callback sends the Colyseus message. Move or damage cancels.
 *
 * Label + progress bar are drawn in the DOM (CastLabel.vue) so pixelArt
 * nearest-neighbour does not destroy readability.
 */
import { EventBus } from './EventBus.js';
import { ACTION_CAST, castDurationMs } from '@shared/constants/actions.js';
import { worldToScreen } from './WorldText.js';

// Default: cancel if player walks away a bit
const MOVE_CANCEL_PX = 8;
// Gather multi-hit: tree solid micro-slides must not kill the loop
const GATHER_MOVE_CANCEL_PX = 28;

export class ActionChannel {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this._scene = scene;
    this._cast  = null;
    this._dead  = false;
    this._onDamaged = () => {
      if (this._dead) return;
      this.cancel('damage');
    };
    EventBus.on('player-damaged', this._onDamaged);
  }

  get busy() { return this._cast !== null; }
  get alive() { return !this._dead; }

  /**
   * @param {object} opts
   * @param {string} opts.type
   * @param {() => void} opts.onComplete
   * @param {() => boolean} [opts.stillValid]
   * @param {() => void} [opts.onCancel]
   * @param {number} [opts.level]
   * @param {string} [opts.toolId]
   * @param {string} [opts.label]
   * @param {{ x: number, y: number }} opts.origin
   * @param {boolean} [opts.cancelOnMove] override ACTION_CAST default
   * @param {number} [opts.moveCancelPx] custom move threshold
   */
  start(opts) {
    if (this._dead) return false;
    const def = ACTION_CAST[opts.type];
    if (!def) return false;
    if (this._cast) return false;

    const duration = castDurationMs(opts.type, {
      level:  opts.level,
      toolId: opts.toolId,
    });

    const cancelOnMove = opts.cancelOnMove !== undefined
      ? !!opts.cancelOnMove
      : def.cancelOnMove !== false;

    // Gather needs a looser threshold (tree collision) unless overridden
    let moveCancelPx = opts.moveCancelPx;
    if (moveCancelPx == null) {
      moveCancelPx = opts.type === 'gather' ? GATHER_MOVE_CANCEL_PX : MOVE_CANCEL_PX;
    }

    this._cast = {
      type:         opts.type,
      duration,
      elapsed:      0,
      label:        opts.label ?? def.label,
      onComplete:   opts.onComplete,
      onCancel:     opts.onCancel,
      stillValid:   opts.stillValid,
      cancelOnMove,
      moveCancelPx,
      startX: opts.origin?.x ?? 0,
      startY: opts.origin?.y ?? 0,
    };

    this._emitUi(opts.origin?.x ?? 0, opts.origin?.y ?? 0, 0);
    return true;
  }

  /**
   * @param {number} delta ms
   * @param {{ x: number, y: number }} playerPos
   */
  update(delta, playerPos) {
    if (this._dead || !this._cast) return;

    if (typeof this._cast.stillValid === 'function' && !this._cast.stillValid()) {
      this.cancel('invalid');
      return;
    }

    if (this._cast.cancelOnMove && playerPos) {
      const dx = playerPos.x - this._cast.startX;
      const dy = playerPos.y - this._cast.startY;
      const lim = this._cast.moveCancelPx ?? MOVE_CANCEL_PX;
      if (dx * dx + dy * dy > lim * lim) {
        this.cancel('move');
        return;
      }
    }

    this._cast.elapsed += delta;
    const t = Math.min(1, this._cast.elapsed / this._cast.duration);
    const px = playerPos?.x ?? this._cast.startX;
    const py = playerPos?.y ?? this._cast.startY;
    this._emitUi(px, py, t);

    if (t >= 1) {
      const done = this._cast.onComplete;
      this._hideUi();
      this._cast = null;
      try { done?.(); } catch (err) {
        console.error('[ActionChannel] onComplete error:', err);
      }
    }
  }

  cancel(_reason = 'cancel') {
    if (!this._cast) return;
    const onCancel = this._cast.onCancel;
    this._hideUi();
    this._cast = null;
    // Skip cancel callbacks after destroy — prevents old room casts from
    // clearing auto-gather state on a freshly started ZoneScene.
    if (this._dead) return;
    try { onCancel?.(); } catch (_) { /* ignore */ }
  }

  destroy() {
    this._dead = true;
    this.cancel('destroy');
    EventBus.removeListener('player-damaged', this._onDamaged);
    this._scene = null;
  }

  _emitUi(worldX, worldY, progress) {
    if (this._dead || !this._cast || !this._scene) return;
    // Anchor above the player's head
    const { x, y } = worldToScreen(this._scene, worldX, worldY - 28);
    EventBus.emit('cast-ui', {
      visible: true,
      x,
      y,
      label: this._cast.label,
      progress,
    });
  }

  _hideUi() {
    EventBus.emit('cast-ui', { visible: false });
  }
}
