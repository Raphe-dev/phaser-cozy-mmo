import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';
import { FLOOR_ITEM_SIZE } from '../visualConfig.js';
import { makeWorldText } from '../WorldText.js';

// items.png: 16×16 frames, 10 cols. seeds.png: 16×16, 7 cols.
// farm_tools.png: 32×32, 5 cols × 3 rows. tools.png: legacy bag sheet.
const SHEET_COLS = { items: 10, seeds: 7, tools: 5, farm_tools: 5 };
const DISPLAY_SIZE = FLOOR_ITEM_SIZE;

export class FloorItem {
  constructor(scene, schema) {
    this._scene   = scene;
    this.id       = schema.id;
    this.worldX   = schema.x;
    this.worldY   = schema.y;

    const def = ITEM_BY_ID[schema.itemId];
    this.itemName = def?.name ?? schema.itemId;

    // Build the in-world sprite or fallback shape
    this._buildVisual(scene, schema.itemId, def);

    // Gentle bob tween
    this._scene.tweens.add({
      targets: this._container,
      y: this.worldY - 3,
      duration: 900,
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
    });

    // Soft glow + sparkle ring so loot pops on grass/sand
    this._glow = scene.add.circle(this.worldX, this.worldY, 10, 0xfff2a8, 0.22)
      .setDepth(this.worldY - 0.6);
    this._ring = scene.add.graphics().setDepth(this.worldY - 0.5);
    this._ring.lineStyle(1.5, 0xfff59a, 0.9);
    this._ring.strokeCircle(this.worldX, this.worldY, 11);
    scene.tweens.add({
      targets: [this._ring, this._glow], alpha: 0.15, duration: 750,
      ease: 'Sine.easeInOut', yoyo: true, repeat: -1,
    });

    // Click to pick up — emits floor-item-clicked for ZoneScene
    this._container.setInteractive(
      new Phaser.Geom.Rectangle(-DISPLAY_SIZE, -DISPLAY_SIZE, DISPLAY_SIZE * 2, DISPLAY_SIZE * 2),
      Phaser.Geom.Rectangle.Contains,
    );
    this._container.on('pointerdown', () => {
      EventBus.emit('floor-item-clicked', { floorItemId: this.id });
    });
    this._container.on('pointerover', () => {
      EventBus.emit('interaction-available', { label: `E — Pick up ${this.itemName}` });
    });
    this._container.on('pointerout', () => {
      EventBus.emit('interaction-gone');
    });
  }

  _buildVisual(scene, itemId, def) {
    this._container = scene.add.container(this.worldX, this.worldY).setDepth(this.worldY + 0.5);

    const key  = def?.spriteKey;
    const cols = SHEET_COLS[key];

    if (cols && scene.textures.exists(key) && def?.spriteFrame != null) {
      const frame = def.spriteFrame;
      // Phaser spritesheet frame index → renders the correct 16×16 tile
      const img = scene.add.image(0, 0, key, frame).setDisplaySize(DISPLAY_SIZE, DISPLAY_SIZE);
      this._container.add(img);
    } else {
      // Placeholder tile when catalogue/frame/texture is missing
      const g = scene.add.graphics();
      g.fillStyle(0x1f2937, 0.95);
      g.fillRoundedRect(-DISPLAY_SIZE / 2, -DISPLAY_SIZE / 2, DISPLAY_SIZE, DISPLAY_SIZE, 2);
      g.lineStyle(1, 0xfbbf24, 1);
      g.strokeRoundedRect(-DISPLAY_SIZE / 2, -DISPLAY_SIZE / 2, DISPLAY_SIZE, DISPLAY_SIZE, 2);
      this._container.add(g);
      const letter = (def?.name || itemId || '?').toString().charAt(0).toUpperCase();
      const txt = scene.add.text(0, 0, letter, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fbbf24',
      }).setOrigin(0.5);
      this._container.add(txt);
    }

    // Quantity badge (shown if > 1) — crisp world text
    this._qtyText = makeWorldText(scene, this.worldX + 6, this.worldY + 2, '', {
      fontSize: 10,
      originX: 0,
      originY: 0,
      depth: this.worldY + 1,
      strokeThickness: 3,
    });
  }

  setQuantity(qty) {
    if (this._qtyText) {
      this._qtyText.setText(qty > 1 ? `×${qty}` : '');
    }
  }

  destroy() {
    this._container?.destroy();
    this._ring?.destroy();
    this._glow?.destroy();
    this._qtyText?.destroy();
  }
}



