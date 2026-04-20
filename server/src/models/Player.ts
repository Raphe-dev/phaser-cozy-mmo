import { Schema, model, Document } from "mongoose";

// ─── Sub-types ────────────────────────────────────────────────────────────────

export interface InventorySlot {
  itemId: string;   // references Item._id
  quantity: number;
}

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IPlayer extends Document {
  /** Stable unique user identifier (auth provider id, or session seed) */
  userId: string;
  username: string;
  gold: number;
  inventory: InventorySlot[];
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

const PlayerSchema = new Schema<IPlayer>(
  {
    userId:    { type: String, required: true, unique: true, index: true, trim: true },
    username:  { type: String, required: true, trim: true },
    gold:      { type: Number, default: 500, min: 0 },
    inventory: { type: [InventorySlotSchema], default: [] },
  },
  { timestamps: true }
);

export const Player = model<IPlayer>("Player", PlayerSchema);

