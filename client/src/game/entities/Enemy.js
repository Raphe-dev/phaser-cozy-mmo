import { playSound } from '../SoundHelper.js';
import { ENEMY_SCALE } from '../visualConfig.js';
import { floatText } from '../WorldText.js';
import { COMBAT } from '@shared/constants/combat.js';

const HP_BAR_W = 16;
const HP_BAR_H = 2;
const TWEEN_DURATION = 100;
/** Stay on walk anim briefly after last real move (covers Colyseus x+y dual listen). */
const MOVE_IDLE_GRACE_MS = 220;
/** Tackle dash amplitude (world px) — out then back via sine bump. */
const TACKLE_PX = 6;
/** Full out-and-back duration (ms). */
const TACKLE_MS = 160;
/** Mid-row walk frames for a frozen “poised” pose (sheet: 4 cols × rows). */
const WALK_MID_FRAME = {
  bat_purple_walk_down:  1,
  bat_purple_walk_up:    5,
  bat_purple_walk_left:  9,
  bat_purple_walk_right: 13,
};

export class Enemy {
  constructor(scene, schema) {
    this._scene = scene;
    this._dead  = false;
    this._animKey = null;
    this._lastMoveAt = 0;
    this._moveTween = null;
    this._tackleTween = null;
    this._tackleTimer = null;
    this._telegraph = null;
    this._telegraphTween = null;
    /** null | 'windup' | 'attack' */
    this._combatPhase = null;
    this._tackling = false;
    this._endCombatAfterTackle = false;
    this._homeX = schema.x;
    this._homeY = schema.y;

    this._shadow = scene.add.ellipse(schema.x, schema.y + 4, 10, 4, 0x000000, 0.25)
      .setDepth(schema.y - 0.1);

    this._sprite = scene.add.sprite(schema.x, schema.y, 'bat_purple')
      .setOrigin(0.5, 0.5)
      .setScale(ENEMY_SCALE)
      .setDepth(schema.y)
      .setAlpha(1)
      .setVisible(true);

    this._setAnim('bat_purple_idle');

    const bx = schema.x - HP_BAR_W / 2;
    const by = schema.y - 14 * ENEMY_SCALE;
    this._hpBg   = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x660000)
      .setOrigin(0, 0.5).setDepth(schema.y + 0.1);
    this._hpFill = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0xff3333)
      .setOrigin(0, 0.5).setDepth(schema.y + 0.2);

    this._lastX = schema.x;
    this._lastY = schema.y;

    if (schema.state === 'windup') this.onCombatState('windup');
    else if (schema.state === 'attack') this.onCombatState('attack');
  }

  _setAnim(key) {
    if (this._dead || !key || this._animKey === key) return;
    if (this._combatPhase && this._animKey === 'frozen') return;
    this._animKey = key;
    this._sprite.play(key, true);
  }

  /** Walk anim key facing the local player (or last move dir). */
  _facingWalkKey() {
    const player = this._scene._player;
    if (player) {
      const dx = player.x - this._sprite.x;
      const dy = player.y - this._sprite.y;
      if (Math.abs(dx) >= Math.abs(dy)) {
        return dx < 0 ? 'bat_purple_walk_left' : 'bat_purple_walk_right';
      }
      return dy < 0 ? 'bat_purple_walk_up' : 'bat_purple_walk_down';
    }
    if (this._animKey?.startsWith('bat_purple_walk')) return this._animKey;
    return 'bat_purple_walk_right';
  }

  /**
   * Freeze on a mid walk-frame facing the local player.
   * Fully visible — no scale/alpha/tint changes (those read as a flash).
   */
  _freezeWalkPose() {
    const animKey = this._facingWalkKey();
    const frame = WALK_MID_FRAME[animKey] ?? 13;
    this._sprite.anims?.stop();
    this._sprite.setTexture('bat_purple', frame);
    this._sprite.setVisible(true);
    this._animKey = 'frozen';
    this._frozenWalkKey = animKey;
  }

  /** Resume walking toward the player — never snap to idle after a tackle. */
  _resumeChaseAnim() {
    this._combatPhase = null;
    this._animKey = null; // allow _setAnim to take a new key
    const key = this._frozenWalkKey || this._facingWalkKey();
    this._setAnim(key);
    // Keep walk from immediately falling through to idle in syncTo
    this._lastMoveAt = this._scene.time.now;
    this._lastX = this._homeX;
    this._lastY = this._homeY;
  }

  _syncAttached(sx, sy) {
    const barY = sy - 14 * ENEMY_SCALE;
    this._hpBg.x   = sx - HP_BAR_W / 2;
    this._hpBg.y   = barY;
    this._hpFill.x = sx - HP_BAR_W / 2;
    this._hpFill.y = barY;
    if (this._shadow) {
      this._shadow.x = sx;
      this._shadow.y = sy + 4;
    }
    if (this._telegraph) {
      this._telegraph.x = sx;
      this._telegraph.y = sy + 5;
    }
    this._sprite.setDepth(sy);
    this._shadow?.setDepth(sy - 0.1);
    this._hpBg.setDepth(sy + 0.1);
    this._hpFill.setDepth(sy + 0.2);
    this._telegraph?.setDepth(sy - 0.05);
  }

  /** Smoothly move to new position and update walk animation. */
  syncTo(schema) {
    if (this._dead) return;

    // Track server position as home when not mid-tackle offset
    if (!this._tackling) {
      this._homeX = schema.x;
      this._homeY = schema.y;
    }

    // Combat owns the sprite transform — ignore server follow
    if (this._combatPhase === 'windup' || this._combatPhase === 'attack' || this._tackling) {
      this._lastX = schema.x;
      this._lastY = schema.y;
      return;
    }

    const dx = schema.x - this._lastX;
    const dy = schema.y - this._lastY;
    const moving = Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4;
    const now = this._scene.time.now;

    if (moving) {
      let animKey;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.4) {
        animKey = dx < 0 ? 'bat_purple_walk_left' : 'bat_purple_walk_right';
      } else if (Math.abs(dy) > 0.4) {
        animKey = dy < 0 ? 'bat_purple_walk_up' : 'bat_purple_walk_down';
      } else {
        animKey = this._animKey?.startsWith('bat_purple_walk')
          ? this._animKey
          : 'bat_purple_walk_right';
      }
      this._setAnim(animKey);
      this._lastMoveAt = now;
      this._lastX = schema.x;
      this._lastY = schema.y;
    } else if (now - this._lastMoveAt > MOVE_IDLE_GRACE_MS) {
      this._setAnim('bat_purple_idle');
    }

    const tx = schema.x;
    const ty = schema.y;

    if (this._moveTween) {
      this._moveTween.stop();
      this._moveTween = null;
    }

    this._moveTween = this._scene.tweens.add({
      targets: this._sprite,
      x: tx,
      y: ty,
      duration: TWEEN_DURATION,
      ease: 'Linear',
      onUpdate: () => this._syncAttached(this._sprite.x, this._sprite.y),
      onComplete: () => {
        this._moveTween = null;
        this._syncAttached(tx, ty);
      },
    });
  }

  _clearTackleTimer() {
    if (this._tackleTimer) {
      this._tackleTimer.remove(false);
      this._tackleTimer = null;
    }
  }

  _stopTackleTween() {
    if (this._tackleTween) {
      this._tackleTween.stop();
      this._tackleTween = null;
    }
    this._tackling = false;
  }

  /**
   * Server states drive telegraph; the dash is scheduled locally so we don't
   * depend on the short-lived "attack" state (Colyseus often skips it).
   */
  onCombatState(state) {
    if (this._dead) return;

    if (state === 'windup') {
      this._beginWindup();
      return;
    }

    if (state === 'attack') {
      // Backup if we receive attack — still play even if timer was late
      this._playTackle();
      return;
    }

    if (state === 'dead') {
      this.die();
      return;
    }

    // chase / idle / patrol
    this._clearTackleTimer();
    this._clearTelegraph();

    if (this._tackling) {
      // Let the sine-bump finish, then resume normal AI follow
      this._endCombatAfterTackle = true;
      return;
    }

    this._finishCombat();
  }

  _beginWindup() {
    this._combatPhase = 'windup';
    this._endCombatAfterTackle = false;
    this._clearTackleTimer();
    this._stopTackleTween();

    if (this._moveTween) {
      this._moveTween.stop();
      this._moveTween = null;
    }

    // Lock home at current visual position
    this._homeX = this._sprite.x;
    this._homeY = this._sprite.y;
    this._freezeWalkPose();
    this._showTelegraph();

    // Schedule tackle locally — reliable even if "attack" state is skipped
    const delay = COMBAT.enemyTelegraphMs ?? 340;
    this._tackleTimer = this._scene.time.delayedCall(delay, () => {
      this._tackleTimer = null;
      if (this._dead) return;
      if (this._combatPhase !== 'windup') return;
      this._playTackle();
    });
  }

  _finishCombat() {
    this._endCombatAfterTackle = false;
    this._clearTackleTimer();
    this._stopTackleTween();
    this._clearTelegraph();

    // Quiet snap home — no tint/scale reset (avoids a white flash)
    this._sprite.setPosition(this._homeX, this._homeY);
    this._sprite.setVisible(true);
    this._syncAttached(this._homeX, this._homeY);

    this._resumeChaseAnim();
  }

  _showTelegraph() {
    this._clearTelegraph();
    const g = this._scene.add.graphics().setDepth(this._sprite.y - 0.05);
    const draw = (alpha, radius) => {
      g.clear();
      g.lineStyle(1.5, 0xff4444, alpha);
      g.strokeCircle(0, 0, radius);
      g.lineStyle(1, 0xff8888, alpha * 0.5);
      g.strokeCircle(0, 0, radius * 0.65);
    };
    draw(0.85, 10);
    g.setPosition(this._sprite.x, this._sprite.y + 5);
    this._telegraph = g;

    const proxy = { r: 8, a: 0.9 };
    this._telegraphTween = this._scene.tweens.add({
      targets: proxy,
      r: 13,
      a: 0.3,
      duration: COMBAT.enemyTelegraphMs ?? 340,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        if (!this._telegraph) return;
        draw(proxy.a, proxy.r);
      },
    });
  }

  _clearTelegraph() {
    if (this._telegraphTween) {
      this._telegraphTween.stop();
      this._telegraphTween = null;
    }
    if (this._telegraph) {
      this._telegraph.destroy();
      this._telegraph = null;
    }
  }

  /**
   * Tackle dash — Phaser-idiomatic temporary offset:
   * tween a plain proxy `{ t: 0→1 }` and place the sprite with
   *   pos = home + dir * amp * sin(t * π)
   * so it goes out and back in one shot without yoyo/chains fighting syncTo.
   */
  _playTackle() {
    if (this._dead || this._tackling) return;

    this._clearTackleTimer();
    this._clearTelegraph();
    this._combatPhase = 'attack';
    this._tackling = true;
    this._endCombatAfterTackle = false;

    if (this._moveTween) {
      this._moveTween.stop();
      this._moveTween = null;
    }
    if (this._tackleTween) {
      this._tackleTween.stop();
      this._tackleTween = null;
    }

    this._freezeWalkPose();

    // Home is the freeze position (not a mid-offset)
    const hx = this._sprite.x;
    const hy = this._sprite.y;
    this._homeX = hx;
    this._homeY = hy;

    let dx = 0;
    let dy = -1;
    const player = this._scene._player;
    if (player) {
      const ddx = player.x - hx;
      const ddy = player.y - hy;
      const len = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
      dx = ddx / len;
      dy = ddy / len;
    }

    const amp = TACKLE_PX;
    const proxy = { t: 0 };

    this._tackleTween = this._scene.tweens.add({
      targets: proxy,
      t: 1,
      duration: TACKLE_MS,
      ease: 'Linear',
      onUpdate: () => {
        // sin goes 0 → 1 → 0 over t∈[0,1] — classic bump/tackle
        const bump = Math.sin(proxy.t * Math.PI);
        const x = hx + dx * amp * bump;
        const y = hy + dy * amp * bump;
        this._sprite.setPosition(x, y);
        this._syncAttached(x, y);
      },
      onComplete: () => {
        this._tackleTween = null;
        this._tackling = false;
        this._sprite.setPosition(hx, hy);
        this._sprite.setVisible(true);
        this._syncAttached(hx, hy);

        // Always resume walk/chase — never idle (looked like a flash/pop)
        if (this._endCombatAfterTackle) {
          this._finishCombat();
        } else {
          this._clearTelegraph();
          this._resumeChaseAnim();
        }
      },
    });
  }

  updateHpBar(hp, maxHp) {
    const ratio = Math.max(0, hp / maxHp);
    this._hpFill.width = HP_BAR_W * ratio;
  }

  showDamage(amount) {
    floatText(this._scene, this._sprite.x, this._sprite.y - 10 * ENEMY_SCALE, `-${amount}`, {
      color: '#ff5a5a',
      rise: 36,
      duration: 900,
    });
  }

  showHit() {
    if (this._dead) return;
    // Mild tint only (full white fill read as a harsh flash)
    this._sprite.setTint(0xffdddd);
    this._scene.time.delayedCall(60, () => {
      if (!this._dead) this._sprite.clearTint();
    });
    playSound(this._scene, 'sfx_hit', { volume: 0.6 });
  }

  die() {
    if (this._dead) return;
    this._dead = true;
    this._combatPhase = null;
    this._clearTackleTimer();
    this._stopTackleTween();
    this._clearTelegraph();
    this._hpBg.setVisible(false);
    this._hpFill.setVisible(false);
    if (this._moveTween) { this._moveTween.stop(); this._moveTween = null; }
    playSound(this._scene, 'sfx_die', { volume: 0.6 });

    this._animKey = 'bat_purple_die';
    this._sprite.setAlpha(1);
    this._sprite.setScale(ENEMY_SCALE);
    this._sprite.clearTint();
    this._sprite.play('bat_purple_die');
    this._sprite.once('animationcomplete-bat_purple_die', () => {
      this.destroy();
    });
  }

  get x() { return this._sprite.x; }
  get y() { return this._sprite.y; }

  destroy() {
    this._clearTackleTimer();
    this._stopTackleTween();
    this._clearTelegraph();
    if (this._moveTween) { this._moveTween.stop(); this._moveTween = null; }
    this._sprite?.destroy();
    this._shadow?.destroy();
    this._hpBg?.destroy();
    this._hpFill?.destroy();
  }
}
