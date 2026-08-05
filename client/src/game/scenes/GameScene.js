import * as Phaser from 'phaser';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }          from '../EventBus.js';
import { colyseusService }   from '../ColyseusClient.js';
import { registerScene, unregisterScene } from '../SceneTransition.js';
import { LocalPlayer }       from '../entities/LocalPlayer.js';
import { RemotePlayer }      from '../entities/RemotePlayer.js';
import { FloorItem }         from '../entities/FloorItem.js';
import { DayNightSystem }    from '../DayNightSystem.js';
import { registerWindSway, updateWindSway, clearWindSway } from '../WindSway.js';
import { playLevelUpFx }     from '../LevelUpFx.js';
import { GAME_ZOOM }         from '../visualConfig.js';
const TILE_SIZE = 16;
const MAP_TILES = 32;
const WORLD_PX  = MAP_TILES * TILE_SIZE; // 512
/**
 * GameScene — town hub.
 * Joins my_room, renders a procedural 32×32 tilemap,
 * a LocalPlayer (WASD/arrows), and RemotePlayers for other clients.
 */
export class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  async create() {
    this._active        = true;
    this._room          = null;
    this._player        = null;
    this._remotePlayers = new Map();
    this._floorItems    = new Map();
    this._nearFloorId   = null;
    this._hintLabel     = null;
    this._actionCtxKey  = null;

    // Stale-join guard: increment so any in-flight joinRoom from a previous create()
    // can detect it is obsolete and skip _bindState.
    this._joinId = (this._joinId || 0) + 1;
    const myJoinId = this._joinId;

    this._buildTilemap();
    this._player = new LocalPlayer(this, WORLD_PX / 2, WORLD_PX / 2);
    this._dayNight = new DayNightSystem(this);

    const cam = this.cameras.main;
    cam.startFollow(this._player.container, true);
    cam.setZoom(GAME_ZOOM);
    cam.setBounds(0, 0, WORLD_PX, WORLD_PX);
    cam.fadeIn(280, 18, 28, 22);

    this._eKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    this._onFloorClick = ({ floorItemId }) => { if (this._room) this._room.send('pickup', { floorItemId }); };
    this._onChatFocus  = (focused) => { this.input.keyboard.enabled = !focused; };
    this._onMobileAction = (ctx) => {
      if (!this._active || !this._room) return;
      if (ctx?.type === 'pickup' && ctx.floorItemId) {
        this._room.send('pickup', { floorItemId: ctx.floorItemId });
      }
    };
    this._onLevelUp = (payload) => {
      if (!this._active || !this._player) return;
      playLevelUpFx(this, this._player.x, this._player.y, payload);
    };

    EventBus.on('floor-item-clicked', this._onFloorClick, this);
    EventBus.on('chat-input-focused', this._onChatFocus,  this);
    EventBus.on('mobile-action', this._onMobileAction, this);
    EventBus.on('skill-level-up', this._onLevelUp, this);

    // Own room transitions for as long as this scene is the active gameplay scene.
    registerScene(this, () => colyseusService.leaveRoom('my_room'));

    try {
      this._room = await colyseusService.joinRoom('my_room');
      // Stale guard: a transition abandoned this join — bail silently.
      if (myJoinId !== this._joinId || !this._active) return;
      this._dayNight?.bindRoom(this._room);
      this._bindState(this._room);
    } catch (err) {
      if (!String(err?.message).includes('Abandoned')) {
        console.error('[GameScene] Could not join my_room:', err);
      }
    }

