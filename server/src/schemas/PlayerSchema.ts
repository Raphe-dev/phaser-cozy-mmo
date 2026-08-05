import { Schema, type, MapSchema } from "@colyseus/schema";
import { InventoryItemSchema } from "./InventoryItemSchema.js";
import { SkillsSchema } from "./SkillsSchema.js";

export class PlayerSchema extends Schema {
  @type("string")  sessionId:   string = "";
  @type("string")  username:    string = "";
  @type("float32") x:           number = 0;
  @type("float32") y:           number = 0;
  @type("uint32")  gold:        number = 0;
  @type("uint16")  hp:          number = 100;
  @type("uint16")  maxHp:       number = 100;
  @type("uint8")   energy:      number = 100;
  @type("uint8")   maxEnergy:   number = 100;
  @type("uint32")  xp:          number = 0;
  @type("uint8")   level:       number = 1;
  @type("string")  currentRoom:    string = "town";
  @type("string")  lastMessage:    string = '';
  @type("uint32")  lastMessageAt:  number = 0;

  @type(SkillsSchema)
  skills: SkillsSchema = new SkillsSchema();

  @type({ map: InventoryItemSchema })
  inventory: MapSchema<InventoryItemSchema> = new MapSchema<InventoryItemSchema>();
}
