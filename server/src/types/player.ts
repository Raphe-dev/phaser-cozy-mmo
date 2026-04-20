export interface IInventoryEntry {
  itemId: string;
  quantity: number;
}

export interface IPlayerData {
  userId: string;
  username: string;
  gold: number;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  xp: number;
  level: number;
  currentRoom: string;
  inventory: IInventoryEntry[];
}
