import { Room, Client } from "colyseus";
import { FarmRoomState } from "../schemas/FarmRoomState.js";
import { FarmTileSchema } from "../schemas/FarmTileSchema.js";
import { FloorItemSchema } from "../schemas/FloorItemSchema.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { TradeOfferSchema } from "../schemas/TradeOfferSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";
import { InventoryManager } from "../managers/InventoryManager.js";
import { FarmManager } from "../managers/FarmManager.js";
import { AnimalManager } from "../managers/AnimalManager.js";
import { XpManager } from "../managers/XpManager.js";
import { FarmRoomRegistry } from "../managers/FarmRoomRegistry.js";
import { DayNightManager } from "../managers/DayNightManager.js";
import { CROP_BY_ID } from "../../../shared/constants/crops.js";
import { ITEM_BY_ID, bestToolId } from "../../../shared/constants/items.js";
import { ANIMAL_DEFS, BABY_ANIMAL_IDS } from "../../../shared/constants/animals.js";
import { XP_AWARDS } from "../../../shared/constants/skills.js";
import { rollYield } from "../../../shared/constants/actions.js";

const FARM_BOUNDS   = 511;
const REACH_PX      = 256; // covers entire visible area at 2× zoom (128px per side + margin)
const TICK_MS       = 1_000;  // check growth every second (time-based, not once-per-minute)
const AUTOSAVE_MS   = 30_000;

function tileKey(x: number, y: number): string { return `${x},${y}`; }

function distToTile(player: PlayerSchema, tx: number, ty: number): number {
  const wx = tx * 16 + 8;
  const wy = ty * 16 + 8;
  return Math.sqrt((player.x - wx) ** 2 + (player.y - wy) ** 2);
}


export class FarmRoom extends Room {
  maxClients = 10;

  // Keep the room alive between visits so joinById always succeeds.
  // Without this, the room disposes when the owner leaves and a rapid
  // rejoin races against onDispose saving tiles to the DB — causing tiles
  // to load as empty on the second visit.
  autoDispose = false;

  // NOTE: Do NOT rely on filterBy / joinOrCreate for owner isolation in
  // Colyseus 0.17 + defineRoom — filtering is unreliable. Isolation is via
  // FarmRoomRegistry (ownerId → roomId) + client joinById / create.

  private get farmState(): FarmRoomState { return this.state as FarmRoomState; }

  /**
   * Tracks the current session ID of the farm owner.
   * Set when the owner joins (by matching options.userId to farmState.ownerId).
   * Cleared on owner leave so it re-establishes on reconnect.
   */
  private _ownerSessionId: string = '';

  /**
   * Stores each client's stable userId so isOwner can fall back to
   * a userId comparison even if _ownerSessionId was never set.
   */
  private _playerUserIds = new Map<string, string>();

  async onCreate(options: { ownerId?: string } = {}) {
    this.setState(new FarmRoomState());
    this.farmState.ownerId = options.ownerId ?? "";

    await FarmManager.loadOrCreate(this.farmState.ownerId, this.farmState);

    // Publish so visitors can joinById this exact instance
    if (this.farmState.ownerId) {
      FarmRoomRegistry.register(this.farmState.ownerId, this.roomId);
    }

    this.clock.setInterval(() => FarmManager.tick(this.farmState), TICK_MS);
    this.clock.setInterval(() => {
      FarmManager.save(this.farmState.ownerId, this.farmState)
        .catch(err => console.error("🌾 auto-save failed:", err));
    }, AUTOSAVE_MS);

    // Animal roam tick every 2 seconds
    this.clock.setInterval(() => {
      AnimalManager.roamTick(this.farmState, { w: 512, h: 512 });
    }, 2000);

    // Care decay + produce drops every minute
    this.clock.setInterval(() => {
      AnimalManager.careTick(this.farmState, 1);
      AnimalManager.produceTick(this.farmState);
    }, 60_000);

    // In-game day tick every 20 real minutes → trigger animal growth
    this.clock.setInterval(() => {
      this.farmState.day++;
      AnimalManager.growthTick(this.farmState, this.farmState.day);
    }, 60_000 * 20);

    this.registerHandlers();
    DayNightManager.attachRoom(this);
    console.log(`🌾 FarmRoom created — owner: ${this.farmState.ownerId} roomId=${this.roomId}`);
  }

