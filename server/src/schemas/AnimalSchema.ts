import { Schema, type } from "@colyseus/schema";

/**
 * Live animal on a farm.
 * happiness 0–100 (higher = happier)
 * hunger    0–100 (0 = full, 100 = starving)
 */
export class AnimalSchema extends Schema {
  @type("string")  id:            string  = "";
  @type("string")  type:          string  = "";
  @type("string")  name:          string  = "";
  @type("float32") x:             number  = 0;
  @type("float32") y:             number  = 0;
  @type("boolean") fed:           boolean = false;
  @type("boolean") productReady:  boolean = false;
  @type("uint16")  age:           number  = 0;
  @type("string")  adultType:     string  = "";
  @type("boolean") isSleeping:    boolean = false;
  @type("float32") targetX:       number  = 0;
  @type("float32") targetY:       number  = 0;
  @type("uint8")   happiness:     number  = 70;
  @type("uint8")   hunger:        number  = 20;
  /** Unix ms when next produce can drop (stored as number to avoid uint32 overflow). */
  @type("number")  nextProduceAt: number  = 0;
  @type("boolean") canBreed:      boolean = false;
  /** Last pet timestamp (ms) — anti-spam; not critical if slightly desynced. */
  @type("number")  lastPetAt:     number  = 0;
}
