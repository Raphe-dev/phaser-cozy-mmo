import { Room, Client } from "colyseus";
import { ZoneRoomState } from "../schemas/ZoneRoomState.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { FloorItemSchema } from "../schemas/FloorItemSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";
import { TradeOfferSchema } from "../schemas/TradeOfferSchema.js";
import { ZoneManager } from "../managers/ZoneManager.js";
import { EnemyManager } from "../managers/EnemyManager.js";
import { CombatManager } from "../managers/CombatManager.js";
import { InventoryManager } from "../managers/InventoryManager.js";
import { ZONE_CONFIGS } from "../../../shared/constants/zones.js";
import { WEAPON_STATS } from "../../../shared/constants/combat.js";
import { ITEM_BY_ID } from "../../../shared/constants/items.js";
import type { RoomType, IZoneConfig } from "../types/rooms.js";
import type { IWeaponStats } from "../types/combat.js";
import type { IItemDef } from "../types/items.js";

const ZONE_BOUNDS   = 511;
const REACH_GATHER  = 56;   // px — must match or exceed server tile-center math
const REACH_PICKUP  = 48;

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
}

export class ZoneRoom extends Room {
  maxClients = 50;
  zoneType: RoomType = "forest";

  private readonly _wanderTimers:  Map<string, number>                    = new Map();
  private readonly _waypoints:     Map<string, { x: number; y: number }>  = new Map();
  private readonly _atkCooldowns:  Map<string, number>                    = new Map();
  private readonly _enemyAtkCd:    Map<string, number>                    = new Map();
  private readonly _playerUserIds: Map<string, string>                    = new Map();

  private get zoneState(): ZoneRoomState { return this.state as ZoneRoomState; }

  onCreate(options: { type?: RoomType } = {}) {
    this.setState(new ZoneRoomState());
    if (options.type) this.zoneType = options.type;

    const config = (ZONE_CONFIGS as Record<string, IZoneConfig>)[this.zoneType];
    if (config) ZoneManager.spawnResources(this.zoneState, config);

    EnemyManager.spawnEnemies(this.zoneState, this.zoneType);

    // Enemy AI tick every 200 ms
    this.clock.setInterval(() =>
      EnemyManager.aiTick(this.zoneState, this, this._wanderTimers, this._waypoints, this._enemyAtkCd),
    200);

    // Energy regen: +2 every 3 s (full 0→100 in ~2.5 min)
    this.clock.setInterval(() => {
      this.zoneState.players.forEach((player) => {
        if (player.energy < player.maxEnergy) {
          player.energy = Math.min(player.maxEnergy, player.energy + 2);
        }
      });
    }, 3000);

    this.registerHandlers();
    console.log(`🗺️  ZoneRoom created — zone: ${this.zoneType}`);
  }

  async onJoin(client: Client, options: Record<string, any> = {}) {
    const player       = new PlayerSchema();
    player.sessionId   = client.sessionId;
    player.username    = options.username ?? "Adventurer";
    player.currentRoom = this.zoneType;
    player.x           = 256;
    player.y           = 256;

    const userId = (options.userId as string | undefined) ?? options.username ?? '';
    this._playerUserIds.set(client.sessionId, userId);

    await InventoryManager.applyInventory(player, options);
    this.zoneState.players.set(client.sessionId, player);
    console.log(`🗺️  ${player.username} joined ${this.zoneType}`);
  }

  onLeave(client: Client, _code?: number) {
    const player = this.zoneState.players.get(client.sessionId);
    const userId = this._playerUserIds.get(client.sessionId) ?? '';
    if (player && userId) {
      InventoryManager.saveToDb(userId, player).catch(err =>
        console.error('[ZoneRoom] inventory save failed:', err));
    }
    this.zoneState.players.delete(client.sessionId);
    this._atkCooldowns.delete(client.sessionId);
    this._playerUserIds.delete(client.sessionId);
  }

  onDispose() {
    console.log(`🗺️  ZoneRoom disposed — zone: ${this.zoneType}`);
  }

  // ── Message handlers ────────────────────────────────────────────────────

