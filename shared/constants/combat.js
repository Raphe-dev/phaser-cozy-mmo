export const WEAPON_STATS = {
  // Ranges slightly generous vs sprite scale so swings connect in cozy play
  sword_basic: { damage: [4, 8],  cooldownMs: 600, range: 32, knockback: 14 },
  axe_basic:   { damage: [6, 10], cooldownMs: 900, range: 28, knockback: 22 },
  dagger:      { damage: [2, 5],  cooldownMs: 350, range: 24, knockback:  6 },
};

export const COMBAT = {
  hitFlashDurationMs: 60,
  /** After taking damage, ignore further enemy hits for this long. */
  invincibilityMs: 600,
  /** Tiny shove duration (player hit). */
  knockbackDurationMs: 70,
  /** How far the player is shoved when an enemy lands a hit (world px). Keep tiny. */
  playerKnockback: 5,
  /** Camera shake on player hurt — light, cozy (no full-screen flash). */
  cameraShakeIntensity: 0.0012,
  cameraShakeDurationMs: 80,
  /** Enemy wind-up before the hit lands (readable telegraph). */
  enemyTelegraphMs: 340,
  /** How long server keeps "attack" state (client dash is local + more reliable). */
  enemyAttackMs: 200,
};