    // Only emit if the scene is still live — avoids overwriting FarmScene/ZoneScene's
    // room-ready after a rapid navigation that abandons this join.
    if (this._active) EventBus.emit('current-scene-ready', this);
  }
  /** Create a procedural 32×32 grass tilemap from tiles.png. */
  _buildTilemap() {
    // idx 55 = interior grass tile — plain flat center of the autotile block
    const data = Array.from({ length: MAP_TILES }, () => Array(MAP_TILES).fill(55));
    const map  = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const ts   = map.addTilesetImage('tiles');
    map.createLayer(0, ts, 0, 0).setDepth(0);
    this._placeTownDecor();
  }

  /** Light dressing so the hub doesn't feel empty. */
  _placeTownDecor() {
    if (!this.textures.exists('tree_shake')) return;
    const trees = [
      [40, 60], [80, 40], [450, 55], [480, 100],
      [50, 450], [90, 480], [430, 460], [470, 420],
      [200, 30], [310, 30], [200, 490], [310, 490],
    ];
    for (const [x, y] of trees) {
      const tree = this.add.image(x, y, 'tree_shake', 0)
        .setOrigin(0.5, 1)
        .setScale(1.2)
        .setDepth(y);
      registerWindSway(tree, { amp: 0.05 });
    }
  }
  /** Wire Colyseus state listeners for remote players + local stats. */
  _bindState(room) {
    const $               = getStateCallbacks(room);
    const trackedSessions = new Set();
    const processPlayer = (ps, sessionId) => {
      if (!this._active || trackedSessions.has(sessionId)) return;
      trackedSessions.add(sessionId);
      if (sessionId === room.sessionId) {
        const payload = { room, sessionId, sceneKey: 'GameScene' };
        EventBus.lastRoomReady = payload;
        EventBus.emit('room-ready', payload);
        const emit = () => {
          if (!this._active) return;
          EventBus.emit('player-stats', {
            hp: ps.hp, maxHp: ps.maxHp,
            energy: ps.energy, maxEnergy: ps.maxEnergy,
            gold: ps.gold, xp: ps.xp, level: ps.level,
          });
        };
        emit();
        ['hp', 'energy', 'gold', 'xp', 'level'].forEach(k => $(ps).listen(k, emit));
        $(ps).listen('lastMessage', (text) => { if (text && this._active) this._player?.showBubble(text); });
        return;
      }
      const rp = new RemotePlayer(
        this,
        ps.x || WORLD_PX / 2,
        ps.y || WORLD_PX / 2,
        ps.username || 'Unknown',
        sessionId,
      );
      this._remotePlayers.set(sessionId, rp);
      $(ps).listen('x', (x) => { if (this._active) rp.syncTo(x, ps.y); });
      $(ps).listen('y', (y) => { if (this._active) rp.syncTo(ps.x, y); });
      $(ps).listen('lastMessage', (text) => { if (text && this._active) rp.showBubble(text); });
    };
    $(room.state.players).onAdd(processPlayer);
    // Sync catch-up: onAdd does NOT retroactively fire for players already in the
    // initial-state snapshot (Colyseus 0.17 known pitfall). forEach covers them.
    room.state.players?.forEach(processPlayer);
    room.onStateChange((state) => {
      if (!this._active) return;
      // Add / catch-up new players
      state.players?.forEach(processPlayer);
      // Ghost-avatar fix: remove any RemotePlayer whose session is no longer in state
      for (const sid of [...this._remotePlayers.keys()]) {
        if (!state.players?.has(sid)) {
          const rp = this._remotePlayers.get(sid);
          if (rp) rp.destroy();
          this._remotePlayers.delete(sid);
          trackedSessions.delete(sid);
        }
      }
    });
    $(room.state.players).onRemove((_ps, sessionId) => {
      const rp = this._remotePlayers.get(sessionId);
      if (rp) { rp.destroy(); this._remotePlayers.delete(sessionId); }
      trackedSessions.delete(sessionId);
    });
    // ── Floor Items ──────────────────────────────────────────────────────
    const addFloorItem = (fi, id) => {
      if (!this._active || this._floorItems.has(id)) return;
      const item = new FloorItem(this, fi);
      item.setQuantity(fi.quantity);
      this._floorItems.set(id, item);
    };
    $(room.state.floorItems).onAdd(addFloorItem);
    room.state.floorItems?.forEach(addFloorItem);
    $(room.state.floorItems).onRemove((_fi, id) => {
      this._floorItems.get(id)?.destroy();
      this._floorItems.delete(id);
    });
    room.onStateChange((state) => {
      if (!this._active) return;
      state.players?.forEach(processPlayer);
      for (const sid of [...this._remotePlayers.keys()]) {
        if (!state.players?.has(sid)) {
          const rp = this._remotePlayers.get(sid);
          if (rp) rp.destroy();
          this._remotePlayers.delete(sid);
          trackedSessions.delete(sid);
        }
      }
      state.floorItems?.forEach(addFloorItem);
      for (const id of [...this._floorItems.keys()]) {
        if (!state.floorItems?.has(id)) {
          this._floorItems.get(id)?.destroy();
          this._floorItems.delete(id);
        }
      }
    });

    // ── Trade ──────────────────────────────────────────────────────────────
    room.onMessage('trade-request', ({ tradeId, fromSessionId }) => {
      EventBus.emit('trade-incoming', { tradeId, fromSessionId, room });
    });
    $(room.state.tradeOffers).onAdd((offer, tradeId) => {
      if (offer.fromSessionId === room.sessionId) {
        EventBus.emit('trade-offer-active', { tradeId, offer, room });
      } else if (offer.toSessionId === room.sessionId) {
        EventBus.emit('trade-offer-state-ready', { tradeId, offer, room });
      }
    });
  }
  update(_time, delta) {
    if (!this._active || !this._player) return;
    this._player.update(delta, this._room, null);
    this._dayNight?.update(_time, delta);
    updateWindSway(this, delta);
    this._updateFloorItemProximity();
    if (this._eKey && Phaser.Input.Keyboard.JustDown(this._eKey) && this._nearFloorId)
      this._room?.send('pickup', { floorItemId: this._nearFloorId });
  }
  _updateFloorItemProximity() {
    if (!this._player) return;
    const px = this._player.x, py = this._player.y;
    let nearId = null, nearDist = 48;
    this._floorItems.forEach((item, id) => {
      const dx = px - item.worldX, dy = py - item.worldY;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d < nearDist) { nearDist = d; nearId = id; }
    });
    this._nearFloorId = nearId;
    const hint = nearId ? `E — Pick up ${this._floorItems.get(nearId)?.itemName ?? ''}` : null;
    if (hint !== this._hintLabel) {
      this._hintLabel = hint;
      if (hint) EventBus.emit('interaction-available', { label: hint });
      else      EventBus.emit('interaction-gone');
    }
    // Drive FAB / Space action for floor loot in town (only when context changes)
    const nextCtx = nearId
      ? { type: 'pickup', label: 'Pick up', icon: '🎒', floorItemId: nearId }
      : null;
    const nextKey = nearId ?? null;
    if (nextKey !== this._actionCtxKey) {
      this._actionCtxKey = nextKey;
      EventBus.emit('action-context', nextCtx);
    }
  }
  shutdown() {
    this._active = false;
    unregisterScene(this);
    EventBus.removeListener('floor-item-clicked', this._onFloorClick, this);
    EventBus.removeListener('chat-input-focused', this._onChatFocus,  this);
    EventBus.removeListener('mobile-action',      this._onMobileAction, this);
    EventBus.removeListener('skill-level-up',     this._onLevelUp, this);
    EventBus.emit('action-context', null);
    this.input.keyboard.enabled = true; // always restore on shutdown
    this._dayNight?.destroy();
    this._dayNight = null;
    clearWindSway(this);
    this._player?.destroy();
    this._remotePlayers.forEach(rp => rp.destroy());
    this._remotePlayers.clear();
    this._floorItems.forEach(f => f.destroy());
    this._floorItems.clear();
    // leaveRoom is a no-op if the router already left — safe to call twice
    colyseusService.leaveRoom('my_room');
  }
}
