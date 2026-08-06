/**
 * Animal definitions — shared client + server.
 *
 * Stats (runtime on AnimalSchema):
 *   happiness 0–100  (low = sad, needs pets)
 *   hunger    0–100  (0 = full, 100 = starving)
 *
 * Adults produce floor-item drops when fed enough and cooldown elapsed.
 */

/** Cute default names when placing a new animal. */
export const ANIMAL_NAME_POOL = [
  'Biscuit', 'Maple', 'Clover', 'Butter', 'Pepper', 'Nugget', 'Mochi',
  'Pip', 'Bean', 'Honey', 'Pudding', 'Waffle', 'Peanut', 'Daisy',
  'Olive', 'Muffin', 'Cookie', 'Pumpkin', 'Sprout', 'Noodle',
];

export const ANIMAL_DEFS = {
  pig_baby: {
    id: 'pig_baby',
    displayName: 'Piglet',
    adultType: 'pig',
    growDays: 3,
    spriteKey: 'pig_baby',
    frameW: 16, frameH: 16,
    shopPrice: 120,
    icon: '🐷',
    // Care
    maxHappiness: 100,
    maxHunger: 100,
    feedItemId: 'hay',
    feedHungerRelief: 40,
    petHappinessGain: 12,
    // No produce while baby
    product: null,
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  pig: {
    id: 'pig',
    displayName: 'Pig',
    adultType: null,
    growDays: null,
    spriteKey: 'pig',
    frameW: 20, frameH: 20,
    icon: '🐷',
    maxHappiness: 100,
    maxHunger: 100,
    feedItemId: 'hay',
    feedHungerRelief: 40,
    petHappinessGain: 10,
    product: {
      itemId: 'truffle',
      // ~40 real minutes (2 in-game days at 20 min/day)
      intervalMs: 40 * 60 * 1000,
      // Hunger must be below this to produce (not too starving)
      maxHungerToProduce: 75,
      // Happiness must be at least this
      minHappinessToProduce: 30,
    },
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken_baby: {
    id: 'chicken_baby',
    displayName: 'Chick',
    adultType: 'chicken',
    growDays: 2,
    spriteKey: 'chicken_baby',
    frameW: 16, frameH: 16,
    shopPrice: 80,
    icon: '🐥',
    maxHappiness: 100,
    maxHunger: 100,
    feedItemId: 'hay',
    feedHungerRelief: 45,
    petHappinessGain: 14,
    product: null,
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken: {
    id: 'chicken',
    displayName: 'Chicken',
    adultType: null,
    growDays: null,
    spriteKey: 'chicken',
    frameW: 16, frameH: 16,
    icon: '🐔',
    maxHappiness: 100,
    maxHunger: 100,
    feedItemId: 'hay',
    feedHungerRelief: 45,
    petHappinessGain: 12,
    product: {
      itemId: 'white_egg',
      intervalMs: 20 * 60 * 1000, // 20 real minutes
      maxHungerToProduce: 80,
      minHappinessToProduce: 25,
    },
    anims: {
      walkDown:  { frames: [0,1,2,3],     fr: 200 },
      walkUp:    { frames: [4,5,6,7],     fr: 200 },
      walkLeft:  { frames: [8,9,10,11],   fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
};

export const ANIMAL_BY_ID = Object.fromEntries(
  Object.values(ANIMAL_DEFS).map(a => [a.id, a])
);

export const BABY_ANIMAL_IDS = Object.values(ANIMAL_DEFS)
  .filter(a => a.adultType)
  .map(a => a.id);

/** Care decay rates (applied every care tick / offline catch-up). */
export const ANIMAL_CARE = {
  /** How often careTick runs on a live farm room (ms). */
  tickMs: 60_000,
  /** Hunger increase per care tick (toward starving). */
  hungerPerTick: 3,
  /** Happiness decrease per care tick. */
  happinessDecayPerTick: 2,
  /** Extra happiness decay when hunger ≥ 70. */
  hungerSadnessBonus: 2,
  /** Max pet interactions per real minute (anti-spam). */
  petCooldownMs: 8_000,
  /** Distance (px) player must be to pet/feed. */
  interactRangePx: 48,
  /** Starting happiness for a newly placed animal. */
  startHappiness: 70,
  /** Starting hunger (0 = full). */
  startHunger: 20,
};

/**
 * Human-readable care mood from stats.
 * @param {{ happiness?: number, hunger?: number, isSleeping?: boolean }} a
 */
export function animalMood(a) {
  if (a?.isSleeping) return { id: 'sleeping', label: 'Sleeping', emoji: '😴' };
  const h = a?.happiness ?? 50;
  const g = a?.hunger ?? 50;
  if (g >= 80) return { id: 'starving', label: 'Starving', emoji: '😩' };
  if (g >= 55) return { id: 'hungry',   label: 'Hungry',   emoji: '🍽' };
  if (h <= 25) return { id: 'sad',      label: 'Sad',      emoji: '😢' };
  if (h >= 80 && g <= 30) return { id: 'thrilled', label: 'Thrilled', emoji: '💖' };
  if (h >= 60) return { id: 'happy',    label: 'Happy',    emoji: '😊' };
  return { id: 'ok', label: 'Content', emoji: '🙂' };
}

/**
 * Pick a random default name.
 * @param {string[]} [used]
 */
export function pickAnimalName(used = []) {
  const pool = ANIMAL_NAME_POOL.filter(n => !used.includes(n));
  const src = pool.length ? pool : ANIMAL_NAME_POOL;
  return src[Math.floor(Math.random() * src.length)];
}

/**
 * Stage label for UI (baby vs adult).
 * @param {string} type
 */
export function animalStageLabel(type) {
  const def = ANIMAL_BY_ID[type];
  if (!def) return 'Unknown';
  return def.adultType ? 'Baby' : 'Adult';
}
