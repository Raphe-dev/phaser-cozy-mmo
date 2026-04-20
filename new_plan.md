# 🌱 Cozzymmo — MMORPG Farming Game · Master Plan (v2)

> **Ground rules:**
> - Work **one phase at a time**. Output _"Phase X done — ready for Phase Y?"_ then stop.
> - Read relevant `/skills` files **before** writing any Phaser 4 code.
> - **Never guess** Phaser 4 APIs — check the skill files or the source.
> - Keep every file **small and single-responsibility**.

---

## 🤖 AI Execution Guide

Read this section in full before starting any phase. These rules exist because of real bugs already hit in this project.

### File budgets
| File type | Max lines |
|---|-----------|
| Phaser Scene (`.js`) | 300       |
| Entity class (`.js`) | 300       |
| Vue component (`.vue`) | 300       |
| Server Room (`.ts`) | 300       |
| Manager (`.ts`) | 300       |
| Schema (`.ts`) | 200       |

If a file would exceed its budget, **split it** before writing it (e.g. move input handling to `PlayerInput.js`, move network sync to `PlayerSync.js`).

---

### ✅ Done criteria (use for every phase)
A phase is complete when ALL of the following are true:
1. `npm run dev` in `client/` starts with zero errors in the terminal
2. `npm start` in `server/` starts with zero errors in the terminal
3. The specific feature described in the phase is visually working in the browser
4. No `console.error` fires on normal usage
5. No `// TODO` left in any file created during the phase

---

### ❌ Known pitfalls — DO NOT do these

#### Phaser 4 (already burned once)
- ❌ `import Phaser from 'phaser'` → ✅ `import * as Phaser from 'phaser'` (no default export)
- ❌ `scene.physics.add.*` for top-down movement → ✅ manual `x += vx * delta` (no physics needed)
- ❌ `sprite.setPostPipeline()` / `preFX` / `postFX` → ✅ `sprite.filters.internal` / `filters.external`
- ❌ `new Phaser.BitmapMask()` → ✅ `new Phaser.FilterMask()`
- ❌ `Phaser.Math.Vector2` called as `new Phaser.Point()` → ✅ `new Phaser.Math.Vector2()`
- ❌ Checking `Phaser.VERSION` for `"3."` — this is v4, APIs differ; always check `/skills`
- ❌ Using `TilemapLayer` — use `TilemapGPULayer` in v4
- ❌ Forgetting `render: { pixelArt: true, antialias: false }` in GameConfig

#### Colyseus SDK 0.17.x (already burned once)
- ❌ `room.state.listen('prop', cb)` → ✅ `const $ = getStateCallbacks(room); $(room.state).listen('prop', cb)`
- ❌ `import { getStateCallbacks } from '@colyseus/schema'` → ✅ `import { getStateCallbacks } from '@colyseus/sdk'`
- ❌ Leaving a room when navigating scenes → ✅ always call `room.leave()` in scene `shutdown` / `destroy`
- ❌ Sending messages every frame → ✅ throttle with a cooldown (e.g. 100ms for movement)
- ❌ Mutating `room.state` on the client → ✅ state is read-only; send a message, let server mutate

#### Vue + Phaser overlay
- ❌ Setting `pointer-events: auto` on `GameOverlay.vue` root → ✅ root stays `pointer-events: none`; only interactive children get `pointer-events: auto`
- ❌ Calling `document.querySelector` or DOM methods inside a Phaser scene → ✅ emit on EventBus, let Vue handle the DOM
- ❌ Importing Vue components inside Phaser scenes → ✅ Phaser and Vue are completely decoupled via EventBus

#### Server / Colyseus schemas
- ❌ Importing Mongoose models inside a Schema class → ✅ schemas are pure data; DB calls belong in Managers
- ❌ `@type("int32")` for small counters → ✅ use `"uint8"` / `"uint16"` to save bandwidth
- ❌ Skipping server-side validation (proximity, inventory check) → ✅ validate **everything** in the room message handler before mutating state
- ❌ Calling `this.state = new XState()` after `onCreate` → ✅ assign state in `onCreate` or the schema constructor

#### Colyseus 0.17 MapSchema callbacks (already burned — do NOT forget)
- ❌ Relying solely on `$(map).onRemove(cb)` → **onRemove is unreliable in 0.17**. ✅ Always add a reconciliation sweep inside `room.onStateChange`.
- ❌ Relying solely on `$(map).onAdd(cb)` for initial-state entities → **onAdd does NOT retroactively fire**. ✅ Always follow with `map.forEach(cb)` + `onStateChange` fallback.
- ❌ Putting scene-joining logic in an `async create()` without a stale-join guard → use `_joinId` counter pattern.
- ❌ Calling `joinRoom()` concurrently without dedup → use `_pending` map in `ColyseusService`.

#### Inventory vs. Combat separation (already burned — do NOT forget)
- ❌ Adding inventory helpers to `CombatManager` → ✅ All inventory operations belong in `InventoryManager`.
- ❌ Calling `CombatManager.addItem / removeItem / applyStarterInventory` anywhere → ✅ always go through `InventoryManager.*`.

#### Cross-room inventory persistence
- Every room's `onJoin`: `await InventoryManager.applyInventory(player, options)` before `state.players.set(...)`.
- Every room's `onLeave`: fire-and-forget `InventoryManager.saveToDb(...)` — do NOT await.
- Every scene's `_onChangeRoom`: call `colyseusService.leaveRoom(...)` BEFORE `scene.start`.

#### `_bindState` local-player catch-up (already burned — do NOT forget)
- ❌ Using only `$(room.state.players).onAdd(processPlayer)` → **`onAdd` does not retroactively fire**.
- ✅ Always use the **triple catch-up pattern**: `onAdd` + sync `forEach` + `onStateChange` fallback, guarded by `trackedSessions`.

#### Scene lifecycle (already burned — do NOT forget)
- ❌ Not setting `this._active = false` in `shutdown()`.
- ❌ Not resetting `this._room = null` at the top of `create()`.
- ❌ Not guarding `update()` with `this._active`.
- ❌ Emitting `current-scene-ready` unconditionally after `await joinRoom(...)`.

#### FarmScene / tool interactions
- ❌ Putting harvest check inside `default:` of tool switch → ✅ Always check harvestable **before** the tool switch so harvest takes priority.
- ❌ Harvest threshold is `growthStage === 4` (old) → ✅ Harvest threshold is now `growthStage === 5` (6-stage system).

