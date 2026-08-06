import * as Phaser from 'phaser';
import { EventBus }        from '../EventBus.js';
import { colyseusService } from '../ColyseusClient.js';
import { registerScene, unregisterScene } from '../SceneTransition.js';
import { ActionChannel }   from '../ActionChannel.js';
import { LocalPlayer }     from '../entities/LocalPlayer.js';
import { bindZoneState }   from './ZoneStateBinder.js';
import { floatText }       from '../WorldText.js';
import { DayNightSystem }  from '../DayNightSystem.js';
import { registerWindSway, updateWindSway, clearWindSway } from '../WindSway.js';
import { GAME_ZOOM }       from '../visualConfig.js';
import { ITEM_BY_ID, isToolFamily, hasToolFamily, bestToolId } from '@shared/constants/items.js';
import { ZONE_CONFIGS }    from '@shared/constants/zones.js';
import { skillForResource } from '@shared/constants/skills.js';
import { playLevelUpFx }   from '../LevelUpFx.js';
import { LOOT }            from '@shared/constants/loot.js';
import { playLootPop, playLootTick } from '../SoundHelper.js';

const TILE_SIZE   = 16;
const MAP_TILES   = 32;
const WORLD_PX    = MAP_TILES * TILE_SIZE;
const REACH_GATHER = 56;  // client-side proximity threshold (matches server)
const REACH_PICKUP = LOOT.pickupRadiusPx;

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
    // ZoneScene is reused for forest/beach/mines. Tear down anything left from
    // a prior life before rebinding (shutdown can race with async create).
    this._teardownListeners();
    this._stopAutoGather();
    this._channel?.destroy();
    this._channel = null;

    this._active        = true;
    this._room          = null;
    this._player        = null;
    this._remotePlayers = new Map();
    this._enemies       = new Map();
    this._resources     = new Map();
    this._floorItems    = new Map();
    /** @type {Map<string, { id: string, x: number, y: number, r: number }>} */
    this._solids        = new Map(); // trunk / stump / rock footprints
    this._hintLabel     = null;  // currently shown hint text
    // Increment join + bind counters so stale async joins / old Colyseus
    // handlers never bind or mutate the next zone after a room switch.
    this._joinId        = (this._joinId || 0) + 1;
    this._bindGen       = (this._bindGen || 0) + 1;
    const myJoinId      = this._joinId;
    const myBindGen     = this._bindGen;
    this._actionContextTick = 0;
    this._activeTool    = null;
    /** Resource id we keep swinging at until depleted / cancelled / out of range. */
    this._autoGatherId  = null;
    this._autoGatherTimer = null;
    this._channel       = new ActionChannel(this);

    this._buildTilemap();
    this._player = new LocalPlayer(this, WORLD_PX / 2, WORLD_PX / 2);
    this._dayNight = new DayNightSystem(this);

    const cam = this.cameras.main;
    cam.startFollow(this._player.container, true);
    cam.setZoom(GAME_ZOOM);
    cam.setBounds(0, 0, WORLD_PX, WORLD_PX);
    cam.fadeIn(280, 18, 28, 22);

    // Space is handled globally by ActionButton (FAB action). E still works for gather/pickup.
    this._eKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    this._onAttack     = () => { if (this._player) this._player.swing(this._room, this._enemies); };
    this._onFloorClick = ({ floorItemId }) => { if (this._room) this._room.send('pickup', { floorItemId }); };
    this._onChatFocus  = (focused) => { this.input.keyboard.enabled = !focused; };
    this._onActiveItem = (itemId) => { this._activeTool = itemId; };
    this._onMobileAction = (ctx) => {
      if (!this._active || !this._room || !ctx) return;
      switch (ctx.type) {
        case 'pickup':
          this._room.send('pickup', { floorItemId: ctx.floorItemId });
          break;
        case 'gather':
          this._stopAutoGather();
          this._beginGather(ctx.resourceId);
          break;
        case 'attack': EventBus.emit('attack'); break;
      }
    };
    this._onLevelUp = (payload) => {
      if (!this._active || !this._player) return;
      playLevelUpFx(this, this._player.x, this._player.y, payload);
    };
    // Stop mid-cast immediately when map change starts (before leave/shutdown).
    this._onTransitionStart = () => {
      this._stopAutoGather();
      this._channel?.cancel('transition');
    };

    EventBus.on('attack',               this._onAttack,           this);
    EventBus.on('floor-item-clicked',   this._onFloorClick,       this);
    EventBus.on('chat-input-focused',   this._onChatFocus,        this);
    EventBus.on('skill-level-up',       this._onLevelUp,          this);
    EventBus.on('mobile-action',        this._onMobileAction,     this);
    EventBus.on('active-item-changed',  this._onActiveItem,       this);
    EventBus.on('room-transition-start',this._onTransitionStart,  this);

    // Capture zone type for leave — _zoneType can change only via full scene start.
    const zoneType = this._zoneType;
    registerScene(this, () => colyseusService.leaveRoom(`zone_${zoneType}`));

    try {
      const room = await colyseusService.joinRoom(`zone_${this._zoneType}`, { type: this._zoneType });
      // Stale-join guard: do NOT assign this._room if a newer create/transition won.
      if (myJoinId !== this._joinId || myBindGen !== this._bindGen || !this._active) return;
      this._room = room;
      this._dayNight?.bindRoom(this._room);
      bindZoneState(this, this._room);
      EventBus.emit('current-scene-ready', this);
    } catch (err) {
      // Abandoned joins throw a labelled error — suppress the console noise.
      if (!String(err?.message).includes('Abandoned')) {
        console.error('[ZoneScene] join error:', err);
      }
    }
  }

  /** Remove EventBus listeners (safe to call twice / before first wire). */
  _teardownListeners() {
    if (this._onAttack) {
      EventBus.removeListener('attack',                this._onAttack,           this);
      EventBus.removeListener('floor-item-clicked',    this._onFloorClick,       this);
      EventBus.removeListener('chat-input-focused',    this._onChatFocus,        this);
      EventBus.removeListener('skill-level-up',        this._onLevelUp,          this);
      EventBus.removeListener('mobile-action',         this._onMobileAction,     this);
      EventBus.removeListener('active-item-changed',   this._onActiveItem,       this);
      EventBus.removeListener('room-transition-start', this._onTransitionStart,  this);
    }
  }

  /** True when this scene instance is still the live gameplay room. */
  _isLive() {
    return !!(this._active && this._room && this._player);
  }

  _buildTilemap() {
    // Pick the interior (flat, no-edge) tile for each biome
    // forest=271 (dark green), beach=82 (sandy), mines=370 (dark stone)
    const BIOME_TILE = { forest: 271, beach: 82, mines: 370 };
    const tileIdx = BIOME_TILE[this._zoneType] ?? 271;
    const data    = Array.from({ length: MAP_TILES }, () => Array(MAP_TILES).fill(tileIdx));
    const map     = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    map.createLayer(0, map.addTilesetImage('tiles'), 0, 0).setDepth(0);

    // Extra trees in forest for denser canopy feel
    if (this._zoneType === 'forest' && this.textures.exists('tree_shake')) {
      const spots = [[60, 80], [120, 50], [400, 70], [460, 120], [70, 400], [450, 430], [250, 60], [300, 450]];
      for (const [x, y] of spots) {
        registerWindSway(
          this.add.image(x, y, 'tree_shake', 0).setOrigin(0.5, 1).setScale(1.25).setDepth(y),
          { amp: 0.055 },
        );
      }
    }
  }

  // ── Resource solids (trees, stumps, rocks block passage) ───────────────

  setResourceSolid(id, solid) {
    if (!id || !solid) return;
    this._solids.set(id, solid);
  }

  clearResourceSolid(id) {
    this._solids.delete(id);
  }

  /**
   * Slide-resolve a player circle against resource solids.
   * @param {number} fromX
   * @param {number} fromY
   * @param {number} toX
   * @param {number} toY
   * @param {number} [playerR=5]
   * @returns {{ x: number, y: number }}
   */
  resolveCollision(fromX, fromY, toX, toY, playerR = 5) {
    let x = toX;
    let y = toY;
    // Separate axis tries so you can slide along trunks
    if (this._hitsSolid(x, fromY, playerR)) x = fromX;
    if (this._hitsSolid(x, y, playerR)) {
      if (!this._hitsSolid(fromX, y, playerR)) x = fromX;
      else if (!this._hitsSolid(x, fromY, playerR)) y = fromY;
      else { x = fromX; y = fromY; }
    }
    return { x, y };
  }

  _hitsSolid(px, py, playerR) {
    for (const s of this._solids.values()) {
      const dx = px - s.x;
      const dy = py - s.y;
      const min = playerR + s.r;
      if (dx * dx + dy * dy < min * min) return true;
    }
    return false;
  }

  /** Floating "+N ItemName" — DOM overlay (readable over pixelArt canvas). */
  _showGatherText(itemId, qty, worldX, worldY) {
    const def   = ITEM_BY_ID[itemId];
    const label = `+${qty} ${def?.name ?? itemId}`;
    const color = YIELD_COLORS[itemId] || '#ffffff';
    const tx    = worldX ?? (this._player?.x ?? WORLD_PX / 2);
    const ty    = worldY ?? (this._player?.y ?? WORLD_PX / 2);
    floatText(this, tx, ty - 8, label, {
      color,
      rise: 44,
      duration: 1200,
    });
  }

  update(_time, delta) {
    if (!this._active || !this._player) return;
    this._player.update(delta, this._room, this._enemies);
    this._dayNight?.update(_time, delta);
    updateWindSway(this, delta);

    this._channel?.update(delta, { x: this._player.x, y: this._player.y });

    // Magnet visual pull toward local player
    const pos = { x: this._player.x, y: this._player.y };
    this._floorItems.forEach((item) => item.update?.(delta, pos));

    this._updateInteraction();

    // E-key handling for gather/pickup (blocked while channeling)
    if (this._eKey && Phaser.Input.Keyboard.JustDown(this._eKey) && !this._channel?.busy)
      this._handleEKey();

    // Context action button — throttled to ~200 ms
    this._actionContextTick += delta;
    if (this._actionContextTick >= 200) {
      this._actionContextTick = 0;
      this._updateActionContext();
    }
  }

  _playLootSpawnSfx(fi) {
    playLootPop(this, { chip: !!fi?.isChip });
  }

  _playLootMagnetSfx() {
    playLootTick(this);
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

    // Nearest *lootable* floor item (respect private window client-side for FAB/E)
    let nearFloorId = null, nearFloorDist = REACH_PICKUP;
    this._floorItems.forEach((item, id) => {
      if (item.canLocalLoot && !item.canLocalLoot()) return;
      const d = dist(px, py, item.worldX, item.worldY);
      if (d < nearFloorDist) { nearFloorDist = d; nearFloorId = id; }
    });

    // Store for E-key and FAB context — hint UI removed (FAB covers it)
    this._nearResId   = nearResId;
    this._nearFloorId = nearFloorId;
  }

  /** Item ids currently owned (inventory / hotbar are the same map). */
  _ownedItemIds() {
    const p = this._room?.state?.players?.get(this._room.sessionId);
    if (!p?.inventory) return [];
    const ids = [];
    if (typeof p.inventory.forEach === 'function') {
      p.inventory.forEach((_slot, itemId) => { ids.push(itemId); });
    } else if (typeof p.inventory.keys === 'function') {
      for (const id of p.inventory.keys()) ids.push(id);
    }
    return ids;
  }

  /**
   * True if the player owns any tool of the required family (hotbar or bag).
   * Does not require it to be the active slot.
   */
  _checkToolForResource(resourceId) {
    const node = this._resources.get(resourceId);
    if (!node) return true;
    const zoneCfg  = ZONE_CONFIGS[this._zoneType];
    const resCfg   = zoneCfg?.resources?.find(r => r.type === node.resourceType);
    const required = resCfg?.toolRequired; // family id: 'axe' | 'pickaxe' | null
    if (!required) return true;
    if (hasToolFamily(this._ownedItemIds(), required)) return true;
    const toolName = ITEM_BY_ID[required]?.name ?? required;
    EventBus.emit('toast', {
      message: `You need a ${toolName} in your inventory!`,
      type: 'warning',
    });
    return false;
  }

  /** Best owned tool of a family (for cast speed); falls back to active item. */
  _toolForGather(requiredFamily) {
    const owned = this._ownedItemIds();
    if (requiredFamily) {
      return bestToolId(owned, requiredFamily)
        || (isToolFamily(this._activeTool, requiredFamily) ? this._activeTool : null);
    }
    return this._activeTool || null;
  }

  /** Skill level for cast speed (mining / woodcutting / farming). */
  _skillLevel(skillId) {
    const p = this._room?.state?.players?.get(this._room.sessionId);
    if (!p) return 1;
    if (skillId && p.skills?.[skillId]?.level != null) return p.skills[skillId].level;
    return p.level ?? 1;
  }

  _stopAutoGather() {
    this._autoGatherId = null;
    if (this._autoGatherTimer) {
      try { this._autoGatherTimer.remove?.(false); } catch (_) { /* noop */ }
      this._autoGatherTimer = null;
    }
  }

  /** Ensure we have a live ActionChannel after room switches. */
  _ensureChannel() {
    if (this._channel && this._channel.alive !== false) return this._channel;
    this._channel?.destroy();
    this._channel = new ActionChannel(this);
    return this._channel;
  }

  /**
   * Timed gather channel. Keeps swinging the same node until depleted,
   * cancelled (move/damage), out of range, or missing tool/energy.
   * @param {string} resourceId
   * @param {{ continue?: boolean }} [opts]
   */
  _beginGather(resourceId, opts = {}) {
    if (!this._isLive() || !resourceId) return;

    const channel = this._ensureChannel();

    // If already casting, re-queue continue instead of killing the loop
    if (channel.busy) {
      if (opts.continue || this._autoGatherId === resourceId) {
        this._autoGatherId = resourceId;
        this._queueGatherContinue(resourceId);
      }
      return;
    }

    if (!this._checkToolForResource(resourceId)) {
      this._stopAutoGather();
      return;
    }

    const node = this._resources.get(resourceId);
    if (!node || node.depleted) {
      this._stopAutoGather();
      return;
    }

    // Same reach as FAB / server — do not inflate (felt too far)
    const d = dist(this._player.x, this._player.y, node.worldX, node.worldY);
    if (d > REACH_GATHER) {
      this._stopAutoGather();
      return;
    }

    const zoneCfg  = ZONE_CONFIGS[this._zoneType];
    const resCfg   = zoneCfg?.resources?.find(r => r.type === node.resourceType);
    const required = resCfg?.toolRequired;
    const toolId   = this._toolForGather(required);
    const skill    = skillForResource(resCfg);
    const bindGen  = this._bindGen;
    const room     = this._room;

    this._autoGatherId = resourceId;

    const started = channel.start({
      type:   'gather',
      level:  this._skillLevel(skill),
      toolId,
      origin: { x: this._player.x, y: this._player.y },
      // Tree solid micro-slides only — not a bigger gather radius
      moveCancelPx: 28,
      stillValid: () => {
        if (!this._active || this._bindGen !== bindGen || this._room !== room) return false;
        if (this._autoGatherId !== resourceId) return false;
        const n = this._resources.get(resourceId);
        if (!n || n.depleted) return false;
        const px = this._player?.x ?? 0;
        const py = this._player?.y ?? 0;
        // Match original reach (+ tiny slack for sync), not +20
        return dist(px, py, n.worldX, n.worldY) <= REACH_GATHER + 4;
      },
      onCancel: () => {
        // Only clear auto id if we cancelled this resource (and still same bind)
        if (this._bindGen === bindGen && this._autoGatherId === resourceId) {
          this._stopAutoGather();
        }
      },
      onComplete: () => {
        if (!this._active || this._bindGen !== bindGen || this._room !== room) return;
        if (this._autoGatherId !== resourceId) return;
        try { room.send('gather', { resourceId }); } catch (_) { /* room closed */ }
        // Always queue next swing while auto-gather is armed
        this._queueGatherContinue(resourceId);
      },
    });

    if (!started) {
      // Channel refused — keep trying if this is an auto loop (unless dead)
      if (!this._isLive()) {
        this._stopAutoGather();
      } else if (opts.continue || this._autoGatherId === resourceId) {
        this._queueGatherContinue(resourceId);
      } else {
        this._stopAutoGather();
      }
    }
  }

  _queueGatherContinue(resourceId) {
    if (this._autoGatherId !== resourceId) return;
    if (!this._active) {
      this._stopAutoGather();
      return;
    }
    if (this._autoGatherTimer) {
      try { this._autoGatherTimer.remove?.(false); } catch (_) { /* noop */ }
    }
    const bindGen = this._bindGen;
    // Gap so HP/depleted can sync; never drop the multi-hit loop while armed
    this._autoGatherTimer = this.time.delayedCall(100, () => {
      this._autoGatherTimer = null;
      if (!this._active || this._bindGen !== bindGen || this._autoGatherId !== resourceId) return;

      if (this._channel?.busy) {
        this._queueGatherContinue(resourceId);
        return;
      }

      const n = this._resources.get(resourceId);
      if (!n || n.depleted) {
        this._stopAutoGather();
        return;
      }
      this._beginGather(resourceId, { continue: true });
    });
  }

  /** Stop auto-gather when server rejects (no energy / no tool). */
  onGatherFailed(_payload = {}) {
    this._stopAutoGather();
    this._channel?.cancel('gather-failed');
  }

  _handleEKey() {
    if (!this._room || this._channel?.busy) return;
    // Prefer gather while a multi-hit auto loop is active (chips on the ground
    // must not hijack E into pickup mid-tree).
    if (this._autoGatherId && this._resources.get(this._autoGatherId) && !this._resources.get(this._autoGatherId).depleted) {
      // Already auto-gathering — ignore E (loop continues on its own)
      return;
    }
    if (this._nearResId) {
      // Fresh start on E (also restarts auto loop on a new node)
      this._stopAutoGather();
      this._beginGather(this._nearResId);
    } else if (this._nearFloorId) {
      this._stopAutoGather();
      this._room.send('pickup', { floorItemId: this._nearFloorId });
    }
  }

  _updateActionContext() {
    const px = this._player?.container?.x ?? 0;
    const py = this._player?.container?.y ?? 0;
    const state = this._room?.state;
    if (!state) { EventBus.emit('action-context', null); return; }

    let action = null;

    // Priority 1 — Enemy nearby (use live sprite pos, not stale lastX)
    if (!action && this._enemies) {
      for (const [, enemy] of this._enemies) {
        if (!enemy._dead) {
          const d = Phaser.Math.Distance.Between(px, py, enemy.x, enemy.y);
          if (d < 52) { action = { type: 'attack', label: 'Attack', icon: '⚔️' }; break; }
        }
      }
    }
    // Priority 2 — Resource node (keep Gather preferred while multi-hit auto is running
    // so chip loot on the ground doesn't steal the FAB mid-chop)
    if (!action && this._nearResId && (!this._nearFloorId || this._autoGatherId)) {
      action = { type: 'gather', label: 'Gather', icon: '🪵', resourceId: this._nearResId };
    }
    // Priority 3 — Floor item (loot drop)
    if (!action && this._nearFloorId) {
      action = { type: 'pickup', label: 'Pick up', icon: '🎒', floorItemId: this._nearFloorId };
    }
    // Priority 4 — Resource if no floor loot
    if (!action && this._nearResId) {
      action = { type: 'gather', label: 'Gather', icon: '🪵', resourceId: this._nearResId };
    }

    EventBus.emit('action-context', action);
  }

  shutdown() {
    this._active = false;
    // Invalidate all stillValid / delayed continues / old Colyseus handlers
    this._bindGen = (this._bindGen || 0) + 1;
    this._stopAutoGather();
    unregisterScene(this);
    this._channel?.destroy();
    this._channel = null;
    this._room = null;
    this._teardownListeners();
    EventBus.emit('action-context', null);
    EventBus.emit('cast-ui', { visible: false });
    if (this.input?.keyboard) this.input.keyboard.enabled = true;
    this._dayNight?.destroy();
    this._dayNight = null;
    clearWindSway(this);
    this._player?.destroy();
    this._player = null;
    this._remotePlayers.forEach(rp => rp.destroy());
    this._remotePlayers.clear();
    this._enemies.forEach(e => e.destroy());
    this._enemies.clear();
    this._resources.forEach(r => r.destroy());
    this._resources.clear();
    this._solids?.clear();
    this._floorItems.forEach(f => f.destroy());
    this._floorItems.clear();
    colyseusService.leaveRoom(`zone_${this._zoneType}`);
  }
}

