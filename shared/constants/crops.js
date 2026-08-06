// 6-stage system: SEED → SPROUT → MID1 → MID2 → MATURE → HARVEST
// crops.png layout: 6 columns (stages 0-5) × 37 rows (crop types)
// Frame index = cropTypeIndex * 6 + growthStage
export const GROWTH_STAGES = { SEED: 0, SPROUT: 1, MID1: 2, MID2: 3, MATURE: 4, HARVEST: 5 };

// growTimePerStageMs — time (ms) per stage transition (5 transitions to reach HARVEST).
// Recalculated from the old 4-stage system to keep the same total grow time:
// old total = 4 × 10 000 = 40 000 ms → new per-stage = 40 000 / 5 = 8 000 ms.
// Bump to 48 000–120 000 for production.
const T = 8_000;

export const CROP_DEFS = [
  { id: 'carrot',      displayName: 'Carrot',      seedId: 'carrot_seed',      spriteCol: 0,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'tomato',      displayName: 'Tomato',      seedId: 'tomato_seed',      spriteCol: 1,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 2, yieldMax: 4 },
  { id: 'strawberry',  displayName: 'Strawberry',  seedId: 'strawberry_seed',  spriteCol: 2,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 2, yieldMax: 5 },
  { id: 'pumpkin',     displayName: 'Pumpkin',     seedId: 'pumpkin_seed',     spriteCol: 3,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'corn',        displayName: 'Corn',        seedId: 'corn_seed',        spriteCol: 4,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'potato',      displayName: 'Potato',      seedId: 'potato_seed',      spriteCol: 5,  growTimePerStageMs: T,       waterNeeded: false, yieldMin: 2, yieldMax: 4 },
  { id: 'watermelon',  displayName: 'Watermelon',  seedId: 'watermelon_seed',  spriteCol: 6,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'radish',      displayName: 'Radish',      seedId: 'radish_seed',      spriteCol: 7,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'lettuce',     displayName: 'Lettuce',     seedId: 'lettuce_seed',     spriteCol: 8,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'wheat',       displayName: 'Wheat',       seedId: 'wheat_seed',       spriteCol: 9,  growTimePerStageMs: T,       waterNeeded: false, yieldMin: 2, yieldMax: 5 },
];

export const CROP_BY_ID = Object.fromEntries(CROP_DEFS.map(c => [c.id, c]));

export const GROWTH_STAGE_LABELS = {
  0: 'Seed',
  1: 'Sprout',
  2: 'Growing',
  3: 'Growing',
  4: 'Mature',
  5: 'Ready',
};

/**
 * @param {number} stage 0–5
 */
export function cropStageLabel(stage) {
  return GROWTH_STAGE_LABELS[stage] ?? 'Unknown';
}