#### Crops — 6-stage layout (CRITICAL — old plan had 5 stages, now fixed)
- ❌ `frame = cropTypeIndex * 5 + growthStage` (old, wrong) → ✅ `frame = cropTypeIndex * 6 + growthStage`
- ❌ `GROWTH_STAGES.HARVEST = 4` → ✅ `GROWTH_STAGES.HARVEST = 5`
- `crops.png` is **96×592** → 6 cols (growth stages 0–5) × 37 rows (crop types). Row = crop type index. Column = growth stage.

#### TypeScript / JavaScript split
- ❌ Adding `.ts` extension or type annotations to any file under `client/src/` → client is **plain JavaScript**
- ❌ Adding `import type` or `interface` to shared constants files → pure JS only
- ❌ Using `enum` in shared constants → ✅ use plain objects

#### Player identity / session storage
- ❌ Using `localStorage` for per-tab username → ✅ Use `sessionStorage` (per-tab isolation).

---

### 🔁 Proven patterns (copy-paste these)

#### Colyseus state listener (client JS)
```js
import { getStateCallbacks } from '@colyseus/sdk';
const $ = getStateCallbacks(room);
$(room.state).listen('playerCount', (value) => { playerCount.value = value; });
```

#### Throttled network send
```js
this._moveCooldown = (this._moveCooldown || 0) + delta;
if (this._moveCooldown >= 100) {
  this._moveCooldown = 0;
  room.send('move', { x: this.container.x, y: this.container.y });
}
```

#### Floating damage number (Phaser)
```js
showDamage(scene, x, y, amount) {
  const txt = scene.add.text(x, y - 8, `-${amount}`, { fontSize: '8px', color: '#ff4444' }).setDepth(999);
  scene.tweens.add({ targets: txt, y: y - 24, alpha: 0, duration: 600, onComplete: () => txt.destroy() });
}
```

#### Vue modal open/close pattern
```vue
<div :class="open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'"
  class="fixed inset-0 transition-opacity duration-150 z-20">
```

#### Ghost-player reconciliation (always include in onStateChange)
```js
for (const sid of [...this._remotePlayers.keys()]) {
  if (!state.players?.has(sid)) {
    const rp = this._remotePlayers.get(sid);
    if (rp) rp.destroy();
    this._remotePlayers.delete(sid);
    trackedSessions.delete(sid);
  }
}
```

#### Entity initial-state catch-up
```js
$(room.state.enemies).onAdd(addEnemy);
room.state.enemies?.forEach(addEnemy);       // sync catch-up
room.onStateChange((state) => {              // timing fallback
  if (!this._active) return;
  state.enemies?.forEach(addEnemy);
});
// addEnemy must guard: if (this._enemies.has(key)) return;
```

#### Stale async-join guard (every async create())
```js
async create() {
  this._active = true;
  this._joinId = (this._joinId || 0) + 1;
  const myJoinId = this._joinId;
  try {
    this._room = await colyseusService.joinRoom(...);
    if (myJoinId !== this._joinId || !this._active) return;
    this._bindState(this._room);
    if (this._active) EventBus.emit('current-scene-ready', this);
  } catch (err) {
    if (!String(err?.message).includes('Abandoned')) console.error('[Scene] join error:', err);
  }
}
```

#### Harvest-first priority in FarmScene tile actions
```js
_sendTileAction(tx, ty) {
  const tile = this._room.state?.tiles?.get(`${tx},${ty}`);
  if (tile?.growthStage === 5) {            // ← stage 5 = HARVEST (6-stage system)
    this._room.send('harvest', { x: tx, y: ty });
    return;
  }
  switch (this._activeTool) { /* … */ }
}
```

#### Local-player triple catch-up in `_bindState`
```js
const trackedSessions = new Set();
const processPlayer = (ps, sessionId) => {
  if (!this._active || trackedSessions.has(sessionId)) return;
  trackedSessions.add(sessionId);
  if (sessionId === room.sessionId) {
    EventBus.lastRoomReady = { room, sessionId, sceneKey: 'Scene' };
    EventBus.emit('room-ready', EventBus.lastRoomReady);
    // emit player-stats, listen to hp/energy/gold/xp/level …
    return;
  }
  // remote player setup …
};
$(room.state.players).onAdd(processPlayer);
room.state.players?.forEach(processPlayer);
room.onStateChange((state) => {
  if (!this._active) return;
  state.players?.forEach(processPlayer);
  // ghost-sweep …
});
```

#### `_onChangeRoom` — always call `leaveRoom` FIRST
```js
_onChangeRoom({ type, ownerId }) {
  this._active = false;
  colyseusService.leaveRoom('ROOM_NAME', ownerId ?? null);
  if (type === 'town')   this.scene.start('GameScene');
  else if (type === 'farm')   this.scene.start('FarmScene', { ownerId });
  else if (['forest','beach','mines'].includes(type)) this.scene.start('ZoneScene', { type });
}
```

---

### 📐 Asset verification rule
Before loading any spritesheet, run:
```bash
sips -g pixelWidth -g pixelHeight path/to/asset.png
```
Compute `cols = width / frameW` and `rows = height / frameH` and confirm they match expected layout. **Never assume frame counts.**

---

### 🧩 Phase execution checklist template
```
Starting Phase X.
Files I will create:  [list]
Files I will modify:  [list]
Done criteria:
  [ ] server starts clean
  [ ] client starts clean
  [ ] feature works in browser
  [ ] no console.error on normal use
  [ ] no // TODO remaining
```

---

## 📦 Tech Stack

| Layer | Tech | Role |
|---|---|---|
| Game renderer | **Phaser 4** `phaser@4.0.0` | Tilemap, player, entities, world — nothing else |
| UI | **Vue 3 + TailwindCSS** | All HUD, menus, modals, inventory — overlaid on Phaser canvas |
| Phaser ↔ Vue bridge | **EventBus** (`src/game/EventBus.js`) | Emit game events to Vue; Vue sends commands back |
| Networking | **@colyseus/sdk** `^0.17` | Real-time state sync client |
| Server | **Colyseus** `^0.17` + **Express** | Authoritative game server |
| Database | **Mongoose** `^9` + **MongoDB** | Player, farm, item persistence |
| Build | **Vite** `^6` | Client dev/build |
| Shared constants | `/shared/constants/` plain **`.js`** | Imported by both server (TS) and client (JS) |

> **Language split:** Server is **TypeScript**. Client (Phaser + Vue) is **plain JavaScript**.
> ⚠️ **Vue owns the UI. Phaser owns the world.** They talk only through `EventBus`.

---

## 🖼️ Asset Reference

