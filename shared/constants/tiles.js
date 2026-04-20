export const TILE_TYPES = { GRASS: 0, DIRT: 1, WATER: 2, SAND: 3, STONE: 4, PATH: 5 };

export const TILE_FLAGS = {
  [0]: { walkable: true,  tillable: true  },  // GRASS
  [1]: { walkable: true,  tillable: false },  // DIRT
  [2]: { walkable: false, tillable: false },  // WATER
  [3]: { walkable: true,  tillable: false },  // SAND
  [4]: { walkable: false, tillable: false },  // STONE
  [5]: { walkable: true,  tillable: false },  // PATH
};
