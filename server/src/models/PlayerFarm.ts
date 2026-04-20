import { Schema, model, Document } from "mongoose";

// ─── Sub-types ────────────────────────────────────────────────────────────────

export interface FarmObject {
  /** e.g. "chest", "scarecrow", "fence" */
  type: string;
  x: number;
  y: number;
  data: Record<string, unknown>;
}

export interface Crop {
  /** References Item._id (a seed or crop item) */
  itemId: string;
  x: number;
  y: number;
  plantedAt: Date;
  /** 0 = just planted, increases each in-game day */
  growthStage: number;
  /** 0 = not watered; 1-3 = number of stage advances that still benefit from watering */
  wateredStagesLeft: number;
  watered: boolean;
}

// ─── Interface ────────────────────────────────────────────────────────────────

export interface IPlayerFarm extends Document {
  userId: string;
  /** Serialised Tiled / custom JSON tilemap */
  tilemap: Record<string, unknown>;
  objects: FarmObject[];
  crops: Crop[];
  createdAt: Date;
  updatedAt: Date;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const FarmObjectSchema = new Schema<FarmObject>(
  {
    type: { type: String, required: true },
    x:    { type: Number, required: true },
    y:    { type: Number, required: true },
    data: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const CropSchema = new Schema<Crop>(
  {
    itemId:      { type: String, required: true },
    x:           { type: Number, required: true },
    y:           { type: Number, required: true },
    plantedAt:   { type: Date, default: Date.now },
    growthStage:       { type: Number,  default: 0,     min: 0, max: 5 },
    watered:           { type: Boolean, default: false },
    wateredStagesLeft: { type: Number,  default: 0,     min: 0, max: 3 },
  },
  { _id: false }
);

const PlayerFarmSchema = new Schema<IPlayerFarm>(
  {
    userId:  { type: String, required: true, unique: true, index: true },
    tilemap: { type: Schema.Types.Mixed, default: {} },
    objects: { type: [FarmObjectSchema], default: [] },
    crops:   { type: [CropSchema], default: [] },
  },
  { timestamps: true }
);

export const PlayerFarm = model<IPlayerFarm>("PlayerFarm", PlayerFarmSchema);

