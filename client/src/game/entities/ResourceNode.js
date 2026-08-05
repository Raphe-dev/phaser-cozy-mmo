import * as Phaser from 'phaser';
import { registerWindSway } from '../WindSway.js';

/**
 * Visual + solid footprint for zone resource nodes.
 * Trees use tree_nodes.png sprites (full tree ↔ stump). Other types stay procedural.
 */

// visualType → sprite sheet frame (tree_nodes.png: 0 tree, 1 stump, 2 pine, 3 pine stump)
const TREE_FRAMES = {
  tree:     { full: 0, stump: 1 },
  // pinecone nodes stay small circles; full wood nodes use deciduous by default
};

// Procedural fallbacks for non-tree resources
const VISUALS = {
  tree:       { fill: 0x2d8a20, stroke: 0x1a5210, size: 11, shape: 'tree',    solid: true,  solidR: 7 },
  pinecone:   { fill: 0x7a5230, stroke: 0x4a3010, size:  5, shape: 'circle',  solid: false, solidR: 0 },
  mushroom:   { fill: 0xb060c0, stroke: 0x703080, size:  7, shape: 'mushroom',solid: false, solidR: 0 },
  shell:      { fill: 0xf0d060, stroke: 0xb09030, size:  5, shape: 'circle',  solid: false, solidR: 0 },
  bottle:     { fill: 0x40a0e0, stroke: 0x206090, size:  5, shape: 'rect',    solid: false, solidR: 0 },
  rock:       { fill: 0x909090, stroke: 0x505050, size:  9, shape: 'circle',  solid: true,  solidR: 8 },
  ore_copper: { fill: 0xd06830, stroke: 0x904020, size:  8, shape: 'gem',     solid: true,  solidR: 7 },
  ore_silver: { fill: 0xb0c8d8, stroke: 0x708090, size:  8, shape: 'gem',     solid: true,  solidR: 7 },
  ore_gold:   { fill: 0xf0c010, stroke: 0xb08000, size:  8, shape: 'gem',     solid: true,  solidR: 7 },
  ore_diamond:{ fill: 0x50e8f8, stroke: 0x1090b0, size:  8, shape: 'gem',     solid: true,  solidR: 7 },
};

const HP_BAR_W = 16;
const HP_BAR_H = 2;
const TREE_DISPLAY = 36; // world px display size for 32×32 tree art

