import { playSound } from '../SoundHelper.js';

const HP_BAR_W = 14;
const HP_BAR_H = 2;
const TWEEN_DURATION = 100;

export class Enemy {
  constructor(scene, schema) {
    this._scene = scene;
    this._dead  = false;

    // Main sprite
    this._sprite = scene.add.sprite(schema.x, schema.y, 'bat_purple')
      .setOrigin(0.5, 0.5)
      .setDepth(schema.y);

    this._sprite.play('bat_purple_idle', true);

    // HP bar background + fill (origin 0,0.5 — positioned left of center)
    const bx = schema.x - HP_BAR_W / 2;
    const by = schema.y - 12;
    this._hpBg   = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x660000)
      .setOrigin(0, 0.5).setDepth(schema.y + 0.1);
    this._hpFill = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0xff3333)
      .setOrigin(0, 0.5).setDepth(schema.y + 0.2);

    this._lastX = schema.x;
    this._lastY = schema.y;
  }

  /** Smoothly move to new position and update walk animation. */
  syncTo(schema) {
    if (this._dead) return;

    const dx = schema.x - this._lastX;
    const dy = schema.y - this._lastY;
    const moving = Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;

    if (moving) {
      let animKey = 'bat_purple_walk_right';
      if (Math.abs(dx) >= Math.abs(dy)) {
        animKey = dx < 0 ? 'bat_purple_walk_left' : 'bat_purple_walk_right';
      } else {
        animKey = dy < 0 ? 'bat_purple_walk_up' : 'bat_purple_walk_down';
      }
      this._sprite.play(animKey, true);
    } else {
      this._sprite.play('bat_purple_idle', true);
    }

    this._lastX = schema.x;
    this._lastY = schema.y;

    const tx = schema.x;
    const ty = schema.y;

    this._scene.tweens.add({
      targets: this._sprite,
      x: tx,
      y: ty,
      duration: TWEEN_DURATION,
      ease: 'Linear',
      onUpdate: () => {
        this._hpBg.x   = this._sprite.x - HP_BAR_W / 2;
        this._hpBg.y   = this._sprite.y - 12;
        this._hpFill.x = this._sprite.x - HP_BAR_W / 2;
        this._hpFill.y = this._sprite.y - 12;
      },
      onComplete: () => {
        this._hpBg.x   = tx - HP_BAR_W / 2;
        this._hpBg.y   = ty - 12;
        this._hpFill.x = tx - HP_BAR_W / 2;
        this._hpFill.y = ty - 12;
      },
    });

    const depth = ty;
    this._sprite.setDepth(depth);
    this._hpBg.setDepth(depth + 0.1);
    this._hpFill.setDepth(depth + 0.2);
  }

  /** Update the HP bar fill width. */
  updateHpBar(hp, maxHp) {
    const ratio = Math.max(0, hp / maxHp);
    this._hpFill.width = HP_BAR_W * ratio;
  }

  /** Show a floating damage number. */
  showDamage(amount) {
    const x = this._sprite.x;
    const y = this._sprite.y - 8;
    const txt = this._scene.add.text(x, y, `-${amount}`, {
      fontSize: '6px',
      color: '#ff4444',
      stroke: '#000',
      strokeThickness: 1,
      resolution: 2,
    }).setDepth(999).setOrigin(0.5, 1);

    this._scene.tweens.add({
      targets: txt,
      y: y - 16,
      alpha: 0,
      duration: 600,
      onComplete: () => txt.destroy(),
    });
  }

  /** White-flash the sprite briefly to signal a hit. */
  showHit() {
    if (this._dead) return;
    this._sprite.setTintFill(0xffffff);
    this._scene.time.delayedCall(80, () => {
      if (!this._dead) this._sprite.clearTint();
    });
    playSound(this._scene, 'sfx_hit', { volume: 0.6 });
  }

  /** Play the die animation then destroy. */
  die() {
    if (this._dead) return;
    this._dead = true;
    this._hpBg.setVisible(false);
    this._hpFill.setVisible(false);
    playSound(this._scene, 'sfx_die', { volume: 0.6 });
    this._sprite.play('bat_purple_die');
    this._sprite.on('animationcomplete-bat_purple_die', () => {
      this.destroy();
    });
  }

  get x() { return this._sprite.x; }
  get y() { return this._sprite.y; }

  destroy() {
    this._sprite.destroy();
    this._hpBg.destroy();
    this._hpFill.destroy();
  }
}
