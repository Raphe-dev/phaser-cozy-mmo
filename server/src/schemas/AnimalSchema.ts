import { Schema, type } from "@colyseus/schema";

export class AnimalSchema extends Schema {
  @type("string")  id:           string  = "";
  @type("string")  type:         string  = "";
  @type("float32") x:            number  = 0;
  @type("float32") y:            number  = 0;
  @type("boolean") fed:          boolean = false;
  @type("boolean") productReady: boolean = false;
  @type("uint16")  age:          number  = 0;
  @type("string")  adultType:    string  = "";
  @type("boolean") isSleeping:   boolean = false;
  @type("float32") targetX:      number  = 0;
  @type("float32") targetY:      number  = 0;
}
