import { Room, Client, CloseCode } from "colyseus";
import { MyRoomState } from "./schema/MyRoomState.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { FloorItemSchema } from "../schemas/FloorItemSchema.js";
import { TradeOfferSchema } from "../schemas/TradeOfferSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";
import { InventoryManager } from "../managers/InventoryManager.js";
import { DayNightManager } from "../managers/DayNightManager.js";
import { ITEM_BY_ID } from "../../../shared/constants/items.js";

const TOWN_BOUNDS = 511;

export class MyRoom extends Room {
  maxClients = 200;

  /** Maps sessionId → stable userId for DB saves on leave. */
  private _playerUserIds = new Map<string, string>();

  private get hubState(): MyRoomState { return this.state as MyRoomState; }

  onCreate(_options: any) {
    this.setState(new MyRoomState());
    DayNightManager.attachRoom(this);

    this.onMessage("move", (client, { x, y }: { x: number; y: number }) => {
      if (x < 0 || x > TOWN_BOUNDS || y < 0 || y > TOWN_BOUNDS) return;
      const player = this.hubState.players.get(client.sessionId);
      if (player) { player.x = x; player.y = y; }
    });

    this.onMessage("buy", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) return;
      const player = this.hubState.players.get(client.sessionId);
      if (!player) return;
      const def = (ITEM_BY_ID as Record<string, { value: number }>)[itemId];
      if (!def || def.value <= 0) return;
      const cost = def.value * qty;
      if (player.gold < cost) return;
      player.gold -= cost;
      InventoryManager.addItem(player, itemId, qty);
    });

    this.onMessage("use-item", (client, { itemId }: { itemId: string }) => {
      const player = this.hubState.players.get(client.sessionId);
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
      const player = this.hubState.players.get(client.sessionId);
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
      this.hubState.floorItems.set(fi.id, fi);
    });

    // Pickup — walk over a floor item and press E
    this.onMessage("pickup", (client, { floorItemId }: { floorItemId: string }) => {
      const player = this.hubState.players.get(client.sessionId);
      const fi     = this.hubState.floorItems.get(floorItemId);
      if (!player || !fi) return;
      const dx = player.x - fi.x, dy = player.y - fi.y;
      if (Math.sqrt(dx * dx + dy * dy) > 48) return;
      InventoryManager.addItem(player, fi.itemId, fi.quantity);
      this.hubState.floorItems.delete(floorItemId);
    });

    // Sell — remove items from inventory, award gold
    this.onMessage("sell", (client, { itemId, qty }: { itemId: string; qty: number }) => {
      if (!Number.isInteger(qty) || qty < 1) return;
      const player = this.hubState.players.get(client.sessionId);
      if (!player) return;
      const slot = player.inventory.get(itemId);
      if (!slot || slot.quantity < qty) return;
      const def = (ITEM_BY_ID as Record<string, { value: number; type: string }>)[itemId];
      if (!def || def.value <= 0 || def.type === 'tool' || def.type === 'weapon') return;
      player.gold += def.value * qty;
      InventoryManager.removeItem(player, itemId, qty);
    });

    console.log("🏠 MyRoom created:", this.roomId);

    // ── Trade ─────────────────────────────────────────────────────────────
    this.onMessage("trade-request", (client, { targetSessionId }: { targetSessionId: string }) => {
      if (!this.hubState.players.has(targetSessionId)) return;
      const offer         = new TradeOfferSchema();
      offer.id            = crypto.randomUUID();
      offer.fromSessionId = client.sessionId;
      offer.toSessionId   = targetSessionId;
      offer.status        = "pending";
      this.hubState.tradeOffers.set(offer.id, offer);
      this.clients.getById(targetSessionId)?.send("trade-request", { tradeId: offer.id, fromSessionId: client.sessionId });
    });

    this.onMessage("trade-update", (client, { tradeId, offeredItems }: { tradeId: string; offeredItems: { itemId: string; quantity: number }[] }) => {
      const offer = this.hubState.tradeOffers.get(tradeId);
      if (!offer || offer.fromSessionId !== client.sessionId || offer.status !== "pending") return;
      offer.offeredItems.clear();
      for (const entry of offeredItems) {
        const s = new InventoryItemSchema(); s.itemId = entry.itemId; s.quantity = entry.quantity;
        offer.offeredItems.set(entry.itemId, s);
      }
    });

    this.onMessage("trade-accept", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.hubState.tradeOffers.get(tradeId);
      if (!offer || offer.toSessionId !== client.sessionId || offer.status !== "pending") return;
      const from = this.hubState.players.get(offer.fromSessionId);
      const to   = this.hubState.players.get(offer.toSessionId);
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
      this.hubState.tradeOffers.delete(tradeId);
    });

    this.onMessage("trade-decline", (client, { tradeId }: { tradeId: string }) => {
      const offer = this.hubState.tradeOffers.get(tradeId);
      if (!offer) return;
      if (offer.fromSessionId !== client.sessionId && offer.toSessionId !== client.sessionId) return;
      this.clients.getById(offer.fromSessionId)?.send("trade-declined", { tradeId });
      this.clients.getById(offer.toSessionId)?.send("trade-declined", { tradeId });
      this.hubState.tradeOffers.delete(tradeId);
    });

    this.onMessage('chat', (client, data: { text: string }) => {
      const player = this.hubState.players.get(client.sessionId);
      if (!player) return;
      const text = String(data.text ?? '').trim().slice(0, 120);
      if (!text) return;
      player.lastMessage = text;
      player.lastMessageAt = Date.now() & 0xffffffff;
      this.broadcast('chat', { sessionId: client.sessionId, username: player.username, text, at: Date.now() });
    });
  }

  async onJoin(client: Client, options: Record<string, any> = {}) {
    const player = new PlayerSchema();
    player.sessionId   = client.sessionId;
    player.username    = options.username ?? "Adventurer";
    player.currentRoom = "town";
    player.x = 256;
    player.y = 256;

    const userId = (options.userId as string | undefined) ?? options.username ?? '';
    this._playerUserIds.set(client.sessionId, userId);

    // Load inventory from DB (page refresh recovery) or client snapshot or starter pack
    await InventoryManager.applyInventory(player, options);

    this.hubState.players.set(client.sessionId, player);
    this.hubState.playerCount++;
    DayNightManager.sendTo(client);
    console.log(`✅ ${player.username} joined town. Players: ${this.hubState.playerCount}`);
  }

  onLeave(client: Client, _code: CloseCode) {
    this.hubState.playerCount = Math.max(0, this.hubState.playerCount - 1);
    const player = this.hubState.players.get(client.sessionId);
    const userId = this._playerUserIds.get(client.sessionId) ?? '';
    this.hubState.players.delete(client.sessionId);
    this._playerUserIds.delete(client.sessionId);
    // Session store (sync) + Mongo (async). Do NOT await — Colyseus reconnection.
    if (player && userId) InventoryManager.persistOnLeave(userId, player);
    console.log(`👋 ${client.sessionId} left town. Players: ${this.hubState.playerCount}`);
  }

  onDispose() {
    console.log("🏠 MyRoom disposed:", this.roomId);
  }
}