All art lives under `client/public/assets/assets/`.

### Player — `player.png`
- **Sheet:** 256×384 px · **Frame:** 32×32 px → 8 cols × 12 rows
- Use rows 1, 3, 5, 7, 9, 11 (right-facing); `setFlipX(true)` for right movement.
- Walk: 8 frames @ `frameRate: 8`, repeat: -1 · Idle: single frame

### Crops — `farming/crops.png` ⚠️ CORRECTED LAYOUT
- **Sheet:** 96×592 px · **Frame:** 16×16 px → **6 cols × 37 rows**
- **Column = growth stage (0–5)**, Row = crop type index
- Frame index in Phaser: `cropTypeIndex * 6 + growthStage`
- Stage 5 = harvestable (was stage 4 in old plan — this was a bug)
- `farming/crops_wet.png` — identical layout, wet variants

```
GROWTH_STAGES = { SEED:0, SPROUT:1, MID1:2, MID2:3, MATURE:4, HARVEST:5 }
```

**Crop type row mapping** (confirm against `item list.txt`):
| Row | Crop |
|-----|------|
| 0 | Carrot |
| 1 | Tomato |
| 2 | Strawberry |
| 3 | Pumpkin |
| … | (37 total per sheet) |

**Crop sprite sizing:** render at **`setScale(0.75)`** with `setOrigin(0.5, 1.0)` centered on the tile's bottom-center point, so the crop sits slightly smaller than the 16×16 tile with visual breathing room.

### Tileset — `tiles/tiles.png`
- 16×16 px tiles. Room grid: 32×32 tiles = 512×512 px world.
- Load with `this.make.tilemap` + `TilemapGPULayer`.

### Animals — `animals/<name> animation.png`

| Asset file | Frame size | Sheet size | Cols × Rows |
|---|---|---|---|
| `pig animation.png` | 20×20 | 80×100 | 4 × 5 |
| `pig_baby animation.png` | 16×16 | 64×80 | 4 × 5 |
| `chicken animation.png` | 16×16 | 64×80 | 4 × 5 |
| `chicken_baby animation.png` | 16×16 | 64×80 | 4 × 5 |

**Row layout (all animals):**
| Row | Animation | Phaser frames | Frame rate |
|-----|-----------|---------------|------------|
| 0 | walk-down | 0–3 | 200 ms |
| 1 | walk-up | 4–7 | 200 ms |
| 2 | walk-left | 8–11 | 200 ms |
| 3 | walk-right | 12–15 | 200 ms |
| 4 | sleep | 16–19 | variable: 300/500/300/700 ms per frame |

**Baby → Adult lifecycle:**
- `pig_baby` → `pig` after 3 in-game days
- `chicken_baby` → `chicken` after 2 in-game days

### Enemies — `enemies/bat/bat_purple.png`
- **Sheet:** 64×96 px → frame 16×16, 4 cols × 6 rows
- Rows: walk-down(0–3), walk-up(4–7), walk-left(8–11), walk-right(12–15), idle(16–19), die(20–23)
- Walk FR: 200ms · Idle FR: 250ms · Die FR: 150ms

### Other key assets
| File | Contents |
|---|---|
| `farming/seeds.png` | Seed item icons (16×16) |
| `farming/tools.png` | Hoe, watering can, scythe, axe, pickaxe |
| `ui/items.png` | Inventory item icons |
| `ui/UI.png` | Panel frames, buttons, slot backgrounds |
| `ui/inventory.png` | Inventory grid background |

---

## 📁 Folder Structure (target — phases 9–13 additions in **bold**)

```
client/src/
  game/
    entities/
      LocalPlayer.js
      RemotePlayer.js
      Enemy.js
      AnimalEntity.js          ← NEW (Phase 11)
    scenes/
      Boot.js
      GameScene.js
      FarmScene.js
      ZoneScene.js
  components/
    hud/
      GameOverlay.vue
      TopMenu.vue
      ItemBar.vue
      Joystick.vue
      InteractionHint.vue
      PlayerHud.vue
      ChatPanel.vue            ← NEW (Phase 10)
      ActionButton.vue         ← NEW (Phase 12)
    modals/
      InventoryModal.vue
      ShopModal.vue            ← UPDATED: add Animals tab (Phase 11)
      MarketModal.vue
      CraftingModal.vue
      PlayerContextMenu.vue
      TradeModal.vue

server/src/
  schemas/
    PlayerSchema.ts            ← UPDATED: add lastMessage, lastMessageAt (Phase 10)
    AnimalSchema.ts            ← UPDATED: add age, adultType, productReadyAt (Phase 11)
    FarmRoomState.ts           ← no change
  managers/
    AnimalManager.ts           ← NEW (Phase 11)

shared/constants/
  crops.js                     ← UPDATED: GROWTH_STAGES.HARVEST = 5, 6-stage frame calc
  animals.js                   ← NEW (Phase 11)
```

---

## ✅ Phases 0–8 — DONE

| Phase | Summary |
|---|---|
| 0 | Foundation: Colyseus + Vue + DB + player count |
| 1 | Shared constants (crops, items, zones, enemies, combat) |
| 2 | Colyseus schemas + room stubs |
| 3 | FarmRoom + FarmManager (till/plant/water/harvest/growth tick) |
| 4 | ZoneRoom + ZoneManager (resources + trade) |
| 4b | Combat: EnemyManager + CombatManager + bat_purple |
| 5 | Phaser GameScene (tilemap + layered player + RemotePlayer + Enemy) |
| 6 | Vue UI overlay (TopMenu, ItemBar, Joystick, PlayerHud, modals) |
| 7 | FarmScene client (crop grid + tool interactions) |
| 8 | Items, floor drops, pickup |

---

## Phase 9 — Polish, VFX, Sound & Enhanced Crops

**Goal:** Juice up the game visuals and fix crop rendering to use the full 6-stage system with proper sizing.

### 9-A — Enhanced Crop Rendering (fix before polish)

#### `shared/constants/crops.js` — update GROWTH_STAGES
```js
// OLD (wrong):
export const GROWTH_STAGES = { SEED: 0, SPROUT: 1, MID: 2, MATURE: 3, HARVEST: 4 };

// NEW (correct — 6-stage system matching crops.png layout):
export const GROWTH_STAGES = { SEED: 0, SPROUT: 1, MID1: 2, MID2: 3, MATURE: 4, HARVEST: 5 };
```

