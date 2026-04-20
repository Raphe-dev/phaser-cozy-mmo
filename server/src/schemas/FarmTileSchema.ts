import { Schema, type } from "@colyseus/schema";

export class FarmTileSchema extends Schema {
  @type("uint8")   x:                 number  = 0;
  @type("uint8")   y:                 number  = 0;
  @type("boolean") tilled:            boolean = false;
  @type("boolean") watered:           boolean = false;
  @type("uint8")   wateredStagesLeft: number  = 0;  // how many more stage advances benefit from water
  @type("string")  cropId:            string  = "";
  @type("uint8")   growthStage:       number  = 0;
  @type("number")  plantedAt:         number  = 0;
}
