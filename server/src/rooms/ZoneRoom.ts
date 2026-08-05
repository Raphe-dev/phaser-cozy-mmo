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
import { XpManager } from "../managers/XpManager.js";
import { DayNightManager } from "../managers/DayNightManager.js";
import { ZONE_CONFIGS } from "../../../shared/constants/zones.js";
import { WEAPON_STATS } from "../../../shared/constants/combat.js";
import { ENEMY_DEFS } from "../../../shared/constants/enemies.js";
import { ITEM_BY_ID, bestToolId, hasToolFamily } from "../../../shared/constants/items.js";
import {
  XP_AWARDS,
  skillForResource,
  xpForResourceDeplete,
} from "../../../shared/constants/skills.js";
import { gatherHitPower, rollYield } from "../../../shared/constants/actions.js";
import type { SkillId } from "../schemas/SkillsSchema.js";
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
  /** enemyId → windup/attack phase end timestamp. */
  private readonly _enemyPhaseEnds: Map<string, number>                   = new Map();
  /** sessionId → last damage timestamp (i-frames). */
  private readonly _playerIframes: Map<string, number>                    = new Map();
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
      EnemyManager.aiTick(
        this.zoneState, this, this._wanderTimers, this._waypoints,
        this._enemyAtkCd, this._playerIframes, this._enemyPhaseEnds,
      ),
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
    DayNightManager.attachRoom(this);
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
    DayNightManager.sendTo(client);
    console.log(`🗺️  ${player.username} joined ${this.zoneType}`);
  }

  onLeave(client: Client, _code?: number) {
    const player = this.zoneState.players.get(client.sessionId);
    const userId = this._playerUserIds.get(client.sessionId) ?? '';
    // Session store (sync) + Mongo (async). Do NOT await — Colyseus reconnection.
    if (player && userId) InventoryManager.persistOnLeave(userId, player);
    this.zoneState.players.delete(client.sessionId);
    this._atkCooldowns.delete(client.sessionId);
    this._playerIframes.delete(client.sessionId);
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

      // Tool requirement — any tier of the family counts (axe / iron_axe / steel_axe)
      const invIds = Array.from(player.inventory.keys());
      let usedToolId: string | null = null;
      if (spawn.toolRequired) {
        if (!hasToolFamily(invIds, spawn.toolRequired)) {
          client.send('gather-failed', { reason: 'no_tool', tool: spawn.toolRequired });
          return;
        }
        usedToolId = bestToolId(invIds, spawn.toolRequired);
      }

      // Energy check
      if (player.energy < spawn.energyCost) {
        client.send('gather-failed', { reason: 'no_energy' });
        return;
      }

      // Deduct energy; higher-tier tools deal more node HP per swing
      player.energy = Math.max(0, player.energy - spawn.energyCost);
      const hit = gatherHitPower(usedToolId);
      res.hp = Math.max(0, res.hp - hit);

      const skill = skillForResource(spawn) as SkillId;
      XpManager.addSkillXp(player, skill, XP_AWARDS.gatherHit, this);

      if (res.hp <= 0) {
        // Award yield (tier bonus) and mark depleted
        const qty = rollYield(spawn.yieldMin, spawn.yieldMax, usedToolId);
        InventoryManager.addItem(player, res.type, qty);
        client.send('gather-yield', { itemId: res.type, qty, x: rx, y: ry });
        XpManager.addSkillXp(player, skill, xpForResourceDeplete(spawn), this);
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

    // ── Attack swipe VFX (broadcast so other clients see the swing) ───────
    this.onMessage("swing", (client, data: {
      x?: number; y?: number; tx?: number | null; ty?: number | null; dir?: string;
    } = {}) => {
      if (!this.zoneState.players.has(client.sessionId)) return;
      this.broadcast("player-swing", {
        sessionId: client.sessionId,
        x:  data.x,
        y:  data.y,
        tx: data.tx ?? null,
        ty: data.ty ?? null,
        dir: data.dir === "left" ? "left" : "right",
      }, { except: client });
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
      if (result.killed) {
        const def = (ENEMY_DEFS as Record<string, { xpReward?: number }>)[enemy.type];
        client.send("hit-confirmed", {
          enemyId,
          damage: result.damage,
          killed: true,
          xp: def?.xpReward ?? 0,
        });
        CombatManager.killEnemy(enemy, player, this.zoneState, this, () =>
          EnemyManager.spawnEnemies(this.zoneState, this.zoneType));
      } else {
        client.send("hit-confirmed", { enemyId, damage: result.damage, killed: false });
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

