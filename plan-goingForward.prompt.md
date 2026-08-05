# 🌅 Cozzymmo — Going Forward: New Gameplay & Enhancements

> Continuation of `new_plan.md` (Phases 0–13). Each phase here is standalone and follows the same execution rules: one phase at a time, read skill files before writing Phaser 4 code, zero TODOs on completion.

---

## Phase 14 — Global Day/Night Cycle

**Goal:** A single authoritative server clock drives a global day/night cycle (1 full day = 1 real hour). All connected clients receive a `timeOfDay` value (0.0–1.0) and apply a camera color-matrix tint to simulate sunrise → noon → sunset → night. Stars/ambient particles appear at night.

### 14-A — Server: Global Clock (`index.ts` / new `DayNightManager.ts`)

- One `setInterval` at the **server root** (not per-room) ticking every 5 seconds.
- `timeOfDay` = `(Date.now() % 3_600_000) / 3_600_000` — a 0.0–1.0 value derived from real wall-clock time, so all server restarts re-sync automatically.
- The current **day number** = `Math.floor(Date.now() / 3_600_000)` (increments every real hour).
- Every 5 seconds broadcast `{ timeOfDay, day }` to **all rooms** via `presence.publish('day-night', payload)` (Colyseus presence channel).
- Each room (`MyRoom`, `FarmRoom`, `ZoneRoom`) subscribes to the presence channel in `onCreate` and re-broadcasts to its own clients: `this.broadcast('day-night', payload)`.

```ts
// server/src/managers/DayNightManager.ts
export class DayNightManager {
  static getTimeOfDay(): number {
    return (Date.now() % 3_600_000) / 3_600_000;
  }
  static getDay(): number {
    return Math.floor(Date.now() / 3_600_000);
  }
}
```

```ts
// In each Room.onCreate():
const broadcastDayNight = () => {
  this.broadcast('day-night', {
    timeOfDay: DayNightManager.getTimeOfDay(),
    day:       DayNightManager.getDay(),
  });
};
this.clock.setInterval(broadcastDayNight, 5_000);
broadcastDayNight(); // immediate first push on join
```

### 14-B — Client: `DayNightSystem.js` (NEW)

`client/src/game/DayNightSystem.js` — budget: 80 lines.

Receives the `day-night` message and drives a Phaser camera `ColorMatrix` filter. Attach to the **main camera** of every scene.

```js
// Time-of-day → RGBA color tint map (lerped)
// 0.00 = midnight  → deep blue  (#0a0a2e), alpha-darken 0.55
// 0.25 = dawn      → orange     (#ffaa55), alpha-darken 0.10
// 0.50 = noon      → neutral    (#ffffff), alpha-darken 0.00
// 0.75 = dusk      → orange-red (#ff7733), alpha-darken 0.15
// 1.00 = midnight  → deep blue  (#0a0a2e), alpha-darken 0.55
```

**Phaser 4 API used:**
```js
// Read the filters-and-postfx/SKILL.md before coding this.
// Cameras have filters enabled by default — no enableFilters() needed.
const cam = scene.cameras.main;
const cm = cam.filters.internal.addColorMatrix();
// cm.brightness(val)   — 0 (black) to 1 (normal) to 2 (double bright)
// cm.hue(degrees)      — shift hue
// cm.tint(r, g, b)     — multiply tint (0–255 each)
// Store reference; update every server tick via lerp.
```

- Interpolate from current `timeOfDay` to new value smoothly using `Phaser.Math.Linear` each `update()` tick (lerp speed ~0.02 per frame so the transition is gradual even between 5-second server pushes).
- A **night overlay** `Graphics` rectangle (full-screen, depth 9998, scrollFactor 0) fades its alpha proportional to darkness — avoids fighting with the camera filter on tile tints.

### 14-C — Night Particles

Use `this.add.particles` (see `particles/SKILL.md`) to spawn a subtle star-twinkle emitter at depth 9997, scrollFactor 0. Emitter `emitting` toggled on when `timeOfDay` is in the 0.85–0.15 (night) window.

```js
// stars emitter config (sample):
{
  x: { min: 0, max: gameWidth },
  y: { min: 0, max: gameHeight * 0.6 },
  speedX: 0, speedY: 0,
  lifespan: { min: 2000, max: 5000 },
  alpha: { start: 0, end: 0.8, ease: 'Sine.easeInOut' },
  scale: { min: 0.5, max: 1.5 },
  quantity: 1,
  frequency: 400,
  texture: 'star',   // tiny 2x2 white pixel
}
```

### 14-D — Vue: `DayNightHud.vue` (NEW, optional)

Small clock icon in `TopMenu.vue` showing current in-game time (derived from `timeOfDay`). Format: `🌙 02:30` / `☀️ 14:00`. Driven by EventBus event `day-night-tick` emitted by `DayNightSystem.js`.

### 14-E — EventBus additions
| Direction | Event | Payload |
|---|---|---|
| Phaser → Vue | `day-night-tick` | `{ timeOfDay: number, day: number, label: string }` |

### Phase 14 — Files to touch
| File | Change |
|---|---|
| `server/src/managers/DayNightManager.ts` | NEW — `getTimeOfDay()`, `getDay()` |
| `server/src/rooms/MyRoom.ts` | broadcast `day-night` every 5 s |
| `server/src/rooms/FarmRoom.ts` | broadcast `day-night` every 5 s |
| `server/src/rooms/ZoneRoom.ts` | broadcast `day-night` every 5 s |
| `client/src/game/DayNightSystem.js` | NEW — camera ColorMatrix filter, night overlay, star particles |
| `client/src/game/scenes/GameScene.js` | create + update DayNightSystem |
| `client/src/game/scenes/FarmScene.js` | create + update DayNightSystem |
| `client/src/game/scenes/ZoneScene.js` | create + update DayNightSystem |
| `client/src/components/hud/TopMenu.vue` | optional DayNight clock display |

### ❌ Pitfalls — Day/Night
- ❌ One interval per room instance → if 20 rooms exist you get 20×frequency spam. ✅ Use a **single root-level interval** + `presence.publish`. Each room subscribes once.
- ❌ Using `camera.filters.external` for the tint → internal is cheaper (local space). ✅ Use `camera.filters.internal.addColorMatrix()`.
- ❌ Re-adding `addColorMatrix()` every update → ✅ cache the reference returned by `addColorMatrix()` at scene create, mutate it each tick.
- ❌ `timeOfDay` jumping backward on room-switch → ✅ derived from `Date.now()`, not from a counter; always monotonic within an hour.

---

## Phase 15 — Tiled Map Pipeline & Environment

