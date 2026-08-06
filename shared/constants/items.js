export const ITEM_TYPES = {
  SEED: 'seed', CROP: 'crop', RESOURCE: 'resource',
  ANIMAL_PRODUCT: 'animal_product', TOOL: 'tool',
  WEAPON: 'weapon', MISC: 'misc', CONSUMABLE: 'consumable',
  ANIMAL: 'animal',
};

const C = ITEM_TYPES.CROP;
const S = ITEM_TYPES.SEED;
const R = ITEM_TYPES.RESOURCE;
const A = ITEM_TYPES.ANIMAL_PRODUCT;
const T = ITEM_TYPES.TOOL;
const W = ITEM_TYPES.WEAPON;
const M = ITEM_TYPES.MISC;
const AN = ITEM_TYPES.ANIMAL;

// stackable shorthand helpers
const stk  = (id, name, type, frame, value, extra = {}) => ({ id, name, type, spriteKey: 'items', spriteFrame: frame, stackable: true,  maxStack: 99, value, ...extra });
/**
 * Tool def with progression tier.
 * family: hoe | watering_can | scythe | axe | pickaxe
 * tier: 1 basic · 2 iron · 3 steel
 */
/** farm_tools.png: 5 cols × 3 rows (basic / iron / steel), 32×32. */
const tool = (id, name, frame, price, family, tier = 1, desc = '') => ({
  id, name, type: T, spriteKey: 'farm_tools', spriteFrame: frame,
  stackable: false, maxStack: 1, value: price,
  toolFamily: family, tier, desc,
});
const seed = (id, name, frame, value)       => ({ id, name, type: S,  spriteKey: 'seeds', spriteFrame: frame, stackable: true,  maxStack: 99, value });
/** weapons.png: 3 cols × 1 row @ 32px — sword, battle axe, dagger */
const weap = (id, name, frame, value, desc = '') => ({
  id, name, type: W, spriteKey: 'weapons', spriteFrame: frame,
  stackable: false, maxStack: 1, value, desc,
});
// consumable helper — usable items that restore hp/energy when eaten
const food = (id, name, frame, value, healHp = 0, healEnergy = 0) =>
  stk(id, name, C, frame, value, { usable: true, healHp, healEnergy });

