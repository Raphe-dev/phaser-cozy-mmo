/**
 * Custom cozy ground tilesets (generated to match Cozy Farm hues).
 *
 * ground_base.png  16×4 @ 16px  — fills & accents
 * ground_path.png  16×1         — dirt path autotile masks 0–15
 * ground_water.png 16×1         — water autotile masks 0–15
 * farm_soil.png    16×2         — till dry (row0) / wet (row1) masks 0–15
 *
 * Mask bits: N=1 E=2 S=4 W=8  (set = neighbour is SAME terrain → no fringe)
 */

export const TILE_SIZE = 16;

/** Indices into ground_base.png (row-major, 16 cols). */
export const BASE = {
  // Row 0
  grass:      [0, 1, 2, 3, 4, 5],
  grassDark:  [6, 7],
  flowers:    [8, 9, 10, 11],
  dirtSolid:  [12, 13, 14],
  // Row 1
  sand:       [16, 17, 18, 19],
  sandWet:    [20, 21],
  water:      [22, 23, 24, 25],
  waterDeep:  [26, 27],
  // Row 2
  grassAlt:   [32, 33, 34, 35, 36, 37, 38, 39],
  dirtAlt:    [40, 41, 42, 43],
  sandAlt:    [44, 45, 46, 47],
  // Row 3
  waterAlt:   [48, 49, 50, 51, 52, 53, 54, 55],
  sandShore:  [56, 57, 58, 59],
  grassShady: [60, 61, 62, 63],
};

export const Terrain = {
  GRASS: 0,
  DIRT:  1,
  SAND:  2,
  WATER: 3,
  PATH:  4,
};

export function isPathTerrain(t) {
  return t === Terrain.DIRT || t === Terrain.PATH;
}

export function isWaterTerrain(t) {
  return t === Terrain.WATER;
}

/** boolGrid neighbour mask (for farm till). Off-map = false. */
export function soilMask(boolGrid, x, y, w, h) {
  const on = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
    return !!boolGrid[ty]?.[tx];
  };
  let m = 0;
  if (on(x, y - 1)) m |= 1;
  if (on(x + 1, y)) m |= 2;
  if (on(x, y + 1)) m |= 4;
  if (on(x - 1, y)) m |= 8;
  return m;
}

/**
 * Path autotile frame 0–15 for ground_path.png.
 * Off-map counts as path (no fringe at world border).
 */
export function pathMask(grid, x, y) {
  const h = grid.length, w = grid[0].length;
  const same = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
    return isPathTerrain(grid[ty][tx]);
  };
  let m = 0;
  if (same(x, y - 1)) m |= 1;
  if (same(x + 1, y)) m |= 2;
  if (same(x, y + 1)) m |= 4;
  if (same(x - 1, y)) m |= 8;
  return m;
}

/** Water autotile frame 0–15 for ground_water.png. */
export function waterMask(grid, x, y) {
  const h = grid.length, w = grid[0].length;
  const same = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
    return isWaterTerrain(grid[ty][tx]);
  };
  let m = 0;
  if (same(x, y - 1)) m |= 1;
  if (same(x + 1, y)) m |= 2;
  if (same(x, y + 1)) m |= 4;
  if (same(x - 1, y)) m |= 8;
  return m;
}

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length) % arr.length];
}

/**
 * Base layer index into ground_base (grass / sand underlays).
 * Path & water drawn on overlays so fringes blend correctly.
 */
export function resolveBaseTile(grid, x, y, rand = Math.random) {
  const t = grid[y][x];

  if (isPathTerrain(t)) {
    // Under path: grass so fringe matches
    return pick(rand, BASE.grass);
  }
  if (t === Terrain.WATER) {
    // Under water overlay: sand/shore so beach edges look natural
    return pick(rand, [...BASE.sand, ...BASE.sandWet, ...BASE.sandShore]);
  }
  if (t === Terrain.SAND) {
    const r = rand();
    if (r < 0.85) return pick(rand, BASE.sand);
    if (r < 0.95) return pick(rand, BASE.sandAlt);
    return pick(rand, BASE.sandWet);
  }

  // GRASS
  const r = rand();
  if (r < 0.82) return pick(rand, BASE.grass);
  if (r < 0.90) return pick(rand, BASE.grassAlt);
  if (r < 0.95) return pick(rand, BASE.grassDark);
  if (r < 0.98) return pick(rand, BASE.grassShady);
  return pick(rand, BASE.flowers);
}

export function terrainToBaseData(grid, seed = 1) {
  const h = grid.length, w = grid[0].length;
  const rand = rng(seed);
  const data = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) row.push(resolveBaseTile(grid, x, y, rand));
    data.push(row);
  }
  return data;
}

/** ground_path.png indices: -1 empty, else 0–15 mask. Stored as 0 empty, 1–16 = mask+1 for tilemap. */
export function terrainToPathData(grid) {
  const h = grid.length, w = grid[0].length;
  const data = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      if (!isPathTerrain(grid[y][x])) row.push(0);
      else row.push(1 + pathMask(grid, x, y));
    }
    data.push(row);
  }
  return data;
}

/** ground_water.png: 0 empty, 1–16 = mask+1 */
export function terrainToWaterData(grid) {
  const h = grid.length, w = grid[0].length;
  const data = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      if (!isWaterTerrain(grid[y][x])) row.push(0);
      else row.push(1 + waterMask(grid, x, y));
    }
    data.push(row);
  }
  return data;
}