#### `shared/constants/crops.js` — update growTimePerStageMs
Each crop now has 5 growth transitions (0→1, 1→2, 2→3, 3→4, 4→5). If a crop previously had `growTimePerStageMs: 60_000` for 4 transitions, it should keep the same total grow time — recalculate to `totalGrowMs / 5`.

#### Server — `FarmManager.ts`
- Growth tick increments stage up to **5** (was 4).
- Harvest validation: `growthStage === 5` (was 4).

#### Server — `FarmRoom.ts`
- `harvest` handler: validate `tile.growthStage === 5`.

#### Client — `FarmScene.js`
- Frame index: `cropTypeIndex * 6 + growthStage` (was `* 5`).
- Harvest check before tool switch: `if (tile?.growthStage === 5) { … }`.
- **Crop sprite sizing:** on create and on stage change:
  ```js
  cropSprite.setScale(0.75);
  cropSprite.setOrigin(0.5, 1.0);
  // position at tile bottom-center:
  cropSprite.x = tileWorldX + 8;  // tile center x (tileSize/2)
  cropSprite.y = tileWorldY + 16; // tile bottom y (tileSize)
  ```

### 9-B — Player Walk Animations
- All 6 costume layers (body, hair, top, bottom, shoes, hat) play in sync via shared container anim key.
- Idle: single frame on the right-facing row base.
- `LocalPlayer.js`: update anim logic; read skills/animations/SKILL.md before writing.

### 9-C — Crop Grow Pop (tween)
```js
// FarmScene.js — on growthStage change
onStageChange(cropSprite) {
  scene.tweens.add({
    targets: cropSprite,
    scaleX: { from: 0.75 * 1.3, to: 0.75 },
    scaleY: { from: 0.75 * 1.3, to: 0.75 },
    duration: 200,
    ease: 'Back.Out',
  });
}
```

### 9-D — Harvest VFX
- On harvest: particle burst at tile position using Phaser particles (read `skills/particles/SKILL.md`).
- 6–8 leaf/sparkle particles, spread outward, fade in 400ms.
- Use `scene.add.particles(x, y, 'particle_key', { … })`.

### 9-E — Sound Effects
Read `skills/audio-and-sound/SKILL.md` before writing.

| Action | Sound key |
|---|---|
| Till | `sfx_till` |
| Water | `sfx_water` |
| Plant | `sfx_plant` |
| Harvest | `sfx_harvest` |
| Attack swing | `sfx_swing` |
| Enemy hit | `sfx_hit` |
| Enemy die | `sfx_die` |
| Pickup floor item | `sfx_pickup` |

Load in `Boot.js` or `Preloader.js`. Play with `scene.sound.play('sfx_till', { volume: 0.5 })`.

### 9-F — Enemy Hit Flash
```js
// Enemy.js
showHit() {
  this.sprite.setTintFill(0xffffff);
  this.scene.time.delayedCall(80, () => this.sprite.clearTint());
}
```

### 9-G — Responsive Layout (Vue)
- `window.innerWidth < 768` → compact `TopMenu` (icons only, no labels).
- Bottom-edge `ItemBar` row on mobile instead of right-column layout.
- All interactive Vue buttons: add `role="button"` and `aria-label`.

### Phase 9 — Files to touch
| File | Change |
|---|---|
| `shared/constants/crops.js` | GROWTH_STAGES fix, growTimePerStageMs recalc |
| `server/src/managers/FarmManager.ts` | harvest threshold → 5, growth → max 5 |
| `server/src/rooms/FarmRoom.ts` | harvest validate growthStage === 5 |
| `client/src/game/scenes/FarmScene.js` | 6-stage frame calc, crop scale/origin, grow pop tween, harvest VFX |
| `client/src/game/entities/LocalPlayer.js` | sync all 6 layers walk animation |
| `client/src/game/entities/Enemy.js` | hit flash |
| `client/src/game/scenes/Boot.js` | load sound assets |
| `client/src/components/hud/GameOverlay.vue` | responsive breakpoint |
| `client/src/components/hud/TopMenu.vue` | icon-only mode on mobile |

---

## Phase 10 — Chat System

**Goal:** Real-time room chat with a Vue panel and in-world speech bubbles above players when they speak.

### 10-A — Server

#### `PlayerSchema.ts` — add chat fields
```ts
@type("string") lastMessage: string = '';
@type("uint32")  lastMessageAt: number = 0; // epoch ms truncated to uint32 (rolls over after ~49 days, fine for bubble trigger)
```

#### `MyRoom.ts`, `FarmRoom.ts`, `ZoneRoom.ts` — add chat handler
Each room registers the same handler:
```ts
this.onMessage('chat', (client, data: { text: string }) => {
  const player = this.state.players.get(client.sessionId);
  if (!player) return;

  const text = String(data.text ?? '').trim().slice(0, 120); // max 120 chars
  if (!text) return;

  // Update player schema for bubble (all clients see it via state sync)
  player.lastMessage = text;
  player.lastMessageAt = Date.now() & 0xffffffff; // uint32

  // Broadcast message to all clients as a room message (for chat log)
  this.broadcast('chat', {
    sessionId: client.sessionId,
    username: player.username,
    text,
    at: Date.now(),
  });
});
```

> Do NOT store the full chat history in the room state — it grows unbounded. The chat log is ephemeral (broadcast only). Only `lastMessage` lives in schema for bubble sync.

### 10-B — Client: Chat Panel (Vue)

#### `client/src/components/hud/ChatPanel.vue`
```
┌─────────────────────────────────────────┐
│  Room Chat                           [×] │  ← toggle button to show/hide
├─────────────────────────────────────────┤
│  [PlayerA]: hey everyone                │
│  [PlayerB]: sup                         │
│  [You]: just planted some carrots       │
│                          (scrollable)   │
├─────────────────────────────────────────┤
│  [________________________] [Send]      │
└─────────────────────────────────────────┘
```

- Fixed bottom-left, 300×220px, above Joystick (`z-index: 20`).
- `pointer-events: auto` on the panel itself.
- On mount: listen `room.onMessage('chat', msg => messages.push(msg))` via `colyseusService.currentRoom`.
- Auto-scroll to bottom on new message.
- Press `Enter` or click **Send** → `room.send('chat', { text: input })` → clear input.
- Max 50 messages in local history; trim oldest when exceeded.
- Toggle visibility with a chat icon button in `TopMenu.vue` or as a floating bubble icon.
- Input field must **not** capture `E` / `Space` / `1–9` hotkeys when focused — stop propagation of `keydown` in the input element.

**Vue ref for room:**
```js
// ChatPanel.vue setup()
const room = computed(() => colyseusService.currentRoom); // expose getter from ColyseusService
```

