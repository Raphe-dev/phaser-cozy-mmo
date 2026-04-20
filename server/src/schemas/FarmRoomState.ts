import { Schema, type, MapSchema } from "@colyseus/schema";
import { FarmTileSchema } from "./FarmTileSchema.js";
import { AnimalSchema } from "./AnimalSchema.js";
import { PlayerSchema } from "./PlayerSchema.js";
import { FloorItemSchema } from "./FloorItemSchema.js";
import { TradeOfferSchema } from "./TradeOfferSchema.js";

export class FarmRoomState extends Schema {
  @type("string")  ownerId: string = "";
  @type("uint16")  day:     number = 1;

  @type({ map: PlayerSchema })
  players: MapSchema<PlayerSchema> = new MapSchema<PlayerSchema>();

  @type({ map: FarmTileSchema })
  tiles: MapSchema<FarmTileSchema> = new MapSchema<FarmTileSchema>();

  @type({ map: AnimalSchema })
  animals: MapSchema<AnimalSchema> = new MapSchema<AnimalSchema>();

  @type({ map: FloorItemSchema })
  floorItems: MapSchema<FloorItemSchema> = new MapSchema<FloorItemSchema>();

  @type({ map: TradeOfferSchema })
  tradeOffers: MapSchema<TradeOfferSchema> = new MapSchema<TradeOfferSchema>();
}
