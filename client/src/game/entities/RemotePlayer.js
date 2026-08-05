import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { PLAYER_SCALE, PLAYER_LABEL_Y, PLAYER_LABEL_SIZE } from '../visualConfig.js';
import { makeWorldText } from '../WorldText.js';
import { playSwingVfx } from '../SwingVfx.js';

const LAYERS = ['body', 'hair', 'top', 'bottom', 'shoes', 'hat'];
const TWEEN_DURATION = 120; // ms — smooth interpolation toward server position

export class RemotePlayer {
  constructor(scene, x, y, username, sessionId) {
    this._scene    = scene;
    this.sessionId = sessionId;
    this.username  = username;

    // Build layered sprite container
    this.container = scene.add.container(x, y).setDepth(y).setScale(PLAYER_SCALE);

    this._shadow = scene.add.ellipse(0, -1, 14, 6, 0x000000, 0.28).setDepth(-1);
    this.container.add(this._shadow);

    this._sprites = LAYERS.map(() => {
      const spr = scene.add.sprite(0, 0, 'player').setOrigin(0.5, 1);
      this.container.add(spr);
      return spr;
    });

    // Compact name tag just above the head (local Y; container scale applies once)
    this._label = makeWorldText(scene, 0, PLAYER_LABEL_Y, username, {
      fontSize: PLAYER_LABEL_SIZE,
      originX: 0.5,
      originY: 1,
      depth: 1,
      strokeThickness: 2,
      fontStyle: 'bold',
    });
    this.container.add(this._label);

    this._bubble = null;
    this._bubbleTimer = null;
    this._idleTimer = null;

    this._playAnim('idle');

    // Click-to-inspect
    this.container.setSize(32, 32);
    this.container.setInteractive(
      new Phaser.Geom.Rectangle(0, -16, 32, 32),
      Phaser.Geom.Rectangle.Contains,
    );

    this.container.on('pointerdown', (pointer) => {
      EventBus.emit('player-clicked', {
        sessionId: this.sessionId,
        username:  this.username,
        x: pointer.x,
        y: pointer.y,
      });
    });
  }

  _playAnim(state) {
    if (!this._sprites) return;
    const key = state === 'idle' ? 'idle' : 'walk';
    LAYERS.forEach((layer, i) => {
      const spr = this._sprites?.[i];
      if (!spr || !spr.active) return;
      spr.play(`player_${layer}_${key}`, true);
    });
  }

  _setFlipX(flip) {
    if (!this._sprites) return;
    this._sprites.forEach(spr => {
      if (spr?.active) spr.setFlipX(flip);
    });
  }

  syncTo(x, y) {
    const dx     = x - this.container.x;
    const dy     = y - this.container.y;
    const moving = Math.abs(dx) > 2 || Math.abs(dy) > 2;

    if (moving) {
      if (dx !== 0) this._setFlipX(dx > 0);
      if (this._idleTimer) { this._idleTimer.remove(false); this._idleTimer = null; }
      this._idleTimer = this._scene.time.delayedCall(400, () => {
        this._idleTimer = null;
        this._playAnim('idle');
      });
      this._playAnim('walk');
    } else {
      this._playAnim('idle');
    }

    this._scene.tweens.add({
      targets:  this.container,
      x, y,
      duration: TWEEN_DURATION,
      ease:     'Linear',
      onUpdate: () => {
        // Keep chat bubble locked above the remote player while they move
        if (this._bubble) {
          this._bubble.x = this.container.x;
          this._bubble.y = this.container.y - 38 * PLAYER_SCALE;
        }
      },
      onComplete: () => this.container.setDepth(y),
    });
  }

  /**
   * Speech bubble for chat (same visual as LocalPlayer).
   * Was missing — remote lastMessage listeners called this and got nothing.
   */
  showBubble(text) {
    this._clearBubble();
    if (!text) return;

    const padding = 5;
    const maxWidth = 100;
    const bg  = this._scene.add.graphics();
    const txt = makeWorldText(this._scene, 0, 0, String(text), {
      fontSize: 10,
      fontStyle: 'normal',
      color: '#1a1a2e',
      stroke: '#ffffff',
      strokeThickness: 0,
      resolution: 6,
      originX: 0,
      originY: 0,
    });
    if (typeof txt.setWordWrapWidth === 'function') {
      txt.setWordWrapWidth(maxWidth - padding * 2, true);
    }

    const w = Math.min(txt.width + padding * 2, maxWidth + padding * 2);
    const h = Math.max(txt.height + padding * 2, 14);
    const r = Math.min(h / 2, 5);

    bg.fillStyle(0x000000, 0.12);
    bg.fillRoundedRect(-w / 2 + 1, -(h + 8) + 2, w, h, r);
    bg.fillStyle(0xffffff, 0.96);
    bg.fillRoundedRect(-w / 2, -(h + 8), w, h, r);
    bg.lineStyle(0.5, 0xcccccc, 0.8);
    bg.strokeRoundedRect(-w / 2, -(h + 8), w, h, r);
    bg.fillStyle(0xffffff, 0.96);
    bg.fillTriangle(-3, -8, 3, -8, 0, -5);

    txt.setPosition(-w / 2 + padding, -(h + 8) + padding);

    this._bubble = this._scene.add.container(
      this.container.x,
      this.container.y - 38 * PLAYER_SCALE,
      [bg, txt],
    ).setDepth(900);

    this._bubbleTimer = this._scene.time.delayedCall(4000, () => this._clearBubble());
  }

  _clearBubble() {
    if (this._bubble) { this._bubble.destroy(); this._bubble = null; }
    if (this._bubbleTimer) { this._bubbleTimer.remove(false); this._bubbleTimer = null; }
  }

  get x() { return this.container.x; }
  get y() { return this.container.y; }

  /**
   * Remote attack swipe (broadcast from server).
   * @param {{ tx?: number|null, ty?: number|null, dir?: string }} [payload]
   */
  playSwing(payload = {}) {
    const { tx = null, ty = null, dir = 'right' } = payload;
    if (dir === 'left') this._setFlipX(false);
    else if (dir === 'right') this._setFlipX(true);

    const target = (tx != null && ty != null) ? { x: tx, y: ty } : null;
    playSwingVfx(this._scene, this.container.x, this.container.y, { target, dir });
  }

  destroy() {
    if (this._idleTimer) { this._idleTimer.remove(false); this._idleTimer = null; }
    this._clearBubble();
    this.container.destroy();
    this._sprites = null;
  }
}