  async onJoin(client: Client, options: Record<string, any> = {}) {
    const player = new PlayerSchema();
    player.sessionId   = client.sessionId;
    player.username    = options.username ?? "Farmer";
    player.currentRoom = "farm";
    player.x = 256;
    player.y = 256;

    const userId = (options.userId as string | undefined) ?? options.username ?? '';
    this._playerUserIds.set(client.sessionId, userId);

    // If room was created without ownerId (shouldn't happen), lock to first joiner
    if (!this.farmState.ownerId && userId) {
      this.farmState.ownerId = userId;
      FarmRoomRegistry.register(userId, this.roomId);
    }

    if (!this._ownerSessionId) {
      if (userId && userId === this.farmState.ownerId) {
        this._ownerSessionId = client.sessionId;
      }
    }

    // Load inventory from DB (page refresh recovery) or client snapshot or starter pack
    await InventoryManager.applyInventory(player, options);

    this.farmState.players.set(client.sessionId, player);
    DayNightManager.sendTo(client);
    console.log(`🌾 ${player.username}(${userId}) joined farm ${this.farmState.ownerId} — isOwner=${this._ownerSessionId === client.sessionId}`);
  }

  onLeave(client: Client, _code?: number) {
    if (client.sessionId === this._ownerSessionId) {
      this._ownerSessionId = '';
    }
    const player = this.farmState.players.get(client.sessionId);
    const userId = this._playerUserIds.get(client.sessionId) ?? '';
    // Session store (sync) + Mongo (async). Do NOT await — Colyseus reconnection.
    if (player && userId) InventoryManager.persistOnLeave(userId, player);
    this._playerUserIds.delete(client.sessionId);
    this.farmState.players.delete(client.sessionId);
    console.log(`🌾 ${client.sessionId} left farm`);
  }

  async onDispose() {
    FarmRoomRegistry.unregister(this.farmState.ownerId, this.roomId);
    await FarmManager.save(this.farmState.ownerId, this.farmState)
      .catch(err => console.error("🌾 final save failed:", err));
    console.log(`🌾 FarmRoom disposed — owner: ${this.farmState.ownerId}`);
  }

  // ── Message handlers ──────────────────────────────────────────────────────

  private registerHandlers() {

    this.onMessage("move", (client, { x, y }: { x: number; y: number }) => {
      if (x < 0 || x > FARM_BOUNDS || y < 0 || y > FARM_BOUNDS) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      player.x = x;
      player.y = y;
    });

    this.onMessage("till", (client, { x, y }: { x: number; y: number }) => {
      const owner = this.isOwner(client);
      const player = this.farmState.players.get(client.sessionId);
      const dist   = player ? distToTile(player, x, y) : -1;
      console.log(`🌾 till received  session=${client.sessionId} x=${x} y=${y} | isOwner=${owner} playerFound=${!!player} dist=${dist.toFixed(1)} REACH=${REACH_PX} ownerId=${this.farmState.ownerId} _ownerSession=${this._ownerSessionId}`);

      if (!owner) { console.log('🌾 till REJECTED — not owner'); return; }
      if (!player) { console.log('🌾 till REJECTED — player not found in state'); return; }
      if (dist > REACH_PX) { console.log(`🌾 till REJECTED — dist ${dist.toFixed(1)} > ${REACH_PX}`); return; }

      const key = tileKey(x, y);
      let tile = this.farmState.tiles.get(key);
      if (tile?.tilled) { console.log('🌾 till REJECTED — already tilled'); return; }
      if (!tile) {
        tile = new FarmTileSchema();
        tile.x      = x;
        tile.y      = y;
        tile.tilled = true;
        this.farmState.tiles.set(key, tile);
        console.log(`🌾 till OK — new tile created at ${key}`);
      } else {
        tile.tilled = true;
        console.log(`🌾 till OK — existing tile tilled at ${key}`);
      }
      XpManager.addSkillXp(player, "farming", XP_AWARDS.till, this);
    });

    this.onMessage("water", (client, { x, y }: { x: number; y: number }) => {
      if (!this.isOwner(client)) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player || distToTile(player, x, y) > REACH_PX) return;
      const tile = this.farmState.tiles.get(tileKey(x, y));
      // Allow watering any tilled+planted tile that isn't already at max stages (3)
      if (!tile || !tile.tilled || !tile.cropId || tile.growthStage >= 5 || tile.wateredStagesLeft >= 3) return;
      tile.wateredStagesLeft = 3;
      tile.watered = true;
      XpManager.addSkillXp(player, "farming", XP_AWARDS.water, this);
    });