#### `ColyseusService.js` — add `currentRoom` getter
```js
get currentRoom() {
  // return the most recently active room (the last one joined that isn't left)
  return [...this._rooms.values()].at(-1) ?? null;
}
```

### 10-C — Client: Speech Bubbles (Phaser)

Speech bubbles are rendered inside each Phaser scene that has players (GameScene, FarmScene, ZoneScene).

#### `RemotePlayer.js` — add bubble
```js
// In constructor
this._bubble = null;
this._bubbleTimer = null;

// Called from _bindState when $(ps).listen('lastMessage', ...) fires
showBubble(text) {
  this._clearBubble();

  const padding = 4;
  const maxWidth = 100;
  // Background rounded rect
  const bg = this.scene.add.graphics();
  // Text
  const txt = this.scene.add.text(0, 0, text, {
    fontSize: '6px', color: '#111111', wordWrap: { width: maxWidth - padding * 2 }
  });
  const w = Math.min(txt.width + padding * 2, maxWidth + padding * 2);
  const h = txt.height + padding * 2;
  bg.fillStyle(0xffffff, 0.92);
  bg.fillRoundedRect(-w / 2, -h - 2, w, h, 3);
  bg.fillStyle(0x444444, 0.9);
  bg.fillTriangle(-4, -2, 4, -2, 0, 2); // tail
  txt.setPosition(-w / 2 + padding, -h - 2 + padding);

  // Group as container child above the player container
  this._bubble = this.scene.add.container(
    this.container.x, this.container.y - 36, [bg, txt]
  ).setDepth(500);

  // Auto-dismiss after 4s
  this._bubbleTimer = this.scene.time.delayedCall(4000, () => this._clearBubble());
}

_clearBubble() {
  if (this._bubble) { this._bubble.destroy(); this._bubble = null; }
  if (this._bubbleTimer) { this._bubbleTimer.remove(); this._bubbleTimer = null; }
}

// In update() — keep bubble above player
update() {
  if (this._bubble) {
    this._bubble.x = this.container.x;
    this._bubble.y = this.container.y - 36;
  }
}
```

#### `LocalPlayer.js` — also show bubble
Same `showBubble` / `_clearBubble` / `update()` logic. Triggered from FarmScene/GameScene/ZoneScene when `$(localPlayerSchema).listen('lastMessage', ...)` fires.

#### State binding in each scene's `_bindState`
```js
// For local player:
$(ps).listen('lastMessage', (text) => {
  if (text) this._player?.showBubble(text);
});

// For remote players:
$(ps).listen('lastMessage', (text) => {
  if (text) remotePlayer?.showBubble(text);
});
```

### 10-D — EventBus additions
| Direction | Event | Payload | Use |
|---|---|---|---|
| Vue → Phaser | `chat-input-focused` | `true/false` | Disable game hotkeys while typing |
| Phaser → Vue | `room-joined` | `{ roomName }` | ChatPanel subscribes to the new room's messages |

### Phase 10 — Files to touch
| File | Change |
|---|---|
| `server/src/schemas/PlayerSchema.ts` | add `lastMessage`, `lastMessageAt` |
| `server/src/rooms/MyRoom.ts` | add `chat` message handler |
| `server/src/rooms/FarmRoom.ts` | add `chat` message handler |
| `server/src/rooms/ZoneRoom.ts` | add `chat` message handler |
| `client/src/game/ColyseusClient.js` | add `currentRoom` getter |
| `client/src/game/entities/RemotePlayer.js` | add `showBubble`, `_clearBubble`, update bubble pos |
| `client/src/game/entities/LocalPlayer.js` | add `showBubble`, `_clearBubble` |
| `client/src/game/scenes/GameScene.js` | bind `lastMessage` listener for local + remote |
| `client/src/game/scenes/FarmScene.js` | bind `lastMessage` listener |
| `client/src/game/scenes/ZoneScene.js` | bind `lastMessage` listener |
| `client/src/components/hud/ChatPanel.vue` | NEW — chat UI |
| `client/src/components/hud/GameOverlay.vue` | mount ChatPanel |
| `client/src/components/hud/TopMenu.vue` | chat toggle button |

---

## Phase 11 — Animals on the Farm

**Goal:** Players can buy baby animals (pig, chicken) in the shop, place them on their farm, watch them roam, and see them grow into adults over game days.

### 11-A — Shared Constants

#### `shared/constants/animals.js` (NEW)
```js
export const ANIMAL_DEFS = {
  pig_baby: {
    id: 'pig_baby',
    displayName: 'Piglet',
    adultType: 'pig',
    growDays: 3,
    spriteKey: 'pig_baby',
    frameW: 16, frameH: 16,
    shopPrice: 120,
    anims: {
      walkDown:  { frames: [0,1,2,3],   fr: 200 },
      walkUp:    { frames: [4,5,6,7],   fr: 200 },
      walkLeft:  { frames: [8,9,10,11], fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  pig: {
    id: 'pig',
    displayName: 'Pig',
    adultType: null,
    growDays: null,
    spriteKey: 'pig',
    frameW: 20, frameH: 20,
    product: { itemId: 'truffle', cooldownDays: 2 }, // future feature hook
    anims: {
      walkDown:  { frames: [0,1,2,3],   fr: 200 },
      walkUp:    { frames: [4,5,6,7],   fr: 200 },
      walkLeft:  { frames: [8,9,10,11], fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken_baby: {
    id: 'chicken_baby',
    displayName: 'Chick',
    adultType: 'chicken',
    growDays: 2,
    spriteKey: 'chicken_baby',
    frameW: 16, frameH: 16,
    shopPrice: 80,
    anims: {
      walkDown:  { frames: [0,1,2,3],   fr: 200 },
      walkUp:    { frames: [4,5,6,7],   fr: 200 },
      walkLeft:  { frames: [8,9,10,11], fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
  chicken: {
    id: 'chicken',
    displayName: 'Chicken',
    adultType: null,
    growDays: null,
    spriteKey: 'chicken',
    frameW: 16, frameH: 16,
    product: { itemId: 'egg', cooldownDays: 1 }, // future feature hook
    anims: {
      walkDown:  { frames: [0,1,2,3],   fr: 200 },
      walkUp:    { frames: [4,5,6,7],   fr: 200 },
      walkLeft:  { frames: [8,9,10,11], fr: 200 },
      walkRight: { frames: [12,13,14,15], fr: 200 },
      sleep:     { frames: [16,17,18,19], durations: [300,500,300,700] },
    },
  },
};

export const ANIMAL_BY_ID = Object.fromEntries(Object.values(ANIMAL_DEFS).map(a => [a.id, a]));
export const BABY_ANIMAL_IDS = Object.values(ANIMAL_DEFS).filter(a => a.adultType).map(a => a.id);
```

