/**
 * Ground loot / magnet pickup (zone gather).
 * Shared by client + server.
 *
 * Magnet feel (Stardew-like):
 *  - Attract from a comfortable range (items fly toward you)
 *  - Only grant into inventory when item is almost at your feet
 */

export const LOOT = {
  /** Owner-only window after spawn (ms). */
  privateMs: 30_000,

  /**
   * Start flying toward the player within this range (world px).
   * Server ALSO moves the item in this field so collect can succeed.
   */
  magnetAttractRadiusPx: 56,

  /**
   * Grant inventory when item is this close (center ↔ feet).
   * Generous enough to avoid stuck loot when positions slightly desync.
   */
  magnetCollectRadiusPx: 28,

  /** Manual E / click pickup. */
  pickupRadiusPx: 40,

  /**
   * Delay after spawn before magnet engages (ms).
   */
  magnetDelayMs: 500,

  /** Model B chip: base chance per gather hit while node still alive. */
  chipChanceBase: 0.10,
  /** Extra chance per tool tier above 0. */
  chipChancePerTier: 0.02,
  /** Max bonus chip drops per node before deplete. */
  chipMaxPerNode: 2,

  /** Scatter ring around node (px). */
  scatterMinPx: 16,
  scatterMaxPx: 28,

  /**
   * Server magnet tick moves item this many px toward player per tick (~150ms).
   * Client uses magnetSpeedPx for smooth visual.
   */
  magnetServerStepPx: 28,

  /** Client pull speed toward player (px/s). */
  magnetSpeedPx: 160,

  /** Max floor entities when scattering a multi-qty yield. */
  maxScatterStacks: 4,

  // ── Back-compat aliases (older code) ───────────────────────────────────
  get magnetRadiusPx() { return this.magnetAttractRadiusPx; },
  get magnetVisualRadiusPx() { return this.magnetAttractRadiusPx; },
};

/**
 * @param {number} toolTier 0–3
 * @returns {number} 0–1
 */
export function chipChanceForTier(toolTier = 0) {
  const t = Math.max(0, Number(toolTier) || 0);
  return Math.min(0.35, LOOT.chipChanceBase + t * LOOT.chipChancePerTier);
}

/**
 * Split total qty into 1..maxScatterStacks positive stack sizes.
 * @param {number} qty
 * @returns {number[]}
 */
export function scatterStackSizes(qty) {
  const total = Math.max(0, Math.floor(Number(qty) || 0));
  if (total <= 0) return [];
  const n = Math.min(total, LOOT.maxScatterStacks);
  const stacks = [];
  let left = total;
  for (let i = 0; i < n; i++) {
    const slotsLeft = n - i;
    const take = i === n - 1 ? left : Math.max(1, Math.floor(left / slotsLeft));
    stacks.push(take);
    left -= take;
  }
  return stacks;
}

/**
 * Can this player loot this floor item right now (privacy only — not distance).
 * @param {{ ownerId?: string, privateUntil?: number }} fi
 * @param {string} userId
 * @param {number} [nowMs]
 */
export function canLootPrivate(fi, userId, nowMs = Date.now()) {
  const until = Number(fi?.privateUntil) || 0;
  const owner = String(fi?.ownerId || '');
  const me = String(userId || '');
  if (!until || until <= nowMs || !owner) return true;
  if (me && owner === me) return true;
  return false;
}

/**
 * Magnet field allowed after spawn grace?
 * @param {{ magnetAfter?: number }} fi
 * @param {number} [nowMs]
 */
export function canMagnet(fi, nowMs = Date.now()) {
  const after = Number(fi?.magnetAfter) || 0;
  return after <= 0 || nowMs >= after;
}

/**
 * Random offset on a ring so loot doesn't land under the player's feet.
 * @returns {{ dx: number, dy: number }}
 */
export function scatterOffset() {
  const min = LOOT.scatterMinPx;
  const max = LOOT.scatterMaxPx;
  const r = min + Math.random() * (max - min);
  const a = Math.random() * Math.PI * 2;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r };
}