export const ITEM_CATALOGUE = [
  // ── Crops (item list rows 0–9) ──────────────────────────────────────────
  food('carrot',       'Carrot',       0,  10,  5, 10),
  food('tomato',       'Tomato',       1,  15,  5, 12),
  food('strawberry',   'Strawberry',   2,  18,  8, 14),
  food('pumpkin',      'Pumpkin',      3,  20, 10, 15),
  food('corn',         'Corn',         4,  12,  5,  8),
  food('potato',       'Potato',       5,  10,  8,  8),
  food('watermelon',   'Watermelon',   6,  25, 15, 20),
  food('radish',       'Radish',       7,   8,  3,  5),
  food('lettuce',      'Lettuce',      8,   9,  3,  5),
  food('wheat',        'Wheat',        9,  11,  4,  6),
  // ── Fruits / tree produce (rows 10–19) ──────────────────────────────────
  food('apple',        'Apple',        10,  14,  8, 10),
  food('avocado',      'Avocado',      11,  20, 10, 14),
  food('cherry',       'Cherry',       12,  12,  5,  8),
  food('sour_cherry',  'Sour Cherry',  13,  12,  5,  8),
  food('orange',       'Orange',       14,  13,  6,  9),
  food('plum',         'Plum',         15,  12,  5,  8),
  food('sour_plum',    'Sour Plum',    16,  12,  5,  8),
  food('pear',         'Pear',         17,  13,  6,  9),
  food('peach',        'Peach',        18,  14,  8, 10),
  food('lemon',        'Lemon',        19,  13,  4,  7),
  // ── Animal products (rows 20–44) ────────────────────────────────────────
  stk('cow_milk',         'Cow Milk',             A, 20,  18),
  stk('goat_milk',        'Goat Milk',            A, 21,  16),
  stk('butter',           'Butter',               A, 22,  22),
  stk('cheese',           'Cheese',               A, 23,  25),
  stk('moxarella',        'Moxarella',            A, 24,  28),
  stk('goat_cheese',      'Goat Cheese',          A, 25,  26),
  stk('bacon',            'Bacon',                A, 26,  30),
  stk('white_chk_feather','White Chicken Feather', A, 27,   5),
  stk('brown_chk_feather','Brown Chicken Feather', A, 28,   5),
  stk('turkey_feather',   'Turkey Feather',       A, 29,   6),
  stk('white_egg',        'White Egg',            A, 30,  10),
  stk('l_white_egg',      'L. White Egg',         A, 31,  12),
  stk('brown_egg',        'Brown Egg',            A, 32,  10),
  stk('l_brown_egg',      'L. Brown Egg',         A, 33,  12),
  stk('green_egg',        'Green Egg',            A, 34,  14),
  stk('l_green_egg',      'L. Green Egg',         A, 35,  16),
  stk('blue_egg',         'Blue Egg',             A, 36,  15),
  stk('l_blue_egg',       'L. Blue Egg',          A, 37,  18),
  stk('mayo',             'Mayo',                 A, 38,  20),
  stk('white_wool',       'White Wool',           A, 39,  14),
  stk('grey_wool',        'Grey Wool',            A, 40,  14),
  stk('white_yarn',       'White Yarn',           A, 41,  20),
  stk('grey_yarn',        'Grey Yarn',            A, 42,  20),
  stk('white_cloth',      'White Cloth',          A, 43,  30),
  stk('grey_cloth',       'Grey Cloth',           A, 44,  30),
  // ── Misc harvestables (rows 45–61) ──────────────────────────────────────
  stk('hay',              'Hay',              M, 45,   8, { desc: 'Animal feed — keep livestock happy and producing' }),
  // ── Animal produce (aliases / extras used by AnimalManager) ─────────────
  stk('truffle',          'Truffle',          A, 26,  45, { desc: 'Rare pig forage — sell at market' }),
  // white_egg already defined above; used as chicken produce
  stk('raspberry',        'Raspberry',        R, 46,   8, { usable: true, healHp: 3, healEnergy: 6 }),
  stk('wild_berries',     'Wild Berries',     R, 47,   7, { usable: true, healHp: 3, healEnergy: 5 }),
  stk('fawn_mushroom',    'Fawn Mushroom',    R, 48,  12, { usable: true, healHp: 5, healEnergy: 8 }),
  stk('violet_webcap',    'Violet Webcap',    R, 49,  15, { usable: true, healHp: 8, healEnergy: 12 }),
  stk('diamond',          'Diamond',          R, 50, 500),
  stk('ruby',             'Ruby',             R, 51, 350),
  stk('emerald',          'Emerald',          R, 52, 350),
  stk('gold_nugget',      'Gold Nugget',      R, 53, 120),
  stk('silver_nugget',    'Silver Nugget',    R, 54,  60),
  stk('copper_nugget',    'Copper Nugget',    R, 55,  20),
  stk('wood',             'Wood',             R, 56,   8),
  stk('stone',            'Stone',            R, 57,   5),
  stk('pine_cone',        'Pine Cone',        R, 58,   6),
  stk('fresh_water_snail','Fresh Water Snail',R, 59,  10),
  stk('fresh_water_clam', 'Fresh Water Clam', R, 60,  10),
  stk('water_bottle',     'Water Bottle',     M, 61,   5, { usable: true, healHp: 15, healEnergy: 25 }),
  // ── Flowers (rows 62–65) ────────────────────────────────────────────────
  stk('rose',     'Rose',     M, 62, 15),
  stk('lilly',    'Lilly',    M, 63, 12),
  stk('camellia', 'Camellia', M, 64, 18),
  stk('tulip',    'Tulip',    M, 65, 14),
  // ── Field plants / berries (rows 66–73) ─────────────────────────────────
  stk('canola',       'Canola',       C, 66,  10),
  stk('alfalfa',      'Alfalfa',      C, 67,   8),
  stk('blueberry',    'Blueberry',    C, 68,  12),
  stk('clover',       'Clover',       M, 69,   5),
  stk('grapes',       'Grapes',       C, 70,  20),
  stk('chilli_pepper','Chilli Pepper',C, 71,  15),
  stk('banana',       'Banana',       C, 72,  13),
  stk('bell_pepper',  'Bell Pepper',  C, 73,  14),
  // ── Misc novelties (rows 74–76) ─────────────────────────────────────────
  stk('heart_candy',    'Disgusting Heart Candy', M, 74,   1),
  stk('spider',         'Spider',                 M, 75,   2),
  stk('rainbow_thing',  'Rainbow Thing',          M, 76,  50),
  // ── Seeds (same column order as crops) ──────────────────────────────────
  seed('carrot_seed',     'Carrot Seed',     0,  5),
  seed('tomato_seed',     'Tomato Seed',     1,  8),
  seed('strawberry_seed', 'Strawberry Seed', 2,  9),
  seed('pumpkin_seed',    'Pumpkin Seed',    3, 10),
  seed('corn_seed',       'Corn Seed',       4,  6),
  seed('potato_seed',     'Potato Seed',     5,  5),
  seed('watermelon_seed', 'Watermelon Seed', 6, 12),
  seed('radish_seed',     'Radish Seed',     7,  4),
  seed('lettuce_seed',    'Lettuce Seed',    8,  4),
  seed('wheat_seed',      'Wheat Seed',      9,  5),
  // ── Tools (farm_tools.png: col=family, row=tier) ────────────────────────
  // Frames: basic 0–4, iron 5–9, steel 10–14  (cols: hoe water scythe axe pick)
  tool('hoe',               'Hoe',                0,   50, 'hoe',          1, 'Tills soil for planting crops'),
  tool('iron_hoe',          'Iron Hoe',           5,  180, 'hoe',          2, 'Faster tilling · Iron tier'),
  tool('steel_hoe',         'Steel Hoe',         10,  480, 'hoe',          3, 'Fastest tilling · Steel tier'),
  tool('watering_can',      'Watering Can',       1,   60, 'watering_can', 1, 'Waters tilled crop tiles'),
  tool('iron_watering_can', 'Iron Watering Can',  6,  200, 'watering_can', 2, 'Faster watering · Iron tier'),
  tool('steel_watering_can','Steel Watering Can',11,  520, 'watering_can', 3, 'Fastest watering · Steel tier'),
  tool('scythe',            'Scythe',             2,   80, 'scythe',       1, 'Harvests crops quickly'),
  tool('iron_scythe',       'Iron Scythe',        7,  260, 'scythe',       2, 'Faster harvest · chance of bonus crops'),
  tool('steel_scythe',      'Steel Scythe',      12,  680, 'scythe',       3, 'Fastest harvest · better crop yields'),
  tool('axe',               'Axe',                3,  100, 'axe',          1, 'Chops trees · Required in Forest'),
  tool('iron_axe',          'Iron Axe',           8,  320, 'axe',          2, '2 hits/swing · chance of bonus wood'),
  tool('steel_axe',         'Steel Axe',         13,  850, 'axe',          3, '3 hits/swing · better wood yields'),
  tool('pickaxe',           'Pickaxe',            4,  120, 'pickaxe',      1, 'Mines rocks & ores · Required in Mines'),
  tool('iron_pickaxe',      'Iron Pickaxe',       9,  360, 'pickaxe',      2, '2 hits/swing · chance of bonus ore'),
  tool('steel_pickaxe',     'Steel Pickaxe',     14,  920, 'pickaxe',      3, '3 hits/swing · better ore yields'),
  // ── Weapons (weapons.png frames 0–2) ────────────────────────────────────
  weap('sword_basic', 'Basic Sword',  0,  80, 'Attack range 32 · Dmg 4–8'),
  weap('axe_basic',   'Basic Axe',    1, 100, 'Attack range 20 · Dmg 6–10'),
  weap('dagger',      'Dagger',       2,  60, 'Attack range 18 · Dmg 2–5 · Fast'),
  // ── Enemy drops ─────────────────────────────────────────────────────────
  stk('misc_bat_wing', 'Bat Wing', M, 80,  12),
  stk('misc_fang',     'Fang',     M, 81,   8),
  // ── Live animals (buyable in shop, placeable on farm) ────────────────────
  // spriteKey matches ITEM_SHEETS in itemIcon.js (dedicated 16×16 icons).
  // iconUrl is a direct image for max reliability in CSS inventory icons.
  {
    id: 'pig_baby', name: 'Piglet', type: AN,
    spriteKey: 'pig_baby', spriteFrame: 0,
    iconUrl: '/assets/assets/animals/icons/pig_baby.png',
    stackable: true, maxStack: 10, value: 0,
    desc: 'Place on your farm — grows into a Pig in 3 days',
  },
  {
    id: 'chicken_baby', name: 'Chick', type: AN,
    spriteKey: 'chicken_baby', spriteFrame: 0,
    iconUrl: '/assets/assets/animals/icons/chicken_baby.png',
    stackable: true, maxStack: 10, value: 0,
    desc: 'Place on your farm — grows into a Chicken in 2 days',
  },
];

