import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';
import { LOOT, canLootPrivate, canMagnet } from '@shared/constants/loot.js';
import { FLOOR_ITEM_SIZE } from '../visualConfig.js';
import { makeWorldText } from '../WorldText.js';
import { colyseusService } from '../ColyseusClient.js';

/** Phaser 4 solid fill tint for silhouette outline sprites. */
function applyFillTint(img, color) {
  if (!img) return;
  if (typeof img.setTint === 'function') {
    img.setTint(color);
    if (typeof img.setTintMode === 'function') {
      const mode = Phaser.TintModes?.FILL ?? 1; // FILL enum / fallback
      img.setTintMode(mode);
    }
  }
}

// items.png: 16×16 frames, 10 cols. seeds.png: 16×16, 7 cols.
const SHEET_COLS = {
  items: 10, seeds: 7, tools: 5, farm_tools: 5, weapons: 3,
  pig_baby: 4, chicken_baby: 4, pig: 4, chicken: 4,
};
const DISPLAY_SIZE = FLOOR_ITEM_SIZE;
/** Thin circle ring for combat / monster loot. */
const CIRCLE_R = DISPLAY_SIZE / 2 + 2;

/**
 * Thin pixel-contour outline (1px ring only — not a thick halo).
 */
const CONTOUR_DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
];