export class ResourceNode {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} schema  ResourceSchema-like
   */
  constructor(scene, schema) {
    this._scene       = scene;
    this._id          = schema.id;
    this.resourceType = schema.type;
    this.visualType   = schema.visualType || this._inferVisual(schema.type);
    this.worldX       = schema.x * 16 + 8;
    this.worldY       = schema.y * 16 + 8;
    this._maxHp       = schema.maxHp || 1;
    this._depleted    = !!schema.depleted;

    const vis = VISUALS[this.visualType] || VISUALS.rock;
    this._vis = vis;
    this._solidR = vis.solid ? (vis.solidR || 6) : 0;

    // Soft ground shadow
    this._shadow = scene.add.ellipse(
      this.worldX, this.worldY + 2,
      Math.max(10, (vis.size || 8) * 1.6),
      Math.max(4, (vis.size || 8) * 0.55),
      0x000000, 0.22,
    ).setDepth(this.worldY - 0.1);

    this._isTreeSprite = this.visualType === 'tree' && scene.textures.exists('tree_nodes');

    if (this._isTreeSprite) {
      const frame = this._depleted ? TREE_FRAMES.tree.stump : TREE_FRAMES.tree.full;
      this._sprite = scene.add.image(this.worldX, this.worldY, 'tree_nodes', frame)
        .setOrigin(0.5, 0.9)
        .setDisplaySize(TREE_DISPLAY, TREE_DISPLAY)
        .setDepth(this.worldY);
      if (!this._depleted) registerWindSway(this._sprite, { amp: 0.035 });
      this._gfx = null;
    } else {
      this._sprite = null;
      this._gfx = scene.add.graphics()
        .setDepth(this.worldY)
        .setPosition(this.worldX, this.worldY)
        .setScale(1.15);
      this._drawShape(vis, vis.fill, 1);
    }

    // HP bar (hidden until damaged)
    const bx = this.worldX - HP_BAR_W / 2;
    const by = this.worldY - (this._isTreeSprite ? 22 : vis.size) - 6;
    this._hpBg   = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x330000).setOrigin(0, 0.5).setDepth(this.worldY + 0.1).setVisible(false);
    this._hpFill = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x44ff44).setOrigin(0, 0.5).setDepth(this.worldY + 0.2).setVisible(false);

    if (schema.hp < schema.maxHp && !this._depleted) this._updateHpBar(schema.hp, schema.maxHp);
    if (this._depleted) this._applyDepletedVisual(true);

    // Register solid with scene if applicable
    this._syncSolid();
  }

  _inferVisual(type) {
    // Schema only stores item type; map to visual family used by VISUALS / zone config.
    const map = {
      wood: 'tree',
      pine_cone: 'pinecone',
      fawn_mushroom: 'mushroom',
      violet_webcap: 'mushroom',
      fresh_water_snail: 'shell',
      fresh_water_clam: 'shell',
      water_bottle: 'bottle',
      stone: 'rock',
      copper_nugget: 'ore_copper',
      silver_nugget: 'ore_silver',
      gold_nugget: 'ore_gold',
      diamond: 'ore_diamond',
    };
    return map[type] || type;
  }

  /** Circle solid used by ZoneScene / LocalPlayer collision. */
  getSolid() {
    if (!this._solidR || this._solidR <= 0) return null;
    // Trees + stumps both block; depleted non-trees (ores) clear the solid so you can walk the empty node
    if (this._depleted && !this._isTreeSprite) return null;
    return { id: this._id, x: this.worldX, y: this.worldY, r: this._solidR };
  }

  _syncSolid() {
    const scene = this._scene;
    if (typeof scene?.setResourceSolid !== 'function') return;
    const s = this.getSolid();
    if (s) scene.setResourceSolid(this._id, s);
    else scene.clearResourceSolid?.(this._id);
  }

  _drawShape(vis, color, alpha) {
    const g = this._gfx;
    if (!g) return;
    g.clear();
    g.fillStyle(color, alpha);
    g.lineStyle(1, vis.stroke, alpha);

    if (vis.shape === 'tree') {
      g.fillStyle(0x7a4f1e, alpha);
      g.fillRect(-3, 2, 6, 6);
      g.fillStyle(color, alpha);
      g.fillCircle(0, -2, vis.size);
      g.strokeCircle(0, -2, vis.size);
    } else if (vis.shape === 'mushroom') {
      g.fillStyle(0xd4aa70, alpha);
      g.fillRect(-3, 2, 6, 5);
      g.fillStyle(color, alpha);
      g.fillEllipse(0, -1, vis.size * 2, vis.size * 1.4);
      g.strokeEllipse(0, -1, vis.size * 2, vis.size * 1.4);
    } else if (vis.shape === 'gem') {
      g.fillTriangle(-vis.size, 0, 0, -vis.size * 1.2, vis.size, 0);
      g.fillTriangle(-vis.size, 0, 0, vis.size * 0.8, vis.size, 0);
      g.strokeTriangle(-vis.size, 0, 0, -vis.size * 1.2, vis.size, 0);
      g.fillStyle(0xffffff, alpha * 0.4);
      g.fillTriangle(-vis.size * 0.4, -vis.size * 0.2, 0, -vis.size * 0.8, vis.size * 0.4, -vis.size * 0.2);
    } else if (vis.shape === 'rect') {
      g.fillRect(-vis.size * 0.6, -vis.size, vis.size * 1.2, vis.size * 2);
      g.strokeRect(-vis.size * 0.6, -vis.size, vis.size * 1.2, vis.size * 2);
    } else {
      g.fillCircle(0, 0, vis.size);
      g.strokeCircle(0, 0, vis.size);
      g.fillStyle(0x000000, alpha * 0.15);
      g.fillCircle(vis.size * 0.25, vis.size * 0.25, vis.size * 0.55);
    }
  }

  /** Called when hp state changes (every hit). */
  onHit(hp, maxHp) {
    if (this._depleted) return;
    this._updateHpBar(hp, maxHp);
    this.shake();
    const target = this._sprite || this._gfx;
    if (!target) return;
    target.setAlpha(0.35);
    this._scene.tweens.add({
      targets: target, alpha: 1, duration: 80, ease: 'Linear',
    });
  }

  /** Called when depleted flag becomes true → stump / ghost. */
  onDeplete() {
    if (this._depleted) return;
    this._depleted = true;
    this._hpBg.setVisible(false);
    this._hpFill.setVisible(false);

    const target = this._sprite || this._gfx;
    if (!target) {
      this._applyDepletedVisual();
      return;
    }

    // Chop burst: brief scale-up then swap to stump
    this._scene.tweens.add({
      targets: target,
      scaleX: (target.scaleX || 1) * 1.12,
      scaleY: (target.scaleY || 1) * 1.12,
      alpha: 0.4,
      duration: 160,
      ease: 'Power2',
      onComplete: () => {
        this._applyDepletedVisual();
      },
    });

    // Leaf/chip particles for trees
    if (this._isTreeSprite) this._chopBurst();
  }

  /** Respawn: full tree / rock returns. */
  onRespawn(hp, maxHp) {
    this._depleted = false;
    this._maxHp = maxHp || this._maxHp;

    if (this._isTreeSprite && this._sprite) {
      this._sprite.setFrame(TREE_FRAMES.tree.full);
      this._sprite.setDisplaySize(TREE_DISPLAY, TREE_DISPLAY);
      this._sprite.setAlpha(0);
      this._sprite.setScale(0.85);
      this._scene.tweens.add({
        targets: this._sprite,
        alpha: 1, scaleX: 1, scaleY: 1,
        duration: 280, ease: 'Back.easeOut',
      });
      registerWindSway(this._sprite, { amp: 0.035 });
      this._shadow?.setAlpha(0.22);
    } else if (this._gfx) {
      this._gfx.setScale(1.15).setAlpha(1);
      this._drawShape(this._vis, this._vis.fill, 1);
      this._shadow?.setAlpha(0.22);
    }

    this._updateHpBar(hp ?? this._maxHp, this._maxHp);
    this._hpBg.setVisible(false);
    this._hpFill.setVisible(false);
    this._syncSolid();
  }

  _chopBurst() {
    try {
      if (!this._scene.textures.exists('particle_leaf')) return;
      const emitter = this._scene.add.particles(this.worldX, this.worldY - 8, 'particle_leaf', {
        speed: { min: 20, max: 70 },
        angle: { min: 200, max: 340 },
        lifespan: { min: 280, max: 520 },
        scale: { start: 1.2, end: 0.2 },
        alpha: { start: 1, end: 0 },
        gravityY: 90,
        quantity: 8,
        emitting: false,
      });
      emitter.setDepth(this.worldY + 5);
      emitter.explode(10);
      this._scene.time.delayedCall(600, () => { try { emitter.destroy(); } catch (_) {} });
    } catch (_) { /* optional */ }
  }

  shake() {
    if (this._shaking) return;
    this._shaking = true;
    const target = this._sprite || this._gfx;
    if (!target) { this._shaking = false; return; }
    const ox = target.x;
    this._scene.tweens.add({
      targets: target,
      x: ox + 2, duration: 40, ease: 'Linear', yoyo: true, repeat: 2,
      onComplete: () => { target.x = ox; this._shaking = false; },
    });
  }

  _updateHpBar(hp, maxHp) {
    const pct = Math.max(0, hp / maxHp);
    const color = pct > 0.6 ? 0x44ff44 : pct > 0.3 ? 0xffcc00 : 0xff4444;
    this._hpFill.width = HP_BAR_W * pct;
    this._hpFill.setFillStyle(color);
    const show = hp < maxHp && hp > 0 && !this._depleted;
    this._hpBg.setVisible(show);
    this._hpFill.setVisible(show);
  }

  /**
   * @param {boolean} [instant]
   */
  _applyDepletedVisual(instant = false) {
    this._depleted = true;
    if (this._isTreeSprite && this._sprite) {
      // Same display size as full tree — stump art is already trunk-sized in-frame
      this._sprite.setFrame(TREE_FRAMES.tree.stump);
      this._sprite.setDisplaySize(TREE_DISPLAY, TREE_DISPLAY);
      this._sprite.setAlpha(1);
      this._sprite.setScale(1);
      if (!instant) {
        // tiny pop without resizing past the trunk footprint
        this._sprite.setScale(0.92);
        this._scene.tweens.add({
          targets: this._sprite, scaleX: 1, scaleY: 1, duration: 160, ease: 'Back.easeOut',
        });
      }
      this._shadow?.setAlpha(0.18);
    } else if (this._gfx) {
      this._gfx.clear();
      this._gfx.fillStyle(0x666666, 0.35);
      this._gfx.fillCircle(0, 0, this._vis.size * 0.6);
      this._gfx.setScale(1.0).setAlpha(0.35);
      this._shadow?.setAlpha(0.08);
    }
    // Stumps keep blocking; cleared non-trees do not
    this._syncSolid();
  }

  get depleted() { return !!this._depleted; }
  get id() { return this._id; }

  destroy() {
    this._scene?.clearResourceSolid?.(this._id);
    this._gfx?.destroy();
    this._sprite?.destroy();
    this._shadow?.destroy();
    this._hpBg?.destroy();
    this._hpFill?.destroy();
  }
}
