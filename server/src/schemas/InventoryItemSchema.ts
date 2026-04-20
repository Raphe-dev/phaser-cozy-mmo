import { Schema, type } from "@colyseus/schema";

export class InventoryItemSchema extends Schema {
  @type("string")  itemId:   string = "";
  @type("uint16")  quantity: number = 0;
}
