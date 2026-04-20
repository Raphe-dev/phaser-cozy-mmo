import * as Phaser from 'phaser';

// Visual config per resource type: color, size, shape
const VISUALS = {
  tree:       { fill: 0x2d8a20, stroke: 0x1a5210, size: 11, shape: 'tree'    },
  pinecone:   { fill: 0x7a5230, stroke: 0x4a3010, size:  5, shape: 'circle'  },
  mushroom:   { fill: 0xb060c0, stroke: 0x703080, size:  7, shape: 'mushroom'},
  shell:      { fill: 0xf0d060, stroke: 0xb09030, size:  5, shape: 'circle'  },
  bottle:     { fill: 0x40a0e0, stroke: 0x206090, size:  5, shape: 'rect'    },
  rock:       { fill: 0x909090, stroke: 0x505050, size:  9, shape: 'circle'  },
  ore_copper: { fill: 0xd06830, stroke: 0x904020, size:  8, shape: 'gem'     },
  ore_silver: { fill: 0xb0c8d8, stroke: 0x708090, size:  8, shape: 'gem'     },
  ore_gold:   { fill: 0xf0c010, stroke: 0xb08000, size:  8, shape: 'gem'     },
  ore_diamond:{ fill: 0x50e8f8, stroke: 0x1090b0, size:  8, shape: 'gem'     },
};

const HP_BAR_W = 16;
const HP_BAR_H = 2;

export class ResourceNode {
  constructor(scene, schema) {
    this._scene       = scene;
    this._id          = schema.id;
    this.resourceType = schema.type;
    this.worldX       = schema.x * 16 + 8;
    this.worldY       = schema.y * 16 + 8;
    this._maxHp       = schema.maxHp || 1;

    const vis = VISUALS[schema.visualType] || VISUALS.rock;
    this._vis = vis;

    // Main graphics object
    this._gfx = scene.add.graphics()
      .setDepth(this.worldY)
      .setPosition(this.worldX, this.worldY);
    this._drawShape(vis, vis.fill, 1);

    // HP bar (hidden until damaged)
    const bx = this.worldX - HP_BAR_W / 2;
    const by = this.worldY - vis.size - 6;
    this._hpBg   = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x330000).setOrigin(0, 0.5).setDepth(this.worldY + 0.1).setVisible(false);
    this._hpFill = scene.add.rectangle(bx, by, HP_BAR_W, HP_BAR_H, 0x44ff44).setOrigin(0, 0.5).setDepth(this.worldY + 0.2).setVisible(false);

    // If already damaged on join, show bar
    if (schema.hp < schema.maxHp) this._updateHpBar(schema.hp, schema.maxHp);
    if (schema.depleted) this._applyDepletedVisual();
  }

  _drawShape(vis, color, alpha) {
    const g = this._gfx;
    g.clear();
    g.fillStyle(color, alpha);
    g.lineStyle(1, vis.stroke, alpha);

    if (vis.shape === 'tree') {
      // Brown trunk + green canopy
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
      // Diamond-cut gem shape
      g.fillTriangle(-vis.size, 0, 0, -vis.size * 1.2, vis.size, 0);
      g.fillTriangle(-vis.size, 0, 0, vis.size * 0.8, vis.size, 0);
      g.strokeTriangle(-vis.size, 0, 0, -vis.size * 1.2, vis.size, 0);
      // Inner highlight
      g.fillStyle(0xffffff, alpha * 0.4);
      g.fillTriangle(-vis.size * 0.4, -vis.size * 0.2, 0, -vis.size * 0.8, vis.size * 0.4, -vis.size * 0.2);
    } else if (vis.shape === 'rect') {
      g.fillRect(-vis.size * 0.6, -vis.size, vis.size * 1.2, vis.size * 2);
      g.strokeRect(-vis.size * 0.6, -vis.size, vis.size * 1.2, vis.size * 2);
    } else {
      // Default circle (rock, shell, pinecone)
      g.fillCircle(0, 0, vis.size);
      g.strokeCircle(0, 0, vis.size);
      // Inner shadow circle
      g.fillStyle(0x000000, alpha * 0.15);
      g.fillCircle(vis.size * 0.25, vis.size * 0.25, vis.size * 0.55);
    }
  }

  /** Called when hp state changes (every hit). */
  onHit(hp, maxHp) {
    if (this._depleted) return;
    this._updateHpBar(hp, maxHp);
    this.shake();
    // Flash white briefly
    this._gfx.setAlpha(0);
    this._scene.tweens.add({
      targets: this._gfx, alpha: 1, duration: 80, ease: 'Linear',
    });
  }

  /** Called when depleted flag becomes true. */
  onDeplete() {
    this._depleted = true;
    this._hpBg.setVisible(false);
    this._hpFill.setVisible(false);
    this._scene.tweens.add({
      targets: this._gfx, scaleX: 1.15, scaleY: 1.15,
      alpha: 0.25, duration: 200, ease: 'Power2',
      onComplete: () => { this._applyDepletedVisual(); },
    });
  }

  /** Short horizontal shake tween (called on every hit). */
  shake() {
    if (this._shaking) return;
    this._shaking = true;
    const ox = this._gfx.x;
    this._scene.tweens.add({
      targets: this._gfx,
      x: ox + 2, duration: 40, ease: 'Linear', yoyo: true, repeat: 2,
      onComplete: () => { this._gfx.x = ox; this._shaking = false; },
    });
  }

  _updateHpBar(hp, maxHp) {
    const pct = Math.max(0, hp / maxHp);
    const color = pct > 0.6 ? 0x44ff44 : pct > 0.3 ? 0xffcc00 : 0xff4444;
    this._hpFill.width = HP_BAR_W * pct;
    this._hpFill.setFillStyle(color);
    const show = hp < maxHp && hp > 0;
    this._hpBg.setVisible(show);
    this._hpFill.setVisible(show);
  }

  _applyDepletedVisual() {
    this._gfx.clear();
    this._gfx.fillStyle(0x666666, 0.35);
    this._gfx.fillCircle(0, 0, this._vis.size * 0.6);
    this._gfx.setScale(1).setAlpha(0.35);
  }

  get depleted() { return !!this._depleted; }

  destroy() {
    this._gfx.destroy();
    this._hpBg.destroy();
    this._hpFill.destroy();
  }
}


