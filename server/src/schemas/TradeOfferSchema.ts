import { Schema, type, MapSchema } from "@colyseus/schema";
import { InventoryItemSchema } from "./InventoryItemSchema.js";

export type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export class TradeOfferSchema extends Schema {
  @type("string") id:              string = "";
  @type("string") fromSessionId:   string = "";
  @type("string") toSessionId:     string = "";
  @type("string") status:          string = "pending";

  @type({ map: InventoryItemSchema })
  offeredItems: MapSchema<InventoryItemSchema> = new MapSchema<InventoryItemSchema>();

  @type({ map: InventoryItemSchema })
  requestedItems: MapSchema<InventoryItemSchema> = new MapSchema<InventoryItemSchema>();
}
