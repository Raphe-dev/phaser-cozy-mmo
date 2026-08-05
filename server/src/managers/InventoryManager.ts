import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";
import type { SkillId } from "../schemas/SkillsSchema.js";
import { Player } from "../models/Player.js";
import { PlayerSessionStore, type PlayerSessionSnapshot } from "./PlayerSessionStore.js";
import { computeLevel } from "../../../shared/constants/skills.js";

const SKILL_IDS: SkillId[] = ["farming", "mining", "woodcutting", "combat"];

function applySkills(
  player: PlayerSchema,
  skills?: Partial<Record<SkillId, { xp?: number; level?: number }>> | null,
): void {
  if (!skills || !player.skills) return;
  for (const id of SKILL_IDS) {
    const src = skills[id];
    if (!src) continue;
    const sk = player.skills[id];
    if (!sk) continue;
    sk.xp = Math.max(0, Number(src.xp) || 0);
    sk.level = computeLevel(sk.xp);
  }
}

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
   * Priority (prevents races on rapid room switches):
   *   1. Server session store — authoritative within this process.
   *   2. Client-carried snapshot — fallback after process restart / multi-node.
   *   3. MongoDB — page refresh recovery.
   *   4. Starter pack — brand-new player.
   */
  static async applyInventory(player: PlayerSchema, options: Record<string, any>): Promise<void> {
    const userId = (options?.userId as string | undefined) ?? '';

    // Priority 1: in-process session (written synchronously on previous onLeave)
    if (userId) {
      const session = PlayerSessionStore.get(userId);
      if (session) {
        InventoryManager.applySessionSnapshot(player, session);
        return;
      }
    }

    // Priority 2: client-carried snapshot (empty bag is valid when flag is set)
    if (options?.hasInventorySnapshot === true) {
      InventoryManager.applyClientSnapshot(player, options);
      return;
    }

    // Priority 3: MongoDB
    if (userId) {
      try {
        const doc = await Player.findOne({ userId }).lean();
        if (doc) {
          player.gold   = doc.gold ?? 150;
          player.xp     = doc.xp ?? 0;
          player.level  = computeLevel(player.xp);
          player.hp     = typeof options?.savedHp === 'number'
            ? Math.max(1, Math.min(player.maxHp, options.savedHp))
            : player.maxHp;
          player.energy = player.maxEnergy;
          applySkills(player, doc.skills as any);
          for (const slot of doc.inventory ?? []) {
            if (slot.quantity > 0) InventoryManager.addItem(player, slot.itemId, slot.quantity);
          }
          return;
        }
      } catch (err) {
        console.error('[InventoryManager] DB load failed, falling back to starter pack:', err);
      }
    }

    // Priority 4: starter pack
    InventoryManager._giveStarterPack(player);
  }

  /** Apply a server-side session snapshot. */
  static applySessionSnapshot(player: PlayerSchema, snap: PlayerSessionSnapshot): void {
    player.gold   = snap.gold   ?? 150;
    player.hp     = Math.max(1, Math.min(player.maxHp, snap.hp ?? player.maxHp));
    player.energy = Math.max(0, Math.min(player.maxEnergy, snap.energy ?? player.maxEnergy));
    player.xp     = snap.xp    ?? 0;
    player.level  = computeLevel(player.xp);
    applySkills(player, snap.skills);
    for (const [itemId, qty] of Object.entries(snap.inventory ?? {})) {
      if (Number(qty) > 0) InventoryManager.addItem(player, itemId, Number(qty));
    }
  }

  /** Apply a client-carried inventory snapshot (including empty bags). */
  static applyClientSnapshot(player: PlayerSchema, options: Record<string, any>): void {
    const saved = (options?.savedInventory ?? {}) as Record<string, number>;
    const gold  = options?.savedGold;
    const hp    = options?.savedHp;

    player.gold = typeof gold === 'number' ? gold : 150;
    player.hp   = typeof hp   === 'number' ? Math.max(1, Math.min(player.maxHp, hp)) : player.maxHp;
    for (const [itemId, qty] of Object.entries(saved)) {
      if (Number(qty) > 0) InventoryManager.addItem(player, itemId, Number(qty));
    }
  }

  /** @deprecated Use applyInventory(). */
  static applySnapshot(player: PlayerSchema, options: Record<string, any>): void {
    InventoryManager.applyClientSnapshot(player, options);
  }

  /** @deprecated Use applyInventory(). */
  static applyStarterInventory(player: PlayerSchema, options: Record<string, any>): void {
    if (options?.hasInventorySnapshot === true ||
        (options?.savedInventory && Object.keys(options.savedInventory).length > 0)) {
      InventoryManager.applyClientSnapshot(player, options);
    } else {
      InventoryManager._giveStarterPack(player);
    }
  }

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
   * Persist inventory for room leave: session store first (sync), then Mongo (async).
   * Call fire-and-forget from onLeave — do NOT await (Colyseus reconnection).
   */
  static persistOnLeave(userId: string, player: PlayerSchema): void {
    if (!userId || !player) return;
    PlayerSessionStore.saveFromPlayer(userId, player);
    InventoryManager.saveToDb(userId, player).catch(err =>
      console.error('[InventoryManager] DB save failed:', err)
    );
  }

  /**
   * Persist a player's inventory and gold to MongoDB.
   */
  static async saveToDb(userId: string, player: PlayerSchema): Promise<void> {
    if (!userId) return;
    const inventory: { itemId: string; quantity: number }[] = [];
    player.inventory.forEach((slot, itemId) => {
      if (slot.quantity > 0) inventory.push({ itemId, quantity: slot.quantity });
    });
    const skills: Record<string, { xp: number; level: number }> = {};
    for (const id of SKILL_IDS) {
      const sk = player.skills?.[id];
      skills[id] = { xp: sk?.xp ?? 0, level: sk?.level ?? 1 };
    }
    try {
      await Player.findOneAndUpdate(
        { userId },
        {
          $set: {
            gold: player.gold,
            xp: player.xp,
            level: player.level,
            inventory,
            skills,
            username: player.username,
          },
        },
        { upsert: true, new: false },
      );
    } catch (err) {
      console.error('[InventoryManager] DB save failed:', err);
    }
  }
}
