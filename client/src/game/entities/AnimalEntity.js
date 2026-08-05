import * as Phaser from 'phaser';
import { ANIMAL_DEFS } from '@shared/constants/animals.js';
import { ANIMAL_SCALE } from '../visualConfig.js';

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
    this._isSleeping  = false;
    this._lastDir     = 'walkDown'; // track last direction for idle frame

    this._targetX = schema.x;
    this._targetY = schema.y;

    this.sprite = scene.add.sprite(schema.x, schema.y, def.spriteKey)
      .setOrigin(0.5, 1.0)
      .setScale(ANIMAL_SCALE)
      .setDepth(schema.y);

    this._registerAnims(scene, def);
    this._holdIdle(); // start in idle pose, not mid-walk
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

    // Sleep — use a fixed average frameRate (avoids per-frame duration issues in Phaser 4)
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
    // Guard: sprite must exist and anim key must be registered
    if (!this.sprite?.anims || !this._scene.anims.exists(full)) return;
    this.sprite.play(full);
    this._lastAnim = full;
  }

  /** Stop walk animation and hold the first frame of the current direction. */
  _holdIdle() {
    if (!this.sprite?.anims) return;
    this.sprite.anims.stop();
    this.sprite.setFrame(DIR_IDLE_FRAME[this._lastDir] ?? 0);
    this._lastAnim = null; // allow _playAnim to restart when moving again
  }

  /**
   * Called when a schema property changes (x, y, isSleeping, type).
   * Only updates the desired target — actual movement happens in update().
   */
  syncTo(schema) {
    if (!this.sprite) return;

    // Store target position — update() lerps toward it each frame
    this._targetX    = schema.x;
    this._targetY    = schema.y;
    this._isSleeping = schema.isSleeping;

    if (schema.isSleeping) {
      this._playAnim('sleep');
    }
    // Direction is handled in update() from the real movement delta
  }

  /**
   * Called every frame from FarmScene.update().
   * Lerps the sprite toward the last known server position at the same
   * speed the server moves the animal (20 px/s), so movement looks smooth.
   */
  update(delta) {
    if (!this.sprite) return;

    if (this._isSleeping) return; // sleeping anim plays itself

    const speed = 20; // px/s — matches AnimalManager ROAM_SPEED
    const dx    = this._targetX - this.sprite.x;
    const dy    = this._targetY - this.sprite.y;
    const dist  = Math.sqrt(dx * dx + dy * dy);

    if (dist > 0.5) {
      const step  = speed * delta / 1000;
      const ratio = Math.min(1, step / dist);
      this.sprite.x += dx * ratio;
      this.sprite.y += dy * ratio;
      this.sprite.setDepth(this.sprite.y);

      // Determine direction and play matching walk anim
      let dir;
      if (Math.abs(dx) > Math.abs(dy)) {
        dir = dx > 0 ? 'walkRight' : 'walkLeft';
      } else {
        dir = dy > 0 ? 'walkDown' : 'walkUp';
      }
      this._lastDir = dir;
      this._playAnim(dir);
    } else {
      // Reached target — freeze on idle frame so legs don't keep cycling
      if (this._lastAnim !== null) {
        this._holdIdle();
      }
    }
  }

  destroy() {
    this.sprite?.destroy();
    this.sprite = null;
  }
}
