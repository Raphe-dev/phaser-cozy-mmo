import { Room } from "colyseus";
import { ZoneRoomState } from "../schemas/ZoneRoomState.js";
import { EnemySchema } from "../schemas/EnemySchema.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { ENEMY_DEFS } from "../../../shared/constants/enemies.js";
import { COMBAT } from "../../../shared/constants/combat.js";
import type { IEnemyDef } from "../types/combat.js";

// Bats spawn in forest (3–5) and mines (2–4)
const ZONE_ENEMIES: Record<string, { type: string; minCount: number; maxCount: number }[]> = {
  forest: [{ type: "bat_purple", minCount: 3, maxCount: 5 }],
  mines:  [{ type: "bat_purple", minCount: 2, maxCount: 4 }],
};

const WANDER_INTERVAL_MIN = 2_000;
const WANDER_INTERVAL_MAX = 4_000;
const AI_TICK_S            = 0.2; // 200 ms

// How close an enemy will walk to the player (fraction of attackRange).
// Stay a few pixels outside the body so sprites don't stack on the player.
const STOP_RANGE_FACTOR = 0.85;
// If closer than this fraction, step back slightly (overlap recovery).
const BACK_OFF_FACTOR   = 0.55;
// Soft push between enemies to reduce pile-ups (px per tick).
const SEPARATION_RADIUS = 14;
const SEPARATION_PUSH   = 6;
// Client plays a visual 4–5px tackle; server keeps authoritative position fixed.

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
    playerIframes:  Map<string, number> = new Map(),
    /** enemyId → timestamp when windup/attack phase ends */
    phaseEnds:      Map<string, number> = new Map(),
  ): void {
    const now = Date.now();
    const telegraphMs = COMBAT.enemyTelegraphMs ?? 340;
    const attackMs    = COMBAT.enemyAttackMs ?? 200;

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

      // ── State transitions (aggro) ─────────────────────────────────────
      if (enemy.state === "chase") {
        const target = state.players.get(enemy.targetSessionId);
        if (!target || nearestDist > def.aggroRange * 1.5) {
          enemy.state = "idle";
          enemy.targetSessionId = "";
          phaseEnds.delete(enemy.id);
        }
      }
      if ((enemy.state === "idle" || enemy.state === "patrol") && nearestPlayer && nearestDist <= def.aggroRange) {
        enemy.state = "chase";
        enemy.targetSessionId = nearestPlayer.sessionId;
      }

      // ── Windup (telegraph) — hold still, then strike ──────────────────
      if (enemy.state === "windup") {
        const target = state.players.get(enemy.targetSessionId);
        const dToTarget = target ? dist(enemy.x, enemy.y, target.x, target.y) : Infinity;
        // Cancel if target gone or fled
        if (!target || dToTarget > def.attackRange * 1.45) {
          enemy.state = target ? "chase" : "idle";
          if (!target) enemy.targetSessionId = "";
          phaseEnds.delete(enemy.id);
          continue;
        }
        const endsAt = phaseEnds.get(enemy.id) ?? now;
        if (now >= endsAt) {
          // Resolve hit — position stays put (client does a local tackle dash)
          EnemyManager.attackPlayer(enemy, target, def, room, playerIframes, now);
          enemy.state = "attack";
          phaseEnds.set(enemy.id, now + attackMs);
          atkCooldowns.set(enemy.id, now); // cooldown starts at strike
        }
        continue; // stay planted during telegraph
      }

      // ── Attack (post-strike lunge hold) ───────────────────────────────
      if (enemy.state === "attack") {
        const endsAt = phaseEnds.get(enemy.id) ?? now;
        if (now >= endsAt) {
          enemy.state = "chase";
          phaseEnds.delete(enemy.id);
        }
        continue;
      }

      // ── Behaviour ─────────────────────────────────────────────────────
      if (enemy.state === "chase") {
        const target = state.players.get(enemy.targetSessionId);
        if (target) {
          const dToTarget = dist(enemy.x, enemy.y, target.x, target.y);
          const stopRange = def.attackRange * STOP_RANGE_FACTOR;
          const backOff   = def.attackRange * BACK_OFF_FACTOR;
          const step      = def.speed * AI_TICK_S;

          if (dToTarget > stopRange) {
            moveToward(enemy, target.x, target.y, step);
          } else if (dToTarget < backOff && dToTarget > 0.5) {
            moveToward(enemy, enemy.x - (target.x - enemy.x), enemy.y - (target.y - enemy.y), step * 0.6);
          }

          // Start telegraph when in range and off cooldown
          const lastAtk = atkCooldowns.get(enemy.id) ?? 0;
          if (dToTarget <= def.attackRange && now - lastAtk >= def.attackCooldownMs) {
            enemy.state = "windup";
            phaseEnds.set(enemy.id, now + telegraphMs);
            // Reserve cooldown so we don't re-enter windup mid-telegraph
            atkCooldowns.set(enemy.id, now + telegraphMs + def.attackCooldownMs);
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

    // Soft separation so multiple chasers don't fully stack on one pixel
    applyEnemySeparation(state);
  }

  private static attackPlayer(
    enemy: EnemySchema,
    player: PlayerSchema,
    def: IEnemyDef,
    room: Room,
    playerIframes: Map<string, number>,
    now: number,
  ): void {
    // Invincibility frames — stop multi-bat melt and attack spam
    const lastHit = playerIframes.get(player.sessionId) ?? 0;
    if (now - lastHit < COMBAT.invincibilityMs) return;
    playerIframes.set(player.sessionId, now);

    // Tiny shove (client mirrors this)
    const kb = COMBAT.playerKnockback ?? 5;
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    player.x = clampWorld(player.x + (dx / len) * kb);
    player.y = clampWorld(player.y + (dy / len) * kb);

    player.hp = Math.max(0, player.hp - def.damage);
    room.clients.getById(player.sessionId)?.send("player-damaged", {
      damage: def.damage,
      hp: player.hp,
      fromX: enemy.x,
      fromY: enemy.y,
      knockback: kb,
    });
    if (player.hp <= 0) {
      // Respawn at zone entrance with 1 hp
      player.hp = 1;
      player.x  = 64;
      player.y  = 64;
      playerIframes.set(player.sessionId, now); // fresh i-frames after death
      room.clients.getById(player.sessionId)?.send("player-died", { x: 64, y: 64 });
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
  enemy.x = clampWorld(enemy.x + (dx / d) * s);
  enemy.y = clampWorld(enemy.y + (dy / d) * s);
}

function clampWorld(v: number): number {
  return Math.max(16, Math.min(496, v));
}

/** Push overlapping living enemies slightly apart each AI tick. */
function applyEnemySeparation(state: ZoneRoomState): void {
  const list: EnemySchema[] = [];
  state.enemies.forEach((e) => {
    // Don't separate during windup/attack so the telegraph stays readable
    if (e.state === "dead" || e.state === "windup" || e.state === "attack") return;
    list.push(e);
  });

  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d  = Math.sqrt(dx * dx + dy * dy);
      if (d >= SEPARATION_RADIUS || d < 0.01) continue;

      // Half-push each away from the midpoint
      const push = ((SEPARATION_RADIUS - d) / SEPARATION_RADIUS) * (SEPARATION_PUSH * 0.5);
      const nx = dx / d;
      const ny = dy / d;
      a.x = clampWorld(a.x - nx * push);
      a.y = clampWorld(a.y - ny * push);
      b.x = clampWorld(b.x + nx * push);
      b.y = clampWorld(b.y + ny * push);
    }
  }
}