**Goal:** Replace hand-drawn tile arrays with Tiled-exported JSON maps. Introduce blocking collision tiles, a tree layer where chopping leaves a stump (trunk tile) that respawns after a server-side timer. Answer: **yes, starting with Tiled maps is the right foundation for procedural generation later** — the tile indices, Wang/auto-tile set rules, and collision property conventions you establish here are what the procedural generator will reuse.

### 15-A — Tiled Workflow

1. **Install Tiled** (free, mapeditor.org). Create a new orthogonal map, tile size **16×16**, map size matches zone dimensions.
2. **Tileset rules:**
   - One tileset image per Phaser layer (TilemapGPULayer restriction — single tileset per layer).
   - Mark blocking tiles in Tiled: add a custom boolean property `collides = true` on each blocking tile in the tileset.
   - Use **Wang sets** (terrain auto-tiles) for ground transitions (grass→dirt, water edges, etc.).
   - Export as **Tiled JSON** (`File → Export As → JSON`).
3. **Layer naming convention** (must match `map.createLayer('LayerName', …)` exactly):
   - `Ground` — base terrain, no collision
   - `Decorations` — flowers, pebbles, no collision
   - `Trees` — full tree sprites, collision on trunk area
   - `TreeTrunks` — trunk-only tiles (shown after tree is chopped; initially empty / alpha 0)
   - `Collision` — invisible collision layer (tile index 1 = blocked, -1 = empty)
   - `Objects` — Tiled Object Layer for NPC spawn points, zone exits, etc.
4. **Phaser load:**
   ```js
   // Preloader.js
   this.load.tilemapTiledJSON('zone-forest', 'assets/maps/zone-forest.json');
   this.load.image('terrain',    'assets/tilesets/terrain.png');
   this.load.image('trees',      'assets/tilesets/trees.png');
   this.load.image('trunks',     'assets/tilesets/trunks.png');
   ```
5. **Layer creation (TilemapGPULayer for all layers):**
   ```js
   // ZoneScene.js create()
   const map = this.add.tilemap('zone-forest');
   const tsTerrain = map.addTilesetImage('terrain', 'terrain');
   const tsTrees   = map.addTilesetImage('trees',   'trees');
   const tsTrunks  = map.addTilesetImage('trunks',  'trunks');

   this._layerGround  = map.createLayer('Ground',      tsTerrain, 0, 0, true); // gpu:true
   this._layerDeco    = map.createLayer('Decorations', tsTerrain, 0, 0, true);
   this._layerTrees   = map.createLayer('Trees',       tsTrees,   0, 0, true);
   this._layerTrunks  = map.createLayer('TreeTrunks',  tsTrunks,  0, 0, true);
   this._layerCollide = map.createLayer('Collision',   tsTerrain, 0, 0, true);
   this._layerCollide.setVisible(false);

   // Set collision from tile property (set in Tiled)
   this._layerCollide.setCollisionByProperty({ collides: true });
   this._layerTrees.setCollisionByProperty({ collides: true });
   ```
6. **Movement collision check (no physics — manual AABB):**
   - In `LocalPlayer.js` `move()`: before applying `x += vx * delta`, check `_layerCollide.getTileAtWorldXY(newX, newY)?.properties?.collides`.

### 15-B — Trees: Chop → Stump → Respawn

**Server side (`ZoneRoom.ts` / `ResourceManager.ts`):**
- `ResourceSchema` gains `isStump: boolean` (default `false`) and `respawnAt: number` (unix ms, 0 = not scheduled).
- On `chop` message: set `resource.isStump = true`, `resource.respawnAt = Date.now() + TREE_RESPAWN_MS` (e.g. 5 min).
- A `setInterval` every 30 s scans all resources; if `isStump && Date.now() >= respawnAt` → reset: `isStump = false`, `respawnAt = 0`, restore quantity.

**Client side (`ZoneScene.js`):**
- Listen to `$(resource).listen('isStump', …)`.
- When `isStump = true`: hide the full-tree tile on `_layerTrees`, show trunk tile on `_layerTrunks` at same cell. Both layers need `generateLayerDataTexture()` after tile edits (TilemapGPULayer requirement).
- When `isStump = false` (respawn): restore tree tile, clear trunk tile, regenerate textures.

```js
// After editing a GPU layer tile:
this._layerTrees.putTileAt(-1, tileX, tileY);   // clear tree
this._layerTrees.generateLayerDataTexture();
this._layerTrunks.putTileAt(TRUNK_TILE_ID, tileX, tileY);
this._layerTrunks.generateLayerDataTexture();
```

### 15-C — Procedural Generation Readiness

Using Tiled for authored maps **does not block** procedural generation. The recommended strategy:

| Zone Type | Approach |
|---|---|
| Town hub | Hand-authored Tiled JSON (loaded from file) |
| Forest / Beach zones | Hand-authored Tiled JSON, rotated from a small pool |
| Mine floors | **Procedurally generated** — server builds a Tiled-format JSON at room creation, sends tile array via a dedicated `map-data` message to joining clients |
| Farm | Player-controlled tile grid (existing system, no Tiled needed) |

The procedural mine generator will reuse the same tileset, tile index conventions, and `collides` property that Tiled maps establish. Client rendering code is identical either way.

### Phase 15 — Files to touch
| File | Change |
|---|---|
| `assets/maps/` | NEW folder — Tiled JSON exports per zone |
| `assets/tilesets/` | NEW folder — terrain.png, trees.png, trunks.png |
| `server/src/schemas/ResourceSchema.ts` | add `isStump`, `respawnAt` |
| `server/src/managers/ZoneManager.ts` | `chopTree`, respawn sweep interval |
| `server/src/rooms/ZoneRoom.ts` | `chop` message handler |
| `client/src/game/scenes/Preloader.js` | load tilemapTiledJSON + tilesets |
| `client/src/game/scenes/ZoneScene.js` | tilemap layers, collision, stump sync |
| `client/src/game/entities/LocalPlayer.js` | tile-based AABB collision check |

### ❌ Pitfalls — Tiled / TilemapGPULayer
- ❌ Multiple tilesets on one TilemapGPULayer → ✅ one tileset per GPU layer.
- ❌ Editing GPU layer tiles without calling `generateLayerDataTexture()` → changes won't appear.
- ❌ Using `TilemapLayer` (CPU) for large maps → ✅ use `TilemapGPULayer` (pass `true` as 5th arg to `createLayer`).
- ❌ Object layers passed to `createLayer` → object layers are data only; read via `map.getObjectLayer('Objects').objects`.
- ❌ Collision detection via `Arcade Physics` → ✅ manual AABB against tile properties (no physics engine needed for top-down).

---