// ── Biome painters ──────────────────────────────────────────────────────

function fill(grid, type) {
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) grid[y][x] = type;
  }
}

function stampRect(grid, x0, y0, bw, bh, type) {
  const H = grid.length, W = grid[0].length;
  for (let y = y0; y < y0 + bh; y++) {
    for (let x = x0; x < x0 + bw; x++) {
      if (x >= 0 && y >= 0 && x < W && y < H) grid[y][x] = type;
    }
  }
}

function stampPathH(grid, y, x0, x1, type = Terrain.PATH) {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  for (let x = lo; x <= hi; x++) {
    if (y >= 0 && y < grid.length && x >= 0 && x < grid[0].length) {
      grid[y][x] = type;
      if (y + 1 < grid.length) grid[y + 1][x] = type;
    }
  }
}

function stampPathV(grid, x, y0, y1, type = Terrain.PATH) {
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  for (let y = lo; y <= hi; y++) {
    if (x >= 0 && x < grid[0].length && y >= 0 && y < grid.length) {
      grid[y][x] = type;
      if (x + 1 < grid[0].length) grid[y][x + 1] = type;
    }
  }
}

/** Soft blob of terrain (for ponds / clearings). */
function stampBlob(grid, cx, cy, radius, type, rand) {
  const H = grid.length, W = grid[0].length;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const dx = x - cx + (rand() - 0.5) * 0.8;
      const dy = y - cy + (rand() - 0.5) * 0.8;
      if (dx * dx + dy * dy <= radius * radius) grid[y][x] = type;
    }
  }
}

export function buildBiomeGrid(biome, size = 32, seed = 1) {
  const rand = rng(seed + biome.length * 97);
  const grid = Array.from({ length: size }, () => Array(size).fill(Terrain.GRASS));

  if (biome === 'town') {
    fill(grid, Terrain.GRASS);
    // Crossroads + plaza
    stampPathH(grid, 14, 1, size - 2);
    stampPathH(grid, 15, 1, size - 2);
    stampPathV(grid, 14, 1, size - 2);
    stampPathV(grid, 15, 1, size - 2);
    stampRect(grid, 11, 11, 10, 10, Terrain.PATH);
    // Soft dirt clearings
    stampBlob(grid, 6, 6, 3, Terrain.DIRT, rand);
    stampBlob(grid, 25, 24, 3, Terrain.DIRT, rand);
  } else if (biome === 'farm') {
    fill(grid, Terrain.GRASS);
    stampPathH(grid, 2, 2, size - 3);
    stampPathH(grid, size - 4, 2, size - 3);
    stampPathV(grid, 2, 2, size - 4);
    stampPathV(grid, size - 4, 2, size - 4);
    stampPathV(grid, 15, 2, 12);
    stampPathH(grid, 10, 6, 24);
    stampRect(grid, 13, 8, 6, 4, Terrain.PATH);
  } else if (biome === 'forest') {
    fill(grid, Terrain.GRASS);
    // Winding trail
    stampPathH(grid, 16, 0, 14);
    stampPathV(grid, 13, 6, 22);
    stampPathH(grid, 7, 13, 28);
    stampPathV(grid, 27, 7, 26);
    stampPathH(grid, 25, 8, 27);
    stampBlob(grid, 7, 7, 3, Terrain.DIRT, rand);
    stampBlob(grid, 21, 19, 3, Terrain.DIRT, rand);
    stampBlob(grid, 24, 5, 3, Terrain.WATER, rand);
  } else if (biome === 'beach') {
    fill(grid, Terrain.SAND);
    // Ocean band
    stampRect(grid, 0, size - 9, size, 9, Terrain.WATER);
    stampBlob(grid, 8, size - 10, 2, Terrain.WATER, rand);
    stampBlob(grid, 22, size - 11, 2, Terrain.WATER, rand);
    // Grass dunes inland
    stampBlob(grid, 6, 5, 4, Terrain.GRASS, rand);
    stampBlob(grid, 24, 4, 4, Terrain.GRASS, rand);
    stampBlob(grid, 15, 8, 3, Terrain.GRASS, rand);
    // Boardwalk on grass
    stampPathV(grid, 5, 3, 8);
    stampPathH(grid, 5, 4, 10);
  } else if (biome === 'mines') {
    fill(grid, Terrain.DIRT);
    // Cave “floor” = full dirt autotile; carve water pools + sand mineral
    stampBlob(grid, 8, 8, 2, Terrain.WATER, rand);
    stampBlob(grid, 22, 20, 2, Terrain.WATER, rand);
    stampBlob(grid, 16, 12, 2, Terrain.SAND, rand);
    stampPathH(grid, 15, 2, size - 3);
    stampPathV(grid, 15, 2, size - 3);
  }

  return grid;
}

export function buildBiomeTileData(biome, size = 32, seed = 42) {
  const grid = buildBiomeGrid(biome, size, seed);
  return {
    grid,
    base:  terrainToBaseData(grid, seed + 7),
    path:  terrainToPathData(grid),
    water: terrainToWaterData(grid),
  };
}

/** @deprecated */
export function terrainToTileData(grid, seed = 1) {
  return terrainToBaseData(grid, seed);
}
