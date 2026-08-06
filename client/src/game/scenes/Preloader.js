import * as Phaser from 'phaser';
import { colyseusService } from '../ColyseusClient.js';

const PLAYER_LAYERS = ['body', 'hair', 'top', 'bottom', 'shoes', 'hat'];

// Bat animation definitions — frameRate in fps (1000 / ms_per_frame)
// Idle uses the wing-flap row so hovering bats still look alive.
const BAT_ANIMS = [
  { key: 'bat_purple_idle',       frames: [16, 17, 18, 19], frameRate: 8,  repeat: -1 },
  { key: 'bat_purple_walk_down',  frames: [0,  1,  2,  3],  frameRate: 10, repeat: -1 },
  { key: 'bat_purple_walk_up',    frames: [4,  5,  6,  7],  frameRate: 10, repeat: -1 },
  { key: 'bat_purple_walk_left',  frames: [8,  9,  10, 11], frameRate: 10, repeat: -1 },
  { key: 'bat_purple_walk_right', frames: [12, 13, 14, 15], frameRate: 10, repeat: -1 },
  { key: 'bat_purple_die',        frames: [20, 21, 22, 23], frameRate: 8,  repeat:  0 },
];

export class Preloader extends Phaser.Scene {
  constructor() { super('Preloader'); }

  init() {
    const cx = 256;
    const cy = 256;
    this.add.rectangle(cx, cy, 468, 2).setStrokeStyle(1, 0xffffff);
    const bar = this.add.rectangle(cx - 230, cy, 4, 8, 0xffffff);
    this.load.on('progress', (p) => { bar.width = 4 + 460 * p; });
  }

  preload() {
    this.load.setPath('assets/assets');

    // Player — 256×384, frame 32×32 → 8 cols × 12 rows
    // Layout: each layer has 2 rows (left, right). Rows 1,3,5,7,9,11 = right-facing.
    this.load.spritesheet('player', 'player.png', {
      frameWidth: 32, frameHeight: 32,
    });

    // Tileset — 864×800, tile 16×16
    this.load.image('tiles', 'tiles/tiles.png');

    // Enemy bat_purple — 64×96, frame 16×16 → 4 cols × 6 rows
    this.load.spritesheet('bat_purple', 'enemies/bat/bat_purple.png', {
      frameWidth: 16, frameHeight: 16,
    });

    // Crops — 16×16 frames (96×592 sheet: 6 cols, each crop occupies 5 rows of stages)
    this.load.spritesheet('crops', 'farming/crops.png', {
      frameWidth: 16, frameHeight: 16,
    });

    // Wet-soil variant — same layout as crops
    this.load.spritesheet('crops_wet', 'farming/crops_wet.png', {
      frameWidth: 16, frameHeight: 16,
    });

    // Item icons — used by ItemBar, InventoryModal, and FloorItem world rendering
    // items.png: 16×16 per frame, 10 cols  |  seeds.png: 16×16, 7 cols
    this.load.spritesheet('items', 'ui/items.png',        { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('seeds', 'farming/seeds.png',   { frameWidth: 16, frameHeight: 16 });
    // Legacy bag/churn sheet (kept for any old refs)
    this.load.spritesheet('tools', 'farming/tools.png',   { frameWidth: 32, frameHeight: 32 });
    // Farm tool tiers: 5 cols × 3 rows (basic / iron / steel), 32×32
    this.load.spritesheet('farm_tools', 'farming/farm_tools.png', { frameWidth: 32, frameHeight: 32 });
    // Combat weapons: 3 cols × 1 row (sword, battle axe, dagger), 32×32
    this.load.spritesheet('weapons', 'farming/weapons.png', { frameWidth: 32, frameHeight: 32 });

    // Decorative props (farm dressing)
    // scarecrows.png 96×96 → 32×32 frames (3×3)
    this.load.spritesheet('scarecrows', 'farming/scarecrows.png', {
      frameWidth: 32, frameHeight: 32,
    });
    // tree_shake.png 128×256 → 32×32 frames (decor / wind sway)
    this.load.spritesheet('tree_shake', 'tiles/tree_shake.png', {
      frameWidth: 32, frameHeight: 32,
    });
    // Chopable nodes: deciduous tree, stump, pine, pine stump (32×32, 4 frames)
    this.load.spritesheet('tree_nodes', 'tiles/tree_nodes.png', {
      frameWidth: 32, frameHeight: 32,
    });

    // Sound effects — OGG + MP3 under assets/assets/sfx/
    // Optional: load errors are ignored so a missing clip never blocks the game.
    this.load.setPath('assets/assets/sfx');
    const sfxKeys = [
      'sfx_till', 'sfx_water', 'sfx_plant', 'sfx_harvest',
      'sfx_swing', 'sfx_hit', 'sfx_die', 'sfx_pickup',
    ];
    sfxKeys.forEach((key) => {
      this.load.audio(key, [`${key}.ogg`, `${key}.mp3`]);
    });
    // Soft-fail optional audio so SPA/HTML fallbacks or missing files don't throw.
    this.load.on('loaderror', (file) => {
      if (file?.type === 'audio' || sfxKeys.includes(file?.key)) {
        // Remove the failed entry so Phaser does not keep retrying decode.
        if (file?.key && this.cache?.audio?.exists(file.key)) {
          this.cache.audio.remove(file.key);
        }
      }
    });
    this.load.setPath('assets/assets'); // restore default path
  }

  create() {
    // Create a small 4×4 leaf-green square texture for harvest particle VFX
    if (!this.textures.exists('particle_leaf')) {
      const gfx = this.add.graphics();
      gfx.fillStyle(0x55cc44, 1);
      gfx.fillRect(0, 0, 4, 4);
      gfx.generateTexture('particle_leaf', 4, 4);
      gfx.destroy();
    }

    this._registerPlayerAnims();
    this._registerEnemyAnims();
    // Boot directly into the player's own farm so the FarmRoom is created/joined
    // on first load — no stale-room race condition from navigating via GameScene.
    this.scene.start('FarmScene', { ownerId: colyseusService.userId });
  }

  _registerPlayerAnims() {
    // 8 cols × 12 rows at 32×32. Each layer i has:
    //   left  row = i*2     (skip — use flipX instead)
    //   right row = i*2 + 1 → base frame = (i*2+1) * 8
    PLAYER_LAYERS.forEach((layer, i) => {
      const base = (i * 2 + 1) * 8; // first frame of right-facing row

      if (!this.anims.exists(`player_${layer}_walk`)) {
        this.anims.create({
          key: `player_${layer}_walk`,
          frames: this.anims.generateFrameNumbers('player', { start: base, end: base + 7 }),
          frameRate: 8,
          repeat: -1,
        });
      }

      if (!this.anims.exists(`player_${layer}_idle`)) {
        this.anims.create({
          key: `player_${layer}_idle`,
          frames: this.anims.generateFrameNumbers('player', { frames: [base] }),
          frameRate: 1,
          repeat: 0,
        });
      }
    });
  }

  _registerEnemyAnims() {
    BAT_ANIMS.forEach(({ key, frames, frameRate, repeat }) => {
      if (!this.anims.exists(key)) {
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers('bat_purple', { frames }),
          frameRate,
          repeat,
        });
      }
    });
  }
}
