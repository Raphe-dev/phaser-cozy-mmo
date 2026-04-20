import * as Phaser from 'phaser';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }          from '../EventBus.js';
import { colyseusService }   from '../ColyseusClient.js';
import { LocalPlayer }       from '../entities/LocalPlayer.js';
import { FloorItem }         from '../entities/FloorItem.js';
import { AnimalEntity }      from '../entities/AnimalEntity.js';
import { CROP_BY_ID }        from '@shared/constants/crops.js';
import { ITEM_BY_ID }        from '@shared/constants/items.js';
import { playSound }         from '../SoundHelper.js';

const TILE_SIZE = 16;
const MAP_TILES = 32;
const WORLD_PX  = MAP_TILES * TILE_SIZE; // 512
const REACH_PX  = 256; // must match server FarmRoom.ts REACH_PX

// Soil overlay colours
const COLOR_TILLED  = 0x8B5A2B; // warm medium brown (turned earth)
const COLOR_WATERED = 0x2B6B8A; // bright blue (wet soil)

// Frame index: cropTypeIndex * 6 + growthStage
// crops.png is 96px wide → 6 columns (stages 0-5) per crop row.
// Stage 5 (column 5) = HARVEST — fully grown, ready to pick.
const CROP_FRAME = (col, stage) => col * 6 + stage;

