import { Room } from "colyseus";
import { ZoneRoomState } from "../schemas/ZoneRoomState.js";
import { ResourceSchema } from "../schemas/ResourceSchema.js";
import type { IZoneConfig, IResourceSpawn } from "../types/rooms.js";

export class ZoneManager {

  /** Populate state.resources from the zone config at room creation. */
  static spawnResources(state: ZoneRoomState, config: IZoneConfig): void {
    for (const spawn of config.resources) {
      for (let i = 0; i < spawn.count; i++) {
        const res      = new ResourceSchema();
        res.id         = crypto.randomUUID();
        res.type       = spawn.type;
        res.hp         = spawn.hitsRequired;
        res.maxHp      = spawn.hitsRequired;
        res.depleted   = false;
        res.respawnAt  = 0;
        res.x          = ZoneManager.randTile(4, config.gridW - 1);
        res.y          = ZoneManager.randTile(4, config.gridH - 1);
        state.resources.set(res.id, res);
      }
    }
  }

  /**
   * When a resource is depleted, schedule a restore after respawnMs.
   * Looks up the respawn delay from the zone config by resource type.
   */
  static scheduleRespawn(room: Room, resource: ResourceSchema, config: IZoneConfig): void {
    const spawn = config.resources.find((r: IResourceSpawn) => r.type === resource.type);
    if (!spawn) return;
    resource.depleted  = true;
    resource.respawnAt = Date.now() + spawn.respawnMs;
    room.clock.setTimeout(() => {
      resource.hp        = resource.maxHp;
      resource.depleted  = false;
      resource.respawnAt = 0;
      resource.chipDrops = 0;
    }, spawn.respawnMs);
  }

  /** Schedule a full enemy respawn 30 s after death. */
  static scheduleEnemyRespawn(
    room: Room,
    state: ZoneRoomState,
    enemyId: string,
    onRespawn: () => void,
  ): void {
    room.clock.setTimeout(() => {
      state.enemies.delete(enemyId);
      onRespawn();
    }, 30_000);
  }

  private static randTile(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
}
