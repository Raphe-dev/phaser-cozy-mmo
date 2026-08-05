import { PlayerSchema } from "../schemas/PlayerSchema.js";
import type { SkillId } from "../schemas/SkillsSchema.js";

export type SkillSnapshot = { xp: number; level: number };

/** In-process player payload carried across Colyseus room joins. */
export interface PlayerSessionSnapshot {
  inventory: Record<string, number>;
  gold: number;
  hp: number;
  energy: number;
  xp: number;
  level: number;
  skills: Record<SkillId, SkillSnapshot>;
  updatedAt: number;
}

const EMPTY_SKILLS = (): Record<SkillId, SkillSnapshot> => ({
  farming:     { xp: 0, level: 1 },
  mining:      { xp: 0, level: 1 },
  woodcutting: { xp: 0, level: 1 },
  combat:      { xp: 0, level: 1 },
});

function skillsFromPlayer(player: PlayerSchema): Record<SkillId, SkillSnapshot> {
  const out = EMPTY_SKILLS();
  const ids: SkillId[] = ["farming", "mining", "woodcutting", "combat"];
  for (const id of ids) {
    const sk = player.skills?.[id];
    if (sk) {
      out[id] = { xp: sk.xp ?? 0, level: sk.level ?? 1 };
    }
  }
  return out;
}

/**
 * Server-authoritative session cache for a single Node process.
 * onLeave writes here (sync, before DB) so the next onJoin can restore
 * inventory without racing Mongo or trusting the client.
 */
class PlayerSessionStoreImpl {
  private readonly _byUser = new Map<string, PlayerSessionSnapshot>();

  saveFromPlayer(userId: string, player: PlayerSchema): void {
    if (!userId) return;
    const inventory: Record<string, number> = {};
    player.inventory.forEach((slot, itemId) => {
      if (slot.quantity > 0) inventory[itemId] = slot.quantity;
    });
    this._byUser.set(userId, {
      inventory,
      gold:   player.gold   ?? 0,
      hp:     player.hp     ?? 100,
      energy: player.energy ?? 100,
      xp:     player.xp     ?? 0,
      level:  player.level  ?? 1,
      skills: skillsFromPlayer(player),
      updatedAt: Date.now(),
    });
  }

  get(userId: string): PlayerSessionSnapshot | null {
    if (!userId) return null;
    return this._byUser.get(userId) ?? null;
  }

  clear(userId: string): void {
    if (userId) this._byUser.delete(userId);
  }
}

export const PlayerSessionStore = new PlayerSessionStoreImpl();
