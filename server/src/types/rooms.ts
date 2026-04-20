export type RoomType = 'farm' | 'town' | 'forest' | 'beach' | 'mines';

export interface IResourceSpawn {
  type: string;
  count: number;
  respawnMs: number;
  toolRequired: string | null;
  hitsRequired: number;
  energyCost: number;
  yieldMin: number;
  yieldMax: number;
  visualType: string;
}

export interface IZoneConfig {
  displayName: string;
  gridW: number;
  gridH: number;
  tileSize: number;
  resources: IResourceSpawn[];
}
