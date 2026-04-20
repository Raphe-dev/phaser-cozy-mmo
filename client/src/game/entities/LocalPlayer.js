import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { WEAPON_STATS } from '@shared/constants/combat.js';
import { playSound } from '../SoundHelper.js';

const SPEED = 80;
const LAYERS = ['body', 'hair', 'top', 'bottom', 'shoes', 'hat'];
const SEND_RATE_MS = 100;
const WORLD_PX = 512;

// Default weapon stats used when no weapon is explicitly selected
// (server will pick the actual weapon from inventory)
const DEFAULT_WEAPON = { cooldownMs: 600, range: 48 };

export class LocalPlayer {
  constructor(scene, x, y) {
    this._scene = scene;
    this._dir = 'right';
    this._moving = false;
    this._sendTimer = 0;
    this._atkTimer  = 0;
    this._activeItem = null;
    this._joyDx = 0;
    this._joyDy = 0;
    // Track weapons available in inventory (itemId → stats)
    this._weaponSlots = new Map();
    // Speech bubble
    this._bubble = null;
    this._bubbleTimer = null;

    this.container = scene.add.container(x, y).setDepth(y);
    this._sprites = LAYERS.map(() => {
      const spr = scene.add.sprite(0, 0, 'player').setOrigin(0.5, 1);
      this.container.add(spr);
      return spr;
    });

    this._playAnim('idle');

    this._cursors = scene.input.keyboard.createCursorKeys();
    this._wasd = {
      up:    scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down:  scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left:  scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };

    this._onJoy  = ({ dx, dy }) => { this._joyDx = dx; this._joyDy = dy; };
    this._onItem = (itemId) => { this._activeItem = itemId; };
    // Keep a live map of weapons in hotbar for range/cooldown preview
    this._onSlots = (slots) => {
      this._weaponSlots.clear();
      if (!slots) return;
      for (const slot of slots) {
        if (slot && WEAPON_STATS[slot.itemId]) {
          this._weaponSlots.set(slot.itemId, WEAPON_STATS[slot.itemId]);
        }
      }
    };
    EventBus.on('joystick-move',       this._onJoy,   this);
    EventBus.on('active-item-changed', this._onItem,  this);
    EventBus.on('hotbar-slots-update', this._onSlots, this);
  }

  _playAnim(state) {
    const key = state === 'idle' ? 'idle' : 'walk';
    LAYERS.forEach((layer, i) => {
      this._sprites[i].play(`player_${layer}_${key}`, true);
    });
  }

  _setFlipX(flip) {
    this._sprites.forEach(spr => spr.setFlipX(flip));
  }

  update(delta, room, enemies) {
    const c = this._cursors;
    const w = this._wasd;
    let vx = 0, vy = 0;

    if (c.left.isDown  || w.left.isDown  || this._joyDx < -0.2) vx = -SPEED;
    else if (c.right.isDown || w.right.isDown || this._joyDx > 0.2) vx =  SPEED;
    if (c.up.isDown    || w.up.isDown    || this._joyDy < -0.2) vy = -SPEED;
    else if (c.down.isDown  || w.down.isDown  || this._joyDy > 0.2) vy =  SPEED;

    const moving = vx !== 0 || vy !== 0;

    if (moving) {
      this.container.x = Phaser.Math.Clamp(this.container.x + vx * delta / 1000, 16, WORLD_PX - 16);
      this.container.y = Phaser.Math.Clamp(this.container.y + vy * delta / 1000, 32, WORLD_PX - 16);

      if (vx < 0) {
        this._setFlipX(false);
        if (this._dir !== 'left' || !this._moving) { this._dir = 'left'; this._playAnim('walk'); }
      } else if (vx > 0) {
        this._setFlipX(true);
        if (this._dir !== 'right' || !this._moving) { this._dir = 'right'; this._playAnim('walk'); }
      } else if (!this._moving) {
        // Pure vertical movement starting from idle — start walk anim
        this._playAnim('walk');
      }
    } else if (this._moving) {
      this._playAnim('idle');
    }

    this._moving = moving;
    this.container.setDepth(this.container.y);

    // Keep speech bubble above player
    if (this._bubble) {
      this._bubble.x = this.container.x;
      this._bubble.y = this.container.y - 36;
    }

    this._sendTimer += delta;
    if (this._sendTimer >= SEND_RATE_MS && room) {
      this._sendTimer = 0;
      room.send('move', { x: this.container.x, y: this.container.y });
    }

    if (this._atkTimer > 0) this._atkTimer -= delta;
  }