## Phase 16 — Farm Building (Fences & Placed Objects)

**Goal:** The farm owner can place decorative and functional objects on their farm — fences, paths, signs, torch lights — using a drag-to-place UI. Placed objects block movement and persist to the database.

### 16-A — Server Schema: `PlacedObjectSchema`

```ts
// server/src/schemas/PlacedObjectSchema.ts
export class PlacedObjectSchema extends Schema {
  @type("string")  id:      string = "";
  @type("string")  type:    string = ""; // "fence_h", "fence_v", "path_stone", "torch", "sign"
  @type("uint16")  tx:      number = 0;  // tile x
  @type("uint16")  ty:      number = 0;  // tile y
  @type("string")  ownerId: string = "";
}
```

Add `MapSchema<PlacedObjectSchema> placedObjects` to `FarmRoomState`.

### 16-B — Server: `BuildManager.ts` (NEW)

```ts
placeObject(state, ownerId, type, tx, ty): boolean
  // validate: tx/ty in farm bounds, tile not already occupied, player has materials
  // create PlacedObjectSchema, add to state.placedObjects
  // mark tile as blocked in an in-memory collision set

removeObject(state, ownerId, id): boolean
  // validate ownership, remove from state.placedObjects, unblock tile
```

### 16-C — Client: Build Mode

- `EventBus.emit('build-mode', { active: true, objectType })` toggles build overlay.
- In build mode, the Phaser scene renders a semi-transparent ghost tile following the mouse/touch position (snapped to tile grid).
- Left-click/tap sends `room.send('place-object', { type, tx, ty })`.
- Right-click / long-press sends `room.send('remove-object', { id })`.
- `FarmScene.js` renders placed objects as sprites at the correct tile positions (depth = ty, y-sorted).

### 16-D — Vue: `BuildToolbar.vue` (NEW)

- Appears at the bottom of the screen when `build-mode` is active.
- Shows a grid of placeable objects (icon + name + material cost).
- Selecting an object type sets the ghost tile in Phaser.
- "Done" button exits build mode.

### 16-E — Collision integration

Placed objects with `blocksMovement: true` (defined in a shared constant `PLACED_OBJECT_DEFS`) are added to the same tile-based collision set used by `LocalPlayer.js` movement checks (see Phase 15).

### Phase 16 — Files to touch
| File | Change |
|---|---|
| `shared/constants/items.js` | Add `PLACED_OBJECT_DEFS` (type, sprite, blocksMovement, cost) |
| `server/src/schemas/PlacedObjectSchema.ts` | NEW |
| `server/src/schemas/FarmRoomState.ts` | add `placedObjects` MapSchema |
| `server/src/managers/BuildManager.ts` | NEW — placeObject, removeObject |
| `server/src/rooms/FarmRoom.ts` | `place-object`, `remove-object` handlers |
| `client/src/game/scenes/FarmScene.js` | ghost tile, placed object sprites, collision set |
| `client/src/components/hud/BuildToolbar.vue` | NEW |

---

## Phase 17 — Character Sheet & Skill XP System

**Goal:** Four tracked skills — **Farming**, **Mining**, **Woodcutting**, **Combat** — each with their own XP and level. Global player XP/level remains (overall character progression). Every action awards appropriate skill XP. A character sheet modal displays all skills with progress bars.

### 17-A — Server Schema: `SkillsSchema`

```ts
// server/src/schemas/SkillsSchema.ts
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
```

Add `@type(SkillsSchema) skills: SkillsSchema = new SkillsSchema()` to `PlayerSchema`.

### 17-B — XP Formula

```ts
// xpForLevel(n) = 100 * n^2   (level 1→2 = 100xp, 9→10 = 8100xp)
// Max level: 50
export function xpForLevel(level: number): number {
  return 100 * level * level;
}
export function computeLevel(xp: number): number {
  let lvl = 1;
  while (lvl < 50 && xp >= xpForLevel(lvl)) lvl++;
  return lvl;
}
```

### 17-C — `XpManager.ts` (NEW)

```ts
addSkillXp(player: PlayerSchema, skill: keyof SkillsSchema, amount: number): void
  // player.skills[skill].xp += amount
  // recompute level; if level increased → broadcast 'level-up' event to room
  // also add a small fraction (amount * 0.1) to global player.xp / player.level

addGlobalXp(player: PlayerSchema, amount: number): void
  // player.xp += amount; recompute player.level
```

### 17-D — XP Awards per Action

| Action | Skill | XP |
|---|---|---|
| Till a tile | Farming | 2 |
| Water a crop | Farming | 1 |
| Harvest a crop (stage 5) | Farming | 10–20 (by crop type) |
| Chop a tree (resource depleted) | Woodcutting | 15 |
| Mine a rock (resource depleted) | Mining | 15 |
| Kill an enemy | Combat | enemy's `xpReward` field |
| Pet an animal | Farming | 1 |
| Feed an animal | Farming | 3 |

Call `XpManager.addSkillXp(player, 'farming', 10)` from the relevant Manager before returning from the action handler.

### 17-E — Client: `CharacterSheetModal.vue` (NEW)

Layout:
```
┌─────────────────────────────────┐
│  👤  PlayerName   Lv.12         │
│  ────────────────────────────── │
│  Overall XP  [████████░░] 820xp │
│                                 │
│  🌱 Farming      Lv. 8          │
│  [███████░░░░░░] 340 / 5600xp   │
│                                 │
│  ⛏️  Mining       Lv. 3          │
│  [██░░░░░░░░░░░]  80 / 900xp    │
│                                 │
│  🪓 Woodcutting  Lv. 5          │
│  [████░░░░░░░░░] 200 / 2500xp   │
│                                 │
│  ⚔️  Combat       Lv. 11         │
│  [███████████░░] 9200 / 12100xp │
└─────────────────────────────────┘
```

- Opened via `EventBus.emit('open-modal', 'character-sheet')` or pressing `C`.
- Driven by Colyseus `$(player.skills.farming).listen('xp', …)` listeners.
- Level-up: brief gold flash animation on the relevant skill row + toast notification.

### 17-F — EventBus additions
| Direction | Event | Payload |
|---|---|---|
| Server → Client (Colyseus broadcast) | `level-up` | `{ skill, newLevel }` |
| Phaser → Vue | `skill-level-up` | `{ skill, newLevel }` |

