import * as Phaser from 'phaser';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }          from '../EventBus.js';
import { colyseusService }   from '../ColyseusClient.js';
import { registerScene, unregisterScene } from '../SceneTransition.js';
import { ActionChannel }     from '../ActionChannel.js';
import { LocalPlayer }       from '../entities/LocalPlayer.js';
import { RemotePlayer }      from '../entities/RemotePlayer.js';
import { FloorItem }         from '../entities/FloorItem.js';
import { AnimalEntity }      from '../entities/AnimalEntity.js';
import { CROP_BY_ID }        from '@shared/constants/crops.js';
import { ITEM_BY_ID, isToolFamily } from '@shared/constants/items.js';
import { ANIMAL_DEFS, ANIMAL_CARE } from '@shared/constants/animals.js';
import { playSound }         from '../SoundHelper.js';
import { DayNightSystem }    from '../DayNightSystem.js';
import { registerWindSway, updateWindSway, clearWindSway } from '../WindSway.js';
import { playLevelUpFx }     from '../LevelUpFx.js';
import { GAME_ZOOM, CROP_SCALE } from '../visualConfig.js';

const TILE_SIZE = 16;
const MAP_TILES = 32;
const WORLD_PX  = MAP_TILES * TILE_SIZE; // 512
const REACH_PX  = 256; // must match server FarmRoom.ts REACH_PX
/** Fullness = 100 − hunger. Below this → animal "requires food". */
const ANIMAL_FULL_THRESHOLD = 80;
/** Happiness below this → show Pet when feed isn't available. */
const ANIMAL_LOVE_PET_BELOW = 90;

// Soil overlay colours — slightly richer so tilled plots pop on grass
const COLOR_TILLED  = 0x9a6230; // warm medium brown (turned earth)
const COLOR_WATERED = 0x2f7a9a; // brighter wet soil

// Frame index: cropTypeIndex * 6 + growthStage
// crops.png is 96px wide → 6 columns (stages 0-5) per crop row.
// Stage 5 (column 5) = HARVEST — fully grown, ready to pick.
const CROP_FRAME = (col, stage) => col * 6 + stage;

// Total growth transitions (stage 0→1, 1→2, 2→3, 3→4, 4→5 = 5 advances)
const TOTAL_TRANSITIONS = 5;

/**
 * FarmScene - player's private farm.
 * Joins FarmRoom with { ownerId }, renders the crop grid, soil visuals,
 * interaction hints, and LocalPlayer.
 */
export class FarmScene extends Phaser.Scene {
  constructor() { super('FarmScene'); }

  init(data) {
    this._ownerId = data?.ownerId || '';
  }

