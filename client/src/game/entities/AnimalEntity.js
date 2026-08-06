import * as Phaser from 'phaser';
import { ANIMAL_DEFS } from '@shared/constants/animals.js';
import { ANIMAL_SCALE } from '../visualConfig.js';
import { EventBus } from '../EventBus.js';

// First frame of each walk direction — used to hold idle pose
const DIR_IDLE_FRAME = { walkDown: 0, walkUp: 4, walkLeft: 8, walkRight: 12 };

export class AnimalEntity {
  constructor(scene, schema) {
    const def = ANIMAL_DEFS[schema.type];
    if (!def) return;

    this._scene       = scene;
    this._def         = def;
    this._schema      = schema;
    this._lastAnim    = null;
    this._currentType = schema.type;
    this._isSleeping  = !!schema.isSleeping;
    this._lastDir     = 'walkDown';
    this.id           = schema.id;

    this._targetX = schema.x;
    this._targetY = schema.y;

    this.sprite = scene.add.sprite(schema.x, schema.y, def.spriteKey)
      .setOrigin(0.5, 1.0)
      .setScale(ANIMAL_SCALE)
      .setDepth(schema.y)
      .setInteractive({ useHandCursor: true });

    // Click → open animal panel (Vue). Flag scene so tile-click handler ignores this press.
    this.sprite.on('pointerdown', () => {
      scene._skipNextTileClick = true;
      EventBus.emit('animal-clicked', {
        animalId:  schema.id,
        type:      this._schema?.type ?? schema.type,
        name:      this._schema?.name ?? schema.name ?? def.displayName,
        happiness: this._schema?.happiness ?? schema.happiness ?? 50,
        hunger:    this._schema?.hunger ?? schema.hunger ?? 50,
        fed:       this._schema?.fed ?? schema.fed ?? false,
        productReady: this._schema?.productReady ?? schema.productReady ?? false,
        nextProduceAt: this._schema?.nextProduceAt ?? schema.nextProduceAt ?? 0,
        age:       this._schema?.age ?? schema.age ?? 0,
        isSleeping: this._isSleeping,
        x: this.sprite.x,
        y: this.sprite.y,
      });
    });

    this._registerAnims(scene, def);
    this._holdIdle();
  }

  _registerAnims(scene, def) {
    const prefix = def.spriteKey + '_';

    const register = (key, frames, fr) => {
      if (scene.anims.exists(prefix + key)) return;
      scene.anims.create({
        key: prefix + key,
        frames: scene.anims.generateFrameNumbers(def.spriteKey, { frames }),
        frameRate: Math.round(1000 / fr),
        repeat: -1,
      });
    };

    register('walkDown',  def.anims.walkDown.frames,  def.anims.walkDown.fr);
    register('walkUp',    def.anims.walkUp.frames,    def.anims.walkUp.fr);
    register('walkLeft',  def.anims.walkLeft.frames,  def.anims.walkLeft.fr);
    register('walkRight', def.anims.walkRight.frames, def.anims.walkRight.fr);

    if (!scene.anims.exists(prefix + 'sleep')) {
      scene.anims.create({
        key: prefix + 'sleep',
        frames: scene.anims.generateFrameNumbers(def.spriteKey, { frames: def.anims.sleep.frames }),
        frameRate: 2,
        repeat: -1,
      });
    }
  }

  _playAnim(key) {
    const full = this._def.spriteKey + '_' + key;
    if (this._lastAnim === full) return;
    if (!this.sprite?.anims || !this._scene.anims.exists(full)) return;
    this.sprite.play(full);
    this._lastAnim = full;
  }

  _holdIdle() {
    if (!this.sprite?.anims) return;
    this.sprite.anims.stop();
    this.sprite.setFrame(DIR_IDLE_FRAME[this._lastDir] ?? 0);
    this._lastAnim = null;
  }

  /**
   * Called when a schema property changes (x, y, isSleeping, type).
   * Only updates the desired target — actual movement happens in update().
   */
  syncTo(schema) {
    if (!this.sprite) return;
    this._schema     = schema;
    this._targetX    = schema.x;
    this._targetY    = schema.y;
    this._isSleeping = schema.isSleeping;

    if (schema.isSleeping) {
      this._playAnim('sleep');
    }
  }

  update(delta) {
    if (!this.sprite) return;

    if (this._isSleeping) return;

    const speed = 20;
    const dx    = this._targetX - this.sprite.x;
    const dy    = this._targetY - this.sprite.y;
    const dist  = Math.sqrt(dx * dx + dy * dy);

    if (dist > 0.5) {
      const step  = speed * delta / 1000;
      const ratio = Math.min(1, step / dist);
      this.sprite.x += dx * ratio;
      this.sprite.y += dy * ratio;
      this.sprite.setDepth(this.sprite.y);

      let dir;
      if (Math.abs(dx) > Math.abs(dy)) {
        dir = dx > 0 ? 'walkRight' : 'walkLeft';
      } else {
        dir = dy > 0 ? 'walkDown' : 'walkUp';
      }
      this._lastDir = dir;
      this._playAnim(dir);
    } else if (this._lastAnim !== null) {
      this._holdIdle();
    }
  }

  /** Burst of hearts above the animal (pet feedback). */
  playHeartBurst() {
    if (!this.sprite || !this._scene) return;
    const scene = this._scene;
    const x = this.sprite.x;
    const y = this.sprite.y - 14;

    // Prefer heart texture if loaded; otherwise simple pink circles
    const hasHeart = scene.textures.exists('heart');
    if (hasHeart) {
      const emitter = scene.add.particles(x, y, 'heart', {
        speed: { min: 20, max: 60 },
        lifespan: 700,
        scale: { start: 0.6, end: 0 },
        alpha: { start: 1, end: 0 },
        quantity: 4,
        emitting: false,
        gravityY: -40,
      });
      emitter.setDepth(y + 50);
      emitter.explode(5);
      scene.time.delayedCall(900, () => emitter.destroy());
      return;
    }

    // Fallback: tweened emoji-like dots
    for (let i = 0; i < 5; i++) {
      const g = scene.add.circle(x + (Math.random() - 0.5) * 8, y, 3, 0xff6b9d, 0.95)
        .setDepth(999);
      scene.tweens.add({
        targets: g,
        y: y - 18 - Math.random() * 12,
        x: g.x + (Math.random() - 0.5) * 16,
        alpha: 0,
        scale: 0.2,
        duration: 600 + Math.random() * 200,
        onComplete: () => g.destroy(),
      });
    }
  }

  destroy() {
    this.sprite?.destroy();
    this.sprite = null;
  }
}
