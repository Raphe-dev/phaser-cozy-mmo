import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";
import { Player } from "../models/Player.js";

export class InventoryManager {

  /** Add qty to a player's inventory slot, creating the slot if absent. */
  static addItem(player: PlayerSchema, itemId: string, qty: number): void {
    const slot = player.inventory.get(itemId);
    if (slot) {
      slot.quantity += qty;
    } else {
      const s = new InventoryItemSchema();
      s.itemId   = itemId;
      s.quantity = qty;
      player.inventory.set(itemId, s);
    }
  }

  /** Remove qty from a slot. Deletes the slot when quantity reaches 0. */
  static removeItem(player: PlayerSchema, itemId: string, qty: number): void {
    const slot = player.inventory.get(itemId);
    if (!slot) return;
    slot.quantity -= qty;
    if (slot.quantity <= 0) player.inventory.delete(itemId);
  }

  /**
   * Load inventory for a player joining a room.
   *
   * Priority order (prevents DB race conditions on rapid room switches):
   *   1. Client-carried snapshot (savedInventory) — used for normal within-session
   *      room transitions; avoids the onLeave-write / onJoin-read race condition.
   *   2. MongoDB — authoritative recovery after a page refresh (snapshot lost).
   *   3. Starter pack — brand-new player with no DB record.
   *
   * Call this in every room's onJoin so inventory is consistent across all rooms.
   */
  static async applyInventory(player: PlayerSchema, options: Record<string, any>): Promise<void> {
    const saved = options?.savedInventory as Record<string, number> | undefined;

    // Priority 1: client-carried snapshot (normal room switch within a session)
    if (saved && Object.keys(saved).length > 0) {
      InventoryManager.applyStarterInventory(player, options);
      return;
    }

    // Priority 2: MongoDB (page refresh / first join after server restart)
    const userId = (options?.userId as string | undefined) ?? '';
    if (userId) {
      try {
        const doc = await Player.findOne({ userId }).lean();
        if (doc) {
          player.gold = doc.gold ?? 150;
          // Carry HP across room switches if provided by the client snapshot
          if (typeof options?.savedHp === 'number') {
            player.hp = Math.max(1, Math.min(player.maxHp, options.savedHp));
          }
          for (const slot of doc.inventory) {
            if (slot.quantity > 0) InventoryManager.addItem(player, slot.itemId, slot.quantity);
          }
          return;
        }
      } catch (err) {
        console.error('[InventoryManager] DB load failed, falling back to starter pack:', err);
      }
    }

    // Priority 3: starter pack (brand-new player, no DB record yet)
    InventoryManager._giveStarterPack(player);
  }

  /**
   * Restore a saved inventory (cross-room carry) or issue the starter pack.
   * This is the SINGLE source of truth for the default item list.
   * Prefer applyInventory() in room onJoin — it adds DB recovery on top of this.
   */
  static applyStarterInventory(player: PlayerSchema, options: Record<string, any>): void {
    const saved = options?.savedInventory as Record<string, number> | undefined;
    const gold  = options?.savedGold;
    const hp    = options?.savedHp;

    if (saved && Object.keys(saved).length > 0) {
      player.gold = typeof gold === 'number' ? gold : 150;
      player.hp   = typeof hp   === 'number' ? Math.max(1, Math.min(player.maxHp, hp)) : player.maxHp;
      for (const [itemId, qty] of Object.entries(saved)) {
        if (Number(qty) > 0) InventoryManager.addItem(player, itemId, Number(qty));
      }
    } else {
      InventoryManager._giveStarterPack(player);
    }
  }

  /** Default items handed to a brand-new player. */
  private static _giveStarterPack(player: PlayerSchema): void {
    player.gold = 150;
    InventoryManager.addItem(player, 'hoe',          1);
    InventoryManager.addItem(player, 'watering_can', 1);
    InventoryManager.addItem(player, 'sword_basic',  1);
    InventoryManager.addItem(player, 'carrot_seed',  5);
    InventoryManager.addItem(player, 'tomato_seed',  3);
    InventoryManager.addItem(player, 'potato_seed',  3);
  }

  /**
   * Persist a player's inventory and gold to MongoDB.
   *
   * Call in every room's onLeave via fire-and-forget (do NOT await here —
   * returning a Promise from onLeave activates Colyseus reconnection logic):
   *   InventoryManager.saveToDb(userId, player).catch(console.error);
   */
  static async saveToDb(userId: string, player: PlayerSchema): Promise<void> {
    if (!userId) return;
    const inventory: { itemId: string; quantity: number }[] = [];
    player.inventory.forEach((slot, itemId) => {
      if (slot.quantity > 0) inventory.push({ itemId, quantity: slot.quantity });
    });
    try {
      await Player.findOneAndUpdate(
        { userId },
        { $set: { gold: player.gold, inventory, username: player.username } },
        { upsert: true, new: false },
      );
    } catch (err) {
      console.error('[InventoryManager] DB save failed:', err);
    }
  }
}