  async create() {
    this._active        = true;
    this._room          = null;
    this._player        = null;
    this._remotePlayers = new Map();
    this._cropSprites   = new Map();
    this._soilSprites   = new Map();
    this._progressBars  = new Map();
    this._floorItems    = new Map();
    this._animals       = new Map();
    this._nearFloorId   = null;
    this._nearAnimalId  = null;
    this._activeTool    = null;
    this._channel       = new ActionChannel(this);

    // Stale-join guard
    this._joinId = (this._joinId || 0) + 1;
    const myJoinId = this._joinId;

    this._actionContextTick = 0;

    // Tile highlight — white border drawn over the tile the player will interact with
    this._tileHighlight = this.add.graphics().setDepth(10);
    // World-space tile the cursor is currently over (-1 = off-map / unknown)
    this._cursorTX = -1;
    this._cursorTY = -1;

    this._buildTilemap();

    this._player = new LocalPlayer(this, WORLD_PX / 2, WORLD_PX / 2);
    this._dayNight = new DayNightSystem(this);

    const cam = this.cameras.main;
    cam.startFollow(this._player.container, true);
    cam.setZoom(GAME_ZOOM);
    cam.setBounds(0, 0, WORLD_PX, WORLD_PX);
    cam.fadeIn(280, 18, 28, 22);

    this._eKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    // Global router owns change-room; we only supply leave semantics.
    registerScene(this, () => colyseusService.leaveRoom('farm', this._ownerId));

    this._onItem = (itemId) => {
      console.log('[FarmScene] active-item-changed →', itemId);
      this._activeTool = itemId;
    };
    EventBus.on('active-item-changed', this._onItem, this);

    this._onFloorClick = ({ floorItemId }) => { if (this._room) this._room.send('pickup', { floorItemId }); };
    EventBus.on('floor-item-clicked', this._onFloorClick, this);

    this._onChatFocus = (focused) => { this.input.keyboard.enabled = !focused; };
    EventBus.on('chat-input-focused', this._onChatFocus, this);

    this._onMobileAction = (ctx) => {
      if (!this._active || !this._room || this._channel?.busy) return;
      const tx = Math.floor(this._player.container.x / TILE_SIZE);
      const ty = Math.floor(this._player.container.y / TILE_SIZE);
      switch (ctx.type) {
        case 'till':    this._beginFarmAction('till',    tx, ty); break;
        case 'water':   this._beginFarmAction('water',   tx, ty); break;
        case 'harvest': this._beginFarmAction('harvest', tx, ty); break;
        case 'place-animal': {
          const px = this._player.container.x;
          const py = this._player.container.y;
          this._room.send('place-animal', { animalType: ctx.animalType, x: px, y: py });
          break;
        }
        case 'plant': {
          if (this._activeTool?.endsWith('_seed')) {
            this._beginFarmAction('plant', tx, ty, {
              cropId: this._activeTool.replace('_seed', ''),
              toolId: this._activeTool,
            });
          } else {
            this._openSeedPicker(tx, ty);
          }
          break;
        }
        case 'pet-animal':
          if (ctx.animalId) this._room.send('pet-animal', { animalId: ctx.animalId });
          break;
        case 'feed-animal':
          if (ctx.animalId) this._room.send('feed-animal', { animalId: ctx.animalId });
          break;
        case 'attack': EventBus.emit('attack'); break;
      }
    };
    EventBus.on('mobile-action', this._onMobileAction, this);

    this._onSeedPicked = ({ seedId, tx, ty }) => {
      if (!this._active || !this._room) return;
      this._beginFarmAction('plant', tx, ty, {
        cropId: seedId.replace('_seed', ''),
        toolId: seedId,
      });
    };
    EventBus.on('seed-picked', this._onSeedPicked, this);

    this._onLevelUp = (payload) => {
      if (!this._active || !this._player) return;
      playLevelUpFx(this, this._player.x, this._player.y, payload);
    };
    EventBus.on('skill-level-up', this._onLevelUp, this);

    this.input.on('pointerdown', (pointer) => this._onTileClick(pointer));

    // Track which tile the cursor is over so we can draw the highlight
    this.input.on('pointermove', (pointer) => {
      this._cursorTX = Math.floor(pointer.worldX / TILE_SIZE);
      this._cursorTY = Math.floor(pointer.worldY / TILE_SIZE);
    });

    try {
      this._room = await colyseusService.joinRoom('farm', { ownerId: this._ownerId });
      if (myJoinId !== this._joinId || !this._active) return;
      console.log(`[FarmScene] joined room ${this._room.roomId} sessionId=${this._room.sessionId} ownerId=${this._ownerId}`);
      this._dayNight?.bindRoom(this._room);
      this._bindState(this._room);
    } catch (err) {
      if (!String(err?.message).includes('Abandoned')) {
        console.error('[FarmScene] Could not join farm room:', err);
      }
    }

    if (this._active) EventBus.emit('current-scene-ready', this);
  }

  _buildTilemap() {
    const data = Array.from({ length: MAP_TILES }, () => Array(MAP_TILES).fill(55));
    const map  = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const ts   = map.addTilesetImage('tiles');
    map.createLayer(0, ts, 0, 0).setDepth(0);
    this._placeFarmDecor();
  }

  /** Static props so the farm doesn't feel like an empty grid. */
  _placeFarmDecor() {
    // Scarecrow near the farm entrance area
    if (this.textures.exists('scarecrows')) {
      registerWindSway(
        this.add.image(80, 90, 'scarecrows', 0)
          .setOrigin(0.5, 1)
          .setScale(1.1)
          .setDepth(90),
        { amp: 0.03 },
      );
      registerWindSway(
        this.add.image(430, 400, 'scarecrows', 1)
          .setOrigin(0.5, 1)
          .setScale(1.0)
          .setDepth(400),
        { amp: 0.03 },
      );
    }
    // Perimeter trees (idle frame from tree_shake sheet)
    if (this.textures.exists('tree_shake')) {
      const spots = [
        [24, 40], [48, 70], [460, 50], [488, 90],
        [30, 450], [70, 480], [440, 470], [490, 430],
        [250, 28], [280, 500],
      ];
      for (const [x, y] of spots) {
        registerWindSway(
          this.add.image(x, y, 'tree_shake', 0)
            .setOrigin(0.5, 1)
            .setScale(1.15)
            .setDepth(y),
          { amp: 0.05 },
        );
      }
    }
  }

