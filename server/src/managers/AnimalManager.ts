import { AnimalSchema }  from "../schemas/AnimalSchema.js";
import { FarmRoomState } from "../schemas/FarmRoomState.js";
import { FloorItemSchema } from "../schemas/FloorItemSchema.js";
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { InventoryManager } from "./InventoryManager.js";
import { XpManager } from "./XpManager.js";
import {
  ANIMAL_DEFS,
  ANIMAL_CARE,
  pickAnimalName,
} from "../../../shared/constants/animals.js";
import { XP_AWARDS } from "../../../shared/constants/skills.js";

const FARM_INSET = 16;
const ROAM_SPEED = 20;
const ROAM_INTERVAL_S = 2;
const SLEEP_CHANCE  = 0.05;
const WAKE_CHANCE   = 0.10;

type AnimalDef = {
  adultType: string | null;
  growDays: number | null;
  feedItemId?: string;
  feedHungerRelief?: number;
  petHappinessGain?: number;
  product?: {
    itemId: string;
    intervalMs: number;
    maxHungerToProduce?: number;
    minHappinessToProduce?: number;
  } | null;
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function clampStat(v: number): number {
  return clamp(Math.round(v), 0, 100);
}

function randomTarget(bounds: { w: number; h: number }): { x: number; y: number } {
  return {
    x: FARM_INSET + Math.random() * (bounds.w - FARM_INSET * 2),
    y: FARM_INSET + Math.random() * (bounds.h - FARM_INSET * 2),
  };
}

function getDef(type: string): AnimalDef | undefined {
  return (ANIMAL_DEFS as Record<string, AnimalDef>)[type];
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx, dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function usedNames(state: FarmRoomState): string[] {
  const names: string[] = [];
  state.animals.forEach((a) => { if (a.name) names.push(a.name); });
  return names;
}

function syncFedFlag(animal: AnimalSchema): void {
  // "Fed" means currently not very hungry
  animal.fed = animal.hunger <= 35;
}

export type PetResult =
  | { ok: true; animal: AnimalSchema }
  | { ok: false; reason: string };

export type FeedResult =
  | { ok: true; animal: AnimalSchema }
  | { ok: false; reason: string };

export class AnimalManager {
  static addAnimal(
    state: FarmRoomState,
    animalType: string,
    x: number,
    y: number,
    name?: string,
  ): AnimalSchema | null {
    const def = getDef(animalType);
    if (!def) return null;

    const t = randomTarget({ w: 512, h: 512 });
    const a = new AnimalSchema();
    a.id         = crypto.randomUUID();
    a.type       = animalType;
    a.name       = (name && name.trim()) || pickAnimalName(usedNames(state));
    a.x          = x;
    a.y          = y;
    a.targetX    = t.x;
    a.targetY    = t.y;
    a.adultType  = def.adultType ?? "";
    a.age        = 0;
    a.isSleeping = false;
    a.happiness  = ANIMAL_CARE.startHappiness;
    a.hunger     = ANIMAL_CARE.startHunger;
    a.fed        = true;
    a.productReady = false;
    a.canBreed   = false;
    a.lastPetAt  = 0;
    // First produce after one full interval once adult (babies never produce)
    if (def.product?.intervalMs) {
      a.nextProduceAt = Date.now() + def.product.intervalMs;
    } else {
      a.nextProduceAt = 0;
    }
    state.animals.set(a.id, a);
    return a;
  }

  /** Hydrate schema from a plain DB document. */
  static hydrateFromDoc(doc: {
    id: string;
    type: string;
    name?: string;
    x: number;
    y: number;
    age?: number;
    adultType?: string;
    happiness?: number;
    hunger?: number;
    nextProduceAt?: number;
    lastPetAt?: number;
    isSleeping?: boolean;
    canBreed?: boolean;
  }): AnimalSchema {
    const a = new AnimalSchema();
    a.id           = doc.id || crypto.randomUUID();
    a.type         = doc.type;
    a.name         = doc.name || pickAnimalName();
    a.x            = doc.x ?? 256;
    a.y            = doc.y ?? 256;
    a.targetX      = a.x;
    a.targetY      = a.y;
    a.age          = doc.age ?? 0;
    a.adultType    = doc.adultType || (getDef(doc.type)?.adultType ?? "") || "";
    a.happiness    = clampStat(doc.happiness ?? ANIMAL_CARE.startHappiness);
    a.hunger       = clampStat(doc.hunger ?? ANIMAL_CARE.startHunger);
    a.nextProduceAt = doc.nextProduceAt ?? 0;
    a.lastPetAt    = doc.lastPetAt ?? 0;
    a.isSleeping   = !!doc.isSleeping;
    a.canBreed     = !!doc.canBreed;
    a.productReady = false;
    syncFedFlag(a);

    // Ensure adults with produce have a future timer if missing
    const def = getDef(a.type);
    if (def?.product?.intervalMs && !a.nextProduceAt) {
      a.nextProduceAt = Date.now() + def.product.intervalMs;
    }
    return a;
  }

  /** Serialize animals for Mongo persistence. */
  static toDocs(state: FarmRoomState): {
    id: string;
    type: string;
    name: string;
    x: number;
    y: number;
    age: number;
    adultType: string;
    happiness: number;
    hunger: number;
    nextProduceAt: number;
    lastPetAt: number;
    canBreed: boolean;
  }[] {
    const out: ReturnType<typeof AnimalManager.toDocs> = [];
    state.animals.forEach((a) => {
      out.push({
        id: a.id,
        type: a.type,
        name: a.name,
        x: a.x,
        y: a.y,
        age: a.age,
        adultType: a.adultType,
        happiness: a.happiness,
        hunger: a.hunger,
        nextProduceAt: a.nextProduceAt,
        lastPetAt: a.lastPetAt,
        canBreed: a.canBreed,
      });
    });
    return out;
  }

  static roamTick(state: FarmRoomState, bounds: { w: number; h: number }): void {
    state.animals.forEach((animal) => {
      if (animal.isSleeping) {
        if (Math.random() < WAKE_CHANCE) animal.isSleeping = false;
        return;
      }

      if (Math.random() < SLEEP_CHANCE) {
        animal.isSleeping = true;
        return;
      }

      let dx = animal.targetX - animal.x;
      let dy = animal.targetY - animal.y;
      let distTo = Math.sqrt(dx * dx + dy * dy);

      if (distTo < 4) {
        const t = randomTarget(bounds);
        animal.targetX = t.x;
        animal.targetY = t.y;
        dx = animal.targetX - animal.x;
        dy = animal.targetY - animal.y;
        distTo = Math.sqrt(dx * dx + dy * dy);
      }

      const step = ROAM_SPEED * ROAM_INTERVAL_S;
      const ratio = Math.min(1, step / Math.max(distTo, 0.001));
      animal.x = clamp(animal.x + dx * ratio, FARM_INSET, bounds.w - FARM_INSET);
      animal.y = clamp(animal.y + dy * ratio, FARM_INSET, bounds.h - FARM_INSET);
    });
  }

  static growthTick(state: FarmRoomState, _currentDay: number): void {
    state.animals.forEach((animal) => {
      if (!animal.adultType) return;

      const def = getDef(animal.type);
      if (!def?.growDays) return;

      animal.age++;
      if (animal.age >= def.growDays) {
        const adultDef = getDef(animal.adultType);
        animal.type      = animal.adultType;
        animal.adultType = "";
        animal.age       = 0;
        // Schedule first produce as adult
        if (adultDef?.product?.intervalMs) {
          animal.nextProduceAt = Date.now() + adultDef.product.intervalMs;
          animal.productReady  = false;
        }
      }
    });
  }

  /**
   * Decay hunger/happiness. `ticks` allows offline catch-up.
   */
  static careTick(state: FarmRoomState, ticks = 1): void {
    const n = Math.max(0, Math.min(ticks, 24 * 60)); // cap ~1 day of minute ticks
    if (n <= 0) return;

    state.animals.forEach((animal) => {
      let hunger = animal.hunger;
      let happiness = animal.happiness;
      for (let i = 0; i < n; i++) {
        hunger = clampStat(hunger + ANIMAL_CARE.hungerPerTick);
        let decay = ANIMAL_CARE.happinessDecayPerTick;
        if (hunger >= 70) decay += ANIMAL_CARE.hungerSadnessBonus;
        happiness = clampStat(happiness - decay);
      }
      animal.hunger = hunger;
      animal.happiness = happiness;
      syncFedFlag(animal);
      // Refresh productReady flag for UI
      animal.productReady = AnimalManager._canProduceNow(animal);
    });
  }

  private static _canProduceNow(animal: AnimalSchema): boolean {
    const def = getDef(animal.type);
    if (!def?.product?.itemId) return false;
    if (Date.now() < (animal.nextProduceAt || 0)) return false;
    const maxH = def.product.maxHungerToProduce ?? 80;
    const minHappy = def.product.minHappinessToProduce ?? 25;
    return animal.hunger < maxH && animal.happiness >= minHappy;
  }

  /**
   * Drop produce floor items for eligible adults. Call every ~60s.
   * Returns number of drops created.
   */
  static produceTick(state: FarmRoomState): number {
    let drops = 0;
    const now = Date.now();

    state.animals.forEach((animal) => {
      const def = getDef(animal.type);
      if (!def?.product?.itemId) {
        animal.productReady = false;
        return;
      }

      const ready = AnimalManager._canProduceNow(animal);
      animal.productReady = ready;
      if (!ready) return;

      const fi = new FloorItemSchema();
      fi.id       = crypto.randomUUID();
      fi.itemId   = def.product.itemId;
      fi.quantity = 1;
      fi.x        = animal.x;
      fi.y        = animal.y;
      fi.origin   = 'animal';
      state.floorItems.set(fi.id, fi);

      animal.nextProduceAt = now + def.product.intervalMs;
      animal.productReady  = false;
      // Tiny mood bump from successful produce
      animal.happiness = clampStat(animal.happiness + 2);
      drops++;
    });

    return drops;
  }

  static petAnimal(
    state: FarmRoomState,
    animalId: string,
    player: PlayerSchema,
    room?: { broadcast?: (type: string, data: unknown) => void },
  ): PetResult {
    const animal = state.animals.get(animalId);
    if (!animal) return { ok: false, reason: "Animal not found" };

    if (dist(player.x, player.y, animal.x, animal.y) > ANIMAL_CARE.interactRangePx) {
      return { ok: false, reason: "Too far away" };
    }

    const now = Date.now();
    if (animal.lastPetAt && now - animal.lastPetAt < ANIMAL_CARE.petCooldownMs) {
      return { ok: false, reason: "Already petted recently" };
    }

    const def = getDef(animal.type);
    const gain = def?.petHappinessGain ?? 10;
    animal.happiness = clampStat(animal.happiness + gain);
    animal.lastPetAt = now;
    if (animal.isSleeping) animal.isSleeping = false;

    XpManager.addSkillXp(player, "farming", XP_AWARDS.petAnimal, room as any);
    room?.broadcast?.("animal-petted", {
      animalId: animal.id,
      name: animal.name,
      happiness: animal.happiness,
    });

    return { ok: true, animal };
  }

  static feedAnimal(
    state: FarmRoomState,
    animalId: string,
    player: PlayerSchema,
    room?: unknown,
  ): FeedResult {
    const animal = state.animals.get(animalId);
    if (!animal) return { ok: false, reason: "Animal not found" };

    if (dist(player.x, player.y, animal.x, animal.y) > ANIMAL_CARE.interactRangePx) {
      return { ok: false, reason: "Too far away" };
    }

    const def = getDef(animal.type);
    const feedId = def?.feedItemId ?? "hay";
    const slot = player.inventory.get(feedId);
    if (!slot || slot.quantity < 1) {
      return { ok: false, reason: "Need hay to feed" };
    }

    // Already full enough
    if (animal.hunger <= 5) {
      return { ok: false, reason: "Already full" };
    }

    InventoryManager.removeItem(player, feedId, 1);
    const relief = def?.feedHungerRelief ?? 40;
    animal.hunger = clampStat(animal.hunger - relief);
    animal.happiness = clampStat(animal.happiness + 5);
    syncFedFlag(animal);
    if (animal.isSleeping) animal.isSleeping = false;

    XpManager.addSkillXp(player, "farming", XP_AWARDS.feedAnimal, room as any);

    return { ok: true, animal };
  }

  /**
   * Plain snapshot for API / farm overview (no schema types).
   */
  static snapshot(state: FarmRoomState): object[] {
    const list: object[] = [];
    state.animals.forEach((a) => {
      const def = getDef(a.type);
      list.push({
        id: a.id,
        type: a.type,
        name: a.name,
        x: a.x,
        y: a.y,
        age: a.age,
        adultType: a.adultType,
        happiness: a.happiness,
        hunger: a.hunger,
        fed: a.fed,
        productReady: a.productReady || AnimalManager._canProduceNow(a),
        nextProduceAt: a.nextProduceAt,
        isSleeping: a.isSleeping,
        canBreed: a.canBreed,
        displayName: def ? undefined : a.type, // client fills from ANIMAL_DEFS
        productItemId: def?.product?.itemId ?? null,
      });
    });
    return list;
  }
}