// Total growth transitions (stage 0→1, 1→2, 2→3, 3→4, 4→5 = 5 advances)
const TOTAL_TRANSITIONS = 6;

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
    this._active       = true;
    this._room         = null;
    this._player       = null;
    this._cropSprites  = new Map();
    this._soilSprites  = new Map();
    this._progressBars = new Map();
    this._floorItems   = new Map();
    this._animals      = new Map();
    this._nearFloorId  = null;
    this._activeTool   = null;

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

    const cam = this.cameras.main;
    cam.startFollow(this._player.container, true);
    cam.setZoom(2);
    cam.setBounds(0, 0, WORLD_PX, WORLD_PX);

    this._eKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    this._onChangeRoom = async ({ type, ownerId }) => {
      this._active = false; // stop all async callbacks immediately
      // Await so inventory is captured and the WebSocket is closed before
      // the next scene's joinRoom fires (prevents a stale room re-entry race).
      await colyseusService.leaveRoom('farm', this._ownerId);
      if (type === 'town')                                   this.scene.start('GameScene');
      else if (['forest', 'beach', 'mines'].includes(type)) this.scene.start('ZoneScene', { type });
      else if (type === 'farm')                              this.scene.restart({ ownerId });
    };
    EventBus.on('change-room', this._onChangeRoom, this);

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
      if (!this._active || !this._room) return;
      const tx = Math.floor(this._player.container.x / TILE_SIZE);
      const ty = Math.floor(this._player.container.y / TILE_SIZE);
      switch (ctx.type) {
        case 'till':    this._room.send('till',    { x: tx, y: ty }); break;
        case 'water':   this._room.send('water',   { x: tx, y: ty }); break;
        case 'harvest': this._room.send('harvest', { x: tx, y: ty }); break;
        case 'place-animal': {
          const px = this._player.container.x;
          const py = this._player.container.y;
          this._room.send('place-animal', { animalType: ctx.animalType, x: px, y: py });
          break;
        }
        case 'plant': {
          // If a seed is already selected, plant it directly
          if (this._activeTool?.endsWith('_seed')) {
            this._room.send('plant', { x: tx, y: ty, cropId: this._activeTool.replace('_seed', '') });
            playSound(this, 'sfx_plant', { volume: 0.5 });
          } else {
            // Otherwise collect seeds from inventory and open the picker
            this._openSeedPicker(tx, ty);
          }
          break;
        }
        case 'gather':  this._room.send('harvest', { resourceId: ctx.resourceId }); break;
        case 'attack':  EventBus.emit('attack'); break;
      }
    };
    EventBus.on('mobile-action', this._onMobileAction, this);

    this._onSeedPicked = ({ seedId, tx, ty }) => {
      if (!this._active || !this._room) return;
      this._room.send('plant', { x: tx, y: ty, cropId: seedId.replace('_seed', '') });
      playSound(this, 'sfx_plant', { volume: 0.5 });
    };
    EventBus.on('seed-picked', this._onSeedPicked, this);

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
  }

  _bindState(room) {
    const $ = getStateCallbacks(room);

    // ── Local player stats ─────────────────────────────────────────────────
    // trackedSessions guards against double-setup (onAdd + forEach + onStateChange
    // may all fire for the same player; only the first call does real work).
    const trackedSessions = new Set();

    const processLocalPlayer = (ps, sessionId) => {
      if (!this._active || trackedSessions.has(sessionId)) return;
      if (sessionId !== room.sessionId) return;
      trackedSessions.add(sessionId);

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
      $(ps).listen('lastMessage', (text) => { if (text && this._active) this._player?.showBubble(text); });
    };

    // onAdd fires when the player joins; forEach catches the initial-state snapshot
    // (Colyseus 0.17: onAdd does NOT retroactively fire for items already in the map).
    $(room.state.players).onAdd(processLocalPlayer);
    room.state.players?.forEach(processLocalPlayer);

    // onStateChange fallback: catches any timing edge-case where both onAdd and
    // forEach fire before the player is fully populated in the client state.
    room.onStateChange((state) => {
      if (!this._active) return;
      state.players?.forEach((ps, sessionId) => processLocalPlayer(ps, sessionId));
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
    // Anchor at bottom-center of the tile: origin(0.5, 1.0), scale 0.75.
    // This keeps the crop visually centred with breathing room on the 16×16 tile.
    const wx    = tile.x * TILE_SIZE + TILE_SIZE / 2; // tile center-x
    const wy    = tile.y * TILE_SIZE + TILE_SIZE;      // tile bottom-y
    const col   = CROP_BY_ID[tile.cropId]?.spriteCol ?? 0;
    const frame = CROP_FRAME(col, tile.growthStage);
    const tex   = tile.watered ? 'crops_wet' : 'crops';

    if (!existing) {
      const spr = this.add.sprite(wx, wy, tex)
        .setOrigin(0.5, 1.0).setScale(0.75)
        .setDepth(wy); // depth at tile bottom for correct y-sort
      spr.setFrame(frame);
      this._cropSprites.set(key, spr);
    } else {
      existing.setOrigin(0.5, 1.0).setTexture(tex).setFrame(frame)
        .setPosition(wx, wy);
    }
  }

  // VFX helpers

  /** Scale-pop tween when a crop advances to the next growth stage. */
  _growPopTween(key) {
    const spr = this._cropSprites.get(key);
    if (!spr) return;
    this.tweens.add({
      targets: spr,
      scaleX: { from: 0.75 * 1.3, to: 0.75 },
      scaleY: { from: 0.75 * 1.3, to: 0.75 },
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

      const wx = tile.x * TILE_SIZE;
      const wy = tile.y * TILE_SIZE + TILE_SIZE - 3;

      let bar = this._progressBars.get(key);
      if (!bar) {
        bar = this.add.graphics().setDepth(3);
        this._progressBars.set(key, bar);
      }
      bar.clear();
      bar.fillStyle(0x000000, 0.55);
      bar.fillRect(wx + 1, wy, TILE_SIZE - 2, 2);
      bar.fillStyle(tile.wateredStagesLeft > 0 ? 0xffee44 : 0x44ee66, 1);
      bar.fillRect(wx + 1, wy, Math.max(0, Math.floor((TILE_SIZE - 2) * progress)), 2);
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

  _sendTileAction(tx, ty) {
    console.log(`[FarmScene] _sendTileAction tx=${tx} ty=${ty} tool=${this._activeTool} room=${!!this._room}`);
    if (!this._room || tx < 0 || tx >= MAP_TILES || ty < 0 || ty >= MAP_TILES) {
      console.warn('[FarmScene] _sendTileAction early-return: no room or out of bounds');
      return;
    }

    // Place animal — active item is a baby animal in inventory
    if (this._activeTool === 'pig_baby' || this._activeTool === 'chicken_baby') {
      // Use the clicked/interacted tile's world centre as placement position
      const px = tx * TILE_SIZE + TILE_SIZE / 2;
      const py = ty * TILE_SIZE + TILE_SIZE / 2;
      this._room.send('place-animal', { animalType: this._activeTool, x: px, y: py });
      return;
    }

    const key  = `${tx},${ty}`;
    const tile = this._room.state?.tiles?.get(key);
    console.log(`[FarmScene] tile at ${key}:`, tile ? `tilled=${tile.tilled} cropId=${tile.cropId} growthStage=${tile.growthStage}` : 'undefined');

    // Harvest always takes priority — clicking a fully-grown crop harvests it
    // regardless of which tool is currently selected.
    if (tile?.growthStage === 5) {
      console.log(`[FarmScene] sending harvest {x:${tx}, y:${ty}}`);
      this._room.send('harvest', { x: tx, y: ty });
      this._harvestVFX(tx, ty);
      playSound(this, 'sfx_harvest', { volume: 0.5 });
      return;
    }

    switch (this._activeTool) {
      case 'hoe':
        if (!tile?.tilled) {
          console.log(`[FarmScene] sending till {x:${tx}, y:${ty}}`);
          this._room.send('till', { x: tx, y: ty });
          this._tillVFX(tx, ty);
          playSound(this, 'sfx_till', { volume: 0.5 });
        } else {
          console.log('[FarmScene] hoe: tile already tilled, skipping');
        }
        break;
      case 'watering_can':
        if (tile?.tilled && !tile.watered) {
          this._room.send('water', { x: tx, y: ty });
          playSound(this, 'sfx_water', { volume: 0.5 });
        }
        break;
      default:
        if (this._activeTool?.endsWith('_seed')) {
          if (tile?.tilled && !tile.cropId) {
            this._room.send('plant', { x: tx, y: ty, cropId: this._activeTool.replace('_seed', '') });
            playSound(this, 'sfx_plant', { volume: 0.5 });
          }
        }
    }
  }

  _onTileClick(pointer) {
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
    const tx = Math.floor(this._player.x / TILE_SIZE);
    const ty = Math.floor(this._player.y / TILE_SIZE);
    console.log(`[FarmScene] player pos x=${this._player.x.toFixed(1)} y=${this._player.y.toFixed(1)} → tile ${tx},${ty}`);
    this._sendTileAction(tx, ty);
  }

  /** Tracks the nearest floor item — replaces _checkInteractionHint (hint UI removed). */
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

    this._animals.forEach(entity => entity.update(delta));

    if (this._eKey && Phaser.Input.Keyboard.JustDown(this._eKey)) {
      console.log('[FarmScene] E key JustDown → calling _interactUnderPlayer');
      this._interactUnderPlayer();
    }

    this._updateNearby();       // replaces _checkInteractionHint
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
  }

  shutdown() {
    this._active = false;
    EventBus.removeListener('change-room',         this._onChangeRoom,    this);
    EventBus.removeListener('active-item-changed', this._onItem,          this);
    EventBus.removeListener('floor-item-clicked',  this._onFloorClick,    this);
    EventBus.removeListener('chat-input-focused',  this._onChatFocus,     this);
    EventBus.removeListener('mobile-action',       this._onMobileAction,  this);
    EventBus.removeListener('seed-picked',         this._onSeedPicked,    this);
    EventBus.emit('action-context', null);
    // interaction-gone / interaction-available no longer emitted — hint component removed
    this._tileHighlight?.destroy();
    this._progressBars.forEach(b => b.destroy());
    this._progressBars.clear();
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

