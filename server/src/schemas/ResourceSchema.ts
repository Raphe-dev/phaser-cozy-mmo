import { Schema, type } from "@colyseus/schema";

export class ResourceSchema extends Schema {
  @type("string")  id:        string  = "";
  @type("string")  type:      string  = "";
  @type("uint8")   x:         number  = 0;
  @type("uint8")   y:         number  = 0;
  @type("uint8")   hp:        number  = 1;   // hits remaining before depletion
  @type("uint8")   maxHp:     number  = 1;   // total hits at full health
  @type("boolean") depleted:  boolean = false; // true while waiting to respawn
  @type("number")  respawnAt: number  = 0;
}