### 11-B — Server: AnimalSchema (update)

Add fields to `server/src/schemas/AnimalSchema.ts`:
```ts
@type("uint16") age: number = 0;          // in game-days
@type("string") adultType: string = '';   // populated when animal can grow up
@type("boolean") isSleeping: boolean = false;
@type("float32") targetX: number = 0;     // roam target
@type("float32") targetY: number = 0;
```

Existing fields kept: `id`, `type`, `x`, `y`, `fed`, `productReady`.

### 11-C — Server: AnimalManager (NEW)

`server/src/managers/AnimalManager.ts` — budget: 300 lines max.

```ts
// Key methods:

addAnimal(state: FarmRoomState, animalType: string, x: number, y: number): void
  // create AnimalSchema, push to state.animals, set adultType from ANIMAL_DEFS

roamTick(state: FarmRoomState, farmBounds: { w: number; h: number }): void
  // called every 2000ms
  // for each animal NOT sleeping:
  //   if animal has reached its targetX/Y (within 4px) → pick new random target
  //   else move animal toward target at speed 20 px/s (delta = 2s → max 40px step)
  //   clamp to farmBounds (16px inset from edges)
  //   pick direction (down/up/left/right) based on movement vector → store in schema
  //
  // Random sleep: 5% chance per tick to start sleeping (isSleeping = true)
  // Wake-up: if sleeping, 10% chance per tick to stop sleeping

growthTick(state: FarmRoomState, currentDay: number): void
  // called when FarmRoom.state.day increments
  // for each animal with adultType:
  //   animal.age++
  //   if animal.age >= ANIMAL_DEFS[animal.type].growDays:
  //     grow up: change animal.type to animal.adultType, reset age, clear adultType
```

### 11-D — Server: FarmRoom (update)

```ts
// onCreate additions:
this.clock.setInterval(() => {
  AnimalManager.roamTick(this.state, { w: 512, h: 512 });
}, 2000);

// onMessage — buy-animal (owner only)
this.onMessage('buy-animal', (client, data: { animalType: string }) => {
  const player = this.state.players.get(client.sessionId);
  if (!player || client.sessionId !== this.state.ownerId) return; // owner only

  const def = ANIMAL_DEFS[data.animalType];
  if (!def || !def.shopPrice) return;
  if (!BABY_ANIMAL_IDS.includes(data.animalType)) return; // only buy baby animals

  if (player.gold < def.shopPrice) return; // insufficient gold
  player.gold -= def.shopPrice;

  // Place animal near farm center with slight random offset
  const x = 240 + Math.random() * 32 - 16;
  const y = 240 + Math.random() * 32 - 16;
  AnimalManager.addAnimal(this.state, data.animalType, x, y);
});

// Day tick — trigger growth
const prevDay = this.state.day;
this.clock.setInterval(() => {
  this.state.day++;
  AnimalManager.growthTick(this.state, this.state.day);
}, 60_000 * 20); // 1 in-game day = 20 real minutes
```

### 11-E — Client: AnimalEntity (NEW)

`client/src/game/entities/AnimalEntity.js` — budget: 200 lines.

```js
import * as Phaser from 'phaser';
import { ANIMAL_DEFS } from '../../../../shared/constants/animals.js';

export class AnimalEntity {
  constructor(scene, schema) {
    const def = ANIMAL_DEFS[schema.type];
    if (!def) return;

    // Load spritesheet key = def.spriteKey
    this.sprite = scene.add.sprite(schema.x, schema.y, def.spriteKey);
    this.sprite.setOrigin(0.5, 1.0); // bottom-center pivot
    this.sprite.setDepth(schema.y);  // y-sort

    this._def = def;
    this._schema = schema;
    this._scene = scene;
    this._lastAnim = null;

    this._registerAnims(scene, def);
    this._playAnim('walkDown');
  }

  _registerAnims(scene, def) {
    // Only register if not already registered (prevents duplicate-key errors)
    const prefix = def.spriteKey + '_';
    const register = (key, frames, fr) => {
      if (scene.anims.exists(prefix + key)) return;
      scene.anims.create({
        key: prefix + key,
        frames: scene.anims.generateFrameNumbers(def.spriteKey, { frames }),
        frameRate: Math.round(1000 / fr),
        repeat: -1,
      });
    };
    register('walkDown',  def.anims.walkDown.frames,  def.anims.walkDown.fr);
    register('walkUp',    def.anims.walkUp.frames,    def.anims.walkUp.fr);
    register('walkLeft',  def.anims.walkLeft.frames,  def.anims.walkLeft.fr);
    register('walkRight', def.anims.walkRight.frames, def.anims.walkRight.fr);

    // Sleep: variable per-frame durations — use Phaser frame config
    if (!scene.anims.exists(prefix + 'sleep')) {
      scene.anims.create({
        key: prefix + 'sleep',
        frames: def.anims.sleep.frames.map((f, i) => ({
          key: def.spriteKey, frame: f, duration: def.anims.sleep.durations[i],
        })),
        repeat: -1,
      });
    }
  }

  _playAnim(key) {
    const full = this._def.spriteKey + '_' + key;
    if (this._lastAnim === full) return;
    this.sprite.play(full);
    this._lastAnim = full;
  }

  syncTo(schema) {
    // Smooth position update
    this._scene.tweens.add({
      targets: this.sprite,
      x: schema.x, y: schema.y,
      duration: 200,
      ease: 'Linear',
    });
    this.sprite.setDepth(schema.y);

    // Animation state
    if (schema.isSleeping) {
      this._playAnim('sleep');
      return;
    }
    const dx = schema.targetX - schema.x;
    const dy = schema.targetY - schema.y;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      this._playAnim(dx > 0 ? 'walkRight' : 'walkLeft');
    } else {
      this._playAnim(dy > 0 ? 'walkDown' : 'walkUp');
    }

    // If type changed (grew up) — destroy and let scene re-create with new type
    if (schema.type !== this._schema.type) this.destroy();
  }

  destroy() {
    this.sprite?.destroy();
  }
}
```

### 11-F — Client: FarmScene (update)

