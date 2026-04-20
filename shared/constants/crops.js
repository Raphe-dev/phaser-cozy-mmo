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
  { id: 'carrot',      seedId: 'carrot_seed',      spriteCol: 0,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'tomato',      seedId: 'tomato_seed',      spriteCol: 1,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 2, yieldMax: 4 },
  { id: 'strawberry',  seedId: 'strawberry_seed',  spriteCol: 2,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 2, yieldMax: 5 },
  { id: 'pumpkin',     seedId: 'pumpkin_seed',     spriteCol: 3,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'corn',        seedId: 'corn_seed',        spriteCol: 4,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'potato',      seedId: 'potato_seed',      spriteCol: 5,  growTimePerStageMs: T,       waterNeeded: false, yieldMin: 2, yieldMax: 4 },
  { id: 'watermelon',  seedId: 'watermelon_seed',  spriteCol: 6,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'radish',      seedId: 'radish_seed',      spriteCol: 7,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'lettuce',     seedId: 'lettuce_seed',     spriteCol: 8,  growTimePerStageMs: T,       waterNeeded: true,  yieldMin: 1, yieldMax: 2 },
  { id: 'wheat',       seedId: 'wheat_seed',       spriteCol: 9,  growTimePerStageMs: T,       waterNeeded: false, yieldMin: 2, yieldMax: 5 },
];

export const CROP_BY_ID = Object.fromEntries(CROP_DEFS.map(c => [c.id, c]));