### Phase 17 — Files to touch
| File | Change |
|---|---|
| `server/src/schemas/SkillsSchema.ts` | NEW |
| `server/src/schemas/PlayerSchema.ts` | add `skills: SkillsSchema` |
| `server/src/managers/XpManager.ts` | NEW — addSkillXp, addGlobalXp, computeLevel |
| `server/src/managers/FarmManager.ts` | call XpManager on till/water/harvest |
| `server/src/managers/ZoneManager.ts` | call XpManager on chop/mine |
| `server/src/managers/CombatManager.ts` | call XpManager on kill |
| `server/src/managers/AnimalManager.ts` | call XpManager on pet/feed |
| `client/src/components/modals/CharacterSheetModal.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount CharacterSheetModal |
| `client/src/game/scenes/GameScene.js` | `C` key → open character sheet |

### ❌ Pitfalls — Skills & XP
- ❌ Adding skill XP in room message handlers directly → ✅ always delegate to `XpManager`.
- ❌ `@type("int32")` for xp/level → ✅ `uint32` for xp, `uint8` for level.
- ❌ Forgetting to persist skills to DB on room leave → ✅ `PlayerModel.save()` in `onLeave` must include nested `skills` object.
- ❌ Nested schema not initialized → ✅ assign `new SkillsSchema()` in `PlayerSchema` field initializer, not in a constructor body called after `onCreate`.

---

## Phase 18 — Animal Interaction Panel & Produces

**Goal:** Clicking an animal opens a contextual panel (like clicking a remote player). The panel offers **Pet**, **Feed**, and **Info** actions. Animals produce items (eggs, milk) on a cooldown and drop them as `FloorItem`s on the ground. Breeding is planned but flagged as future content.

### 18-A — Schema additions (`AnimalSchema`)

```ts
@type("string")  name:          string  = "";       // player-given name
@type("uint8")   happiness:     number  = 50;       // 0–100
@type("uint8")   hunger:        number  = 50;       // 0–100 (100 = starving)
@type("uint32")  nextProduceAt: number  = 0;        // unix ms
@type("boolean") canBreed:      boolean = false;    // future flag
@type("string")  ownerId:       string  = "";       // farm owner sessionId (or playerId)
```

### 18-B — Server: `AnimalManager` additions

```ts
petAnimal(state, animalId, player):
  // find animal; distance check (< 40px)
  // animal.happiness = Math.min(100, animal.happiness + 10)
  // XpManager.addSkillXp(player, 'farming', 1)
  // broadcast 'animal-petted' { animalId } for heart particle effect on client

feedAnimal(state, animalId, player):
  // check player has 'hay' in inventory (InventoryManager.removeItem)
  // animal.hunger = Math.max(0, animal.hunger - 40)
  // animal.happiness = Math.min(100, animal.happiness + 5)
  // XpManager.addSkillXp(player, 'farming', 3)

produceTick(state):
  // called by setInterval every 60s
  // for each adult animal where Date.now() >= nextProduceAt && hunger < 80:
  //   drop FloorItem of produce type at animal's position
  //   animal.nextProduceAt = Date.now() + ANIMAL_DEFS[animal.type].produceIntervalMs
  //   animal.productReady = false
```

**Produce definitions** (extend `shared/constants/animals.js`):
```js
// pig:     no produce (future: truffles)
// chicken: 'egg',   produceIntervalMs: 20 * 60 * 1000  (20 min)
// cow:     'milk',  produceIntervalMs: 30 * 60 * 1000  (30 min)
```

### 18-C — Client: Click to open panel

In `FarmScene.js`, after creating each `AnimalEntity`:
```js
entity.sprite.setInteractive();
entity.sprite.on('pointerdown', () => {
  EventBus.emit('animal-clicked', {
    animalId: schema.id,
    type:     schema.type,
    name:     schema.name,
    happiness: schema.happiness,
    hunger:    schema.hunger,
    x: entity.sprite.x,
    y: entity.sprite.y,
  });
});
```

### 18-D — Vue: `AnimalInfoModal.vue` (NEW)

Tabs: **Info** · **Actions**.

**Info tab:**
```
🐷 Biscuit   (Pig · Adult)
Happiness:  [████████░░]  80%
Hunger:     [███░░░░░░░]  30%
Next egg/milk in: 14 min
```

**Actions tab:**
```
[🤝 Pet]    [🌾 Feed (costs 1 Hay)]
```

- Buttons emit `room.send('pet-animal', { animalId })` / `room.send('feed-animal', { animalId })`.
- Disabled if player doesn't have hay (for Feed).
- Happiness/hunger bars update reactively via `$(animal).listen(…)`.

### 18-E — Produce floor drop & pick-up

- Server drops a `FloorItemSchema` at the animal's `x, y` position (same system used for enemy drops in Phase 8).
- No extra client work needed — existing floor item pick-up logic handles it.
- Add `egg` and `milk` item definitions to `shared/constants/items.js`.

### 18-F — Heart particle on pet

When Phaser receives the `animal-petted` broadcast:
```js
// In FarmScene._bindRoomEvents():
this._room.onMessage('animal-petted', ({ animalId }) => {
  const entity = this._animals.get(animalId);
  if (!entity) return;
  const emitter = this.add.particles(entity.sprite.x, entity.sprite.y - 16, 'heart', {
    speed: { min: 20, max: 60 },
    lifespan: 700,
    scale: { start: 0.8, end: 0 },
    alpha: { start: 1, end: 0 },
    quantity: 4,
    emitting: false,
  });
  emitter.explode(4);
  this.time.delayedCall(800, () => emitter.destroy());
});
```

### 18-G — Breeding (future flag, not implemented now)

- `AnimalSchema.canBreed` is added to the schema now (low cost) so it's ready.
- Implementation planned as Phase 19: two happy, fed adults of same type → produce one baby after a gestation timer.
- Do NOT implement logic in Phase 18 — only add the schema field.

### Phase 18 — Files to touch
| File | Change |
|---|---|
| `shared/constants/animals.js` | add `produceItemId`, `produceIntervalMs` per adult def |
| `shared/constants/items.js` | add `egg`, `milk`, `hay` item definitions |
| `server/src/schemas/AnimalSchema.ts` | add `name`, `happiness`, `hunger`, `nextProduceAt`, `canBreed`, `ownerId` |
| `server/src/managers/AnimalManager.ts` | `petAnimal`, `feedAnimal`, `produceTick` |
| `server/src/rooms/FarmRoom.ts` | `pet-animal`, `feed-animal` handlers; `produceTick` interval |
| `client/src/game/entities/AnimalEntity.js` | setInteractive, pointerdown → EventBus |
| `client/src/game/scenes/FarmScene.js` | `animal-petted` particle handler |
| `client/src/components/modals/AnimalInfoModal.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount AnimalInfoModal |

