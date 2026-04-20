/**
 * Zone resource definitions.
 *
 * toolRequired  — item id of required tool, null = bare hands
 * hitsRequired  — swings to deplete the node (also the node's max HP)
 * energyCost    — energy drained per swing
 * yieldMin/Max  — random item count awarded on full depletion
 * visualType    — client-side rendering hint for ResourceNode entity
 */
export const ZONE_CONFIGS = {
  forest: {
    displayName: 'Forest',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'wood',          count: 12, respawnMs: 120_000, toolRequired: 'axe',  hitsRequired: 3, energyCost: 5, yieldMin: 2, yieldMax: 5, visualType: 'tree'     },
      { type: 'pine_cone',     count:  8, respawnMs:  60_000, toolRequired: null,   hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 2, visualType: 'pinecone' },
      { type: 'fawn_mushroom', count:  5, respawnMs:  90_000, toolRequired: null,   hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 2, visualType: 'mushroom' },
      { type: 'violet_webcap', count:  5, respawnMs:  90_000, toolRequired: null,   hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 2, visualType: 'mushroom' },
    ],
  },
  beach: {
    displayName: 'Beach',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'fresh_water_snail', count: 8, respawnMs: 45_000, toolRequired: null, hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 2, visualType: 'shell'  },
      { type: 'fresh_water_clam',  count: 8, respawnMs: 45_000, toolRequired: null, hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 2, visualType: 'shell'  },
      { type: 'water_bottle',      count: 5, respawnMs: 30_000, toolRequired: null, hitsRequired: 1, energyCost: 1, yieldMin: 1, yieldMax: 1, visualType: 'bottle' },
    ],
  },
  mines: {
    displayName: 'Mines',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'stone',         count: 20, respawnMs:  60_000, toolRequired: 'pickaxe', hitsRequired: 2, energyCost:  4, yieldMin: 2, yieldMax: 4, visualType: 'rock'       },
      { type: 'copper_nugget', count:  8, respawnMs: 120_000, toolRequired: 'pickaxe', hitsRequired: 3, energyCost:  5, yieldMin: 1, yieldMax: 3, visualType: 'ore_copper' },
      { type: 'silver_nugget', count:  5, respawnMs: 180_000, toolRequired: 'pickaxe', hitsRequired: 4, energyCost:  6, yieldMin: 1, yieldMax: 2, visualType: 'ore_silver' },
      { type: 'gold_nugget',   count:  3, respawnMs: 300_000, toolRequired: 'pickaxe', hitsRequired: 5, energyCost:  8, yieldMin: 1, yieldMax: 2, visualType: 'ore_gold'   },
      { type: 'diamond',       count:  1, respawnMs: 600_000, toolRequired: 'pickaxe', hitsRequired: 8, energyCost: 10, yieldMin: 1, yieldMax: 1, visualType: 'ore_diamond'},
    ],
  },
};
