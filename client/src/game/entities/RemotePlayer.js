import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';

const LAYERS = ['body', 'hair', 'top', 'bottom', 'shoes', 'hat'];
const TWEEN_DURATION = 120; // ms — smooth interpolation toward server position

export class RemotePlayer {
  constructor(scene, x, y, username, sessionId) {
    this._scene    = scene;
    this.sessionId = sessionId;
    this.username  = username;

    // Build layered sprite container
    this.container = scene.add.container(x, y).setDepth(y);
    this._sprites = LAYERS.map(() => {
      const spr = scene.add.sprite(0, 0, 'player').setOrigin(0.5, 1);
      this.container.add(spr);
      return spr;
    });

    // Name tag — sprite origin (0.5, 1) means sprite bottom is at container origin
    this._label = scene.add.text(0, -46, username, {
      fontSize: '6px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 2,
      resolution: 2,
    }).setOrigin(0.5, -1);
    this.container.add(this._label);

    // Idle timer — fires when server stops sending position updates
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
    if (!this._sprites) return; // destroyed — ignore stale callbacks
    const key = state === 'idle' ? 'idle' : 'walk';
    LAYERS.forEach((layer, i) => {
      const spr = this._sprites?.[i];
      if (!spr || !spr.active) return; // guard against destroyed Phaser objects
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
      // Reset idle timer — go idle 400 ms after movement stops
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
      onComplete: () => this.container.setDepth(y),
    });
  }

  get x() { return this.container.x; }
  get y() { return this.container.y; }

  destroy() {
    if (this._idleTimer) { this._idleTimer.remove(false); this._idleTimer = null; }
    this.container.destroy();
    this._sprites = null; // null out so any stale listen() callbacks become no-ops
  }
}
