export type GrowthStage = 0 | 1 | 2 | 3 | 4 | 5;

export interface ICropDef {
  id: string;
  seedId: string;
  spriteCol: number;
  growTimePerStageMs: number;
  waterNeeded: boolean;
  yieldMin: number;
  yieldMax: number;
}

export interface IFarmTile {
  x: number;
  y: number;
  tilled: boolean;
  watered: boolean;
  cropId: string | null;
  growthStage: GrowthStage;
  plantedAt: number | null;
}
