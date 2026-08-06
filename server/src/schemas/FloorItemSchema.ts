import { Schema, type } from "@colyseus/schema";

export class FloorItemSchema extends Schema {
  @type("string")  id:           string  = "";
  @type("string")  itemId:       string  = "";
  @type("uint16")  quantity:     number  = 0;
  @type("float32") x:            number  = 0;
  @type("float32") y:            number  = 0;
  /** Stable player id (username/userId). Empty = public. */
  @type("string")  ownerId:      string  = "";
  /** Unix ms; while now < privateUntil only ownerId may loot. 0 = public. */
  @type("number")  privateUntil: number  = 0;
  /** Unix ms; magnet vacuum disabled until this time. 0 = immediate. */
  @type("number")  magnetAfter:  number  = 0;
  /** Mid-hit bonus chip (visual hint). */
  @type("boolean") isChip:       boolean = false;
  /**
   * Spawn source — drives client outline style:
   * 'gather' | 'combat' | 'player' | 'animal' | ''
   */
  @type("string")  origin:       string  = "";
}
