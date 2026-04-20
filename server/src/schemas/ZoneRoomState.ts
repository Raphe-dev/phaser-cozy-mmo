import { Schema, type, MapSchema } from "@colyseus/schema";
import { PlayerSchema } from "./PlayerSchema.js";
import { ResourceSchema } from "./ResourceSchema.js";
import { FloorItemSchema } from "./FloorItemSchema.js";
import { EnemySchema } from "./EnemySchema.js";
import { TradeOfferSchema } from "./TradeOfferSchema.js";

export class ZoneRoomState extends Schema {
  @type({ map: PlayerSchema })
  players: MapSchema<PlayerSchema> = new MapSchema<PlayerSchema>();

  @type({ map: ResourceSchema })
  resources: MapSchema<ResourceSchema> = new MapSchema<ResourceSchema>();

  @type({ map: FloorItemSchema })
  floorItems: MapSchema<FloorItemSchema> = new MapSchema<FloorItemSchema>();

  @type({ map: EnemySchema })
  enemies: MapSchema<EnemySchema> = new MapSchema<EnemySchema>();

  @type({ map: TradeOfferSchema })
  tradeOffers: MapSchema<TradeOfferSchema> = new MapSchema<TradeOfferSchema>();
}