```js
// In Preloader / FarmScene preload():
this.load.spritesheet('pig',          'assets/assets/animals/pig animation.png',         { frameWidth: 20, frameHeight: 20 });
this.load.spritesheet('pig_baby',     'assets/assets/animals/pig_baby animation.png',    { frameWidth: 16, frameHeight: 16 });
this.load.spritesheet('chicken',      'assets/assets/animals/chicken animation.png',      { frameWidth: 16, frameHeight: 16 });
this.load.spritesheet('chicken_baby', 'assets/assets/animals/chicken_baby animation.png', { frameWidth: 16, frameHeight: 16 });

// In _bindState():
const addAnimal = (schema, key) => {
  if (this._animals.has(key)) return;
  const entity = new AnimalEntity(this, schema);
  this._animals.set(key, entity);
  // listen for schema changes
  const $ = getStateCallbacks(this._room);
  $(schema).listen('x',          _ => entity.syncTo(schema));
  $(schema).listen('y',          _ => entity.syncTo(schema));
  $(schema).listen('isSleeping', _ => entity.syncTo(schema));
  $(schema).listen('type',       _ => entity.syncTo(schema)); // handles grown-up
};

$(this._room.state.animals).onAdd(addAnimal);
this._room.state.animals?.forEach(addAnimal);
this._room.onStateChange((state) => {
  if (!this._active) return;
  state.animals?.forEach(addAnimal);
  // Reconciliation sweep
  for (const [k, entity] of this._animals) {
    if (!state.animals?.has(k)) { entity.destroy(); this._animals.delete(k); }
  }
});
```

### 11-G — Shop Modal (update)

Add an **Animals** tab to `ShopModal.vue`:
- Show `pig_baby` (Piglet — 🐷 120g) and `chicken_baby` (Chick — 🐥 80g).
- Buy button → `room.send('buy-animal', { animalType: 'pig_baby' })`.
- Only active when current room is FarmScene (player is on their own farm).
- Gold deducted server-side; client updates via `PlayerSchema.gold` state listener.

### Phase 11 — Files to touch
| File | Change |
|---|---|
| `shared/constants/animals.js` | NEW — ANIMAL_DEFS, ANIMAL_BY_ID, BABY_ANIMAL_IDS |
| `server/src/schemas/AnimalSchema.ts` | add `age`, `adultType`, `isSleeping`, `targetX`, `targetY` |
| `server/src/managers/AnimalManager.ts` | NEW — addAnimal, roamTick, growthTick |
| `server/src/rooms/FarmRoom.ts` | buy-animal handler, roamTick interval, growthTick on day change |
| `client/src/game/scenes/FarmScene.js` (or Preloader) | preload animal spritesheets |
| `client/src/game/entities/AnimalEntity.js` | NEW — sprite, anims, syncTo |
| `client/src/game/scenes/FarmScene.js` | _bindState animals, _animals Map |
| `client/src/components/modals/ShopModal.vue` | Animals tab |

---

## Phase 12 — Mobile Context Action Button

**Goal:** A floating action button (FAB) on the bottom-right that detects the player's immediate surroundings and presents the single most relevant action — no tool selection needed for touch users.

### 12-A — Context Detection (Phaser → Vue)

Phaser emits a context update every ~200ms from whichever scene is active. The scene checks:

```js
// In FarmScene.js / ZoneScene.js update() — throttled at 200ms
_updateActionContext() {
  const px = this._player.container.x;
  const py = this._player.container.y;
  const tileSize = 16;
  const tx = Math.floor(px / tileSize);
  const ty = Math.floor(py / tileSize);
  const state = this._room?.state;
  if (!state) return;

  let action = null;

  // Priority 1 — Enemy nearby (ZoneScene only)
  if (this._enemies) {
    for (const [, enemy] of this._enemies) {
      if (enemy.schema?.state !== 'dead') {
        const dist = Phaser.Math.Distance.Between(px, py, enemy.schema.x, enemy.schema.y);
        if (dist < 48) { action = { type: 'attack', label: 'Attack', icon: '⚔️' }; break; }
      }
    }
  }

  // Priority 2 — Harvestable crop (FarmScene only)
  if (!action && state.tiles) {
    const tile = state.tiles.get(`${tx},${ty}`);
    if (tile?.growthStage === 5) action = { type: 'harvest', label: 'Harvest', icon: '🌾' };
  }

  // Priority 3 — Watered / growing crop (water it)
  if (!action && state.tiles) {
    const tile = state.tiles.get(`${tx},${ty}`);
    if (tile?.tilled && tile?.cropId && !tile?.watered && tile.growthStage < 5) {
      action = { type: 'water', label: 'Water', icon: '💧' };
    }
  }

  // Priority 4 — Resource nearby (ZoneScene only)
  if (!action && state.resources) {
    for (const [, res] of state.resources) {
      const dist = Phaser.Math.Distance.Between(px, py, res.x * tileSize, res.y * tileSize);
      if (dist < 40 && res.quantity > 0) {
        action = { type: 'gather', label: 'Gather', icon: '🪵', resourceId: res.id }; break;
      }
    }
  }

  // Priority 5 — Tillable tile (FarmScene only)
  if (!action && state.tiles) {
    const tile = state.tiles.get(`${tx},${ty}`);
    if (!tile?.tilled) action = { type: 'till', label: 'Till', icon: '⛏️' };
  }

  EventBus.emit('action-context', action); // null = hide button
}
```

### 12-B — Vue: ActionButton.vue (NEW)

`client/src/components/hud/ActionButton.vue`

```
Layout (bottom-right, above any navigation chrome):

        ┌──────┐
        │  🌾  │  ← icon changes with context
        │Harvest│  ← short label below icon
        └──────┘
  position: fixed; bottom: 80px; right: 16px; z-index: 30
```

```vue
<template>
  <Transition name="fab">
    <button
      v-if="action"
      class="fab-button pointer-events-auto"
      @pointerdown.stop="triggerAction"
      :aria-label="action.label"
    >
      <span class="fab-icon">{{ action.icon }}</span>
      <span class="fab-label">{{ action.label }}</span>
    </button>
  </Transition>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import EventBus from '../../game/EventBus.js';

const action = ref(null);

const onContext = (ctx) => { action.value = ctx; };
onMounted(() => EventBus.on('action-context', onContext));
onUnmounted(() => EventBus.off('action-context', onContext));

function triggerAction() {
  if (!action.value) return;
  EventBus.emit('mobile-action', action.value);
}
</script>
```

