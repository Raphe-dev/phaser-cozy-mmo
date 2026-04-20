import { Schema, model, Document } from "mongoose";

// ─── Item Types ──────────────────────────────────────────────────────────────

export enum ItemType {
  SEED     = "seed",
  CROP     = "crop",
  RESOURCE = "resource",
  ANIMAL   = "animal",
  TOOL     = "tool",
  WEAPON   = "weapon",
}

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IItem extends Document {
  name: string;
  description: string;
  type: ItemType;
  icon: string;
  stackable: boolean;
  maxStack: number;
  /** Base gold value */
  value: number;
  /** Type-specific extra data (e.g. damage for weapons, growDays for seeds) */
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const ItemSchema = new Schema<IItem>(
  {
    name:        { type: String, required: true, unique: true, trim: true },
    description: { type: String, default: "" },
    type:        { type: String, enum: Object.values(ItemType), required: true },
    icon:        { type: String, default: "" },
    stackable:   { type: Boolean, default: true },
    maxStack:    { type: Number, default: 99 },
    value:       { type: Number, default: 0, min: 0 },
    metadata:    { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

ItemSchema.index({ type: 1 });

export const Item = model<IItem>("Item", ItemSchema);

