/**
 * Cozy ground stack:
 *   base  — ground_base.png (grass / sand fills)
 *   path  — ground_path.png (dirt + grass fringe autotile)
 *   water — ground_water.png (water + shore fringe autotile)
 */
import { buildBiomeTileData, TILE_SIZE } from '@shared/constants/terrain.js';

/**
 * @param {Phaser.Scene} scene
 * @param {{ biome?: string, size?: number, seed?: number, depth?: number }} opts
 */
export function createGroundLayer(scene, opts = {}) {
  const size = opts.size ?? 32;
  const built = buildBiomeTileData(opts.biome || 'town', size, opts.seed ?? 1);
  const depth = opts.depth ?? 0;

  const make = (data, texKey, d) => {
    if (!scene.textures.exists(texKey)) return { map: null, layer: null };
    const map = scene.make.tilemap({
      data,
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
    });
    const ts = map.addTilesetImage(texKey, texKey, TILE_SIZE, TILE_SIZE, 0, 0);
    const layer = map.createLayer(0, ts, 0, 0);
    if (layer) layer.setDepth(d);
    return { map, layer };
  };

  // Path/water sheets: frame 0 empty, frames 1–16 = mask 0–15
  // Pad path/water data sheets: first tile is empty — we use index 0 as empty
  // and 1..16 as masks. Sheets are only 16 tiles wide though!
  // Fix: path data uses 1+mask where mask 0..15 → frames 1..16 but sheet only has 0..15.
  // So remap: use index = mask for path cells, and index 0 with transparent only for empty.
  // Empty cells must be 0 and frame 0 must be transparent OR we use -1.
  // Phaser empty = often 0 or -1. Our path sheet has 16 frames (masks 0-15), no empty frame.
  // Solution: remap path data to use -1 for empty if supported, or add empty frame.
  // make.tilemap data: -1 typically means empty.

  const pathData = built.path.map((row) =>
    row.map((v) => (v === 0 ? -1 : v - 1)), // v was 1+mask → mask 0..15
  );
  const waterData = built.water.map((row) =>
    row.map((v) => (v === 0 ? -1 : v - 1)),
  );

  const base = make(built.base, 'ground_base', depth);
  const path = make(pathData, 'ground_path', depth + 0.1);
  const water = make(waterData, 'ground_water', depth + 0.2);

  return {
    map: base.map,
    layer: base.layer,
    pathMap: path.map,
    pathLayer: path.layer,
    waterMap: water.map,
    waterLayer: water.layer,
    grid: built.grid,
    base: built.base,
    path: built.path,
    water: built.water,
  };
}
