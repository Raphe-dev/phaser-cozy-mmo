import { Schema, model, Document } from "mongoose";

// ─── Sub-types ────────────────────────────────────────────────────────────────

export interface InventorySlot {
  itemId: string;   // references Item._id
  quantity: number;
}

export interface SkillProgress {
  xp: number;
  level: number;
}

export interface PlayerSkills {
  farming: SkillProgress;
  mining: SkillProgress;
  woodcutting: SkillProgress;
  combat: SkillProgress;
}

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IPlayer extends Document {
  /** Stable unique user identifier (auth provider id, or session seed) */
  userId: string;
  username: string;
  gold: number;
  xp: number;
  level: number;
  inventory: InventorySlot[];
  skills: PlayerSkills;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const InventorySlotSchema = new Schema<InventorySlot>(
  {
    itemId:   { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const SkillProgressSchema = new Schema<SkillProgress>(
  {
    xp:    { type: Number, default: 0, min: 0 },
    level: { type: Number, default: 1, min: 1, max: 50 },
  },
  { _id: false }
);

const defaultSkill = () => ({ xp: 0, level: 1 });

const PlayerSchema = new Schema<IPlayer>(
  {
    userId:    { type: String, required: true, unique: true, index: true, trim: true },
    username:  { type: String, required: true, trim: true },
    gold:      { type: Number, default: 500, min: 0 },
    xp:        { type: Number, default: 0, min: 0 },
    level:     { type: Number, default: 1, min: 1, max: 50 },
    inventory: { type: [InventorySlotSchema], default: [] },
    skills: {
      type: {
        farming:     { type: SkillProgressSchema, default: defaultSkill },
        mining:      { type: SkillProgressSchema, default: defaultSkill },
        woodcutting: { type: SkillProgressSchema, default: defaultSkill },
        combat:      { type: SkillProgressSchema, default: defaultSkill },
      },
      default: () => ({
        farming: defaultSkill(),
        mining: defaultSkill(),
        woodcutting: defaultSkill(),
        combat: defaultSkill(),
      }),
    },
  },
  { timestamps: true }
);

export const Player = model<IPlayer>("Player", PlayerSchema);

