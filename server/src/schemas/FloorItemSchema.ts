import { Schema, type } from "@colyseus/schema";

export class FloorItemSchema extends Schema {
  @type("string")  id:       string = "";
  @type("string")  itemId:   string = "";
  @type("uint16")  quantity: number = 0;
  @type("float32") x:        number = 0;
  @type("float32") y:        number = 0;
}
