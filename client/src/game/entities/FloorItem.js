import * as Phaser from 'phaser';
import { EventBus } from '../EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

// items.png: 16×16 frames, 10 cols. seeds.png: 16×16, 7 cols.
const SHEET_COLS = { items: 10, seeds: 7 };
const DISPLAY_SIZE = 14; // rendered size in world (< tile size = 16px)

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

    // Sparkle ring (pulsing alpha circle drawn with Graphics)
    this._ring = scene.add.graphics().setDepth(this.worldY - 0.5);
    this._ring.lineStyle(1, 0xffff88, 0.7);
    this._ring.strokeCircle(this.worldX, this.worldY, 9);
    scene.tweens.add({
      targets: this._ring, alpha: 0.1, duration: 700,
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

    if (cols && scene.textures.exists(key)) {
      const frame = def.spriteFrame;
      // Phaser spritesheet frame index → renders the correct 16×16 tile
      const img = scene.add.image(0, 0, key, frame).setDisplaySize(DISPLAY_SIZE, DISPLAY_SIZE);
      this._container.add(img);
    } else {
      // Fallback colored dot if spritesheet not loaded
      const dot = scene.add.graphics();
      dot.fillStyle(0xffd700, 1);
      dot.fillCircle(0, 0, 5);
      this._container.add(dot);
    }

    // Quantity badge (shown if > 1)
    this._qtyText = scene.add.text(5, 2, '', {
      fontSize: '6px', color: '#ffffff',
      stroke: '#000000', strokeThickness: 2,
    }).setOrigin(0, 0).setDepth(this.worldY + 1);
  }

  setQuantity(qty) {
    if (this._qtyText) {
      this._qtyText.setText(qty > 1 ? `x${qty}` : '');
    }
  }

  destroy() {
    this._container.destroy();
    this._ring.destroy();
    if (this._qtyText) this._qtyText.destroy();
  }
}



