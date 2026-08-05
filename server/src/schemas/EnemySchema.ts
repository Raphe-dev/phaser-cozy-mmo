import { Schema, type } from "@colyseus/schema";

/** windup = attack telegraph, attack = brief lunge after hit resolves */
export type EnemyState = 'idle' | 'patrol' | 'chase' | 'windup' | 'attack' | 'dead';

export class EnemySchema extends Schema {
  @type("string")  id:              string = "";
  @type("string")  type:            string = "";
  @type("float32") x:               number = 0;
  @type("float32") y:               number = 0;
  @type("uint16")  hp:              number = 0;
  @type("uint16")  maxHp:           number = 0;
  @type("string")  state:           string = "idle";
  @type("string")  targetSessionId: string = "";
}