  private registerHandlers() {

    // ── Movement ──────────────────────────────────────────────────────────
    this.onMessage("move", (client, { x, y }: { x: number; y: number }) => {
      if (x < 0 || x > ZONE_BOUNDS || y < 0 || y > ZONE_BOUNDS) return;
      const player = this.zoneState.players.get(client.sessionId);
      if (player) { player.x = x; player.y = y; }
    });

    // ── Gather (multi-hit resource node) ──────────────────────────────────
    this.onMessage("gather", (client, { resourceId }: { resourceId: string }) => {
      const player = this.zoneState.players.get(client.sessionId);
      const res    = this.zoneState.resources.get(resourceId);
      if (!player || !res || res.depleted) return;

      const config = (ZONE_CONFIGS as Record<string, IZoneConfig>)[this.zoneType];
      const spawn  = config?.resources.find(r => r.type === res.type);
      if (!spawn) return;

      // Proximity check (tile centre → px)
      const rx = res.x * 16 + 8, ry = res.y * 16 + 8;
      if (dist(player.x, player.y, rx, ry) > REACH_GATHER) return;

      // Tool requirement
      if (spawn.toolRequired && !player.inventory.has(spawn.toolRequired)) {
        client.send('gather-failed', { reason: 'no_tool', tool: spawn.toolRequired });
        return;
      }

      // Energy check
      if (player.energy < spawn.energyCost) {
        client.send('gather-failed', { reason: 'no_energy' });
        return;
      }

      // Deduct energy, reduce node HP
      player.energy = Math.max(0, player.energy - spawn.energyCost);
      res.hp        = Math.max(0, res.hp - 1);

      if (res.hp <= 0) {
        // Award yield and mark depleted
        const qty = Math.floor(Math.random() * (spawn.yieldMax - spawn.yieldMin + 1)) + spawn.yieldMin;
        InventoryManager.addItem(player, res.type, qty);
        client.send('gather-yield', { itemId: res.type, qty, x: rx, y: ry });
        ZoneManager.scheduleRespawn(this, res, config);
      }
    });

    // ── Drop floor item ────────────────────────────────────────────────────
    this.onMessage("drop", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      const player = this.zoneState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < qty || qty < 1) return;
      InventoryManager.removeItem(player, itemId, qty);
      const fi       = new FloorItemSchema();
      fi.id          = crypto.randomUUID();
      fi.itemId      = itemId;
      fi.quantity    = qty;
      fi.x           = player.x;
      fi.y           = player.y;
      this.zoneState.floorItems.set(fi.id, fi);
    });

    // ── Pickup floor item ──────────────────────────────────────────────────
    this.onMessage("pickup", (client, { floorItemId }: { floorItemId: string }) => {
      const player = this.zoneState.players.get(client.sessionId);
      const fi     = this.zoneState.floorItems.get(floorItemId);
      if (!player || !fi) return;
      if (dist(player.x, player.y, fi.x, fi.y) > REACH_PICKUP) return;
      InventoryManager.addItem(player, fi.itemId, fi.quantity);
      this.zoneState.floorItems.delete(floorItemId);
    });

    // ── Sell items for gold ────────────────────────────────────────────────
    this.onMessage("sell", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1) return;
      const player = this.zoneState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < qty) return;
      const def = (ITEM_BY_ID as Record<string, IItemDef>)[itemId];
      if (!def || def.value <= 0 || def.type === 'tool' || def.type === 'weapon') return;
      player.gold += def.value * qty;
      InventoryManager.removeItem(player, itemId, qty);
    });

    // ── Use consumable item ────────────────────────────────────────────────
    this.onMessage("use-item", (client, { itemId }: { itemId: string }) => {
      const player = this.zoneState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < 1) return;
      const def = (ITEM_BY_ID as Record<string, IItemDef>)[itemId];
      if (!def?.usable) return;
      if (def.healHp)     player.hp     = Math.min(player.maxHp,     player.hp     + (def.healHp     ?? 0));
      if (def.healEnergy) player.energy = Math.min(player.maxEnergy, player.energy + (def.healEnergy ?? 0));
      InventoryManager.removeItem(player, itemId, 1);
    });

    // ── Attack enemy ──────────────────────────────────────────────────────
    this.onMessage("attack", (client, { enemyId }: { enemyId: string }) => {
      const player = this.zoneState.players.get(client.sessionId);
      const enemy  = this.zoneState.enemies.get(enemyId);
      if (!player || !enemy || enemy.state === "dead") return;
      let weaponId: string | null = null;
      for (const [id] of player.inventory) {
        if ((WEAPON_STATS as Record<string, IWeaponStats>)[id]) { weaponId = id; break; }
      }
      if (!weaponId) return;
      const stats = (WEAPON_STATS as Record<string, IWeaponStats>)[weaponId];
      if (dist(player.x, player.y, enemy.x, enemy.y) > stats.range) return;
      const now = Date.now();
      if (now - (this._atkCooldowns.get(client.sessionId) ?? 0) < stats.cooldownMs) return;
      this._atkCooldowns.set(client.sessionId, now);
      const result = CombatManager.playerHitsEnemy(player, enemy, weaponId);
      client.send("hit-confirmed", { enemyId, damage: result.damage });
      if (result.killed) {
        CombatManager.killEnemy(enemy, player, this.zoneState, this, () =>
          EnemyManager.spawnEnemies(this.zoneState, this.zoneType));
      }
    });

    // ── Buy from shop ──────────────────────────────────────────────────────
    this.onMessage("buy", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) return;
      const player = this.zoneState.players.get(client.sessionId);
      if (!player) return;
      const def = (ITEM_BY_ID as Record<string, IItemDef>)[itemId];
      if (!def || def.value <= 0) return;
      const cost = def.value * qty;
      if (player.gold < cost) return;
      player.gold -= cost;
      InventoryManager.addItem(player, itemId, qty);
    });

    // ── Trade ─────────────────────────────────────────────────────────────
    this.onMessage("trade-request", (client, { targetSessionId }: { targetSessionId: string }) => {
      if (!this.zoneState.players.has(targetSessionId)) return;
      const offer         = new TradeOfferSchema();
      offer.id            = crypto.randomUUID();
      offer.fromSessionId = client.sessionId;
      offer.toSessionId   = targetSessionId;
      offer.status        = "pending";
      this.zoneState.tradeOffers.set(offer.id, offer);
      this.clients.getById(targetSessionId)?.send("trade-request", { tradeId: offer.id, fromSessionId: client.sessionId });
    });

    this.onMessage("trade-update", (client, { tradeId, offeredItems }: { tradeId: string; offeredItems: { itemId: string; quantity: number }[] }) => {
      const offer = this.zoneState.tradeOffers.get(tradeId);
      if (!offer || offer.fromSessionId !== client.sessionId || offer.status !== "pending") return;
      offer.offeredItems.clear();
      for (const entry of offeredItems) {
        const s = new InventoryItemSchema(); s.itemId = entry.itemId; s.quantity = entry.quantity;
        offer.offeredItems.set(entry.itemId, s);
      }
    });

    this.onMessage("trade-accept", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.zoneState.tradeOffers.get(tradeId);
      if (!offer || offer.toSessionId !== client.sessionId || offer.status !== "pending") return;
      const from = this.zoneState.players.get(offer.fromSessionId);
      const to   = this.zoneState.players.get(offer.toSessionId);
      if (!from || !to) return;
      for (const [, item] of offer.offeredItems) {
        const slot = from.inventory.get(item.itemId);
        if (!slot || slot.quantity < item.quantity) { offer.status = "declined"; return; }
      }
      for (const [, item] of offer.requestedItems) {
        const slot = to.inventory.get(item.itemId);
        if (!slot || slot.quantity < item.quantity) { offer.status = "declined"; return; }
      }
      for (const [, item] of offer.offeredItems)  { InventoryManager.removeItem(from, item.itemId, item.quantity); InventoryManager.addItem(to,   item.itemId, item.quantity); }
      for (const [, item] of offer.requestedItems) { InventoryManager.removeItem(to,   item.itemId, item.quantity); InventoryManager.addItem(from, item.itemId, item.quantity); }
      offer.status = "accepted";
      this.zoneState.tradeOffers.delete(tradeId);
    });

    this.onMessage("trade-decline", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.zoneState.tradeOffers.get(tradeId);
      if (!offer) return;
      if (offer.fromSessionId !== client.sessionId && offer.toSessionId !== client.sessionId) return;
      this.clients.getById(offer.fromSessionId)?.send("trade-declined", { tradeId });
      this.clients.getById(offer.toSessionId)?.send("trade-declined", { tradeId });
      this.zoneState.tradeOffers.delete(tradeId);
    });

    this.onMessage('chat', (client, data: { text: string }) => {
      const player = this.zoneState.players.get(client.sessionId);
      if (!player) return;
      const text = String(data.text ?? '').trim().slice(0, 120);
      if (!text) return;
      player.lastMessage = text;
      player.lastMessageAt = Date.now() & 0xffffffff;
      this.broadcast('chat', { sessionId: client.sessionId, username: player.username, text, at: Date.now() });
    });
  }
}

