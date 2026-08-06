import { Room } from "colyseus";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { EnemySchema } from "../schemas/EnemySchema.js";
import { FloorItemSchema } from "../schemas/FloorItemSchema.js";
import { ZoneRoomState } from "../schemas/ZoneRoomState.js";
import { WEAPON_STATS } from "../../../shared/constants/combat.js";
import { ENEMY_DEFS } from "../../../shared/constants/enemies.js";
import { LOOT, scatterOffset } from "../../../shared/constants/loot.js";
import { XpManager } from "./XpManager.js";
import type { ICombatResult, IWeaponStats, IEnemyDef } from "../types/combat.js";

export class CombatManager {

  /**
   * Resolve a player attack on an enemy.
   * Returns damage dealt and whether the enemy was killed.
   * Caller must invoke killEnemy() if result.killed is true.
   */
  static playerHitsEnemy(
    player: PlayerSchema,
    enemy: EnemySchema,
    weaponId: string,
  ): ICombatResult {
    const stats = (WEAPON_STATS as Record<string, IWeaponStats>)[weaponId];
    if (!stats) return { damage: 0, killed: false };

    const [min, max] = stats.damage;
    const damage = min + Math.floor(Math.random() * (max - min + 1));

    // Apply knockback: push enemy away from player (clamped to world)
    const dx = enemy.x - player.x;
    const dy = enemy.y - player.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const kb = stats.knockback ?? 12;
    enemy.x = Math.max(16, Math.min(496, enemy.x + (dx / len) * kb));
    enemy.y = Math.max(16, Math.min(496, enemy.y + (dy / len) * kb));

    enemy.hp = Math.max(0, enemy.hp - damage);

    return { damage, killed: enemy.hp <= 0 };
  }

  /**
   * Handle enemy death: award loot + XP, set state to 'dead',
   * schedule removal from state, then call onRespawn.
   */
  static killEnemy(
    enemy: EnemySchema,
    player: PlayerSchema,
    state: ZoneRoomState,
    room: Room,
    onRespawn: () => void,
  ): void {
    enemy.state = "dead";

    // Roll loot — spawn each drop as a floor item at the enemy's position
    // so the player must walk over and pick it up (same as manual drops).
    const def = (ENEMY_DEFS as Record<string, IEnemyDef>)[enemy.type];
    if (def) {
      for (const entry of def.loot) {
        if (Math.random() < entry.chance) {
          const qty = entry.min + Math.floor(Math.random() * (entry.max - entry.min + 1));
          const { dx, dy } = scatterOffset();
          const fi       = new FloorItemSchema();
          fi.id          = crypto.randomUUID();
          fi.itemId      = entry.itemId;
          fi.quantity    = qty;
          // Ring scatter + short magnet grace so loot isn't vacuumed mid-swing
          fi.x           = Math.max(8, Math.min(504, enemy.x + dx));
          fi.y           = Math.max(8, Math.min(504, enemy.y + dy));
          fi.magnetAfter = Date.now() + LOOT.magnetDelayMs;
          fi.ownerId     = '';
          fi.privateUntil = 0;
          fi.origin      = 'combat';
          state.floorItems.set(fi.id, fi);
        }
      }
      // Combat skill XP (+ fractional global via XpManager)
      if (def.xpReward > 0) {
        XpManager.addSkillXp(player, "combat", def.xpReward, room);
      }
    }

    // Remove from state after die animation (600 ms), then respawn after 30 s
    room.clock.setTimeout(() => {
      state.enemies.delete(enemy.id);
      room.clock.setTimeout(onRespawn, 30_000);
    }, 600);
  }
}
