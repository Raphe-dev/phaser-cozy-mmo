import * as Phaser from 'phaser';
import { EventBus }        from '../EventBus.js';
import { colyseusService } from '../ColyseusClient.js';
import { LocalPlayer }     from '../entities/LocalPlayer.js';
import { bindZoneState }   from './ZoneStateBinder.js';
import { ITEM_BY_ID }      from '@shared/constants/items.js';
import { ZONE_CONFIGS }    from '@shared/constants/zones.js';

const TILE_SIZE   = 16;
const MAP_TILES   = 32;
const WORLD_PX    = MAP_TILES * TILE_SIZE;
const REACH_GATHER = 56;  // client-side proximity threshold (matches server)
const REACH_PICKUP = 48;

function dist(ax, ay, bx, by) { return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2); }

// Harvest text colors keyed by item id prefix / type
const YIELD_COLORS = {
  wood: '#b8860b', stone: '#aaaaaa', copper_nugget: '#d07030',
  silver_nugget: '#c8d0e0', gold_nugget: '#ffd700', diamond: '#40e0f0',
  pine_cone: '#8B4513', fawn_mushroom: '#d070d0', violet_webcap: '#9040a0',
  fresh_water_snail: '#f0c040', fresh_water_clam: '#f0c040', water_bottle: '#40a0e0',
};

/**
 * ZoneScene — forest / beach / mines.
 * Joins a ZoneRoom, renders LocalPlayer + RemotePlayers + Enemies.
 * Receives { type } from scene.start data.
 */
export class ZoneScene extends Phaser.Scene {
  constructor() { super('ZoneScene'); }

  init(data) { this._zoneType = data?.type || 'forest'; }

  async create() {
    this._active        = true;
    this._room          = null;
    this._player        = null;
    this._remotePlayers = new Map();
    this._enemies       = new Map();
    this._resources     = new Map();
    this._floorItems    = new Map();
    this._hintLabel     = null;  // currently shown hint text
    // Increment join counter so any previously-pending joinRoom promise
    // can detect it is stale and skip _bindState.
    this._joinId        = (this._joinId || 0) + 1;
    const myJoinId      = this._joinId;
    this._actionContextTick = 0;
    this._activeTool    = null;

    this._buildTilemap();
    this._player = new LocalPlayer(this, WORLD_PX / 2, WORLD_PX / 2);

    const cam = this.cameras.main;
    cam.startFollow(this._player.container, true);
    cam.setZoom(2);
    cam.setBounds(0, 0, WORLD_PX, WORLD_PX);

    this._spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this._eKey     = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    this._onAttack     = () => { if (this._player) this._player.swing(this._room, this._enemies); };
    this._onFloorClick = ({ floorItemId }) => { if (this._room) this._room.send('pickup', { floorItemId }); };
    this._onChatFocus  = (focused) => { this.input.keyboard.enabled = !focused; };
    this._onActiveItem = (itemId) => { this._activeTool = itemId; };
    this._onMobileAction = (ctx) => {
      if (!this._active || !this._room) return;
      switch (ctx.type) {
        case 'pickup': this._room.send('pickup',  { floorItemId: ctx.floorItemId }); break;
        case 'gather':
          if (!this._checkToolForResource(ctx.resourceId)) break;
          this._room.send('gather', { resourceId: ctx.resourceId });
          break;
        case 'attack': EventBus.emit('attack'); break;
      }
    };
    EventBus.on('attack',             this._onAttack,       this);
    EventBus.on('floor-item-clicked', this._onFloorClick,   this);
    EventBus.on('chat-input-focused', this._onChatFocus,    this);
    EventBus.on('change-room',        this._onChangeRoom,   this);
    EventBus.on('mobile-action',      this._onMobileAction, this);
    EventBus.on('active-item-changed',this._onActiveItem,   this);

    try {
      this._room = await colyseusService.joinRoom(`zone_${this._zoneType}`, { type: this._zoneType });
      // Stale-join guard: _onChangeRoom already called leaveRoom (which abandons
      // the pending join), so just bail — no need to call leaveRoom again.
      if (myJoinId !== this._joinId || !this._active) return;
      bindZoneState(this, this._room);
      EventBus.emit('current-scene-ready', this);
    } catch (err) {
      // Abandoned joins throw a labelled error — suppress the console noise.
      if (!String(err?.message).includes('Abandoned')) {
        console.error('[ZoneScene] join error:', err);
      }
    }
  }

  _buildTilemap() {
    // Pick the interior (flat, no-edge) tile for each biome
    // forest=271 (dark green), beach=82 (sandy), mines=370 (dark stone)
    const BIOME_TILE = { forest: 271, beach: 82, mines: 370 };
    const tileIdx = BIOME_TILE[this._zoneType] ?? 271;
    const data    = Array.from({ length: MAP_TILES }, () => Array(MAP_TILES).fill(tileIdx));
    const map     = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    map.createLayer(0, map.addTilesetImage('tiles'), 0, 0).setDepth(0);
  }

  /** Floating "+N ItemName" text that rises and fades. */
  _showGatherText(itemId, qty, worldX, worldY) {
    const def   = ITEM_BY_ID[itemId];
    const label = `+${qty} ${def?.name ?? itemId}`;
    const color = YIELD_COLORS[itemId] || '#ffffff';
    const tx    = worldX ?? (this._player?.x ?? WORLD_PX / 2);
    const ty    = worldY ?? (this._player?.y ?? WORLD_PX / 2);
    const txt   = this.add.text(tx, ty - 8, label, {
      fontSize: '7px', color, stroke: '#000000', strokeThickness: 2,
    }).setDepth(1000).setOrigin(0.5, 1);
    this.tweens.add({
      targets: txt, y: ty - 28, alpha: 0, duration: 900,
      ease: 'Power1', onComplete: () => txt.destroy(),
    });
  }

