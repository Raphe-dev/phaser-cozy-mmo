export type ItemType = 'seed' | 'crop' | 'resource' | 'animal_product' | 'tool' | 'weapon' | 'misc' | 'consumable';

export interface IItemDef {
  id: string;
  name: string;
  type: ItemType;
  spriteKey: string;
  spriteFrame: number;
  stackable: boolean;
  maxStack: number;
  value: number;
  usable?: boolean;
  healHp?: number;
  healEnergy?: number;
  /** Tool progression — family matches zone toolRequired (axe, pickaxe, …). */
  toolFamily?: string;
  /** 1 basic · 2 iron · 3 steel */
  tier?: number;
  desc?: string;
}