export class FloorItem {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} schema FloorItemSchema-like
   */
  constructor(scene, schema) {
    this._scene   = scene;
    this.id       = schema.id;
    this.worldX   = schema.x;
    this.worldY   = schema.y;
    this._schema  = schema;
    this.itemId   = schema.itemId;
    this.ownerId  = schema.ownerId || '';
    this.privateUntil = schema.privateUntil || 0;
    this.magnetAfter  = schema.magnetAfter || 0;
    this.isChip   = !!schema.isChip;
    this.origin   = schema.origin || '';

    const def = ITEM_BY_ID[schema.itemId];
    this.itemName = def?.name ?? schema.itemId;

    this._magnetTarget = null;
    this._bobBaseY = schema.y;
    this._contourSprites = [];
    this._outlineMode = this._resolveOutlineMode();

    this._buildVisual(scene, schema.itemId, def);
    this.setQuantity(schema.quantity ?? 1);
    this._wasLootable = this.canLocalLoot();
    this._refreshPrivacyVisual();

    this._bobTween = this._scene.tweens.add({
      targets: this._container,
      y: this._bobBaseY - 2,
      duration: 900,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    });

    this._container.setInteractive(
      new Phaser.Geom.Rectangle(-DISPLAY_SIZE, -DISPLAY_SIZE, DISPLAY_SIZE * 2, DISPLAY_SIZE * 2),
      Phaser.Geom.Rectangle.Contains,
    );
    this._container.on('pointerdown', () => {
      EventBus.emit('floor-item-clicked', { floorItemId: this.id });
    });
    this._container.on('pointerover', () => {
      const mine = this.canLocalLoot();
      EventBus.emit('interaction-available', {
        label: mine
          ? `E — Pick up ${this.itemName}`
          : `${this.itemName} (private)`,
      });
    });
    this._container.on('pointerout', () => {
      EventBus.emit('interaction-gone');
    });
  }

  /**
   * combat → circle; gather resources → white pixel contour around sprite.
   */
  _resolveOutlineMode() {
    const o = this.origin || '';
    if (o === 'combat') return 'circle';
    if (o === 'gather' || this.isChip) return 'contour';
    return 'contour';
  }

  _buildVisual(scene, itemId, def) {
    this._container = scene.add.container(this.worldX, this.worldY)
      .setDepth(this.worldY + 0.5);

    const key  = def?.spriteKey;
    const cols = SHEET_COLS[key];
    const hasSprite = !!(cols && scene.textures.exists(key) && def?.spriteFrame != null);

    // Circle ring for monster loot (behind icon)
    this._circleGfx = scene.add.graphics();
    this._container.add(this._circleGfx);

    if (hasSprite) {
      // Contour first (under main icon) — solid white copies of the frame
      if (this._outlineMode === 'contour') {
        this._buildContour(scene, key, def.spriteFrame, 0xffffff);
      }

      const img = scene.add.image(0, 0, key, def.spriteFrame)
        .setDisplaySize(DISPLAY_SIZE, DISPLAY_SIZE);
      this._icon = img;
      this._container.add(img);
    } else {
      const g = scene.add.graphics();
      g.fillStyle(0x1f2937, 0.95);
      g.fillRoundedRect(-DISPLAY_SIZE / 2, -DISPLAY_SIZE / 2, DISPLAY_SIZE, DISPLAY_SIZE, 2);
      this._container.add(g);
      const letter = (def?.name || itemId || '?').toString().charAt(0).toUpperCase();
      const txt = scene.add.text(0, 0, letter, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fbbf24',
      }).setOrigin(0.5);
      this._container.add(txt);
      if (this._outlineMode === 'contour') this._outlineMode = 'circle';
    }

    this._qtyText = makeWorldText(scene, this.worldX + 6, this.worldY + 2, '', {
      fontSize: 10,
      originX: 0,
      originY: 0,
      depth: this.worldY + 1,
      strokeThickness: 3,
    });

    this._drawOutline(0xffffff, 1);
  }

  /**
   * Classic pixel outline: offset solid-color silhouettes of the same frame.
   * Cheap, reliable, no WebGL filter cameras (avoids breaking gather cast loop).
   */
  _buildContour(scene, key, frame, color) {
    this._contourSprites = [];
    for (const [ox, oy] of CONTOUR_DIRS) {
      const s = scene.add.image(ox, oy, key, frame)
        .setDisplaySize(DISPLAY_SIZE, DISPLAY_SIZE)
        .setVisible(true);
      // Solid fill tint = opaque silhouette of the sprite shape (Phaser 4 API)
      applyFillTint(s, color);
      this._contourSprites.push(s);
      this._container.add(s);
    }
  }

  _setContourColor(color) {
    for (const s of this._contourSprites) {
      applyFillTint(s, color);
    }
  }

  _setContourVisible(v) {
    for (const s of this._contourSprites) s.setVisible(v);
  }

  _drawOutline(color, alpha) {
    if (this._outlineMode === 'circle') {
      this._setContourVisible(false);
      if (this._circleGfx) {
        this._circleGfx.clear();
        this._circleGfx.lineStyle(1, color, alpha); // thin stroke
        this._circleGfx.strokeCircle(0, 0, CIRCLE_R);
        this._circleGfx.setVisible(true);
        this._circleGfx.setAlpha(1);
      }
    } else {
      if (this._circleGfx) {
        this._circleGfx.clear();
        this._circleGfx.setVisible(false);
      }
      // Pure white contour for resources; dim when private
      const c = alpha < 0.7 ? 0xcbd5e1 : 0xffffff;
      this._setContourColor(c);
      this._setContourVisible(true);
      for (const s of this._contourSprites) s.setAlpha(alpha);
    }
  }

  canLocalLoot() {
    return canLootPrivate(
      { ownerId: this.ownerId, privateUntil: this.privateUntil },
      colyseusService.userId,
    );
  }

  canLocalMagnet() {
    return this.canLocalLoot() && canMagnet({ magnetAfter: this.magnetAfter });
  }

  syncFromSchema(schema) {
    if (!schema) return;
    this._schema = schema;
    this.ownerId = schema.ownerId || '';
    this.privateUntil = schema.privateUntil || 0;
    this.magnetAfter = schema.magnetAfter || 0;
    this.isChip = !!schema.isChip;
    if (schema.origin) {
      this.origin = schema.origin;
      this._outlineMode = this._resolveOutlineMode();
    }
    // Server now moves items during magnet — blend toward server pos.
    // While locally pulling, keep client lerp (don't snap back to old spawn).
    if (!this._magnetTarget) {
      this.worldX = schema.x;
      this.worldY = schema.y;
      this._bobBaseY = schema.y;
      if (this._container) {
        this._container.x = schema.x;
        // bob owns y offset while idle
      }
    } else {
      // Softly track server if it's ahead toward the player
      this._serverX = schema.x;
      this._serverY = schema.y;
    }
    this.setQuantity(schema.quantity ?? 1);
    this._refreshPrivacyVisual();
  }

  _refreshPrivacyVisual() {
    const lootable = this.canLocalLoot();
    if (lootable) {
      const color = this._outlineMode === 'circle'
        ? (this.isChip ? 0xa7f3d0 : 0xfff59a)
        : 0xffffff;
      this._drawOutline(color, 1);
      this._container?.setAlpha(1);
    } else {
      this._drawOutline(0x94a3b8, 0.5);
      this._container?.setAlpha(0.55);
    }
  }

  /**
   * @param {number} delta
   * @param {{ x: number, y: number }|null} playerPos
   */
  update(delta, playerPos) {
    this._privacyTick = (this._privacyTick || 0) + delta;
    if (this._privacyTick > 400) {
      this._privacyTick = 0;
      const lootable = this.canLocalLoot();
      if (lootable !== this._wasLootable) {
        this._wasLootable = lootable;
        this._refreshPrivacyVisual();
      }
    }

    if (!this._container || !playerPos || !this.canLocalMagnet()) {
      this._magnetTarget = null;
      this._resumeBob();
      return;
    }

    const cx = this._container.x;
    const cy = this._container.y;
    const dx = playerPos.x - cx;
    const dy = playerPos.y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);

    // Stardew feel: fly in from attract range; server moves + collects close in
    const attractR = LOOT.magnetAttractRadiusPx ?? LOOT.magnetRadiusPx ?? 56;
    if (d < attractR && d > 0.5) {
      this._pauseBob();
      this._magnetTarget = playerPos;
      // Prefer flying to the player; if server already moved ahead, ease that in
      let tx = playerPos.x;
      let ty = playerPos.y;
      if (this._serverX != null && this._serverY != null) {
        // 30% server / 70% player keeps visual smooth without fighting authority
        tx = playerPos.x * 0.7 + this._serverX * 0.3;
        ty = playerPos.y * 0.7 + this._serverY * 0.3;
      }
      const ddx = tx - cx;
      const ddy = ty - cy;
      const dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
      const t = 1 - Math.min(1, d / attractR);
      const speed = (LOOT.magnetSpeedPx + t * 100) * (delta / 1000);
      const step = Math.min(1, speed / dd);
      this._container.x += ddx * step;
      this._container.y += ddy * step;
      this.worldX = this._container.x;
      this.worldY = this._container.y;
      this._container.setDepth(this.worldY + 0.5);
      if (this._qtyText) {
        this._qtyText.setPosition(this.worldX + 6, this.worldY + 2);
        this._qtyText.setDepth(this.worldY + 1);
      }
    } else {
      this._magnetTarget = null;
      this._serverX = null;
      this._serverY = null;
      this._resumeBob();
    }
  }

  _pauseBob() {
    if (this._bobTween?.isPlaying?.()) this._bobTween.pause();
  }

  _resumeBob() {
    if (this._bobTween && this._bobTween.isPaused?.()) {
      this._bobBaseY = this.worldY;
      this._container.y = this.worldY;
      this._bobTween.play();
    }
  }

  setQuantity(qty) {
    if (this._qtyText) {
      this._qtyText.setText(qty > 1 ? `×${qty}` : '');
    }
  }

  destroy() {
    this._bobTween?.stop();
    this._container?.destroy();
    this._qtyText?.destroy();
    this._contourSprites = [];
    this._circleGfx = null;
    this._icon = null;
    this._container = null;
  }
}