**CSS** (in `style.css` or scoped):
```css
.fab-button {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: rgba(30, 30, 30, 0.85);
  border: 2px solid rgba(255, 255, 255, 0.3);
  color: white;
  cursor: pointer;
  transition: transform 0.1s, background 0.15s;
  image-rendering: pixelated;
}
.fab-button:active { transform: scale(0.92); background: rgba(60,60,60,0.95); }
.fab-icon  { font-size: 20px; line-height: 1; }
.fab-label { font-size: 8px;  margin-top: 2px; letter-spacing: 0.5px; }

.fab-enter-active, .fab-leave-active { transition: opacity 0.15s, transform 0.15s; }
.fab-enter-from, .fab-leave-to       { opacity: 0; transform: scale(0.7); }
```

### 12-C — Phaser scenes: handle `mobile-action` event

In `FarmScene.js` and `ZoneScene.js`, listen in `_bindInputs` (or create):
```js
EventBus.on('mobile-action', (ctx) => {
  if (!this._active || !this._room) return;
  const px = this._player.container.x;
  const py = this._player.container.y;
  const tx = Math.floor(px / 16);
  const ty = Math.floor(py / 16);

  switch (ctx.type) {
    case 'till':    this._room.send('till',    { x: tx, y: ty }); break;
    case 'water':   this._room.send('water',   { x: tx, y: ty }); break;
    case 'harvest': this._room.send('harvest', { x: tx, y: ty }); break;
    case 'gather':  this._room.send('harvest', { resourceId: ctx.resourceId }); break;
    case 'attack':  EventBus.emit('attack'); break; // triggers LocalPlayer swing
  }
});
```

### 12-D — Visibility rules
- `ActionButton.vue` is always mounted (useful on desktop too via keyboard fallback).
- When `action.value` is `null` the button is invisible (`v-if`).
- On mobile the button is the **primary** interaction method.
- On desktop, `E` key still works as before; the FAB is a bonus affordance.

### 12-E — GameOverlay integration
```vue
<!-- GameOverlay.vue -->
<ActionButton />
```
Mount unconditionally — the context emission from Phaser controls whether it appears.

### Phase 12 — Files to touch
| File | Change |
|---|---|
| `client/src/game/scenes/FarmScene.js` | `_updateActionContext()`, `mobile-action` listener |
| `client/src/game/scenes/ZoneScene.js` | `_updateActionContext()`, `mobile-action` listener |
| `client/src/components/hud/ActionButton.vue` | NEW |
| `client/src/components/hud/GameOverlay.vue` | mount ActionButton |
| `client/public/style.css` | `.fab-*` styles |

---

## Phase 13 — Cleanup & Docs

**Goal:** Zero loose ends; production-ready codebase.

- `server/src/db/seed.ts` — seed a test player + default empty farm + 1 piglet + 1 chick.
- Root `README.md` — setup steps, controls table (keyboard + mobile FAB), env vars, architecture diagram.
- `server/README.md` — all Colyseus message types documented (till, water, plant, harvest, chat, buy-animal, move, attack, trade-*, etc.).
- `shared/constants/crops.js` — confirm `growTimePerStageMs` recalculated for 5 transitions.
- Zero `// TODO` comments across all files.
- `npm run dev` (client + server) with zero errors/warnings.
- Audit all modals for `aria-label` and `role="button"`.
- Add `CONTRIBUTING.md` with the phase execution checklist template.

---

## 🔌 EventBus Contract (updated)

| Direction | Event | Payload | Added in |
|---|---|---|---|
| Phaser → Vue | `current-scene-ready` | `scene` | Phase 5 |
| Phaser → Vue | `player-stats` | `{ hp, maxHp, energy, maxEnergy, gold, xp, level }` | Phase 5 |
| Phaser → Vue | `interaction-available` | `{ type, label }` | Phase 6 |
| Phaser → Vue | `interaction-gone` | — | Phase 6 |
| Phaser → Vue | `player-clicked` | `{ sessionId, username, x, y }` | Phase 6 |
| Phaser → Vue | `player-damaged` | `{ amount, remainingHp }` | Phase 4b |
| Phaser → Vue | `enemy-killed` | `{ type, xp }` | Phase 4b |
| Phaser → Vue | `trade-incoming` | `{ fromSessionId, username }` | Phase 4 |
| Phaser → Vue | `action-context` | `{ type, label, icon, … } \| null` | **Phase 12** |
| Vue → Phaser | `joystick-move` | `{ dx, dy }` (−1 to 1) | Phase 6 |
| Vue → Phaser | `change-room` | `{ type: RoomType, ownerId? }` | Phase 6 |
| Vue → Phaser | `active-item-changed` | `itemId` | Phase 6 |
| Vue → Phaser | `interact` | — | Phase 6 |
| Vue → Phaser | `attack` | — | Phase 5 |
| Vue → Phaser | `mobile-action` | `{ type, label, icon, … }` | **Phase 12** |
| Vue → Phaser | `chat-input-focused` | `boolean` | **Phase 10** |
| Phaser → Vue | `room-joined` | `{ roomName }` | **Phase 10** |

---

## 🗺️ Room Navigation Flow

```
App.vue
  └── PhaserGame (canvas)
        Boot → Preloader → GameScene  (town hub · MyRoom)
                                │
          ┌─────────────────────┼─────────────────────┐
      FarmScene             ZoneScene              ZoneScene
     (FarmRoom)          type=forest/beach        type=mines
```

---

## 📋 Checklist

- [x] Phase 0 — Foundation (Colyseus + Vue + DB + player count)
- [x] Phase 1 — Shared constants + server types
- [x] Phase 2 — Colyseus schemas + room stubs
- [x] Phase 3 — FarmRoom + FarmManager
- [x] Phase 4 — ZoneRoom + ZoneManager (resources + trade)
- [x] Phase 4b — Combat: EnemyManager + CombatManager + bat_purple
- [x] Phase 5 — Phaser GameScene (tilemap + layered player + RemotePlayer + Enemy)
- [x] Phase 6 — Vue UI overlay (TopMenu, ItemBar, Joystick, PlayerHud, modals)
- [x] Phase 7 — FarmScene client (crop grid + tool interactions)
- [x] Phase 8 — Items, floor drops, pickup
- [ ] Phase 9 — Polish: walk animations, crop VFX/sound, **6-stage crop fix**, crop sizing
- [ ] Phase 10 — Chat: room chat panel + speech bubbles above players
- [ ] Phase 11 — Animals: pig/chicken baby→adult, roaming AI, shop tab
- [ ] Phase 12 — Mobile context action button (FAB: till/water/harvest/gather/attack)
- [ ] Phase 13 — Cleanup, seed script, docs