### ❌ Pitfalls — Animals
- ❌ Proximity check skipped → ✅ always validate distance server-side (< 40px).
- ❌ Produce drop while animal is a baby → ✅ `ANIMAL_DEFS[type].produceItemId` is undefined for babies; guard with `if (!def.produceItemId) return`.
- ❌ `nextProduceAt` stored as `uint32` overflows after year 2038 → ✅ store as a **delta in seconds** (`uint32` offset from last produce, not absolute timestamp), or use `float64` if schema allows. Simplest fix: store `nextProduceAt` as relative seconds remaining (`uint16`, max ~18 hours).
- ❌ Happiness/hunger decaying to negatives → ✅ clamp with `Math.max(0, …)` / `Math.min(100, …)`.

---

## Phase 19 — Weather System

**Goal:** Rain, storms, and sunshine vary day-to-day, affecting gameplay in meaningful ways. Rain waters all tilled crops automatically (no watering can needed), slows player movement slightly, and visually overlays a rain particle curtain + desaturated camera tint. A storm variant adds lightning flashes. Snow (winter-only, Phase 20) blankets the tilemap with a white overlay.

### 19-A — Server: Weather State

- `DayNightManager` gains a `currentWeather: string` field (`'sunny' | 'cloudy' | 'rain' | 'storm' | 'snow'`).
- Weather is **rolled once per in-game day** at day transition using a weighted random table:
  ```ts
  const WEATHER_TABLE = [
    { w: 'sunny',  weight: 40 },
    { w: 'cloudy', weight: 25 },
    { w: 'rain',   weight: 20 },
    { w: 'storm',  weight: 10 },
    { w: 'snow',   weight: 5  }, // suppressed outside winter (Phase 20)
  ];
  ```
- Broadcast alongside `day-night`: `{ timeOfDay, day, weather }`.

### 19-B — Gameplay effects (server-side)

| Weather | Effect |
|---|---|
| `rain` / `storm` | `FarmManager.waterTick`: auto-water all tilled+cropped tiles once per rain-day |
| `storm` | Crop growth speed ×0.5 for the day (storm damage — add `growthModifier` to FarmRoomState) |
| `sunny` | Crop growth speed ×1.2 |
| `snow` | Player `maxEnergy` reduced by 15 for the day |

### 19-C — Client: `WeatherSystem.js` (NEW)

`client/src/game/WeatherSystem.js` — budget: 100 lines.

**Rain:**
```js
// Particle emitter — angled rain streaks
const rain = this.add.particles(0, -10, 'raindrop', {
  x: { min: -50, max: gameWidth + 50 },
  speedY: { min: 300, max: 500 },
  speedX: { min: -30, max: -10 },
  lifespan: 1200,
  scale: { start: 0.6, end: 0.3 },
  alpha: { start: 0.6, end: 0 },
  quantity: 4,
  frequency: 30,
  scrollFactor: 0,
  depth: 9996,
  blendMode: Phaser.BlendModes.ADD,
});
// 'raindrop' = a 1×6 white pixel texture
```

**Camera tint for weather:**
- `rain` / `storm`: `ColorMatrix` desaturate by 0.4, slight blue tint.
- `storm`: add a subtle `Blur` filter on the external camera filter list during storm (read `filters-and-postfx/SKILL.md`).
- `sunny`: warm yellow tint nudge at noon.

**Lightning flash (storm only):**
```js
// Random flash via camera fadeIn/fadeOut in quick succession
scheduleLightning() {
  const delay = Phaser.Math.Between(3000, 12000);
  this.scene.time.delayedCall(delay, () => {
    this.scene.cameras.main.flash(120, 220, 230, 255); // white-blue flash
    this.scene.time.delayedCall(200, () => this.scheduleFlicker());
    this.scheduleFlicker();
    this.scheduleFlicker();
    this.scheduleFlicker();
    this.scheduleFlicker();
    this.scheduleFlicker();
  });
}
scheduleFlicker() { this.scene.time.delayedCall(Phaser.Math.Between(4000, 15000), () => this.scheduleFlicker()); }
```

**Snow overlay:** A full-screen `Graphics` rectangle (depth 9995, scrollFactor 0) with `alpha: 0.15` + slow-falling white `particles`.

### 19-D — Vue: Weather icon in `TopMenu.vue`

Tiny icon next to clock: ☀️ / ⛅ / 🌧️ / ⛈️ / ❄️. Driven by `day-night-tick` payload's `weather` field.

### Phase 19 — Files to touch
| File | Change |
|---|---|
| `server/src/managers/DayNightManager.ts` | `currentWeather`, daily roll, include in broadcast |
| `server/src/managers/FarmManager.ts` | auto-water on rain, `growthModifier` from weather |
| `server/src/schemas/FarmRoomState.ts` | `growthModifier: float32` |
| `client/src/game/WeatherSystem.js` | NEW |
| `client/src/game/DayNightSystem.js` | pass weather to WeatherSystem |
| `client/src/game/scenes/GameScene.js` | create WeatherSystem |
| `client/src/game/scenes/FarmScene.js` | create WeatherSystem |
| `client/src/game/scenes/ZoneScene.js` | create WeatherSystem |
| `client/src/components/hud/TopMenu.vue` | weather icon |

### ❌ Pitfalls — Weather
- ❌ Running a rain emitter when scene is inactive → ✅ `rain.setEmitting(false)` in scene `shutdown`; re-enable in `create`.
- ❌ Updating camera ColorMatrix inside a Phaser particle callback → ✅ update in `update()` or on `day-night` message receipt only.
- ❌ Weather affecting crops in ZoneRoom (no crops there) → ✅ auto-water only runs in `FarmRoom`.

---

## Phase 20 — Seasons

**Goal:** Four seasons — Spring, Summer, Autumn, Winter — each lasting **7 in-game days** (7 real hours). Each season restricts which crops can grow, shifts the ambient palette, and changes tilemap tile tints. Snow falls in Winter (Phase 19 WeatherSystem). A visible **Season + Day** display keeps players oriented.

### 20-A — Server: Season State

```ts
// Derived from global day counter; no extra storage needed.
const DAYS_PER_SEASON = 7;
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export function getSeason(day: number): Season {
  const seasons: Season[] = ['spring', 'summer', 'autumn', 'winter'];
  return seasons[Math.floor(day / DAYS_PER_SEASON) % 4];
}
export function getDayOfSeason(day: number): number {
  return (day % DAYS_PER_SEASON) + 1; // 1-indexed
}
```

Include `{ season, dayOfSeason }` in the `day-night` broadcast payload.

### 20-B — Crop Season Restrictions

