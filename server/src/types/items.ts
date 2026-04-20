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
}
