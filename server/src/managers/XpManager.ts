import { Room } from "colyseus";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import type { SkillId } from "../schemas/SkillsSchema.js";
import { computeLevel } from "../../../shared/constants/skills.js";

export interface LevelUpEvent {
  skill: SkillId | "global";
  newLevel: number;
  kind: "skill" | "global";
}

/**
 * Authoritative XP awards. Always use this instead of mutating xp/level inline.
 */
export class XpManager {

  /**
   * Award skill XP; also grants 10% (min 1) to global player XP.
   * Notifies the owning client on skill or global level-up.
   */
  static addSkillXp(
    player: PlayerSchema,
    skill: SkillId,
    amount: number,
    room?: Room | null,
  ): LevelUpEvent[] {
    const events: LevelUpEvent[] = [];
    if (!player || amount <= 0) return events;

    const sk = player.skills?.[skill];
    if (!sk) return events;

    const oldSkillLevel = sk.level;
    sk.xp = Math.min(0xffffffff, sk.xp + Math.floor(amount));
    sk.level = computeLevel(sk.xp);

    if (sk.level > oldSkillLevel) {
      events.push({ skill, newLevel: sk.level, kind: "skill" });
    }

    const globalAmt = Math.max(1, Math.floor(amount * 0.1));
    events.push(...XpManager.addGlobalXp(player, globalAmt, room, false));

    if (room) {
      for (const ev of events) {
        room.clients.getById(player.sessionId)?.send("level-up", ev);
      }
    }
    return events;
  }

  /**
   * Award global (character) XP only.
   * @param notify when false, caller is responsible for client messages
   */
  static addGlobalXp(
    player: PlayerSchema,
    amount: number,
    room?: Room | null,
    notify = true,
  ): LevelUpEvent[] {
    const events: LevelUpEvent[] = [];
    if (!player || amount <= 0) return events;

    const oldLevel = player.level;
    player.xp = Math.min(0xffffffff, player.xp + Math.floor(amount));
    player.level = computeLevel(player.xp);

    if (player.level > oldLevel) {
      events.push({ skill: "global", newLevel: player.level, kind: "global" });
      if (notify && room) {
        room.clients.getById(player.sessionId)?.send("level-up", events[0]);
      }
    }
    return events;
  }
}
