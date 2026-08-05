import { Schema, type } from "@colyseus/schema";

export class SkillSchema extends Schema {
  @type("uint32") xp:    number = 0;
  @type("uint8")  level: number = 1;
}

export class SkillsSchema extends Schema {
  @type(SkillSchema) farming:     SkillSchema = new SkillSchema();
  @type(SkillSchema) mining:      SkillSchema = new SkillSchema();
  @type(SkillSchema) woodcutting: SkillSchema = new SkillSchema();
  @type(SkillSchema) combat:      SkillSchema = new SkillSchema();
}

export type SkillId = "farming" | "mining" | "woodcutting" | "combat";