Add `seasons: string[]` to each crop definition in `shared/constants/crops.js`:
```js
{ id: 'parsnip',    seasons: ['spring'] },
{ id: 'melon',      seasons: ['summer'] },
{ id: 'pumpkin',    seasons: ['autumn'] },
{ id: 'wheat',      seasons: ['spring', 'summer', 'autumn'] },
// Nothing grows in winter — no planting allowed
```

`FarmManager.plant()`: reject if `!cropDef.seasons.includes(currentSeason)`.

Crops not harvested by season end **wither** at day transition: set `growthStage = 0`, `cropId = ''` (server-side purge loop in `FarmRoom`).

### 20-C — Client: Seasonal Palette

`DayNightSystem.js` receives `season` and applies a second-layer `ColorMatrix` nudge:

| Season | Palette nudge |
|---|---|
| Spring | Slight green boost (`cm.saturate(0.15)`) |
| Summer | Warm brightness (`cm.brightness(1.05)`, soft yellow) |
| Autumn | Orange tint, slight desaturate |
| Winter | Heavy desaturate (`cm.saturate(-0.5)`), blue tint |

> Chain both the time-of-day ColorMatrix and the season ColorMatrix on `camera.filters.internal` (add two separate ColorMatrix controllers; Phaser processes them sequentially).

### 20-D — Vue: Season HUD

`TopMenu.vue` shows: `🌸 Spring · Day 3 / 7`. Clicking opens a tooltip with crop season restrictions summary.

### Phase 20 — Files to touch
| File | Change |
|---|---|
| `server/src/managers/DayNightManager.ts` | `getSeason()`, `getDayOfSeason()`, include in broadcast |
| `server/src/managers/FarmManager.ts` | season planting guard, wither sweep on season end |
| `shared/constants/crops.js` | add `seasons` array per crop |
| `client/src/game/DayNightSystem.js` | second ColorMatrix for season palette |
| `client/src/components/hud/TopMenu.vue` | season + day display |

---

## Phase 21 — Fishing Minigame

**Goal:** A new **Fishing** skill. Players equip the fishing rod (new tool), walk to a water tile, and press `Space` / action button to cast. A simple vertical bar-timing minigame runs in a Vue overlay. Success → random fish item dropped into inventory.

### 21-A — Tool & Items

- Add `fishing_rod` to `shared/constants/items.js` (tool, no stack).
- Add fish items: `fish_common`, `fish_rare`, `fish_legendary` (food items; eating restores energy).
- Starter kit: give players one `fishing_rod`.

### 21-B — Fishing Zones

Mark water tiles in Tiled with custom property `fishable: true`. Client checks adjacent tiles before allowing cast.

In `ZoneRoom` and `GameScene`: `'cast-line'` message handler checks the player is within 1 tile of a `fishable` tile, then broadcasts `'fishing-start'` back to that client with a `difficulty` value (0–1, based on zone type — harder in mine lake, easier in town pond).

### 21-C — Vue: `FishingMinigame.vue` (NEW)

A vertically-scrolling bar with a moving "fish" indicator and a shrinking "catch zone" window:

```
┌──────┐
│  ▓▓  │ ← catch zone (green bar, shrinks over time)
│  ▓▓  │
│  ●   │ ← fish indicator (bounces up/down, speed = difficulty)
│      │
│      │
└──────┘
 [SPACE / tap to reel]
```

- Timing: 5-second window. Player presses Space / taps while the fish indicator is inside the catch zone.
- Hit → `room.send('reel-in', { success: true })` → server picks random fish weighted by zone/skill level.
- Miss → `room.send('reel-in', { success: false })` → fish escapes, 3-second cooldown.
- Skill level affects catch zone height (higher Fishing level = larger target).

### 21-D — Server: Fishing handler

```ts
// ZoneRoom / MyRoom:
onMessage('reel-in', (client, { success }) => {
  if (!success) return;
  const player = state.players.get(client.sessionId);
  const fishItems = ['fish_common', 'fish_common', 'fish_rare', 'fish_legendary'];
  const weights  = [60, 25, 12, 3]; // %
  const fishType = weightedRandom(fishItems, weights);
  InventoryManager.addItem(player, fishType, 1);
  XpManager.addSkillXp(player, 'fishing', 8 + player.skills.fishing.level);
});
```

Add `fishing: SkillSchema` to `SkillsSchema` — **update Phase 17 schema accordingly**.

### 21-E — EventBus additions
| Direction | Event | Payload |
|---|---|---|
| Phaser → Vue | `fishing-start` | `{ difficulty: number }` |
| Vue → Phaser | `fishing-done` | — (to re-enable player movement) |

### Phase 21 — Files to touch
| File | Change |
|---|---|
| `shared/constants/items.js` | `fishing_rod`, `fish_common`, `fish_rare`, `fish_legendary` |
| `server/src/schemas/SkillsSchema.ts` | add `fishing: SkillSchema` |
| `server/src/rooms/ZoneRoom.ts` / `MyRoom.ts` | `cast-line`, `reel-in` handlers |
| `server/src/managers/XpManager.ts` | fishing xp award |
| `client/src/game/scenes/GameScene.js` | water tile check, cast on Space near water |
| `client/src/components/modals/FishingMinigame.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount FishingMinigame |

---

## Phase 22 — Dynamic Torch Lighting at Night

**Goal:** At night (or in the mine), the world goes nearly dark (strong night overlay). Placed torches and the player's lantern punch circular light halos through the darkness using a `FilterMask` technique — a dark full-screen overlay with masked holes. This creates dramatic, atmospheric lighting without a full lighting engine.

### 22-A — Technique: Dark Overlay + FilterMask Punch-Through

Phaser 4 replaces `BitmapMask` with `FilterMask` (via the filters system). Strategy:

1. A full-screen `Graphics` rectangle (depth 9990, scrollFactor 0, alpha driven by `timeOfDay` — 0 at noon, 0.85 at midnight).
2. For each light source (torch, lantern, campfire) create a radial gradient sprite (a pre-baked `RadialGradient` texture, white-to-transparent circle) and add it as a `FilterMask` punch-through on the overlay.
3. Torches placed via Phase 16's build system automatically register as light sources.
4. The local player always carries a dim lantern (smaller radius, flickering).

```js
// DynamicLightingSystem.js (NEW, budget 120 lines)
// Read filters-and-postfx/SKILL.md before implementing.

// Create overlay
this._overlay = scene.add.graphics();
this._overlay.fillStyle(0x000020, 1);
this._overlay.fillRect(0, 0, gameWidth, gameHeight);
this._overlay.setScrollFactor(0).setDepth(9990);
this._overlay.enableFilters();