  _onChangeRoom({ type, ownerId }) {
    this._active = false;
    // Leave the room immediately so the server removes the player ASAP —
    // without this, shutdown() fires too late and enemies may still attack
    // the phantom player for up to one aiTick cycle (200 ms).
    colyseusService.leaveRoom(`zone_${this._zoneType}`);
    if (type === 'town')                                    this.scene.start('GameScene');
    else if (type === 'farm')                               this.scene.start('FarmScene', { ownerId });
    else if (['forest', 'beach', 'mines'].includes(type))   this.scene.restart({ type });
  }

  update(_time, delta) {
    if (!this._active || !this._player) return;
    this._player.update(delta, this._room, this._enemies);

    // Space bar attack — checked each frame so it is responsive
    if (this._spaceKey && Phaser.Input.Keyboard.JustDown(this._spaceKey))
      this._player.swing(this._room, this._enemies);

    this._updateInteraction();

    // E-key handling for gather/pickup
    if (this._eKey && Phaser.Input.Keyboard.JustDown(this._eKey))
      this._handleEKey();

    // Context action button — throttled to ~200 ms
    this._actionContextTick += delta;
    if (this._actionContextTick >= 200) {
      this._actionContextTick = 0;
      this._updateActionContext();
    }
  }

  _updateInteraction() {
    if (!this._player) return;
    const px = this._player.x, py = this._player.y;

    // Find nearest active resource
    let nearResId = null, nearResDist = REACH_GATHER;
    this._resources.forEach((node, id) => {
      if (node.depleted) return;
      const d = dist(px, py, node.worldX, node.worldY);
      if (d < nearResDist) { nearResDist = d; nearResId = id; }
    });

    // Find nearest floor item
    let nearFloorId = null, nearFloorDist = REACH_PICKUP;
    this._floorItems.forEach((item, id) => {
      const d = dist(px, py, item.worldX, item.worldY);
      if (d < nearFloorDist) { nearFloorDist = d; nearFloorId = id; }
    });

    // Store for E-key and FAB context — hint UI removed (FAB covers it)
    this._nearResId   = nearResId;
    this._nearFloorId = nearFloorId;
  }

  /** Returns true if the player has the required tool (or none is needed). Emits a toast if not. */
  _checkToolForResource(resourceId) {
    const node = this._resources.get(resourceId);
    if (!node) return true;
    const zoneCfg  = ZONE_CONFIGS[this._zoneType];
    const resCfg   = zoneCfg?.resources?.find(r => r.type === node.resourceType);
    const required = resCfg?.toolRequired;
    if (!required) return true;
    if (this._activeTool === required) return true;
    const toolName = ITEM_BY_ID[required]?.name ?? required;
    EventBus.emit('toast', { message: `You need a ${toolName}!`, type: 'warning' });
    return false;
  }

  _handleEKey() {
    if (!this._room) return;
    if (this._nearResId) {
      if (!this._checkToolForResource(this._nearResId)) return;
      this._room.send('gather', { resourceId: this._nearResId });
    } else if (this._nearFloorId) {
      this._room.send('pickup', { floorItemId: this._nearFloorId });
    }
  }

  _updateActionContext() {
    const px = this._player?.container?.x ?? 0;
    const py = this._player?.container?.y ?? 0;
    const state = this._room?.state;
    if (!state) { EventBus.emit('action-context', null); return; }

    let action = null;

    // Priority 1 — Enemy nearby
    if (!action && this._enemies) {
      for (const [, enemy] of this._enemies) {
        if (!enemy._dead) {
          const d = Phaser.Math.Distance.Between(px, py, enemy._lastX ?? 0, enemy._lastY ?? 0);
          if (d < 48) { action = { type: 'attack', label: 'Attack', icon: '⚔️' }; break; }
        }
      }
    }
    // Priority 2 — Floor item (loot drop)
    if (!action && this._nearFloorId) {
      action = { type: 'pickup', label: 'Pick up', icon: '🎒', floorItemId: this._nearFloorId };
    }
    // Priority 3 — Nearby resource node
    if (!action && this._nearResId) {
      action = { type: 'gather', label: 'Gather', icon: '🪵', resourceId: this._nearResId };
    }

    EventBus.emit('action-context', action);
  }

  shutdown() {
    this._active = false;
    EventBus.removeListener('attack',              this._onAttack,       this);
    EventBus.removeListener('floor-item-clicked',  this._onFloorClick,   this);
    EventBus.removeListener('chat-input-focused',  this._onChatFocus,    this);
    EventBus.removeListener('change-room',         this._onChangeRoom,   this);
    EventBus.removeListener('mobile-action',       this._onMobileAction, this);
    EventBus.removeListener('active-item-changed', this._onActiveItem,   this);
    EventBus.emit('action-context', null);
    this.input.keyboard.enabled = true;
    this._player?.destroy();
    this._remotePlayers.forEach(rp => rp.destroy());
    this._remotePlayers.clear();
    this._enemies.forEach(e => e.destroy());
    this._enemies.clear();
    this._resources.forEach(r => r.destroy());
    this._resources.clear();
    this._floorItems.forEach(f => f.destroy());
    this._floorItems.clear();
    // leaveRoom is a no-op if _onChangeRoom already called it — safe to call twice
    colyseusService.leaveRoom(`zone_${this._zoneType}`);
  }
}