    this.onMessage("plant", (client, { x, y, cropId }: { x: number; y: number; cropId: string }) => {
      if (!this.isOwner(client)) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player || distToTile(player, x, y) > REACH_PX) return;
      const tile = this.farmState.tiles.get(tileKey(x, y));
      if (!tile || !tile.tilled || tile.cropId) return;
      const def = (CROP_BY_ID as Record<string, { seedId: string }>)[cropId];
      if (!def) return;
      const seedSlot = player.inventory.get(def.seedId);
      if (!seedSlot || seedSlot.quantity < 1) return;
      InventoryManager.removeItem(player, def.seedId, 1);
      tile.cropId      = cropId;
      tile.growthStage = 0;
      tile.plantedAt   = Date.now();
      XpManager.addSkillXp(player, "farming", XP_AWARDS.plant, this);
    });

    this.onMessage("harvest", (client, { x, y }: { x: number; y: number }) => {
      if (!this.isOwner(client)) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player || distToTile(player, x, y) > REACH_PX) return;
      const tile = this.farmState.tiles.get(tileKey(x, y));
      if (!tile || tile.growthStage !== 5) return;
      const def = (CROP_BY_ID as Record<string, { yieldMin: number; yieldMax: number }>)[tile.cropId];
      if (!def) return;
      // Best scythe in inventory boosts harvest yield (tier 2+)
      const scytheId = bestToolId(Array.from(player.inventory.keys()), 'scythe');
      const qty = rollYield(def.yieldMin, def.yieldMax, scytheId);
      InventoryManager.addItem(player, tile.cropId, qty);
      tile.cropId            = "";
      tile.growthStage       = 0;
      tile.plantedAt         = 0;
      tile.watered           = false;
      tile.wateredStagesLeft = 0;
      // Slight bonus for higher yields
      const harvestXp = XP_AWARDS.harvest + Math.max(0, qty - 1) * 2;
      XpManager.addSkillXp(player, "farming", harvestXp, this);
    });

    this.onMessage("buy", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      const def = (ITEM_BY_ID as Record<string, { value: number; usable?: boolean; healHp?: number; healEnergy?: number }>)[itemId];
      if (!def || def.value <= 0) return;
      const cost = def.value * qty;
      if (player.gold < cost) return;
      player.gold -= cost;
      InventoryManager.addItem(player, itemId, qty);
    });

    this.onMessage("buy-animal", (client, data: { animalType: string }) => {
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;

      const def = (ANIMAL_DEFS as Record<string, { shopPrice?: number }>)[data.animalType];
      if (!def || !def.shopPrice) return;
      if (!(BABY_ANIMAL_IDS as string[]).includes(data.animalType)) return;
      if (player.gold < def.shopPrice) return;

      player.gold -= def.shopPrice;
      // Animal goes to inventory — player places it manually on the farm
      InventoryManager.addItem(player, data.animalType, 1);
      console.log(`🐾 ${player.username} bought ${data.animalType} → inventory`);
    });

    this.onMessage("place-animal", (client, data: { animalType: string; x: number; y: number; name?: string }) => {
      if (!this.isOwner(client)) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;

      if (!(BABY_ANIMAL_IDS as string[]).includes(data.animalType)) return;
      const slot = player.inventory.get(data.animalType);
      if (!slot || slot.quantity < 1) return;

      // Clamp position to farm bounds
      const px = Math.max(16, Math.min(496, data.x));
      const py = Math.max(16, Math.min(496, data.y));

      InventoryManager.removeItem(player, data.animalType, 1);
      AnimalManager.addAnimal(this.farmState, data.animalType, px, py, data.name);
      console.log(`🐾 ${player.username} placed ${data.animalType} at ${px},${py}`);
    });

    // Pet — any visitor can pet; proximity + cooldown enforced server-side
    this.onMessage("pet-animal", (client, data: { animalId: string }) => {
      const player = this.farmState.players.get(client.sessionId);
      if (!player || !data?.animalId) return;
      const result = AnimalManager.petAnimal(this.farmState, data.animalId, player, this);
      if (result.ok === false) {
        client.send("animal-action-fail", { action: "pet", reason: result.reason });
        return;
      }
      client.send("animal-action-ok", {
        action: "pet",
        animalId: result.animal.id,
        happiness: result.animal.happiness,
        hunger: result.animal.hunger,
      });
    });

    // Feed — owner only (consumes hay from inventory)
    this.onMessage("feed-animal", (client, data: { animalId: string }) => {
      if (!this.isOwner(client)) {
        client.send("animal-action-fail", { action: "feed", reason: "Only the farm owner can feed" });
        return;
      }
      const player = this.farmState.players.get(client.sessionId);
      if (!player || !data?.animalId) return;
      const result = AnimalManager.feedAnimal(this.farmState, data.animalId, player, this);
      if (result.ok === false) {
        client.send("animal-action-fail", { action: "feed", reason: result.reason });
        return;
      }
      client.send("animal-action-ok", {
        action: "feed",
        animalId: result.animal.id,
        happiness: result.animal.happiness,
        hunger: result.animal.hunger,
        fed: result.animal.fed,
      });
    });

    // Rename — owner only
    this.onMessage("rename-animal", (client, data: { animalId: string; name: string }) => {
      if (!this.isOwner(client)) return;
      const animal = this.farmState.animals.get(data?.animalId ?? "");
      if (!animal) return;
      const name = String(data.name ?? "").trim().slice(0, 16);
      if (!name) return;
      animal.name = name;
    });

    this.onMessage("use-item", (client, { itemId }: { itemId: string }) => {
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < 1) return;
      const def = (ITEM_BY_ID as Record<string, { usable?: boolean; healHp?: number; healEnergy?: number }>)[itemId];
      if (!def?.usable) return;
      if (def.healHp)     player.hp     = Math.min(player.maxHp,     player.hp     + (def.healHp     ?? 0));
      if (def.healEnergy) player.energy = Math.min(player.maxEnergy, player.energy + (def.healEnergy ?? 0));
      InventoryManager.removeItem(player, itemId, 1);
    });

    // Drop — remove from inventory and spawn a FloorItem in the world
    this.onMessage("drop", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < (qty ?? 1) || (qty ?? 1) < 1) return;
      InventoryManager.removeItem(player, itemId, qty ?? 1);
      const fi    = new FloorItemSchema();
      fi.id       = crypto.randomUUID();
      fi.itemId   = itemId;
      fi.quantity = qty ?? 1;
      fi.x        = player.x;
      fi.y        = player.y;
      this.farmState.floorItems.set(fi.id, fi);
    });

    // Pickup — walk over a floor item and press E
    this.onMessage("pickup", (client, { floorItemId }: { floorItemId: string }) => {
      const player = this.farmState.players.get(client.sessionId);
      const fi     = this.farmState.floorItems.get(floorItemId);
      if (!player || !fi) return;
      const dx = player.x - fi.x, dy = player.y - fi.y;
      if (Math.sqrt(dx * dx + dy * dy) > 48) return;
      InventoryManager.addItem(player, fi.itemId, fi.quantity);
      this.farmState.floorItems.delete(floorItemId);
    });

    // Sell — remove items from inventory, award gold
    this.onMessage("sell", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1) return;
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < qty) return;
      const def = (ITEM_BY_ID as Record<string, { value: number; type: string }>)[itemId];
      if (!def || def.value <= 0 || def.type === 'tool' || def.type === 'weapon') return;
      player.gold += def.value * qty;
      InventoryManager.removeItem(player, itemId, qty);
    });

    // ── Trade ─────────────────────────────────────────────────────────────
    this.onMessage("trade-request", (client, { targetSessionId }: { targetSessionId: string }) => {
      if (!this.farmState.players.has(targetSessionId)) return;
      const offer         = new TradeOfferSchema();
      offer.id            = crypto.randomUUID();
      offer.fromSessionId = client.sessionId;
      offer.toSessionId   = targetSessionId;
      offer.status        = "pending";
      this.farmState.tradeOffers.set(offer.id, offer);
      this.clients.getById(targetSessionId)?.send("trade-request", { tradeId: offer.id, fromSessionId: client.sessionId });
    });

    this.onMessage("trade-update", (client, { tradeId, offeredItems }: { tradeId: string; offeredItems: { itemId: string; quantity: number }[] }) => {
      const offer = this.farmState.tradeOffers.get(tradeId);
      if (!offer || offer.fromSessionId !== client.sessionId || offer.status !== "pending") return;
      offer.offeredItems.clear();
      for (const entry of offeredItems) {
        const s = new InventoryItemSchema(); s.itemId = entry.itemId; s.quantity = entry.quantity;
        offer.offeredItems.set(entry.itemId, s);
      }
    });

    this.onMessage("trade-accept", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.farmState.tradeOffers.get(tradeId);
      if (!offer || offer.toSessionId !== client.sessionId || offer.status !== "pending") return;
      const from = this.farmState.players.get(offer.fromSessionId);
      const to   = this.farmState.players.get(offer.toSessionId);
      if (!from || !to) return;
      for (const [, item] of offer.offeredItems) {
        const slot = from.inventory.get(item.itemId);
        if (!slot || slot.quantity < item.quantity) { offer.status = "declined"; return; }
      }
      for (const [, item] of offer.requestedItems) {
        const slot = to.inventory.get(item.itemId);
        if (!slot || slot.quantity < item.quantity) { offer.status = "declined"; return; }
      }
      for (const [, item] of offer.offeredItems)   { InventoryManager.removeItem(from, item.itemId, item.quantity); InventoryManager.addItem(to,   item.itemId, item.quantity); }
      for (const [, item] of offer.requestedItems) { InventoryManager.removeItem(to,   item.itemId, item.quantity); InventoryManager.addItem(from, item.itemId, item.quantity); }
      offer.status = "accepted";
      this.farmState.tradeOffers.delete(tradeId);
    });

    this.onMessage("trade-decline", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.farmState.tradeOffers.get(tradeId);
      if (!offer) return;
      if (offer.fromSessionId !== client.sessionId && offer.toSessionId !== client.sessionId) return;
      this.clients.getById(offer.fromSessionId)?.send("trade-declined", { tradeId });
      this.clients.getById(offer.toSessionId)?.send("trade-declined", { tradeId });
      this.farmState.tradeOffers.delete(tradeId);
    });

    this.onMessage('chat', (client, data: { text: string }) => {
      const player = this.farmState.players.get(client.sessionId);
      if (!player) return;
      const text = String(data.text ?? '').trim().slice(0, 120);
      if (!text) return;
      player.lastMessage = text;
      player.lastMessageAt = Date.now() & 0xffffffff;
      this.broadcast('chat', { sessionId: client.sessionId, username: player.username, text, at: Date.now() });
    });
  }

  private isOwner(client: Client): boolean {
    // Fast path: owner session is known
    if (this._ownerSessionId) {
      const ok = client.sessionId === this._ownerSessionId;
      console.log(`🌾 isOwner(fast) session=${client.sessionId} ownerSession=${this._ownerSessionId} → ${ok}`);
      return ok;
    }

    // Recovery path: _ownerSessionId wasn't cached.
    const userId = this._playerUserIds.get(client.sessionId) ?? '';
    const owns   = !this.farmState.ownerId || userId === this.farmState.ownerId;
    console.warn(`🌾 isOwner(recovery) userId="${userId}" ownerId="${this.farmState.ownerId}" → ${owns}`);
    if (owns) {
      this._ownerSessionId = client.sessionId;
    }
    return owns;
  }
}