// Per light source: add a FilterMask with a gradient texture
addLight(x, y, radius, flickerHz = 0) {
  const mask = scene.add.image(x, y, 'light-gradient').setDisplaySize(radius*2, radius*2);
  const filterMask = this._overlay.filters.internal.addMask(mask, true); // true = invert
  if (flickerHz > 0) {
    scene.tweens.add({
      targets: mask, alpha: { min: 0.6, max: 1 },
      duration: 1000 / flickerHz, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });
  }
  return { mask, filterMask };
}
```

> `'light-gradient'` is a pre-generated radial gradient texture: white (alpha 1.0) at center → transparent at edge. Generate it at preload using a `Graphics` → `generateTexture('light-gradient', 128, 128)`.

### 22-B — Light Source Types

| Source | Radius | Flicker | Added when |
|---|---|---|---|
| Player lantern | 80px | 2 Hz | Always at night |
| Torch (placed) | 120px | 3 Hz | Phase 16 object `torch` |
| Campfire | 160px | 1.5 Hz | Placed object |
| Mine cart lantern | 60px | 0 Hz | Mine zone only |
| Firefly particle | 20px | 5 Hz | Forest zone night ambient |

### 22-C — Overlay alpha driven by DayNightSystem

```js
// DayNightSystem.js update():
const night = computeNightAlpha(timeOfDay); // 0 at day, 0.85 at midnight
this._lightingSystem?.setOverlayAlpha(night);
```

### 22-D — Mine zones: permanent darkness

Mine `ZoneRoom`s broadcast `timeOfDay = 0` override (always night) and force overlay alpha to `0.92`. Players must place torches or use their lantern to navigate.

### Phase 22 — Files to touch
| File | Change |
|---|---|
| `client/src/game/DynamicLightingSystem.js` | NEW |
| `client/src/game/DayNightSystem.js` | drive overlay alpha, integrate DynamicLightingSystem |
| `client/src/game/scenes/GameScene.js` | create DynamicLightingSystem, register player lantern |
| `client/src/game/scenes/FarmScene.js` | register placed torch lights |
| `client/src/game/scenes/ZoneScene.js` | register torch lights, mine permanent dark |
| `client/src/game/scenes/Preloader.js` | generate `light-gradient` texture |
| `shared/constants/items.js` | `torch` placed object → `emitsLight: true, lightRadius: 120` |

### ❌ Pitfalls — Lighting
- ❌ One `addMask` per frame → ✅ create light masks once, just update `x`/`y` of the mask image each frame for moving sources.
- ❌ FilterMask on a `ScrollFactor(0)` overlay using world coords → ✅ convert world position to screen space before setting mask image position: `screenX = worldX - camera.scrollX`, accounting for camera zoom.
- ❌ Too many active FilterMasks → performance degrades. ✅ Cap at 12 simultaneous light sources per scene; recycle with an object pool.
- ❌ Mine zone receiving real `timeOfDay` from server → ✅ ZoneRoom broadcasts `timeOfDay = 0` unconditionally for `type === 'mines'` rooms.

---

## Phase 23 — NPC Villagers & Simple Quest System

**Goal:** The town hub has 4–6 persistent NPC villagers with dialogue and 3 quest types: **Gather** (bring X of item Y), **Craft** (Phase 24 dependency), **Deliver** (take item from A to B). Completing quests awards gold, XP, and skill XP. Quest state is per-player and persists to DB.

### 23-A — NPC Definitions (`shared/constants/npcs.js`)

```js
export const NPC_DEFS = {
  farmer_eli: {
    name: 'Eli',
    sprite: 'npc_eli',
    tileX: 18, tileY: 12,
    dialogue: ['Need fresh crops for the festival!', 'The harvest moon is near...'],
    quests: ['gather_carrots', 'gather_wheat'],
  },
  blacksmith_vera: {
    name: 'Vera',
    sprite: 'npc_vera',
    tileX: 32, tileY: 8,
    dialogue: ['My forge needs fuel.', 'Bring me iron ore.'],
    quests: ['gather_iron', 'craft_sword'],
  },
  // ...
};
```

### 23-B — Quest Definitions (`shared/constants/quests.js`)

```js
export const QUEST_DEFS = {
  gather_carrots: {
    type: 'gather',
    label: 'Carrot Harvest',
    description: 'Bring Eli 5 carrots.',
    require: { itemId: 'carrot', qty: 5 },
    reward:  { gold: 80, skillXp: { farming: 50 } },
  },
  gather_iron: {
    type: 'gather',
    label: 'Iron for the Forge',
    description: 'Mine 8 iron ore for Vera.',
    require: { itemId: 'iron_ore', qty: 8 },
    reward:  { gold: 120, skillXp: { mining: 80 } },
  },
};
```

### 23-C — Server: `QuestManager.ts` (NEW)

```ts
acceptQuest(player, questId): boolean
  // guard: quest not already active or completed
  // add questId to player.activeQuests (new MapSchema field)

completeQuest(player, questId, inventory): boolean
  // check player has required items
  // remove items from inventory, award gold + xp
  // move questId from activeQuests → completedQuests
```

Add `activeQuests: MapSchema<QuestProgressSchema>` and `completedQuests: SetSchema<string>` to `PlayerSchema`.

### 23-D — Client: NPC Entity & Dialogue Modal

- `NpcEntity.js` (NEW): static sprite at fixed tile position, bobbing name tag above head (tween `y` ±2px, infinite yoyo).
- Click → `EventBus.emit('npc-clicked', { npcId, x, y })`.
- `NpcDialogueModal.vue` (NEW): shows NPC portrait, dialogue line (typewriter tween on a `<p>` tag), and **Available Quests** list below. Selecting a quest sends `room.send('accept-quest', { questId })`. If player already has an active quest for this NPC with all items in inventory: shows **Turn In** button → `room.send('complete-quest', { questId })`.

### 23-E — Quest HUD: `QuestTracker.vue` (NEW)

A minimal panel (top-right, collapsible) showing active quests:
```
📋 Active Quests
• Carrot Harvest  3 / 5 🥕
• Iron for Forge  2 / 8 🪨
```

Progress updated reactively via inventory state changes.

### Phase 23 — Files to touch
| File | Change |
|---|---|
| `shared/constants/npcs.js` | NEW |
| `shared/constants/quests.js` | NEW |
| `server/src/schemas/QuestProgressSchema.ts` | NEW — `questId`, `progress: uint16` |
| `server/src/schemas/PlayerSchema.ts` | `activeQuests`, `completedQuests` |
| `server/src/managers/QuestManager.ts` | NEW |
| `server/src/rooms/MyRoom.ts` | `accept-quest`, `complete-quest` handlers |
| `client/src/game/entities/NpcEntity.js` | NEW |
| `client/src/game/scenes/GameScene.js` | spawn NPC entities from NPC_DEFS |
| `client/src/components/modals/NpcDialogueModal.vue` | NEW |
| `client/src/components/hud/QuestTracker.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount both |