  _bindState(room) {
    const $ = getStateCallbacks(room);

    // ── Players (local stats + remote avatars) ─────────────────────────────
    // trackedSessions guards against double-setup (onAdd + forEach + onStateChange).
    const trackedSessions = new Set();

    const processPlayer = (ps, sessionId) => {
      if (!this._active || trackedSessions.has(sessionId)) return;
      trackedSessions.add(sessionId);

      if (sessionId === room.sessionId) {
        const payload = { room, sessionId, sceneKey: 'FarmScene' };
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
        $(ps).listen('lastMessage', (text) => {
          if (text && this._active) this._player?.showBubble(text);
        });
        return;
      }

      // Visitor / co-farmer — show them on this farm
      const rp = new RemotePlayer(
        this,
        ps.x || WORLD_PX / 2,
        ps.y || WORLD_PX / 2,
        ps.username || 'Farmer',
        sessionId,
      );
      this._remotePlayers.set(sessionId, rp);
      $(ps).listen('x', (x) => { if (this._active) rp.syncTo(x, ps.y); });
      $(ps).listen('y', (y) => { if (this._active) rp.syncTo(ps.x, y); });
      $(ps).listen('lastMessage', (text) => {
        if (text && this._active) rp.showBubble(text);
      });
    };

    $(room.state.players).onAdd(processPlayer);
    room.state.players?.forEach(processPlayer);
    $(room.state.players).onRemove((_ps, sessionId) => {
      this._remotePlayers.get(sessionId)?.destroy();
      this._remotePlayers.delete(sessionId);
      trackedSessions.delete(sessionId);
    });

    room.onStateChange((state) => {
      if (!this._active) return;
      state.players?.forEach((ps, sessionId) => processPlayer(ps, sessionId));
      for (const sid of [...this._remotePlayers.keys()]) {
        if (!state.players?.has(sid)) {
          this._remotePlayers.get(sid)?.destroy();
          this._remotePlayers.delete(sid);
          trackedSessions.delete(sid);
        }
      }
    });

    // Tile sprites — processedKeys prevents double-setup
    const processedKeys = new Set();

    const processTile = (tile, key) => {
      if (processedKeys.has(key)) return;
      processedKeys.add(key);
      this._updateSoilSprite(tile, key);
      if (tile.cropId) this._updateCropSprite(tile, key);
      $(tile).listen('tilled',            () => this._updateSoilSprite(tile, key));
      $(tile).listen('watered',           () => {
        this._updateSoilSprite(tile, key);
        this._updateCropSprite(tile, key);
      });
      // wateredStagesLeft change = bar colour may change (yellow ↔ green)
      $(tile).listen('wateredStagesLeft', () => { /* progress bar redraws each update() */ });
      $(tile).listen('cropId',            () => this._updateCropSprite(tile, key));
      $(tile).listen('growthStage',       () => {
        this._updateCropSprite(tile, key);
        this._growPopTween(key);
      });
    };

    if (room.state.tiles) {
      room.state.tiles.forEach(processTile);
      $(room.state.tiles).onAdd(processTile);
      $(room.state.tiles).onRemove((_t, key) => {
        processedKeys.delete(key);
        const crop = this._cropSprites.get(key);
        if (crop) { crop.destroy(); this._cropSprites.delete(key); }
        const soil = this._soilSprites.get(key);
        if (soil) { soil.destroy(); this._soilSprites.delete(key); }
        const bar  = this._progressBars.get(key);
        if (bar)  { bar.destroy();  this._progressBars.delete(key); }
      });
    }

    // Fallback: catches first-ever tile on a brand-new farm
    room.onStateChange((state) => {
      if (!this._active) return;
      state.tiles?.forEach(processTile);
      state.floorItems?.forEach(addFloorItem);
      for (const id of [...this._floorItems.keys()]) {
        if (!state.floorItems?.has(id)) {
          this._floorItems.get(id)?.destroy();
          this._floorItems.delete(id);
        }
      }
    });

    // ── Floor Items ────────────────────────────────────────────────────────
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

    // ── Animals ────────────────────────────────────────────────────────────
    const trackedAnimals = new Set();

    const addAnimal = (schema, key) => {
      if (!this._active || trackedAnimals.has(key)) return;
      trackedAnimals.add(key);
      const entity = new AnimalEntity(this, schema);
      this._animals.set(key, entity);
    };

    $(room.state.animals).onAdd(addAnimal);
    room.state.animals?.forEach(addAnimal);

    room.onStateChange((state) => {
      if (!this._active) return;
      state.animals?.forEach((schema, key) => {
        const existing = this._animals.get(key);
        // Animal grew up — type changed: destroy old sprite, recreate with new type
        if (existing && schema.type !== existing._currentType) {
          existing.destroy();
          this._animals.delete(key);
          trackedAnimals.delete(key);
        }
        addAnimal(schema, key);
        // Push latest server position so update() can lerp smoothly
        const entity = this._animals.get(key);
        if (entity) entity.syncTo(schema);
      });
      // Reconciliation sweep — remove entities whose animal was deleted server-side
      for (const [k, entity] of this._animals) {
        if (!state.animals?.has(k)) {
          entity.destroy();
          this._animals.delete(k);
          trackedAnimals.delete(k);
        }
      }
    });

    // Pet hearts + action feedback toasts
    room.onMessage('animal-petted', ({ animalId }) => {
      if (!this._active) return;
      const entity = this._animals.get(animalId);
      entity?.playHeartBurst();
    });
    room.onMessage('animal-action-fail', ({ reason }) => {
      EventBus.emit('toast', { message: reason || 'Cannot do that', type: 'error' });
    });
    room.onMessage('animal-action-ok', ({ action }) => {
      if (action === 'feed') {
        EventBus.emit('toast', { message: 'Fed! 🌾', type: 'success' });
      } else if (action === 'pet') {
        EventBus.emit('toast', { message: '❤️', type: 'success' });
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

  // Soil / crop visuals

  _updateSoilSprite(tile, key) {
    if (!this._active) return;
    const existing = this._soilSprites.get(key);
    if (!tile.tilled) {
      if (existing) { existing.destroy(); this._soilSprites.delete(key); }
      return;
    }
    const wx    = tile.x * TILE_SIZE + TILE_SIZE / 2;
    const wy    = tile.y * TILE_SIZE + TILE_SIZE / 2;
    const color = tile.watered ? COLOR_WATERED : COLOR_TILLED;
    if (!existing) {
      const rect = this.add
        .rectangle(wx, wy, TILE_SIZE, TILE_SIZE, color, 0.78)
        .setDepth(0.5);
      this._soilSprites.set(key, rect);
    } else {
      existing.setFillStyle(color, 0.78);
    }
  }

  _updateCropSprite(tile, key) {
    if (!this._active) return;
    const existing = this._cropSprites.get(key);
    if (!tile.cropId) {
      if (existing) { existing.destroy(); this._cropSprites.delete(key); }
      return;
    }
    // Sit the plant in the middle of the tilled square:
    //  - feet a couple px above the tile bottom edge (not on the border)
    //  - origin bottom-center so taller stages grow upward inside the cell
    //  - slight scale so 16×16 frames don't spill into neighbours
    const { wx, wy, depth } = this._cropAnchor(tile);
    const col   = CROP_BY_ID[tile.cropId]?.spriteCol ?? 0;
    const frame = CROP_FRAME(col, tile.growthStage);
    const tex   = tile.watered ? 'crops_wet' : 'crops';
    const scale = CROP_SCALE;

    if (!existing) {
      const spr = this.add.sprite(wx, wy, tex)
        .setOrigin(0.5, 1.0)
        .setScale(scale)
        .setDepth(depth);
      spr.setFrame(frame);
      this._cropSprites.set(key, spr);
    } else {
      existing.setOrigin(0.5, 1.0).setTexture(tex).setFrame(frame)
        .setScale(scale)
        .setPosition(wx, wy)
        .setDepth(depth);
    }
  }

  /** World position + depth for a crop planted on a farm tile. */
  _cropAnchor(tile) {
    const wx = tile.x * TILE_SIZE + TILE_SIZE / 2;
    // 2px inset from the bottom edge keeps the sprite inside the soil square
    const wy = tile.y * TILE_SIZE + TILE_SIZE - 2;
    return { wx, wy, depth: wy };
  }

  // VFX helpers

  /** Scale-pop tween when a crop advances to the next growth stage. */
  _growPopTween(key) {
    const spr = this._cropSprites.get(key);
    if (!spr) return;
    const base = CROP_SCALE;
    this.tweens.add({
      targets: spr,
      scaleX: { from: base * 1.25, to: base },
      scaleY: { from: base * 1.25, to: base },
      duration: 200,
      ease: 'Back.Out',
    });
  }

  /** Dirt particle burst at the tile when tilling. */
  _tillVFX(tx, ty) {
    const x = tx * TILE_SIZE + TILE_SIZE / 2;
    const y = ty * TILE_SIZE + TILE_SIZE / 2;
    const emitter = this.add.particles(x, y, 'particle_leaf', {
      speed:    { min: 15, max: 45 },
      angle:    { min: 0,  max: 360 },
      scale:    { start: 0.9, end: 0 },
      alpha:    { start: 1, end: 0 },
      tint:     0x8B5A2B,
      lifespan: 350,
      emitting: false,
    }).setDepth(20);
    emitter.explode(8);
    this.time.delayedCall(550, () => emitter.destroy());
  }

  /** Particle burst at the tile when harvesting. */
  _harvestVFX(tx, ty) {
    const x = tx * TILE_SIZE + TILE_SIZE / 2;
    const y = ty * TILE_SIZE + TILE_SIZE / 2;
    const emitter = this.add.particles(x, y, 'particle_leaf', {
      speed:    { min: 30, max: 80 },
      angle:    { min: 0,  max: 360 },
      scale:    { start: 1, end: 0 },
      alpha:    { start: 1, end: 0 },
      lifespan: 400,
      emitting: false,
    }).setDepth(20);
    emitter.explode(8);
    this.time.delayedCall(600, () => emitter.destroy());
  }

  // Progress bars

  _updateProgressBars() {
    if (!this._room?.state?.tiles) return;
    const now = Date.now();

    for (const [key, tile] of this._room.state.tiles) {
      if (!tile.cropId || tile.growthStage >= 5) {
        const bar = this._progressBars.get(key);
        if (bar) { bar.destroy(); this._progressBars.delete(key); }
        continue;
      }

      const def = CROP_BY_ID[tile.cropId];
      if (!def || !tile.plantedAt) continue;

      // Total time for the full growth cycle (5 stage advances × base time per stage).
      // We always use the unwatered base for the denominator so the bar fills evenly
      // whether watered or not — watering just makes it fill faster.
      const baseMs   = def.growTimePerStageMs;
      const totalMs  = TOTAL_TRANSITIONS * baseMs;

      // Time elapsed in the current stage (watering halves the required duration)
      const stageMs      = tile.wateredStagesLeft > 0 ? baseMs * 0.5 : baseMs;
      const stageElapsed = Math.min(stageMs, now - tile.plantedAt);

      // Accumulated time from already-completed stages (each took baseMs)
      // plus the partial elapsed time in the current stage (normalised to baseMs)
      const elapsedTotal = tile.growthStage * baseMs + stageElapsed * (baseMs / stageMs);
      const progress = Math.min(1, Math.max(0, elapsedTotal / totalMs));

      // Hide the bar once it would show 100% — avoids "stopped at stage 4" confusion.
      // The crop still needs one server tick to advance to stage 5.
      if (progress >= 1) {
        const bar = this._progressBars.get(key);
        if (bar) { bar.destroy(); this._progressBars.delete(key); }
        continue;
      }

      // Bar sits at the TOP of the tile (above foliage) with depth above the crop
      // so it is never painted under the plant.
      const { depth: cropDepth } = this._cropAnchor(tile);
      const bx = tile.x * TILE_SIZE + 1;
      const by = tile.y * TILE_SIZE + 1;
      const bw = TILE_SIZE - 2;
      const bh = 2;

      let bar = this._progressBars.get(key);
      if (!bar) {
        bar = this.add.graphics();
        this._progressBars.set(key, bar);
      }
      bar.setDepth(cropDepth + 2);
      bar.clear();
      bar.fillStyle(0x000000, 0.6);
      bar.fillRect(bx, by, bw, bh);
      bar.fillStyle(tile.wateredStagesLeft > 0 ? 0xffee44 : 0x44ee66, 1);
      bar.fillRect(bx, by, Math.max(0, Math.floor(bw * progress)), bh);
    }
  }

  // Tile highlight — white border shows which tile will be acted on

  _updateTileHighlight() {
    this._tileHighlight.clear();
    if (!this._activeTool || !this._player || !this._room) return;

    // Use the cursor tile if it's within the map bounds, otherwise fall back to
    // the tile directly under the player (for E-key interactions).
    let tx, ty;
    if (this._cursorTX >= 0 && this._cursorTX < MAP_TILES &&
        this._cursorTY >= 0 && this._cursorTY < MAP_TILES) {
      tx = this._cursorTX;
      ty = this._cursorTY;
    } else {
      tx = Math.floor(this._player.x / TILE_SIZE);
      ty = Math.floor(this._player.y / TILE_SIZE);
    }

    if (tx < 0 || tx >= MAP_TILES || ty < 0 || ty >= MAP_TILES) return;

    // Only draw when within reach
    const wx   = tx * TILE_SIZE + TILE_SIZE / 2;
    const wy   = ty * TILE_SIZE + TILE_SIZE / 2;
    const dist = Math.sqrt((this._player.x - wx) ** 2 + (this._player.y - wy) ** 2);
    if (dist > REACH_PX) return;

    this._tileHighlight.lineStyle(1, 0xffffff, 0.85);
    this._tileHighlight.strokeRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }

  // Interaction

  /** Skill / global level from room state (for cast speed). */
  _skillLevel(skillId = 'farming') {
    const p = this._room?.state?.players?.get(this._room.sessionId);
    if (!p) return 1;
    if (skillId && p.skills?.[skillId]?.level != null) return p.skills[skillId].level;
    return p.level ?? 1;
  }

  /**
   * Start a timed farm action. Completes → network message + VFX.
   * @param {'harvest'|'till'|'water'|'plant'} type
   * @param {number} tx
   * @param {number} ty
   * @param {{ cropId?: string, toolId?: string }} [extra]
   */
  _beginFarmAction(type, tx, ty, extra = {}) {
    if (!this._room || !this._player || this._channel?.busy) return;
    if (tx < 0 || tx >= MAP_TILES || ty < 0 || ty >= MAP_TILES) return;

    const key  = `${tx},${ty}`;
    const tile = this._room.state?.tiles?.get(key);

    // Pre-validate so we don't start a cast that will no-op
    if (type === 'harvest' && tile?.growthStage !== 5) return;
    if (type === 'till'    && tile?.tilled) return;
    if (type === 'water'   && !(tile?.tilled && tile?.cropId && tile.growthStage < 5 && tile.wateredStagesLeft < 3)) return;
    if (type === 'plant'   && !(tile?.tilled && !tile?.cropId && extra.cropId)) return;

    // Prefer active tool; harvest uses scythe family when equipped for cast/yield feel
    let toolId = extra.toolId ?? this._activeTool;
    if (type === 'till' && !isToolFamily(toolId, 'hoe')) toolId = 'hoe';
    if (type === 'water' && !isToolFamily(toolId, 'watering_can')) toolId = 'watering_can';
    if (type === 'harvest' && !isToolFamily(toolId, 'scythe')) {
      // bare-hand harvest still works; no scythe cast bonus
      toolId = isToolFamily(this._activeTool, 'scythe') ? this._activeTool : null;
    }

    const stillValid = () => {
      if (!this._active || !this._room) return false;
      const t = this._room.state?.tiles?.get(key);
      if (type === 'harvest') return t?.growthStage === 5;
      if (type === 'till')    return !t?.tilled;
      if (type === 'water')   return !!(t?.tilled && t?.cropId && t.growthStage < 5 && t.wateredStagesLeft < 3);
      if (type === 'plant')   return !!(t?.tilled && !t?.cropId);
      return false;
    };

    this._channel.start({
      type,
      level:  this._skillLevel('farming'),
      toolId,
      origin: { x: this._player.x, y: this._player.y },
      stillValid,
      onComplete: () => {
        if (!this._active || !this._room) return;
        if (!stillValid()) return;
        if (type === 'harvest') {
          this._room.send('harvest', { x: tx, y: ty });
          this._harvestVFX(tx, ty);
          playSound(this, 'sfx_harvest', { volume: 0.5 });
        } else if (type === 'till') {
          this._room.send('till', { x: tx, y: ty });
          this._tillVFX(tx, ty);
          playSound(this, 'sfx_till', { volume: 0.5 });
        } else if (type === 'water') {
          this._room.send('water', { x: tx, y: ty });
          playSound(this, 'sfx_water', { volume: 0.5 });
        } else if (type === 'plant') {
          this._room.send('plant', { x: tx, y: ty, cropId: extra.cropId });
          playSound(this, 'sfx_plant', { volume: 0.5 });
        }
      },
    });
  }

  _sendTileAction(tx, ty) {
    if (!this._room || this._channel?.busy) return;
    if (tx < 0 || tx >= MAP_TILES || ty < 0 || ty >= MAP_TILES) return;

    // Place animal — instant (no cast)
    if (this._activeTool === 'pig_baby' || this._activeTool === 'chicken_baby') {
      const px = tx * TILE_SIZE + TILE_SIZE / 2;
      const py = ty * TILE_SIZE + TILE_SIZE / 2;
      this._room.send('place-animal', { animalType: this._activeTool, x: px, y: py });
      return;
    }

    const key  = `${tx},${ty}`;
    const tile = this._room.state?.tiles?.get(key);

    // Harvest always takes priority over the held tool
    if (tile?.growthStage === 5) {
      this._beginFarmAction('harvest', tx, ty, {
        toolId: isToolFamily(this._activeTool, 'scythe') ? this._activeTool : null,
      });
      return;
    }

    if (isToolFamily(this._activeTool, 'hoe')) {
      if (!tile?.tilled) this._beginFarmAction('till', tx, ty, { toolId: this._activeTool });
    } else if (isToolFamily(this._activeTool, 'watering_can')) {
      if (tile?.tilled && tile?.cropId && tile.growthStage < 5 && tile.wateredStagesLeft < 3) {
        this._beginFarmAction('water', tx, ty, { toolId: this._activeTool });
      }
    } else if (this._activeTool?.endsWith('_seed') && tile?.tilled && !tile.cropId) {
      this._beginFarmAction('plant', tx, ty, {
        cropId: this._activeTool.replace('_seed', ''),
        toolId: this._activeTool,
      });
    }
  }

  _onTileClick(pointer) {
    // Animal sprite clicks set this so we don't till/plant under the animal
    if (this._skipNextTileClick) {
      this._skipNextTileClick = false;
      return;
    }
    // Backup: if click is very close to an animal sprite, open panel instead of farming
    if (this._animals?.size && pointer?.worldX != null) {
      for (const entity of this._animals.values()) {
        const sp = entity?.sprite;
        if (!sp) continue;
        const dx = pointer.worldX - sp.x;
        const dy = pointer.worldY - (sp.y - 8);
        if (dx * dx + dy * dy < 14 * 14) {
          sp.emit('pointerdown');
          return;
        }
      }
    }
    console.log(`[FarmScene] click worldX=${pointer.worldX?.toFixed(1)} worldY=${pointer.worldY?.toFixed(1)} room=${!!this._room} player=${!!this._player}`);
    if (!this._room || !this._player) return;
    const tx = Math.floor(pointer.worldX / TILE_SIZE);
    const ty = Math.floor(pointer.worldY / TILE_SIZE);
    if (tx < 0 || tx >= MAP_TILES || ty < 0 || ty >= MAP_TILES) {
      console.warn(`[FarmScene] click out of map bounds tx=${tx} ty=${ty}`);
      return;
    }

    // Client-side proximity guard — server validates too, but skip obviously far clicks
    const wx   = tx * TILE_SIZE + TILE_SIZE / 2;
    const wy   = ty * TILE_SIZE + TILE_SIZE / 2;
    const dist = Math.sqrt((this._player.x - wx) ** 2 + (this._player.y - wy) ** 2);
    console.log(`[FarmScene] click tile=${tx},${ty} dist=${dist.toFixed(1)} REACH_PX=${REACH_PX}`);
    if (dist > REACH_PX) {
      console.warn('[FarmScene] click too far, ignoring');
      return;
    }

    this._sendTileAction(tx, ty);
  }

  _interactUnderPlayer() {
    console.log(`[FarmScene] _interactUnderPlayer room=${!!this._room} player=${!!this._player} tool=${this._activeTool}`);
    if (!this._room || !this._player) return;
    // Pickup takes priority over tile actions
    if (this._nearFloorId) {
      this._room.send('pickup', { floorItemId: this._nearFloorId });
      return;
    }
    // Care for nearest animal (same rules as FAB) before farming the tile underfoot
    if (this._nearAnimalId) {
      const schema = this._room.state?.animals?.get(this._nearAnimalId);
      const care = schema ? this._resolveAnimalCareAction(schema) : null;
      if (care) {
        this._room.send(care.type, { animalId: care.animalId });
        return;
      }
    }
    const tx = Math.floor(this._player.x / TILE_SIZE);
    const ty = Math.floor(this._player.y / TILE_SIZE);
    console.log(`[FarmScene] player pos x=${this._player.x.toFixed(1)} y=${this._player.y.toFixed(1)} → tile ${tx},${ty}`);
    this._sendTileAction(tx, ty);
  }

  /** Tracks nearest floor item + animal for E / action FAB. */
  _updateNearby() {
    if (!this._player) return;
    const px = this._player.x, py = this._player.y;

    let nearFloorId = null, nearFloorDist = 48;
    this._floorItems.forEach((item, id) => {
      const dx = px - item.worldX, dy = py - item.worldY;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d < nearFloorDist) { nearFloorDist = d; nearFloorId = id; }
    });
    this._nearFloorId = nearFloorId;

    const range = ANIMAL_CARE.interactRangePx ?? 48;
    let nearAnimalId = null, nearAnimalDist = range;
    this._animals.forEach((entity, id) => {
      const sp = entity?.sprite;
      if (!sp) return;
      // Feet-ish point: sprite origin is bottom-center
      const dx = px - sp.x;
      const dy = py - sp.y;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d < nearAnimalDist) { nearAnimalDist = d; nearAnimalId = id; }
    });
    // Prefer live schema id if entity.id differs
    if (nearAnimalId && this._room?.state?.animals?.has(nearAnimalId)) {
      this._nearAnimalId = nearAnimalId;
    } else if (nearAnimalId) {
      // Entity map key is schema id
      this._nearAnimalId = nearAnimalId;
    } else {
      this._nearAnimalId = null;
    }
  }

  _isFarmOwner() {
    const ownerId = this._room?.state?.ownerId;
    return !ownerId || ownerId === colyseusService.userId;
  }

  /** Player inventory has the feed item this animal eats (usually hay). */
  _hasFeedForAnimal(schema) {
    const def = ANIMAL_DEFS[schema?.type];
    const feedId = def?.feedItemId || 'hay';
    const inv = this._room?.state?.players?.get(this._room.sessionId)?.inventory;
    if (!inv) return false;
    const slot = inv.get?.(feedId) ?? inv[feedId];
    return (slot?.quantity ?? 0) > 0;
  }

  /**
   * Feed vs Pet for the action FAB / E key.
   * - Feed: owner has food AND fullness < 80% (animal requires food)
   * - Pet: fullness ≥ 80%  OR  (no usable food AND happiness < 90%)
   */
  _resolveAnimalCareAction(schema) {
    if (!schema?.id) return null;
    const hunger = Number(schema.hunger ?? 50);
    const happiness = Number(schema.happiness ?? 50);
    const fullness = 100 - hunger;
    const needsFood = fullness < ANIMAL_FULL_THRESHOLD;
    const hasFood = this._isFarmOwner() && this._hasFeedForAnimal(schema);

    if (hasFood && needsFood) {
      return {
        type: 'feed-animal',
        label: 'Feed',
        icon: '🌾',
        animalId: schema.id,
      };
    }

    if (fullness >= ANIMAL_FULL_THRESHOLD || (!hasFood && happiness < ANIMAL_LOVE_PET_BELOW)) {
      return {
        type: 'pet-animal',
        label: 'Pet',
        icon: '🤝',
        animalId: schema.id,
      };
    }

    return null;
  }

  // Scene lifecycle

  /** Collect seeds from the player's inventory and open the seed-picker popup. */
  _openSeedPicker(tx, ty) {
    const inv = this._room?.state?.players?.get(this._room.sessionId)?.inventory;
    if (!inv) return;
    const seeds = [];
    for (const [itemId, entry] of inv) {
      if (!itemId.endsWith('_seed')) continue;
      const def = ITEM_BY_ID[itemId];
      if (!def) continue;
      seeds.push({ itemId, name: def.name, quantity: entry.quantity, spriteFrame: def.spriteFrame });
    }
    EventBus.emit('open-seed-picker', { tx, ty, seeds });
  }

  _updateActionContext() {
    const px = this._player.container.x;
    const py = this._player.container.y;
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    const state = this._room?.state;
    if (!state) { EventBus.emit('action-context', null); return; }

    const tile = state.tiles?.get(`${tx},${ty}`);
    let action = null;

    // Place animal takes priority when a baby animal is in hand
    if (this._activeTool === 'pig_baby') {
      action = { type: 'place-animal', label: 'Place', icon: '🐷', animalType: 'pig_baby' };
    } else if (this._activeTool === 'chicken_baby') {
      action = { type: 'place-animal', label: 'Place', icon: '🐔', animalType: 'chicken_baby' };
    } else if (this._nearAnimalId) {
      // Nearby animal care (Feed / Pet) before farming the tile underfoot
      const animal = state.animals?.get(this._nearAnimalId);
      action = animal ? this._resolveAnimalCareAction(animal) : null;
      // If no care needed, fall through to tile actions
      if (!action) {
        if (tile?.growthStage === 5) {
          action = { type: 'harvest', label: 'Harvest', icon: '🌾' };
        } else if (tile?.tilled && !tile?.cropId) {
          action = { type: 'plant', label: 'Plant', icon: '🌱' };
        } else if (tile?.tilled && tile?.cropId && tile.growthStage < 5 && tile.wateredStagesLeft < 3) {
          action = { type: 'water', label: 'Water', icon: '💧' };
        } else if (!tile?.tilled) {
          action = { type: 'till', label: 'Till', icon: '⛏️' };
        }
      }
    } else if (tile?.growthStage === 5) {
      action = { type: 'harvest', label: 'Harvest', icon: '🌾' };
    } else if (tile?.tilled && !tile?.cropId) {
      action = { type: 'plant', label: 'Plant', icon: '🌱' };
    } else if (tile?.tilled && tile?.cropId && tile.growthStage < 5 && tile.wateredStagesLeft < 3) {
      action = { type: 'water', label: 'Water', icon: '💧' };
    } else if (!tile?.tilled) {
      action = { type: 'till', label: 'Till', icon: '⛏️' };
    }

    EventBus.emit('action-context', action);
  }

  update(_time, delta) {
    if (!this._active || !this._player) return;
    this._player.update(delta, this._room, null);
    this._dayNight?.update(_time, delta);
    updateWindSway(this, delta);

    this._channel?.update(delta, { x: this._player.x, y: this._player.y });

    this._animals.forEach(entity => entity.update(delta));

    // Don't start new interactions while channeling
    if (this._eKey && Phaser.Input.Keyboard.JustDown(this._eKey) && !this._channel?.busy) {
      this._interactUnderPlayer();
    }

    this._updateNearby();
    this._updateTileHighlight();
    this._updateProgressBars();

    this._actionContextTick += delta;
    if (this._actionContextTick >= 200) {
      this._actionContextTick = 0;
      this._updateActionContext();
    }
  }

  preload() {
    this.load.spritesheet('pig',          'assets/assets/animals/pig animation.png',          { frameWidth: 20, frameHeight: 20 });
    this.load.spritesheet('pig_baby',     'assets/assets/animals/pig_baby animation.png',     { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('chicken',      'assets/assets/animals/chicken animation.png',       { frameWidth: 16, frameHeight: 16 });
    this.load.spritesheet('chicken_baby', 'assets/assets/animals/chicken_baby animation.png',  { frameWidth: 16, frameHeight: 16 });
    this.load.image('heart',              'assets/assets/animals/heart.png');
  }

  shutdown() {
    this._active = false;
    unregisterScene(this);
    this._channel?.destroy();
    this._channel = null;
    EventBus.removeListener('active-item-changed', this._onItem,          this);
    EventBus.removeListener('floor-item-clicked',  this._onFloorClick,    this);
    EventBus.removeListener('chat-input-focused',  this._onChatFocus,     this);
    EventBus.removeListener('mobile-action',       this._onMobileAction,  this);
    EventBus.removeListener('seed-picked',         this._onSeedPicked,    this);
    EventBus.removeListener('skill-level-up',      this._onLevelUp,       this);
    EventBus.emit('action-context', null);
    this._dayNight?.destroy();
    this._dayNight = null;
    clearWindSway(this);
    this._tileHighlight?.destroy();
    this._progressBars.forEach(b => b.destroy());
    this._progressBars.clear();
    this._remotePlayers?.forEach((rp) => rp.destroy());
    this._remotePlayers?.clear();
    this._player?.destroy();
    this._cropSprites.forEach(s => s.destroy());
    this._cropSprites.clear();
    this._soilSprites.forEach(s => s.destroy());
    this._soilSprites.clear();
    this._floorItems.forEach(f => f.destroy());
    this._floorItems.clear();
    this._animals.forEach(a => a.destroy());
    this._animals.clear();
    colyseusService.leaveRoom('farm', this._ownerId);
  }
}

