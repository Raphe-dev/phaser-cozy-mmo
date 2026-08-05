import { PlayerFarm } from "../models/PlayerFarm.js";
import { FarmRoomState } from "../schemas/FarmRoomState.js";
import { FarmTileSchema } from "../schemas/FarmTileSchema.js";
import { CROP_BY_ID } from "../../../shared/constants/crops.js";
import { DayNightManager } from "./DayNightManager.js";

export class FarmManager {

  /**
   * Hydrate FarmRoomState from the DB, or leave it empty for a brand-new farm.
   */
  static async loadOrCreate(ownerId: string, state: FarmRoomState): Promise<void> {
    const doc = await PlayerFarm.findOne({ userId: ownerId });
    if (!doc) return; // new farm — state starts empty

    for (const crop of doc.crops) {
      if (!crop.itemId) continue;
      const key = `${crop.x},${crop.y}`;
      const tile = new FarmTileSchema();
      tile.x           = crop.x;
      tile.y           = crop.y;
      tile.tilled      = true;
      tile.watered     = crop.watered;
      tile.wateredStagesLeft = crop.wateredStagesLeft ?? 0;

      tile.cropId      = crop.itemId;
      tile.growthStage = crop.growthStage;
      tile.plantedAt   = crop.plantedAt instanceof Date
        ? crop.plantedAt.getTime()
        : Date.now();
      state.tiles.set(key, tile);
    }
  }

  /**
   * Persist the current tile state back to MongoDB.
   * Only tiles that have an active crop are saved; tilled-empty tiles are ephemeral.
   */
  static async save(ownerId: string, state: FarmRoomState): Promise<void> {
    const crops: { itemId: string; x: number; y: number; plantedAt: Date; growthStage: number; watered: boolean; wateredStagesLeft: number }[] = [];

    for (const [, tile] of state.tiles) {
      if (!tile.tilled || !tile.cropId) continue;
      crops.push({
        itemId:            tile.cropId,
        x:                 tile.x,
        y:                 tile.y,
        plantedAt:         new Date(tile.plantedAt || Date.now()),
        growthStage:       tile.growthStage,
        watered:           tile.watered,
        wateredStagesLeft: tile.wateredStagesLeft,
      });
    }

    await PlayerFarm.findOneAndUpdate(
      { userId: ownerId },
      { $set: { crops } },
      { upsert: true }
    );
  }

  /**
   * Growth tick — called every second.
   * Each planted tile advances one stage when enough time has elapsed since
   * the stage started (plantedAt).  Watering reduces the required time by 50%.
   * Global weather multiplies growth rate (sunny faster, storm slower).
   */
  static tick(state: FarmRoomState): void {
    const now = Date.now();
    const growthMod = Math.max(0.25, DayNightManager.getGrowthModifier());

    // Rain / storm auto-waters tilled crops (refreshes water counter while wet).
    if (DayNightManager.isWet()) {
      this.applyRainWater(state);
    }

    for (const [, tile] of state.tiles) {
      if (!tile.tilled || !tile.cropId || tile.growthStage >= 5) continue;
      const def = (CROP_BY_ID as Record<string, { growTimePerStageMs: number }>)[tile.cropId];
      if (!def) continue;
      // Watering gives 2× growth speed for up to 3 stage advances (wateredStagesLeft counter)
      const wateredMul = tile.wateredStagesLeft > 0 ? 0.5 : 1;
      const stageMs = (def.growTimePerStageMs * wateredMul) / growthMod;
      if (now - tile.plantedAt >= stageMs) {
        tile.growthStage        = (tile.growthStage + 1) as 0 | 1 | 2 | 3 | 4 | 5;
        tile.wateredStagesLeft  = Math.max(0, tile.wateredStagesLeft - 1);
        tile.watered            = tile.wateredStagesLeft > 0; // stays blue until counter runs out
        tile.plantedAt          = now; // reset stage clock
      }
    }
  }

  /**
   * Keep tilled crops watered while rain/storm is active.
   * Cheap enough to run each growth tick (only sets schema fields when needed).
   */
  static applyRainWater(state: FarmRoomState): void {
    for (const [, tile] of state.tiles) {
      if (!tile.tilled || !tile.cropId) continue;
      if (tile.wateredStagesLeft < 3) {
        tile.wateredStagesLeft = 3;
        tile.watered = true;
      }
    }
  }
}