---

## Phase 24 — Crafting System

**Goal:** Players craft items at a workbench (placed object from Phase 16). A recipe book shows available recipes. Crafting consumes ingredients from inventory and produces result items. A `Crafting` skill XP is earned per craft.

### 24-A — Recipe Definitions (`shared/constants/recipes.js`)

```js
export const RECIPES = {
  fence_post: {
    label: 'Fence Post',
    ingredients: [{ itemId: 'wood', qty: 2 }],
    result:      { itemId: 'fence_h', qty: 1 },
    skillXp:     { farming: 5 },
    requiresWorkbench: false, // can craft in field
  },
  iron_sword: {
    label: 'Iron Sword',
    ingredients: [{ itemId: 'iron_ore', qty: 3 }, { itemId: 'wood', qty: 1 }],
    result:      { itemId: 'iron_sword', qty: 1 },
    skillXp:     { combat: 20 },
    requiresWorkbench: true,
  },
  cooked_fish: {
    label: 'Cooked Fish',
    ingredients: [{ itemId: 'fish_common', qty: 1 }, { itemId: 'wood', qty: 1 }],
    result:      { itemId: 'cooked_fish', qty: 1 },
    skillXp:     { farming: 3 },
    requiresWorkbench: false,
  },
};
```

### 24-B — Server: `CraftingManager.ts` (NEW)

```ts
craft(player, recipeId, nearWorkbench: boolean): boolean
  // validate: recipe exists, nearWorkbench check if required
  // validate all ingredients present in inventory
  // removeItem for each ingredient, addItem for result
  // XpManager.addSkillXp per recipe.skillXp
```

### 24-C — Vue: `CraftingModal.vue` (NEW)

Three columns layout (Stardew-inspired):
```
┌──────────────────────────────────────────────┐
│  🔨 Crafting                                  │
│  ┌─────────┬──────────────────┬────────────┐ │
│  │ Recipes │   Ingredients    │   Result   │ │
│  │ [list]  │ • 2× Wood  ✓    │ Fence Post │ │
│  │         │                  │  [CRAFT]   │ │
│  └─────────┴──────────────────┴────────────┘ │
└──────────────────────────────────────────────┘
```

- Recipes with unmet ingredients shown greyed out.
- Animated crafting progress bar (0.8s tween) on craft.
- Opens via: standing next to workbench + `E`, or clicking workbench placed-object, or from inventory `[Craft]` button.

### 24-D — Quick-craft (no workbench)

Items with `requiresWorkbench: false` can be crafted from the **inventory screen** directly via a small `[+]` button next to eligible items. Emits `room.send('craft', { recipeId })` with player position checked server-side.

### Phase 24 — Files to touch
| File | Change |
|---|---|
| `shared/constants/recipes.js` | NEW |
| `server/src/managers/CraftingManager.ts` | NEW |
| `server/src/rooms/MyRoom.ts` / `FarmRoom.ts` | `craft` message handler |
| `client/src/components/modals/CraftingModal.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount CraftingModal |
| `client/src/game/scenes/FarmScene.js` / `GameScene.js` | workbench proximity → open crafting |

---

## 🗂️ Updated Checklist

- [x] Phase 0–13 — (see `new_plan.md`)
- [x] Phase 14 — Global Day/Night Cycle (1 real hour = 1 game day, server-authoritative)
- [ ] Phase 15 — Tiled Map Pipeline (TilemapGPULayer, collision tiles, tree stump/respawn)
- [ ] Phase 16 — Farm Building (fences, paths, placed objects, build mode UI)
- [x] Phase 17 — Character Sheet & Skill XP (Farming / Mining / Woodcutting / Combat) — core shipped; tool tiers still open
- [ ] Phase 18 — Animal Interaction Panel & Produces (pet/feed/info, egg/milk floor drops)
- [x] Phase 19 — Weather System (rain auto-waters crops, storm growth mod, visual particles; living-world juice + crossfade; snow deferred to seasons)
- [ ] Phase 20 — Seasons (4 × 7-day seasons, crop restrictions, seasonal palette, wither on season end)
- [ ] Phase 21 — Fishing Minigame (Fishing skill, water tiles, bar-timing Vue overlay, weighted fish loot)
- [ ] Phase 22 — Dynamic Torch Lighting (dark overlay + FilterMask punch-through, torches, lantern, mine darkness)
- [ ] Phase 23 — NPC Villagers & Quests (4-6 town NPCs, Gather/Deliver/Craft quests, quest tracker HUD)
- [ ] Phase 24 — Crafting System (recipe book, workbench placed object, CraftingModal, quick-craft from inventory)

---

## 🔌 EventBus Contract (additions from this plan)

| Direction | Event | Payload | Added in |
|---|---|---|---|
| Phaser → Vue | `day-night-tick` | `{ timeOfDay, day, weather, season, dayOfSeason, label }` | Phase 14 / 19 / 20 |
| Phaser → Vue | `animal-clicked` | `{ animalId, type, name, happiness, hunger, x, y }` | Phase 18 |
| Phaser → Vue | `skill-level-up` | `{ skill, newLevel }` | Phase 17 |
| Phaser → Vue | `fishing-start` | `{ difficulty: number }` | Phase 21 |
| Phaser → Vue | `npc-clicked` | `{ npcId, x, y }` | Phase 23 |
| Vue → Phaser | `build-mode` | `{ active, objectType? }` | Phase 16 |
| Vue → Phaser | `fishing-done` | — | Phase 21 |

---

## 📐 Schema Budget Summary (all additions)

| Schema | New fields |
|---|---|
| `PlayerSchema` | `skills: SkillsSchema`, `activeQuests: MapSchema<QuestProgressSchema>`, `completedQuests: SetSchema<string>` |
| `SkillsSchema` (NEW) | `farming`, `mining`, `woodcutting`, `combat`, `fishing` (each `SkillSchema`) |
| `SkillSchema` (NEW) | `xp: uint32`, `level: uint8` |
| `AnimalSchema` | `name`, `happiness`, `hunger`, `nextProduceAt`, `canBreed`, `ownerId` |
| `ResourceSchema` | `isStump: boolean`, `respawnAt: uint32` |
| `PlacedObjectSchema` (NEW) | `id`, `type`, `tx`, `ty`, `ownerId` |
| `FarmRoomState` | `placedObjects: MapSchema<PlacedObjectSchema>`, `growthModifier: float32` |
| `QuestProgressSchema` (NEW) | `questId: string`, `progress: uint16` |