export const ITEM_BY_ID = Object.fromEntries(ITEM_CATALOGUE.map(i => [i.id, i]));

/** @param {string|null|undefined} itemId */
export function toolFamilyOf(itemId) {
  return ITEM_BY_ID[itemId]?.toolFamily ?? null;
}

/** @param {string|null|undefined} itemId */
export function toolTierOf(itemId) {
  return ITEM_BY_ID[itemId]?.tier ?? 0;
}

/**
 * True if itemId is a tool of the given family (any tier).
 * @param {string|null|undefined} itemId
 * @param {string} family
 */
export function isToolFamily(itemId, family) {
  return !!family && toolFamilyOf(itemId) === family;
}

/**
 * Highest-tier tool of `family` among owned item ids.
 * @param {Iterable<string>} itemIds
 * @param {string} family
 * @returns {string|null}
 */
export function bestToolId(itemIds, family) {
  if (!family) return null;
  let best = null;
  let bestTier = -1;
  for (const id of itemIds) {
    const def = ITEM_BY_ID[id];
    if (!def || def.toolFamily !== family) continue;
    const tier = Number(def.tier) || 0;
    if (tier > bestTier) {
      bestTier = tier;
      best = id;
    }
  }
  return best;
}

/**
 * Whether any owned id matches the tool family (zone toolRequired).
 * @param {Iterable<string>} itemIds
 * @param {string|null|undefined} family
 */
export function hasToolFamily(itemIds, family) {
  if (!family) return true;
  return bestToolId(itemIds, family) != null;
}
