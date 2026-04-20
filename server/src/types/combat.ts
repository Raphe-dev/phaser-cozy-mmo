export interface ILootEntry {
  itemId: string;
  chance: number;
  min: number;
  max: number;
}

export interface IEnemyAnimDef {
  frames: number[];
  fr: number;
  repeat?: number;
}

export interface IEnemyDef {
  type: string;
  hp: number;
  speed: number;
  damage: number;
  aggroRange: number;
  attackRange: number;
  attackCooldownMs: number;
  xpReward: number;
  loot: ILootEntry[];
  spriteKey: string;
  frameW: number;
  frameH: number;
  anims: Record<string, IEnemyAnimDef>;
}

export interface IWeaponStats {
  damage: number[];
  cooldownMs: number;
  range: number;
  knockback: number;
}

export interface ICombatResult {
  damage: number;
  killed: boolean;
}