  /**
   * Send attack to the nearest enemy.
   * Uses the active item's weapon stats if it is a weapon,
   * otherwise falls back to any weapon in inventory (server picks the right one).
   * Attack is always attempted if cooldown has elapsed — no weapon selection required.
   */
  swing(room, enemies) {
    if (this._atkTimer > 0 || !room || !enemies) return;

    // Pick stats: active weapon > first hotbar weapon > default fallback
    const activeStats = WEAPON_STATS[this._activeItem];
    let stats = activeStats;
    if (!stats) {
      for (const [, ws] of this._weaponSlots) { stats = ws; break; }
    }
    if (!stats) stats = DEFAULT_WEAPON;

    this._atkTimer = stats.cooldownMs;
    playSound(this._scene, 'sfx_swing', { volume: 0.5 });

    let nearestId   = null;
    let nearestDist = stats.range;
    enemies.forEach((enemy, id) => {
      if (enemy.depleted) return;
      const dx = enemy.x - this.container.x;
      const dy = enemy.y - this.container.y;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d <= nearestDist) { nearestDist = d; nearestId = id; }
    });

    if (nearestId) room.send('attack', { enemyId: nearestId });
  }

  get x() { return this.container.x; }
  get y() { return this.container.y; }

  showBubble(text) {
    this._clearBubble();
    const padding = 5;
    const maxWidth = 90;
    const bg  = this._scene.add.graphics();
    const txt = this._scene.add.text(0, 0, text, {
      fontSize: '7px',
      fontFamily: 'Arial, sans-serif',
      color: '#1a1a2e',
      resolution: 6,
      wordWrap: { width: maxWidth - padding * 2 },
    });
    const w = Math.min(txt.width + padding * 2, maxWidth + padding * 2);
    const h = txt.height + padding * 2;
    const r = Math.min(h / 2, 5);
    bg.fillStyle(0x000000, 0.12);
    bg.fillRoundedRect(-w / 2 + 1, -(h + 8) + 2, w, h, r);
    bg.fillStyle(0xffffff, 0.96);
    bg.fillRoundedRect(-w / 2, -(h + 8), w, h, r);
    bg.lineStyle(0.5, 0xcccccc, 0.8);
    bg.strokeRoundedRect(-w / 2, -(h + 8), w, h, r);
    bg.fillStyle(0xffffff, 0.96);
    bg.fillTriangle(-3, -8, 3, -8, 0, -5);
    bg.lineStyle(0.5, 0xcccccc, 0.6);
    bg.lineBetween(-3, -8, 0, -5);
    bg.lineBetween(3, -8, 0, -5);
    txt.setPosition(-w / 2 + padding, -(h + 8) + padding);
    this._bubble = this._scene.add.container(
      this.container.x, this.container.y - 36, [bg, txt]
    ).setDepth(500);
    this._bubbleTimer = this._scene.time.delayedCall(4000, () => this._clearBubble());
  }

  _clearBubble() {
    if (this._bubble) { this._bubble.destroy(); this._bubble = null; }
    if (this._bubbleTimer) { this._bubbleTimer.remove(); this._bubbleTimer = null; }
  }

  destroy() {
    EventBus.removeListener('joystick-move',       this._onJoy,   this);
    EventBus.removeListener('active-item-changed', this._onItem,  this);
    EventBus.removeListener('hotbar-slots-update', this._onSlots, this);
    this._clearBubble();
    this.container.destroy();
  }
}
