import { AnimalSchema }  from "../schemas/AnimalSchema.js";
import { FarmRoomState } from "../schemas/FarmRoomState.js";
import { ANIMAL_DEFS }   from "../../../shared/constants/animals.js";

const FARM_INSET = 16; // px from edge where animals cannot walk
const ROAM_SPEED = 20; // px / s (tick interval = 2s → max 40px step)
const ROAM_INTERVAL_S = 2;
const SLEEP_CHANCE  = 0.05; // 5% per tick
const WAKE_CHANCE   = 0.10; // 10% per tick

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function randomTarget(bounds: { w: number; h: number }): { x: number; y: number } {
  return {
    x: FARM_INSET + Math.random() * (bounds.w - FARM_INSET * 2),
    y: FARM_INSET + Math.random() * (bounds.h - FARM_INSET * 2),
  };
}

export class AnimalManager {
  static addAnimal(
    state: FarmRoomState,
    animalType: string,
    x: number,
    y: number,
  ): void {
    const def = (ANIMAL_DEFS as Record<string, { adultType: string | null }>)[animalType];
    if (!def) return;

    const t = randomTarget({ w: 512, h: 512 });

    const a      = new AnimalSchema();
    a.id         = crypto.randomUUID();
    a.type       = animalType;
    a.x          = x;
    a.y          = y;
    a.targetX    = t.x;  // random first target so movement begins immediately
    a.targetY    = t.y;
    a.adultType  = def.adultType ?? '';
    a.age        = 0;
    a.isSleeping = false;
    state.animals.set(a.id, a);
  }

  static roamTick(state: FarmRoomState, bounds: { w: number; h: number }): void {
    state.animals.forEach((animal) => {
      // Sleep / wake logic
      if (animal.isSleeping) {
        if (Math.random() < WAKE_CHANCE) animal.isSleeping = false;
        return; // stay put while sleeping
      }

      if (Math.random() < SLEEP_CHANCE) {
        animal.isSleeping = true;
        return;
      }

      let dx = animal.targetX - animal.x;
      let dy = animal.targetY - animal.y;
      let dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < 4) {
        // Reached target — pick a new one and start moving toward it immediately
        const t = randomTarget(bounds);
        animal.targetX = t.x;
        animal.targetY = t.y;
        dx = animal.targetX - animal.x;
        dy = animal.targetY - animal.y;
        dist = Math.sqrt(dx * dx + dy * dy);
      }

      // Move toward target
      const step = ROAM_SPEED * ROAM_INTERVAL_S;
      const ratio = Math.min(1, step / dist);
      animal.x = clamp(animal.x + dx * ratio, FARM_INSET, bounds.w - FARM_INSET);
      animal.y = clamp(animal.y + dy * ratio, FARM_INSET, bounds.h - FARM_INSET);
    });
  }

  static growthTick(state: FarmRoomState, _currentDay: number): void {
    state.animals.forEach((animal) => {
      if (!animal.adultType) return;

      const def = (ANIMAL_DEFS as Record<string, { growDays: number | null }>)[animal.type];
      if (!def?.growDays) return;

      animal.age++;
      if (animal.age >= def.growDays) {
        // Grow up
        animal.type      = animal.adultType;
        animal.adultType = '';
        animal.age       = 0;
      }
    });
  }
}



