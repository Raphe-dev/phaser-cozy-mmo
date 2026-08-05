import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { WEAPON_STATS, COMBAT } from '@shared/constants/combat.js';
import { playSound } from '../SoundHelper.js';
import { PLAYER_SCALE } from '../visualConfig.js';
import { makeWorldText, floatText } from '../WorldText.js';
import { playSwingVfx } from '../SwingVfx.js';
import { moveSpeedMultiplier } from '../atmosphereState.js';
import { FootstepFx } from '../FootstepFx.js';
// bubble uses same makeWorldText helper as remotes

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
    // Combat juice
    this._invulnUntil = 0;
    this._hitLockUntil = 0; // brief movement lock during knockback
    this._blinkTimer = null;
    this._footsteps = new FootstepFx(scene);

    this.container = scene.add.container(x, y).setDepth(y).setScale(PLAYER_SCALE);

    // Soft ground shadow so the character reads against busy tiles
    this._shadow = scene.add.ellipse(0, -1, 14, 6, 0x000000, 0.28).setDepth(-1);
    this.container.add(this._shadow);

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
    const now = this._scene.time.now;
    const locked = now < this._hitLockUntil;

    const c = this._cursors;
    const w = this._wasd;
    let vx = 0, vy = 0;

    // Weather can gently slow movement (rain/storm).
    const speed = SPEED * moveSpeedMultiplier();

    if (!locked) {
      if (c.left.isDown  || w.left.isDown  || this._joyDx < -0.2) vx = -speed;
      else if (c.right.isDown || w.right.isDown || this._joyDx > 0.2) vx =  speed;
      if (c.up.isDown    || w.up.isDown    || this._joyDy < -0.2) vy = -speed;
      else if (c.down.isDown  || w.down.isDown  || this._joyDy > 0.2) vy =  speed;
    }

    const moving = vx !== 0 || vy !== 0;

    if (moving) {
      let nx = this.container.x + vx * delta / 1000;
      let ny = this.container.y + vy * delta / 1000;
      nx = Phaser.Math.Clamp(nx, 16, WORLD_PX - 16);
      ny = Phaser.Math.Clamp(ny, 32, WORLD_PX - 16);

      // Zone trees/stumps/rocks block passage (client-side solids)
      if (typeof this._scene.resolveCollision === 'function') {
        const r = this._scene.resolveCollision(
          this.container.x, this.container.y, nx, ny, 5,
        );
        nx = r.x;
        ny = r.y;
      }

      this.container.x = nx;
      this.container.y = ny;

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

    // Dust / rain splash under feet
    this._footsteps?.update(delta, moving, this.container.x, this.container.y);

    // Keep speech bubble above player
    if (this._bubble) {
      this._bubble.x = this.container.x;
      this._bubble.y = this.container.y - 40 * PLAYER_SCALE;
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

    // Find nearest target first so the swipe aims at them
    let nearest    = null;
    let nearestId  = null;
    let nearestDist = stats.range;
    enemies.forEach((enemy, id) => {
      if (enemy.depleted || enemy._dead) return;
      const dx = enemy.x - this.container.x;
      const dy = enemy.y - this.container.y;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d <= nearestDist) {
        nearestDist = d;
        nearestId   = id;
        nearest     = enemy;
      }
    });

    const aim = nearest ? { x: nearest.x, y: nearest.y } : null;
    playSwingVfx(this._scene, this.container.x, this.container.y, {
      target: aim,
      dir: this._dir,
    });

    // Tell other clients to show the same swipe (visual only)
    room.send('swing', {
      x: this.container.x,
      y: this.container.y,
      tx: aim?.x ?? null,
      ty: aim?.y ?? null,
      dir: this._dir,
    });

    if (nearestId) room.send('attack', { enemyId: nearestId });
  }

  /**
   * Client-side hurt feedback: damage float + tiny knockback.
   * Screen shake is applied by the scene binder (no heavy body/HUD flash).
   */
  applyHit({ damage, fromX, fromY, knockback } = {}) {
    const now = this._scene.time.now;
    this._invulnUntil = now + (COMBAT.invincibilityMs ?? 600);
    // Very short lock so tiny knockback isn't cancelled by WASD the same frame
    this._hitLockUntil = now + (COMBAT.knockbackDurationMs ?? 70);

    if (damage > 0) {
      floatText(this._scene, this.container.x, this.container.y - 28 * PLAYER_SCALE, `-${damage}`, {
        color: '#ff6b6b',
        rise: 36,
        duration: 850,
      });
    }

    // Soft invuln blink only (no red tint fill)
    this._startInvulnBlink();

    // Tiny knockback away from attacker
    const kb = knockback ?? COMBAT.playerKnockback ?? 5;
    let nx = 0, ny = -1;
    if (fromX != null && fromY != null) {
      const dx = this.container.x - fromX;
      const dy = this.container.y - fromY;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      nx = dx / len;
      ny = dy / len;
    }
    const tx = Phaser.Math.Clamp(this.container.x + nx * kb, 16, WORLD_PX - 16);
    const ty = Phaser.Math.Clamp(this.container.y + ny * kb, 32, WORLD_PX - 16);
    this._scene.tweens.add({
      targets: this.container,
      x: tx,
      y: ty,
      duration: COMBAT.knockbackDurationMs ?? 70,
      ease: 'Cubic.easeOut',
    });

    playSound(this._scene, 'sfx_hit', { volume: 0.35 });
  }

  /** Snap local player after death respawn (server sends coordinates). */
  applyDeath({ x = 64, y = 64 } = {}) {
    this.container.x = x;
    this.container.y = y;
    this._invulnUntil = this._scene.time.now + (COMBAT.invincibilityMs ?? 600);
    this._startInvulnBlink();
    floatText(this._scene, x, y - 32, 'Ouch!', {
      color: '#ffffff',
      rise: 28,
      duration: 1000,
    });
  }

  _startInvulnBlink() {
    if (this._blinkTimer) {
      this._blinkTimer.remove(false);
      this._blinkTimer = null;
    }
    let visible = true;
    this._blinkTimer = this._scene.time.addEvent({
      delay: 100,
      loop: true,
      callback: () => {
        if (this._scene.time.now >= this._invulnUntil) {
          this._sprites.forEach((spr) => { spr.setAlpha(1); spr.clearTint(); });
          this._blinkTimer?.remove(false);
          this._blinkTimer = null;
          return;
        }
        visible = !visible;
        // Mild alpha blink — no full disappear
        this._sprites.forEach((spr) => spr.setAlpha(visible ? 1 : 0.55));
      },
    });
  }

  get x() { return this.container.x; }
  get y() { return this.container.y; }

  showBubble(text) {
    this._clearBubble();
    const padding = 5;
    const maxWidth = 100;
    const bg  = this._scene.add.graphics();
    const txt = makeWorldText(this._scene, 0, 0, text, {
      fontSize: 11,
      fontStyle: 'normal',
      color: '#1a1a2e',
      stroke: '#ffffff',
      strokeThickness: 0,
      resolution: 4,
      originX: 0,
      originY: 0,
    });
    txt.setWordWrapWidth(maxWidth - padding * 2, true);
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
      this.container.x, this.container.y - 40 * PLAYER_SCALE, [bg, txt]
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
    if (this._blinkTimer) {
      this._blinkTimer.remove(false);
      this._blinkTimer = null;
    }
    this._clearBubble();
    this._footsteps?.destroy();
    this._footsteps = null;
    this.container.destroy();
  }
}
