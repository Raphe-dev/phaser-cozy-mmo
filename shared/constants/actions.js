/**
 * Timed world actions (cast / channel) + tool tier bonuses.
 * durationMs is the base channel length before tool/level speed bonuses.
 */
import { ITEM_BY_ID } from './items.js';

export const ACTION_CAST = {
  // Harvest / plant are snappy (~80% shorter than the original MMO-pace times)
  harvest: { durationMs: 180,  label: 'Harvesting…', icon: '🌾', cancelOnMove: true, skill: 'farming' },
  gather:  { durationMs: 800,  label: 'Gathering…',  icon: '🪵', cancelOnMove: true, skill: null },
  till:    { durationMs: 600,  label: 'Tilling…',    icon: '⛏️', cancelOnMove: true, skill: 'farming' },
  water:   { durationMs: 500,  label: 'Watering…',   icon: '💧', cancelOnMove: true, skill: 'farming' },
  plant:   { durationMs: 90,   label: 'Planting…',   icon: '🌱', cancelOnMove: true, skill: 'farming' },
};

/** Max total speed reduction from all sources (0.5 = half cast time). */
export const CAST_SPEED_CAP = 0.45;

/**
 * Cast-speed fraction removed by tool tier (before family extras).
 * Tier 1 basic / Tier 2 iron / Tier 3 steel.
 */
export const TIER_CAST_BONUS = {
  0: 0,
  1: 0.05,
  2: 0.12,
  3: 0.22,
};

/** Extra cast-speed on top of tier for certain families. */
export const TOOL_FAMILY_CAST_EXTRA = {
  hoe:          0,
  watering_can: 0,
  scythe:       0.04,
  axe:          0.03,
  pickaxe:      0.03,
};

/**
 * Legacy flat lookup by exact item id (used if item has no toolFamily/tier).
 * Prefer tier-based bonuses via items.js tool defs.
 */
export const TOOL_CAST_BONUS = {
  hoe:          0.05,
  watering_can: 0.05,
  axe:          0.08,
  pickaxe:      0.08,
  scythe:       0.12,
  sword_basic:  0,
};

/** Node HP removed per successful gather hit. */
export const TIER_HIT_POWER = {
  0: 1,
  1: 1,
  2: 2,
  3: 3,
};

/**
 * Extra yield chance as a fraction of the rolled amount.
 * e.g. 0.30 → roll base qty then add floor(qty * 0.30) extra (min +1 when bonus > 0 and base ≥ 1).
 */
export const TIER_YIELD_BONUS = {
  0: 0,
  1: 0,
  2: 0.15,
  3: 0.30,
};

/** Human-readable tier labels for tooltips. */
export const TIER_LABEL = {
  1: 'Basic',
  2: 'Iron',
  3: 'Steel',
};

/**
 * Cast-speed bonus fraction for a tool id (0–1).
 * @param {string|null|undefined} toolId
 */
export function toolCastBonus(toolId) {
  if (!toolId) return 0;
  const def = ITEM_BY_ID[toolId];
  if (def?.toolFamily) {
    const tier = Math.max(0, Math.min(3, Number(def.tier) || 1));
    const base = TIER_CAST_BONUS[tier] ?? 0;
    const extra = TOOL_FAMILY_CAST_EXTRA[def.toolFamily] ?? 0;
    return base + extra;
  }
  return TOOL_CAST_BONUS[toolId] ?? 0;
}

/**
 * Gather hit power (node HP damage) for a tool id.
 * @param {string|null|undefined} toolId
 */
export function gatherHitPower(toolId) {
  if (!toolId) return TIER_HIT_POWER[0];
  const def = ITEM_BY_ID[toolId];
  if (def?.toolFamily) {
    const tier = Math.max(0, Math.min(3, Number(def.tier) || 1));
    return TIER_HIT_POWER[tier] ?? 1;
  }
  // Bare-hand / unknown → 1 hit
  return 1;
}

/**
 * Yield bonus fraction for a tool id.
 * @param {string|null|undefined} toolId
 */
export function toolYieldBonus(toolId) {
  if (!toolId) return 0;
  const def = ITEM_BY_ID[toolId];
  if (def?.toolFamily) {
    const tier = Math.max(0, Math.min(3, Number(def.tier) || 1));
    return TIER_YIELD_BONUS[tier] ?? 0;
  }
  return 0;
}

/**
 * Roll quantity in [min, max] then apply tool yield bonus.
 * @param {number} yieldMin
 * @param {number} yieldMax
 * @param {string|null|undefined} toolId
 */
export function rollYield(yieldMin, yieldMax, toolId = null) {
  const lo = Math.min(yieldMin, yieldMax);
  const hi = Math.max(yieldMin, yieldMax);
  let qty = lo + Math.floor(Math.random() * (hi - lo + 1));
  const bonus = toolYieldBonus(toolId);
  if (bonus > 0 && qty > 0) {
    const extra = Math.max(1, Math.floor(qty * bonus));
    // Only grant extra when a random roll succeeds — keeps t2 meaningful without always +flat
    if (Math.random() < Math.min(1, bonus + 0.35)) {
      qty += extra;
    }
  }
  return qty;
}

/**
 * Compute final cast duration in ms.
 * @param {string} actionType  key of ACTION_CAST
 * @param {{ level?: number, toolId?: string }} [mods]
 */
export function castDurationMs(actionType, mods = {}) {
  const def = ACTION_CAST[actionType];
  if (!def) return 0;

  const level = Math.max(1, Number(mods.level) || 1);
  // ~1% per level after 1, soft at 25%
  const levelBonus = Math.min(0.25, (level - 1) * 0.01);
  const toolBonus  = toolCastBonus(mods.toolId);
  const total      = Math.min(CAST_SPEED_CAP, levelBonus + toolBonus);

  return Math.max(50, Math.round(def.durationMs * (1 - total)));
}

/**
 * Short tooltip lines describing tier payoffs (for inventory / shop).
 * @param {{ toolFamily?: string, tier?: number }|null|undefined} def
 * @returns {string[]}
 */
export function toolTierTooltipLines(def) {
  if (!def?.toolFamily) return [];
  const tier = Math.max(1, Math.min(3, Number(def.tier) || 1));
  const label = TIER_LABEL[tier] ?? `T${tier}`;
  const cast  = Math.round(((TIER_CAST_BONUS[tier] ?? 0) + (TOOL_FAMILY_CAST_EXTRA[def.toolFamily] ?? 0)) * 100);
  const hit   = TIER_HIT_POWER[tier] ?? 1;
  const yld   = Math.round((TIER_YIELD_BONUS[tier] ?? 0) * 100);
  const lines = [`⚙️ ${label} (Tier ${tier})`];
  if (cast > 0) lines.push(`⚡ −${cast}% cast time`);
  if (def.toolFamily === 'axe' || def.toolFamily === 'pickaxe' || def.toolFamily === 'scythe') {
    if (def.toolFamily !== 'scythe') {
      lines.push(`💥 ${hit} node hit${hit > 1 ? 's' : ''} / swing`);
    }
  }
  if (yld > 0) lines.push(`📦 up to +${yld}% yield`);
  return lines;
}
