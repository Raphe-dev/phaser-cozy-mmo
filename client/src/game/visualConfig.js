/**
 * Shared presentation knobs for the cozy pixel look.
 * Camera zoom is the main “make things bigger” lever; entity scales fine-tune
 * relative sizes (player is 32px, most props/enemies are 16px).
 */

/** World camera zoom (was 2). Higher = closer / larger sprites. */
export const GAME_ZOOM = 2.65;

/** Local / remote player sprite scale (32×32 base). */
export const PLAYER_SCALE = 1.12;

/** Crop plant scale inside a 16×16 soil cell. */
export const CROP_SCALE = 1.0;

/** Enemy sprites (typically 16×16) need a bump to match the player. */
export const ENEMY_SCALE = 1.45;

/** Farm animals. */
export const ANIMAL_SCALE = 1.25;

/** Floor loot icon size in world pixels. */
export const FLOOR_ITEM_SIZE = 16;

/** Tree / stump trunk collision radius (world px). */
export const TREE_TRUNK_RADIUS = 7;

/**
 * Name tag Y in *local* container space (container already has PLAYER_SCALE).
 * Player sprite is 32px tall with origin at feet → head ≈ -32.
 * Keep the tag just above the head, not floating high.
 */
export const PLAYER_LABEL_Y = -34;

/** Name tag font size (Phaser px before camera zoom). */
export const PLAYER_LABEL_SIZE = 7;
