/**
 * Skill XP / progression constants (shared client + server).
 */

export const SKILL_IDS = ['farming', 'mining', 'woodcutting', 'combat'];

export const SKILL_META = {
  farming:     { label: 'Farming',     icon: '🌱' },
  mining:      { label: 'Mining',      icon: '⛏️' },
  woodcutting: { label: 'Woodcutting', icon: '🪓' },
  combat:      { label: 'Combat',      icon: '⚔️' },
};

export const MAX_SKILL_LEVEL = 50;

/** Absolute total-XP threshold to advance past `level` (level 1→2 needs 100). */
export function xpForLevel(level) {
  return 100 * level * level;
}

/** Derive level 1–MAX from total XP. */
export function computeLevel(xp) {
  let lvl = 1;
  const total = Math.max(0, Number(xp) || 0);
  while (lvl < MAX_SKILL_LEVEL && total >= xpForLevel(lvl)) lvl++;
  return lvl;
}

/**
 * Progress within current level for UI bars.
 * @returns {{ level: number, current: number, needed: number, ratio: number }}
 */
export function xpProgress(xp) {
  const level = computeLevel(xp);
  const prev = level <= 1 ? 0 : xpForLevel(level - 1);
  const next = level >= MAX_SKILL_LEVEL ? xpForLevel(MAX_SKILL_LEVEL - 1) : xpForLevel(level);
  const current = Math.max(0, (Number(xp) || 0) - prev);
  const needed  = Math.max(1, next - prev);
  const ratio   = level >= MAX_SKILL_LEVEL ? 1 : Math.min(1, current / needed);
  return { level, current, needed, ratio };
}

/** Base awards (server may scale). */
export const XP_AWARDS = {
  till:    2,
  water:   1,
  plant:   2,
  harvest: 12,       // base; can scale with crop later
  petAnimal:  1,
  feedAnimal: 3,
  gatherHit: 1,      // per successful swing
  gatherDepleteWood: 15,
  gatherDepleteMine: 15,
  gatherDepleteForage: 6,
};

/**
 * Map a zone resource to a skill.
 * @param {{ toolRequired?: string|null, type?: string, visualType?: string }} spawn
 */
export function skillForResource(spawn) {
  if (!spawn) return 'farming';
  if (spawn.toolRequired === 'axe') return 'woodcutting';
  if (spawn.toolRequired === 'pickaxe') return 'mining';
  return 'farming';
}

/**
 * XP for fully depleting a resource node.
 * @param {{ toolRequired?: string|null }} spawn
 */
export function xpForResourceDeplete(spawn) {
  if (spawn?.toolRequired === 'axe') return XP_AWARDS.gatherDepleteWood;
  if (spawn?.toolRequired === 'pickaxe') return XP_AWARDS.gatherDepleteMine;
  return XP_AWARDS.gatherDepleteForage;
}
