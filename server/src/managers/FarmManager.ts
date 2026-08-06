import { PlayerFarm } from "../models/PlayerFarm.js";
import { FarmRoomState } from "../schemas/FarmRoomState.js";
import { FarmTileSchema } from "../schemas/FarmTileSchema.js";
import { CROP_BY_ID } from "../../../shared/constants/crops.js";
import { ANIMAL_CARE } from "../../../shared/constants/animals.js";
import { DayNightManager } from "./DayNightManager.js";
import { AnimalManager } from "./AnimalManager.js";
import { FarmRoomRegistry } from "./FarmRoomRegistry.js";

export class FarmManager {

  /**
   * Hydrate FarmRoomState from the DB, or leave it empty for a brand-new farm.
   * Applies offline animal care catch-up based on lastCareAt.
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

    // Animals
    const animals = (doc as { animals?: Parameters<typeof AnimalManager.hydrateFromDoc>[0][] }).animals ?? [];
    for (const a of animals) {
      if (!a?.type) continue;
      const schema = AnimalManager.hydrateFromDoc(a);
      state.animals.set(schema.id, schema);
    }

    // Offline care catch-up
    const lastCare = doc.lastCareAt instanceof Date ? doc.lastCareAt.getTime() : Date.now();
    const elapsed = Date.now() - lastCare;
    const ticks = Math.floor(elapsed / ANIMAL_CARE.tickMs);
    if (ticks > 0 && state.animals.size > 0) {
      AnimalManager.careTick(state, ticks);
      // Produce catch-up (at most a few drops so returning isn't a loot explosion)
      const maxProducePasses = Math.min(ticks, 8);
      for (let i = 0; i < maxProducePasses; i++) {
        AnimalManager.produceTick(state);
      }
    }
  }

  /**
   * Persist crops + animals back to MongoDB.
   * Only tiles that have an active crop are saved; tilled-empty tiles are ephemeral.
   */
  static async save(ownerId: string, state: FarmRoomState): Promise<void> {
    const crops: {
      itemId: string;
      x: number;
      y: number;
      plantedAt: Date;
      growthStage: number;
      watered: boolean;
      wateredStagesLeft: number;
    }[] = [];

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

    const animals = AnimalManager.toDocs(state);

    await PlayerFarm.findOneAndUpdate(
      { userId: ownerId },
      {
        $set: {
          crops,
          animals,
          lastCareAt: new Date(),
        },
      },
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

  /**
   * Build a plain JSON snapshot of farm crops + animals for the overview API.
   * Prefers live room state when the farm is open; otherwise DB + virtual care.
   */
  static async getStatusSnapshot(ownerId: string): Promise<{
    ownerId: string;
    live: boolean;
    crops: object[];
    animals: object[];
    summary: {
      cropCount: number;
      readyCrops: number;
      animalCount: number;
      needCare: number;
      productReady: number;
    };
  }> {
    // Live room path
    const roomId = FarmRoomRegistry.getRoomId(ownerId);
    // We can't easily pull room state without matchMaker; use DB which autosaves every 30s.
    // Still mark live so UI can hint "live farm".
    const live = !!roomId;

    const doc = await PlayerFarm.findOne({ userId: ownerId }).lean();
    if (!doc) {
      return {
        ownerId,
        live,
        crops: [],
        animals: [],
        summary: { cropCount: 0, readyCrops: 0, animalCount: 0, needCare: 0, productReady: 0 },
      };
    }

    const now = Date.now();
    const growthMod = Math.max(0.25, DayNightManager.getGrowthModifier());

    // Project crop stages forward for display (read-only simulation)
    const crops: object[] = [];
    let readyCrops = 0;
    for (const c of doc.crops ?? []) {
      if (!c.itemId) continue;
      let stage = c.growthStage ?? 0;
      let plantedAt = c.plantedAt instanceof Date ? c.plantedAt.getTime() : now;
      let wateredStagesLeft = c.wateredStagesLeft ?? 0;
      const def = (CROP_BY_ID as Record<string, { growTimePerStageMs: number; displayName?: string }>)[c.itemId];
      if (def && stage < 5) {
        // Advance up to 5 stages for display
        for (let guard = 0; guard < 6 && stage < 5; guard++) {
          const wateredMul = wateredStagesLeft > 0 ? 0.5 : 1;
          const stageMs = (def.growTimePerStageMs * wateredMul) / growthMod;
          if (now - plantedAt < stageMs) break;
          stage += 1;
          wateredStagesLeft = Math.max(0, wateredStagesLeft - 1);
          plantedAt += stageMs;
        }
      }
      if (stage >= 5) readyCrops++;
      crops.push({
        cropId: c.itemId,
        x: c.x,
        y: c.y,
        growthStage: stage,
        watered: wateredStagesLeft > 0 || !!c.watered,
        wateredStagesLeft,
        plantedAt,
        displayName: def?.displayName ?? c.itemId,
        ready: stage >= 5,
      });
    }

    // Animals with offline care projection
    const lastCare = doc.lastCareAt instanceof Date ? doc.lastCareAt.getTime() : now;
    const careTicks = Math.floor((now - lastCare) / ANIMAL_CARE.tickMs);
    const animals: object[] = [];
    let needCare = 0;
    let productReady = 0;

    for (const a of (doc as { animals?: any[] }).animals ?? []) {
      if (!a?.type) continue;
      let hunger = a.hunger ?? 20;
      let happiness = a.happiness ?? 70;
      const n = Math.min(careTicks, 24 * 60);
      for (let i = 0; i < n; i++) {
        hunger = Math.min(100, hunger + ANIMAL_CARE.hungerPerTick);
        let decay = ANIMAL_CARE.happinessDecayPerTick;
        if (hunger >= 70) decay += ANIMAL_CARE.hungerSadnessBonus;
        happiness = Math.max(0, happiness - decay);
      }
      hunger = Math.round(hunger);
      happiness = Math.round(happiness);
      const needs = hunger >= 55 || happiness <= 35;
      if (needs) needCare++;

      // Product ready estimate (no floor drops in snapshot)
      const nextProduceAt = a.nextProduceAt ?? 0;
      const ready = nextProduceAt > 0 && now >= nextProduceAt && hunger < 80 && happiness >= 25;
      if (ready) productReady++;

      animals.push({
        id: a.id,
        type: a.type,
        name: a.name || "Friend",
        x: a.x,
        y: a.y,
        age: a.age ?? 0,
        adultType: a.adultType ?? "",
        happiness,
        hunger,
        fed: hunger <= 35,
        productReady: ready,
        nextProduceAt,
        isSleeping: false,
        canBreed: !!a.canBreed,
      });
    }

    return {
      ownerId,
      live,
      crops,
      animals,
      summary: {
        cropCount: crops.length,
        readyCrops,
        animalCount: animals.length,
        needCare,
        productReady,
      },
    };
  }
}
