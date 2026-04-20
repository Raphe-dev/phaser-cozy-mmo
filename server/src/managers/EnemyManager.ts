import { Room } from "colyseus";
import { ZoneRoomState } from "../schemas/ZoneRoomState.js";
import { EnemySchema } from "../schemas/EnemySchema.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { CombatManager } from "./CombatManager.js";
import { ENEMY_DEFS } from "../../../shared/constants/enemies.js";
import type { IEnemyDef } from "../types/combat.js";

// Bats spawn in forest (3–5) and mines (2–4)
const ZONE_ENEMIES: Record<string, { type: string; minCount: number; maxCount: number }[]> = {
  forest: [{ type: "bat_purple", minCount: 3, maxCount: 5 }],
  mines:  [{ type: "bat_purple", minCount: 2, maxCount: 4 }],
};

const WANDER_INTERVAL_MIN = 2_000;
const WANDER_INTERVAL_MAX = 4_000;
const AI_TICK_S            = 0.2; // 200 ms

export class EnemyManager {

  static spawnEnemies(state: ZoneRoomState, zoneType: string): void {
    const table = ZONE_ENEMIES[zoneType];
    if (!table) return;

    for (const entry of table) {
      const def = (ENEMY_DEFS as Record<string, IEnemyDef>)[entry.type];
      if (!def) continue;
      const count = entry.minCount + Math.floor(Math.random() * (entry.maxCount - entry.minCount + 1));
      for (let i = 0; i < count; i++) {
        const enemy = new EnemySchema();
        enemy.id    = crypto.randomUUID();
        enemy.type  = entry.type;
        enemy.hp    = def.hp;
        enemy.maxHp = def.hp;
        enemy.state = "idle";
        enemy.x     = (4 + Math.floor(Math.random() * 28)) * 16;
        enemy.y     = (4 + Math.floor(Math.random() * 28)) * 16;
        state.enemies.set(enemy.id, enemy);
      }
    }
  }

  static aiTick(
    state:          ZoneRoomState,
    room:           Room,
    wanderTimers:   Map<string, number>,
    waypoints:      Map<string, { x: number; y: number }>,
    atkCooldowns:   Map<string, number>,
  ): void {
    const now = Date.now();

    for (const [, enemy] of state.enemies) {
      if (enemy.state === "dead") continue;

      const def = (ENEMY_DEFS as Record<string, IEnemyDef>)[enemy.type];
      if (!def) continue;

      // ── Find nearest player ───────────────────────────────────────────
      let nearestPlayer: PlayerSchema | null = null;
      let nearestDist = Infinity;
      for (const [, p] of state.players) {
        const d = dist(enemy.x, enemy.y, p.x, p.y);
        if (d < nearestDist) { nearestDist = d; nearestPlayer = p; }
      }

      // ── State transitions ─────────────────────────────────────────────
      if (enemy.state === "chase") {
        const target = state.players.get(enemy.targetSessionId);
        if (!target || nearestDist > def.aggroRange * 1.5) {
          enemy.state = "idle";
          enemy.targetSessionId = "";
        }
      }
      if ((enemy.state === "idle" || enemy.state === "patrol") && nearestPlayer && nearestDist <= def.aggroRange) {
        enemy.state = "chase";
        enemy.targetSessionId = nearestPlayer.sessionId;
      }

      // ── Behaviour ─────────────────────────────────────────────────────
      if (enemy.state === "chase") {
        const target = state.players.get(enemy.targetSessionId);
        if (target) {
          moveToward(enemy, target.x, target.y, def.speed * AI_TICK_S);
          // Attack if in range and off cooldown
          const lastAtk = atkCooldowns.get(enemy.id) ?? 0;
          if (dist(enemy.x, enemy.y, target.x, target.y) <= def.attackRange && now - lastAtk >= def.attackCooldownMs) {
            atkCooldowns.set(enemy.id, now);
            EnemyManager.attackPlayer(enemy, target, def, room);
          }
        }

      } else if (enemy.state === "patrol") {
        const wp = waypoints.get(enemy.id);
        if (!wp) { enemy.state = "idle"; continue; }
        moveToward(enemy, wp.x, wp.y, def.speed * AI_TICK_S);
        if (dist(enemy.x, enemy.y, wp.x, wp.y) < 4) {
          waypoints.delete(enemy.id);
          enemy.state = "idle";
        }

      } else { // idle
        const nextWander = wanderTimers.get(enemy.id) ?? 0;
        if (now >= nextWander) {
          waypoints.set(enemy.id, {
            x: (4 + Math.floor(Math.random() * 28)) * 16,
            y: (4 + Math.floor(Math.random() * 28)) * 16,
          });
          enemy.state = "patrol";
          const delay = WANDER_INTERVAL_MIN + Math.random() * (WANDER_INTERVAL_MAX - WANDER_INTERVAL_MIN);
          wanderTimers.set(enemy.id, now + delay);
        }
      }
    }
  }

  private static attackPlayer(enemy: EnemySchema, player: PlayerSchema, def: IEnemyDef, room: Room): void {
    player.hp = Math.max(0, player.hp - def.damage);
    room.clients.getById(player.sessionId)?.send("player-damaged", { damage: def.damage, hp: player.hp });
    if (player.hp <= 0) {
      // Respawn at zone entrance with 1 hp
      player.hp = 1;
      player.x  = 64;
      player.y  = 64;
      room.clients.getById(player.sessionId)?.send("player-died", {});
    }
  }
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
}

function moveToward(enemy: EnemySchema, tx: number, ty: number, step: number): void {
  const dx = tx - enemy.x;
  const dy = ty - enemy.y;
  const d  = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return;
  const s = Math.min(step, d);
  enemy.x += (dx / d) * s;
  enemy.y += (dy / d) * s;
}
