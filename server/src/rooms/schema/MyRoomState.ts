import { Schema, type, MapSchema } from "@colyseus/schema";
import { PlayerSchema } from "../../schemas/PlayerSchema.js";
import { FloorItemSchema } from "../../schemas/FloorItemSchema.js";
import { TradeOfferSchema } from "../../schemas/TradeOfferSchema.js";

export class MyRoomState extends Schema {
  /** Authoritative online player count */
  @type("number") playerCount: number = 0;

  /** Players currently in the town hub */
  @type({ map: PlayerSchema })
  players: MapSchema<PlayerSchema> = new MapSchema<PlayerSchema>();

  @type({ map: FloorItemSchema })
  floorItems: MapSchema<FloorItemSchema> = new MapSchema<FloorItemSchema>();

  @type({ map: TradeOfferSchema })
  tradeOffers: MapSchema<TradeOfferSchema> = new MapSchema<TradeOfferSchema>();
}
