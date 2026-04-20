# 🌱 Cozzymmo — MMORPG Farming Game · Master Plan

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
| Entity class (`.js`) | 200       |
| Vue component (`.vue`) | 300       |
| Server Room (`.ts`) | 300       |
| Manager (`.ts`) | 300       |
| Schema (`.ts`) | 150       |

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
- ❌ Relying solely on `$(map).onRemove(cb)` to destroy RemotePlayers/Enemies → **onRemove is unreliable in 0.17 and silently misses events**. ✅ Always add a reconciliation sweep inside `room.onStateChange`: loop `_remotePlayers.keys()`, destroy any entry whose sessionId is absent from `state.players`.
- ❌ Relying solely on `$(map).onAdd(cb)` to catch entities already present in the **initial** state snapshot → **onAdd does NOT retroactively fire for items already in the map when you subscribe**. ✅ Always follow `$(map).onAdd(cb)` with both a manual `map.forEach(cb)` (sync catch-up at bind time) AND a `room.onStateChange` fallback (catches anything missed by timing).
- ❌ Putting scene-joining logic in an `async create()` without a stale-join guard → if the scene restarts while `await joinRoom(...)` is still pending, the old promise resolves with `this._active = true` (reset by the new `create()`) and calls `_bindState` on a dead room, creating duplicate listeners and ghost sprites. ✅ Use a `_joinId` counter: increment at the top of every `create()`, capture `const myJoinId = this._joinId`, then after `await joinRoom(...)` check `if (myJoinId !== this._joinId || !this._active) return;`.
- ❌ Calling `joinRoom()` for the same key N times before any resolves (e.g. rapid tab clicks or scene restarts) → **each call bypasses the cache check and fires a concurrent `joinOrCreate`, causing N server-side `onJoin` calls for the same player**. ✅ `ColyseusService` must track in-flight promises with a `_pending` map and return the same promise to all concurrent callers. When `leaveRoom` is called while a join is still pending, mark the promise as abandoned so it self-destructs when it resolves.

#### Inventory vs. Combat separation (already burned — do NOT forget)
- ❌ Adding inventory helpers (`addItem`, `removeItem`, `applyStarterInventory`) to `CombatManager` → ✅ All inventory operations belong in `InventoryManager`. `CombatManager` is imported **only** when a room handles player ↔ enemy combat (`playerHitsEnemy`, `killEnemy`).
- ❌ Calling `CombatManager.addItem / removeItem / applyStarterInventory` anywhere → ✅ always go through `InventoryManager.*`. All rooms import `InventoryManager`; only `ZoneRoom` also imports `CombatManager`.

#### Cross-room inventory persistence (already burned — do NOT forget)
The inventory lives in a **fresh `PlayerSchema` in every room**. Without explicit persistence it resets on every room switch. Three rules make it bulletproof:

**Rule 1 — Server: `async onJoin` loads from DB or client snapshot**
```ts
// Every room's onJoin:
async onJoin(client: Client, options: Record<string, any> = {}) {
  const player = new PlayerSchema();
  // … set username, position …
  const userId = (options.userId as string | undefined) ?? options.username ?? '';
  this._playerUserIds.set(client.sessionId, userId); // for saveToDb in onLeave

  // 3-tier load (order matters — do NOT change it):
  //  1. savedInventory (client snapshot) — fast, avoids DB race on rapid switches
  //  2. MongoDB                          — recovers after page refresh / server restart
  //  3. Starter pack                    — brand-new player with no DB record yet
  await InventoryManager.applyInventory(player, options);

  // Add to state AFTER inventory is loaded so the initial snapshot is complete.
  this.state.players.set(client.sessionId, player);
}
```
> ❌ Do NOT set `players.set(...)` before `await applyInventory` — the initial state snapshot is sent to the client AFTER `onJoin` resolves, so the player MUST be in the map WITH full inventory before the await returns.

**Rule 2 — Server: fire-and-forget `saveToDb` in `onLeave`**
```ts
// Every room's onLeave:
onLeave(client: Client, _code?: number) {
  const player = this.state.players.get(client.sessionId);
  const userId = this._playerUserIds.get(client.sessionId) ?? '';
  // IMPORTANT: fire-and-forget, do NOT await.
  // Returning a Promise from onLeave activates Colyseus reconnection-hold logic.
  if (player && userId) {
    InventoryManager.saveToDb(userId, player).catch(err =>
      console.error('[Room] inventory save failed:', err)
    );
  }
  this.state.players.delete(client.sessionId);
  this._playerUserIds.delete(client.sessionId);
}
```

**Rule 3 — Client: call `leaveRoom` at the TOP of every `_onChangeRoom`, before `scene.start`**
```js
// Every scene's _onChangeRoom:
_onChangeRoom({ type, ownerId }) {
  this._active = false;
  // CAPTURE INVENTORY NOW — before scene.start queues the transition.
  // Phaser calls shutdown() (which also calls leaveRoom) later in the pipeline,
  // but the new scene's create() hits its first await (joinRoom) BEFORE that.
  // If leaveRoom only lives in shutdown(), _savedInventory is stale when joinRoom fires.
  colyseusService.leaveRoom('my_room'); // use the correct room name / ownerId
  if (type === 'farm') this.scene.start('FarmScene', { ownerId });
  // etc.
}
```
> ❌ Do NOT rely on `shutdown()` alone to call `leaveRoom`. The second call in `shutdown()` is a safe no-op — both calls are needed. The key insight: `new scene.create()` is `async`; its first `await` fires inside the **same Phaser frame** as `shutdown()`, so both run before the new scene ever reaches `joinRoom`. Without the explicit early `leaveRoom`, the inventory snapshot is captured AFTER `joinRoom` reads it.

**How `applyInventory` 3-tier priority prevents the onLeave/onJoin race:**
- Normal room switch: `savedInventory` (client snapshot) is non-empty → Priority 1 fires → **no DB read at all**. The DB save from `onLeave` may still be in flight; we never race with it.
- Page refresh or server restart: `_savedInventory` resets to `{}` → Priority 1 skipped → Priority 2 reads DB (save completed long ago) → items restored.
- Brand-new player: `savedInventory` empty AND no DB record → Priority 3 gives starter pack → `onLeave` saves it to DB for next time.

#### `_bindState` local-player catch-up (already burned — do NOT forget)
- ❌ Using only `$(room.state.players).onAdd(processPlayer)` for the local player in `_bindState` → **`onAdd` does not retroactively fire for players already in the initial-state snapshot** (Colyseus 0.17 pitfall). If `onAdd` misses the local player, `room-ready` is never emitted, `ItemBar` never updates, and inventory appears to "disappear" when switching scenes.
- ✅ Always use the **triple catch-up pattern** (see Proven Patterns below): `onAdd` + sync `forEach` + `onStateChange` fallback, guarded by `trackedSessions`.

#### Scene lifecycle (already burned — do NOT forget)
- ❌ Not setting `this._active = false` in `shutdown()` → stale `onStateChange` / `listen` callbacks keep firing after the scene is torn down because they all check `if (!this._active) return`. ✅ `shutdown()` must ALWAYS start with `this._active = false`.
- ❌ Not resetting `this._room = null` at the top of `create()` → the second time a scene is entered (e.g. player returns to town), `this._room` still holds the previous disconnected room. If `update()` fires before `await joinRoom(...)` resolves it tries to `room.send('move', ...)` on a dead socket. ✅ Always include `this._room = null` in the `create()` init block alongside `this._player = null`.
- ❌ Not guarding `update()` with `this._active` → `update()` fires one frame after `_onChangeRoom` sets `_active = false` but before Phaser processes the scene transition. LocalPlayer calls `room.send(...)` on the abandoned room. ✅ Start every `update()` with `if (!this._active || !this._player) return;`.
- ❌ Emitting `EventBus.emit('current-scene-ready', this)` unconditionally after `await joinRoom(...)` → if the join was abandoned (rapid navigation away), `current-scene-ready` fires on a dead scene AFTER FarmScene/ZoneScene already set `EventBus.lastRoomReady` correctly, overwriting it with the dead scene. ✅ Guard with `if (this._active) EventBus.emit('current-scene-ready', this)`. For ZoneScene, the emit lives INSIDE the `try` block so the stale guard covers it automatically.
- ❌ Logging `console.error` for "Abandoned" join errors → these are intentional cancellations, not real errors. ✅ `if (!String(err?.message).includes('Abandoned')) console.error(...)`.
- ❌ `_onChangeRoom` not setting `this._active = false` before calling `scene.start` → stale async callbacks (onStateChange, listen) may process one more state patch between `_onChangeRoom` and `shutdown()`. ✅ Every `_onChangeRoom` must start with `this._active = false` (all three scenes now do this).

#### FarmScene / tool interactions
- ❌ Putting the harvest check inside the `default` branch of `switch (this._activeTool)` → if the hoe or watering-can is selected and the player clicks a stage-4 tile, the tool's `case` fires and `break`s first; harvest is **never reached** and items never appear in inventory. ✅ Always check `if (tile?.growthStage === 4) { send harvest; return; }` **before** the tool switch so harvest takes priority over any active tool.

#### TypeScript / JavaScript split
- ❌ Adding `.ts` extension or type annotations to any file under `client/src/` → client is **plain JavaScript**
- ❌ Adding `import type` or `interface` to shared constants files (`shared/constants/*.js`) → those must be pure JS
- ❌ Using `enum` in shared constants → ✅ use plain objects: `export const GROWTH_STAGES = { SEED: 0, … }`

#### Player identity / session storage
- ❌ Using `localStorage` for the per-tab username → `localStorage` is **shared across all tabs** in the same browser profile, so every tab gets the same username and the server sees duplicate players. ✅ Use `sessionStorage`: it is **per-tab** (each new tab starts empty → fresh username) and survives page refreshes within the same tab. The only edge case is Chrome's "Duplicate Tab" which copies sessionStorage, but that is acceptable.
- ❌ Assuming `sessionStorage` is shared between tabs — it is NOT. Only `localStorage` is shared. The confusion arose from testing with duplicated tabs rather than genuinely new ones.

---

### 🔁 Proven patterns (copy-paste these)

#### Colyseus state listener (client JS)
```js
import { getStateCallbacks } from '@colyseus/sdk';

const room = await colyseusService.joinLobby();
const $ = getStateCallbacks(room);
$(room.state).listen('playerCount', (value) => {
  playerCount.value = value; // Vue ref
});
```

#### Scene cleanup (always include)
```js
// in every Phaser scene that joins a Colyseus room
shutdown() {
  EventBus.removeAllListeners();   // remove Vue→Phaser listeners
  colyseusService.leave();         // leave the room
}
```

#### Throttled network send
```js
// in LocalPlayer.js update()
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
<div
  :class="open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'"
  class="fixed inset-0 transition-opacity duration-150 z-20"
>
```

#### RemotePlayer click-to-inspect
```js
// RemotePlayer.js
this.container.setInteractive(new Phaser.Geom.Rectangle(-16, -32, 32, 64), Phaser.Geom.Rectangle.Contains);
this.container.on('pointerdown', () => EventBus.emit('player-clicked', { sessionId: this.sessionId, username: this.username }));
```

#### Ghost-player reconciliation (always include in onStateChange)
```js
// in _bindState — inside room.onStateChange, AFTER forEach(processPlayer)
for (const sid of [...this._remotePlayers.keys()]) {
  if (!state.players?.has(sid)) {
    const rp = this._remotePlayers.get(sid);
    if (rp) rp.destroy();
    this._remotePlayers.delete(sid);
    trackedSessions.delete(sid);
  }
}
```
> `$(map).onRemove` is unreliable in Colyseus 0.17. This sweep runs on every state patch and is the only reliable cleanup path.

#### Entity initial-state catch-up (enemies / floor items / resources)
```js
// after $(room.state.enemies).onAdd(addEnemy) :
room.state.enemies?.forEach(addEnemy);          // sync catch-up at bind time
room.onStateChange((state) => {                 // timing-edge-case fallback
  if (!this._active) return;
  state.enemies?.forEach(addEnemy);
});
// addEnemy must guard: if (this._enemies.has(key)) return;
```
> `onAdd` does NOT fire for items already in the map when you subscribe. Both fallbacks are needed.

#### Stale async-join guard (every async create() that awaits joinRoom)
```js
async create() {
  this._active = true;
  this._joinId = (this._joinId || 0) + 1;
  const myJoinId = this._joinId;
  // ... setup ...
  try {
    this._room = await colyseusService.joinRoom(...);
    // _onChangeRoom already called leaveRoom (which abandoned the pending join) —
    // just return silently, no second leaveRoom call needed.
    if (myJoinId !== this._joinId || !this._active) return;
    this._bindState(this._room);
    EventBus.emit('current-scene-ready', this); // only emit if actually ready
  } catch (err) {
    if (!String(err?.message).includes('Abandoned')) {
      console.error('[Scene] Could not join room:', err);
    }
  }
}
```
> Without this guard, a rapid room switch leaves an old `await` in flight; when it resolves it re-binds a dead room on top of the new scene. Note: the stale guard must NOT call leaveRoom — `_onChangeRoom` already did it (and the service-level abandon logic handles cleanup).

#### ColyseusService: pending-join dedup + abandon (prevents N server joins on rapid navigation)
```js
// In ColyseusService:
_pending        = new Map(); // cacheKey → Promise<Room>
_abandonedJoins = new Set(); // promises that must self-destruct on resolve

async joinRoom(name, opts = {}) {
  const cacheKey = this._cacheKey(name, opts.ownerId);
  if (this._rooms.has(cacheKey))   return this._rooms.get(cacheKey);
  if (this._pending.has(cacheKey)) return this._pending.get(cacheKey); // dedup!
  const holder = { promise: null };
  holder.promise = (async () => {
    try {
      const room = await this._client.joinOrCreate(name, joinOpts);
      if (this._abandonedJoins.has(holder.promise)) {
        this._abandonedJoins.delete(holder.promise);
        room.leave().catch(() => {});
        throw new Error(`[ColyseusService] Abandoned join for "${name}" — left immediately`);
      }
      this._rooms.set(cacheKey, room);
      return room;
    } finally {
      if (this._pending.get(cacheKey) === holder.promise) this._pending.delete(cacheKey);
    }
  })();
  this._pending.set(cacheKey, holder.promise);
  return holder.promise;
}

async leaveRoom(name, ownerId = null) {
  const cacheKey = this._cacheKey(name, ownerId);
  const pending = this._pending.get(cacheKey);
  if (pending) { this._abandonedJoins.add(pending); this._pending.delete(cacheKey); }
  const room = this._rooms.get(cacheKey);
  if (room) { this._captureInventory(cacheKey); this._rooms.delete(cacheKey); await room.leave(); }
}
```
> Without the `_pending` dedup, concurrent `joinRoom` calls (from rapid tab clicks before any resolves) each bypass the cache check and fire separate `joinOrCreate` requests — the server sees N `onJoin` calls for the same player and creates N ghost sessions.

#### Harvest-first priority in FarmScene tile actions
```js
_sendTileAction(tx, ty) {
  const tile = this._room.state?.tiles?.get(`${tx},${ty}`);
  // Harvest always wins — checked BEFORE the tool switch
  if (tile?.growthStage === 4) {
    this._room.send('harvest', { x: tx, y: ty });
    return;
  }
  switch (this._activeTool) {
    case 'hoe':      /* till */ break;
    case 'watering_can': /* water */ break;
    default: /* plant seeds */ break;
  }
}
```
> If harvest lives inside `default:`, selecting the hoe on a stage-4 tile enters `case 'hoe':`, breaks, and harvest is never sent.

#### Local-player triple catch-up in `_bindState` (copy into every scene)
```js
// Handles Colyseus 0.17: onAdd does NOT fire retroactively for players already
// in the initial-state snapshot. trackedSessions prevents double-setup.
const trackedSessions = new Set();

const processPlayer = (ps, sessionId) => {
  if (!this._active || trackedSessions.has(sessionId)) return;
  trackedSessions.add(sessionId);

  if (sessionId === room.sessionId) {
    // ── Local player ───────────────────────────────────────────────────
    const payload = { room, sessionId, sceneKey: 'ThisScene' };
    EventBus.lastRoomReady = payload;
    EventBus.emit('room-ready', payload);
    const emit = () => { /* emit player-stats */ };
    emit();
    ['hp', 'energy', 'gold', 'xp', 'level'].forEach(k => $(ps).listen(k, emit));
    return;
  }
  // ── Remote player ─────────────────────────────────────────────────────
  // … RemotePlayer setup …
};

$(room.state.players).onAdd(processPlayer);      // new players joining later
room.state.players?.forEach(processPlayer);      // catch players in initial snapshot
room.onStateChange((state) => {                  // timing edge-case fallback
  if (!this._active) return;
  state.players?.forEach(processPlayer);
  // ghost-sweep for remote players …
});
```
> Without `forEach` + `onStateChange`, items earned in another room appear blank after switching — `room-ready` never fires so `ItemBar` never calls `rebuildSlots`.

#### `_onChangeRoom` — always call `leaveRoom` FIRST (copy into every scene)
```js
_onChangeRoom({ type, ownerId }) {
  this._active = false;
  // Capture _savedInventory synchronously NOW, before Phaser's transition pipeline
  // runs shutdown() → create(). The new scene's first await (joinRoom) fires inside
  // the same frame as shutdown() — if leaveRoom only lives in shutdown() the snapshot
  // is read before it is written.
  colyseusService.leaveRoom('ROOM_NAME', ownerId ?? null); // ← match how you joined

  if (type === 'town')   this.scene.start('GameScene');
  else if (type === 'farm')   this.scene.start('FarmScene', { ownerId });
  else if (['forest','beach','mines'].includes(type)) this.scene.start('ZoneScene', { type });
}
// shutdown() ALSO calls leaveRoom — that second call is a safe no-op.
```

#### Async `onJoin` with `InventoryManager` (copy into every room)
```ts
// Every Colyseus room — onJoin is async so inventory loads before state is sent.
async onJoin(client: Client, options: Record<string, any> = {}) {
  const player = new PlayerSchema();
  player.sessionId   = client.sessionId;
  player.username    = options.username ?? 'Adventurer';
  player.currentRoom = 'room_name';
  player.x = 256; player.y = 256;

  const userId = (options.userId as string | undefined) ?? options.username ?? '';
  this._playerUserIds.set(client.sessionId, userId);

  // Load inventory: snapshot → DB → starter pack (no DB race on rapid switches)
  await InventoryManager.applyInventory(player, options);

  // Set AFTER await — initial state snapshot is sent after onJoin resolves,
  // so the player arrives in the client's state already fully equipped.
  this.state.players.set(client.sessionId, player);
}

// onLeave — fire-and-forget save (DO NOT await — returns a Promise = reconnect hold)
onLeave(client: Client, _code?: number) {
  const player = this.state.players.get(client.sessionId);
  const userId = this._playerUserIds.get(client.sessionId) ?? '';
  if (player && userId) {
    InventoryManager.saveToDb(userId, player).catch(err =>
      console.error('[Room] inventory save failed:', err)
    );
  }
  this.state.players.delete(client.sessionId);
  this._playerUserIds.delete(client.sessionId);
}
```

---

### 📐 Asset verification rule
Before loading any spritesheet, run:
```bash
sips -g pixelWidth -g pixelHeight path/to/asset.png
```
Then compute `cols = width / frameW` and `rows = height / frameH` and confirm they match the expected frame layout. **Never assume frame counts.**

---

### 🧩 Phase execution checklist template
Copy this block at the start of every phase conversation:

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
| UI | **Vue 3 + TailwindCSS** (already installed) | All HUD, menus, modals, inventory — overlaid on Phaser canvas |
| Phaser ↔ Vue bridge | **EventBus** (`src/game/EventBus.js`) | Emit game events to Vue; Vue sends commands back |
| Networking | **@colyseus/sdk** `^0.17` | Real-time state sync client |
| Server | **Colyseus** `^0.17` + **Express** | Authoritative game server |
| Database | **Mongoose** `^9` + **MongoDB** | Player, farm, item persistence |
| Build | **Vite** `^6` | Client dev/build |
| Shared constants | `/shared/constants/` plain **`.js`** files | Crop defs, item catalogue, zone configs — imported by both server (TS) and client (JS) |

> **Language split:** Server is **TypeScript**. Client (Phaser + Vue) is **plain JavaScript**.
> TypeScript _types/interfaces_ live only in the server. Shared _runtime data_ (constants) is written as plain `.js` so the client can import it without a build step.

> ⚠️ **Vue owns the UI. Phaser owns the world.**
> Phaser renders tiles, players, crops, resources.
> Vue renders every button, menu, panel, modal, joystick.
> They talk only through `EventBus`.

---

## 🗂️ Phaser 4 Skill Reference

Consult before writing any Phaser code:

| Task | Skill file |
|---|---|
| Game boot / pixel-art config | `skills/game-setup-and-config/SKILL.md` |
| Scene lifecycle | `skills/scenes/SKILL.md` |
| Loading spritesheets, tilemaps | `skills/loading-assets/SKILL.md` |
| Sprites, depth, origin, tint | `skills/sprites-and-images/SKILL.md` |
| Spritesheet animations | `skills/animations/SKILL.md` |
| Tilemaps (tiles.png) | `skills/tilemaps/SKILL.md` |
| Keyboard / touch input | `skills/input-keyboard-mouse-touch/SKILL.md` |
| Groups / Containers | `skills/groups-and-containers/SKILL.md` |
| Tweens | `skills/tweens/SKILL.md` |
| Camera follow / zoom | `skills/cameras/SKILL.md` |
| Particles (VFX) | `skills/particles/SKILL.md` |
| v3 → v4 migration | `skills/v3-to-v4-migration/SKILL.md` |

> ⚠️ **v4 critical notes:**
> - Import as `import * as Phaser from 'phaser'` (no default export)
> - `pipeline` / `preFX` / `postFX` removed → use `filters.internal` / `filters.external`
> - `BitmapMask` → `FilterMask`
> - Pixel-art: `render: { pixelArt: true, antialias: false }` in GameConfig

---

## 🖼️ Asset Reference

All art lives under `client/public/assets/assets/`.

### Player — `player.png`
- **Sheet size:** 256×384 px
- **Frame size:** 32×32 px → **8 cols × 12 rows** = 96 frames total
- **Row layout:** each of the 6 layers occupies **2 consecutive rows** (left-facing, then right-facing):

| Rows | Layer | Right-facing row | Base frame (right) |
|---|---|---|---|
| 0–1 | `body`   | row 1  | 8  |
| 2–3 | `hair`   | row 3  | 24 |
| 4–5 | `top`    | row 5  | 40 |
| 6–7 | `bottom` | row 7  | 56 |
| 8–9 | `shoes`  | row 9  | 72 |
| 10–11 | `hat`  | row 11 | 88 |

- Use **rows 1, 3, 5, 7, 9, 11 only** — these are the **left-facing** rows; call `sprite.setFlipX(true)` for right movement, `setFlipX(false)` for left.
- **Walk animation:** all 8 frames of the right-facing row (`base` → `base + 7`), `frameRate: 8`, `repeat: -1`
- **Idle:** single frame `base` (first frame of right-facing row), `frameRate: 1`, `repeat: 0`
- Render as a **Phaser Container** with one `Sprite` per layer, all sharing the same anim frame + flipX state.

### Crops — `farming/crops.png`
- **Frame size:** 16×16 px
- **Growth stages (rows):** 0 = seed · 1 = sprout · 2 = mid · 3 = mature · 4 = harvestable
- **Wet variants:** `farming/crops_wet.png` (same layout)
- Crop column order matches `item list.txt` (Carrot = col 0, Tomato = col 1, …)

### Tileset — `tiles/tiles.png`
- 16×16 px tiles. Room grid: **32×32 tiles** = 512×512 px world.
- Load with `this.make.tilemap` + `TilemapGPULayer`.

### Animals — `animals/<name> animation.png`
- Sizes from `info.txt`: Chicken 16×16, Bunny 17×17, Cow 24×24, Goat 19×19, Pig 20×20, Sheep 17×17
- Walk FR: 200 ms | Sleep FR: 300/500/300/700 ms

### Enemies — `enemies/bat/bat_purple.png` ← implement first
- **Sheet size:** 64×96 px → **frame size 16×16**, 4 columns × 6 rows
- **Row layout** (row × 4 frames each):

| Row | Animation | Phaser frames |
|---|---|---|
| 0 | walk-down | 0–3 |
| 1 | walk-up | 4–7 |
| 2 | walk-left | 8–11 |
| 3 | walk-right | 12–15 |
| 4 | idle | 16–19 |
| 5 | die | 20–23 |

- Walk FR: 200ms · Idle FR: 250ms · Die FR: 150ms (play once, then remove)
- `bat_all.png` (192×96) contains purple + black + red variants side-by-side (each 64×96) — use for future variants
- `enemies/slime_*/` folder: same row layout convention; Walk FR 100, Idle FR 250

### Other key assets
| File | Contents |
|---|---|
| `farming/seeds.png` | Seed item icons (16×16, same column order as crops) |
| `farming/tools.png` | Hoe, watering can, scythe, axe, pickaxe |
| `ui/items.png` | Inventory item icons |
| `ui/UI.png` | Panel frames, buttons, slot backgrounds |
| `ui/inventory.png` | Inventory grid background |
| `buildings/buildings.png` | Shop, barn, coop, house |

Full item list: `item list.txt` (77 items: crops, animal products, gems, flowers, misc).

---

## 📁 Target Folder Structure

```
shared/                          ← plain .js constants imported by BOTH server and client
  constants/
    crops.js                     # CROP_DEFS array — grow time, yield, sprite column
    items.js                     # ITEM_CATALOGUE array — all 77 items with metadata
    tiles.js                     # TILE_TYPES object + walkable/tillable flags
    zones.js                     # ZONE_CONFIGS — resource tables per zone type
    enemies.js                   # ENEMY_DEFS — hp, speed, loot table, xp reward
    combat.js                    # WEAPON_STATS — damage range, cooldown, range

server/src/
  db.ts                          # ✅ connectDB()
  types/                         # TypeScript-only — server never ships these to client
    items.ts                     # ItemType enum, IItemDef interface
    farming.ts                   # IFarmTile, ICropDef, GrowthStage enum
    rooms.ts                     # RoomType enum, IZoneConfig
    player.ts                    # IPlayerData (serialisable snapshot)
    combat.ts                    # IEnemyDef, IWeaponStats, ICombatResult
  models/
    Player.ts                    # ✅ userId, username, gold, inventory[]
    PlayerFarm.ts                # ✅ userId, tilemap, objects[], crops[]
    Item.ts                      # ✅ name, type, icon, stackable, value, metadata
  schemas/                       # @colyseus/schema classes (real-time sync)
    InventoryItemSchema.ts       # itemId: string, quantity: number
    PlayerSchema.ts              # x, y, username, gold, hp, maxHp, energy, maxEnergy, xp, level, currentRoom, inventory MapSchema
    FarmTileSchema.ts            # x, y, tilled, watered, cropId, growthStage, plantedAt
    ResourceSchema.ts            # id, type, x, y, quantity, respawnAt
    AnimalSchema.ts              # id, type, x, y, fed, productReady
    FloorItemSchema.ts           # id, itemId, quantity, x, y
    EnemySchema.ts               # id, type, x, y, hp, maxHp, state, targetSessionId
    TradeOfferSchema.ts          # id, fromId, toId, offeredItems MapSchema, requestedItems MapSchema, status
    FarmRoomState.ts             # ownerId, day, tiles MapSchema, animals MapSchema
    ZoneRoomState.ts             # players MapSchema, resources MapSchema, floorItems MapSchema, enemies MapSchema
  rooms/
    MyRoom.ts                    # ✅ hub/lobby — playerCount, chat, trade relay
    FarmRoom.ts                  # private farm — one per player owner
    ZoneRoom.ts                  # shared zones — forest / beach / mines (+ enemies)
  managers/
    FarmManager.ts               # load/save farm, till/plant/water/harvest/growth tick
    ZoneManager.ts               # spawn resources, respawn timers
    EnemyManager.ts              # spawn enemies, AI tick (patrol→chase→attack), loot drop
    CombatManager.ts             # damage calc, hit validation, death handling, loot

client/src/
  game/
    main.js                      # Phaser GameConfig (pixel-art, scene list)
    EventBus.js                  # ✅ Phaser.Events.EventEmitter singleton
    ColyseusClient.js            # ✅ joinLobby(), joinRoom(), leave()
    scenes/
      Boot.js                    # load global assets, go to GameScene
      Preloader.js               # loading bar
      GameScene.js               # town hub: tilemap + player + other players
      FarmScene.js               # farm: crop grid + tools + animals
      ZoneScene.js               # forest/beach/mines: resources + players + enemies
    entities/
      LocalPlayer.js             # layered container + input + attack swing
      RemotePlayer.js            # synced container + click-to-inspect
      Enemy.js                   # enemy sprite + HP bar + AI anim state
  components/
    hud/
      GameOverlay.vue            # root overlay (pointer-events:none when idle)
      TopMenu.vue                # room tabs + shop/market/inventory buttons
      ItemBar.vue                # right-side hotbar (10 item squares)
      Joystick.vue               # mobile virtual joystick (bottom-left)
      InteractionHint.vue        # contextual pill — "E to harvest / till / attack"
      PlayerHud.vue              # HP bar + energy bar + gold + level (top-left strip)
    modals/
      InventoryModal.vue         # 4×9 grid, click to use/drop
      ShopModal.vue              # buy seeds + tools
      MarketModal.vue            # player-to-player live listings
      CraftingModal.vue          # recipe list + craft button
      PlayerContextMenu.vue      # popup on click-another-player: Visit Farm · Trade · (Duel)
      TradeModal.vue             # live negotiation: two inventory panels + accept/decline
  App.vue                        # ✅ mounts PhaserGame + GameOverlay + playerCount
  main.js                        # ✅ Vue app entry
```

---

## ✅ Phase 0 — DONE

- Colyseus server on port 2567, `MyRoom` with live `playerCount` sync
- MongoDB connection (`db.ts`), Mongoose models: `Player`, `PlayerFarm`, `Item`
- Vue 3 + Phaser 4 + Colyseus SDK wired together
- Player count HUD in `App.vue` using `getStateCallbacks`
- `ColyseusClient.js` singleton, `EventBus.js`

---

## Phase 1 — Shared Constants + Server Types

**Goal:** single source of truth for runtime data (shared) and TypeScript contracts (server-only).

---

### Part A — `/shared/constants/` (plain `.js`, imported by both server and client)

These files export raw data objects — no TypeScript syntax, no imports, just `export const`.

#### `shared/constants/crops.js`
```js
export const CROP_DEFS = [
  { id: 'carrot',     seedId: 'carrot_seed',     spriteCol: 0,  growTimePerStageMs: 60_000, waterNeeded: true,  yieldMin: 1, yieldMax: 3 },
  { id: 'tomato',     seedId: 'tomato_seed',     spriteCol: 1,  growTimePerStageMs: 90_000, waterNeeded: true,  yieldMin: 2, yieldMax: 4 },
  { id: 'strawberry', seedId: 'strawberry_seed', spriteCol: 2,  growTimePerStageMs: 75_000, waterNeeded: true,  yieldMin: 2, yieldMax: 5 },
  { id: 'pumpkin',    seedId: 'pumpkin_seed',    spriteCol: 3,  growTimePerStageMs: 120_000, waterNeeded: true, yieldMin: 1, yieldMax: 2 },
  // … all crops from item list.txt in column order
];

export const CROP_BY_ID = Object.fromEntries(CROP_DEFS.map(c => [c.id, c]));
export const GROWTH_STAGES = { SEED: 0, SPROUT: 1, MID: 2, MATURE: 3, HARVEST: 4 };
```

#### `shared/constants/items.js`
```js
export const ITEM_TYPES = { SEED: 'seed', CROP: 'crop', RESOURCE: 'resource',
                            ANIMAL_PRODUCT: 'animal_product', TOOL: 'tool',
                            WEAPON: 'weapon', MISC: 'misc' };

export const ITEM_CATALOGUE = [
  { id: 'carrot',      name: 'Carrot',      type: ITEM_TYPES.CROP,     spriteKey: 'items', spriteFrame: 0,  stackable: true,  maxStack: 99, value: 10 },
  { id: 'carrot_seed', name: 'Carrot Seed', type: ITEM_TYPES.SEED,     spriteKey: 'seeds', spriteFrame: 0,  stackable: true,  maxStack: 99, value: 5  },
  { id: 'hoe',         name: 'Hoe',         type: ITEM_TYPES.TOOL,     spriteKey: 'tools', spriteFrame: 0,  stackable: false, maxStack: 1,  value: 0  },
  // … all 77 items from item list.txt
];

export const ITEM_BY_ID = Object.fromEntries(ITEM_CATALOGUE.map(i => [i.id, i]));
```

#### `shared/constants/zones.js`
```js
export const ZONE_CONFIGS = {
  forest: {
    displayName: 'Forest',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'wood',          count: 12, respawnMs: 120_000 },
      { type: 'pine_cone',     count: 8,  respawnMs: 60_000  },
      { type: 'fawn_mushroom', count: 5,  respawnMs: 90_000  },
      { type: 'violet_webcap', count: 5,  respawnMs: 90_000  },
    ],
  },
  beach: {
    displayName: 'Beach',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'fresh_water_snail', count: 8,  respawnMs: 45_000 },
      { type: 'fresh_water_clam',  count: 8,  respawnMs: 45_000 },
      { type: 'water_bottle',      count: 5,  respawnMs: 30_000 },
    ],
  },
  mines: {
    displayName: 'Mines',
    gridW: 32, gridH: 32, tileSize: 16,
    resources: [
      { type: 'stone',         count: 20, respawnMs: 60_000  },
      { type: 'copper_nugget', count: 8,  respawnMs: 120_000 },
      { type: 'silver_nugget', count: 5,  respawnMs: 180_000 },
      { type: 'gold_nugget',   count: 3,  respawnMs: 300_000 },
      { type: 'diamond',       count: 1,  respawnMs: 600_000 },
    ],
  },
};
```

#### `shared/constants/tiles.js`
```js
export const TILE_TYPES = { GRASS: 0, DIRT: 1, WATER: 2, SAND: 3, STONE: 4, PATH: 5 };
export const TILE_FLAGS = {
  [TILE_TYPES.GRASS]: { walkable: true,  tillable: true  },
  [TILE_TYPES.DIRT]:  { walkable: true,  tillable: false },
  [TILE_TYPES.WATER]: { walkable: false, tillable: false },
  [TILE_TYPES.SAND]:  { walkable: true,  tillable: false },
  [TILE_TYPES.STONE]: { walkable: false, tillable: false },
  [TILE_TYPES.PATH]:  { walkable: true,  tillable: false },
};
```

#### `shared/constants/enemies.js`
```js
export const ENEMY_DEFS = {
  bat_purple: {
    type: 'bat_purple',
    hp: 12,
    speed: 40,           // px/s
    damage: 3,
    aggroRange: 80,      // px — starts chasing when player is within this
    attackRange: 16,     // px — melee
    attackCooldownMs: 1200,
    xpReward: 8,
    loot: [
      { itemId: 'misc_bat_wing', chance: 0.6, min: 1, max: 2 },
      { itemId: 'misc_fang',     chance: 0.2, min: 1, max: 1 },
    ],
    spriteKey: 'bat_purple',  // loaded in Preloader
    frameW: 16, frameH: 16,
    anims: {
      idle:       { frames: [16,17,18,19], fr: 250 },
      walkDown:   { frames: [0,1,2,3],    fr: 200 },
      walkUp:     { frames: [4,5,6,7],    fr: 200 },
      walkLeft:   { frames: [8,9,10,11],  fr: 200 },
      walkRight:  { frames: [12,13,14,15],fr: 200 },
      die:        { frames: [20,21,22,23],fr: 150, repeat: 0 },
    },
  },
  // bat_black, bat_red follow same layout
};
```

#### `shared/constants/combat.js`
```js
export const WEAPON_STATS = {
  sword_basic: { damage: [4, 8],  cooldownMs: 600,  range: 24, knockback: 12 },
  axe_basic:   { damage: [6, 10], cooldownMs: 900,  range: 20, knockback: 20 },
  dagger:      { damage: [2, 5],  cooldownMs: 350,  range: 18, knockback: 5  },
};

export const COMBAT = {
  hitFlashDurationMs: 80,
  invincibilityMs: 600,     // player can't be hit again for this long after a hit
  knockbackDurationMs: 150,
};
```

---

### Part B — `server/src/types/` (TypeScript only — never imported by client)

These give the server type-safety over the JS constants and Colyseus state.

```ts
// server/src/types/items.ts
export type ItemType = 'seed' | 'crop' | 'resource' | 'animal_product' | 'tool' | 'weapon' | 'misc';
export interface IItemDef { id: string; name: string; type: ItemType; spriteKey: string; spriteFrame: number; stackable: boolean; maxStack: number; value: number; }

// server/src/types/farming.ts
export type GrowthStage = 0 | 1 | 2 | 3 | 4;
export interface ICropDef { id: string; seedId: string; spriteCol: number; growTimePerStageMs: number; waterNeeded: boolean; yieldMin: number; yieldMax: number; }

// server/src/types/rooms.ts
export type RoomType = 'farm' | 'town' | 'forest' | 'beach' | 'mines';
export interface IResourceSpawn { type: string; count: number; respawnMs: number; }
export interface IZoneConfig { displayName: string; gridW: number; gridH: number; tileSize: number; resources: IResourceSpawn[]; }
```

---

### Import pattern

**Server (TypeScript):**
```ts
import { CROP_DEFS } from '../../../shared/constants/crops.js';
import type { ICropDef } from '../types/farming.js';
```

**Client (JavaScript, e.g. in FarmScene.js):**
```js
import { CROP_DEFS, CROP_BY_ID, GROWTH_STAGES } from '../../../../shared/constants/crops.js';
```

### Path aliases
- **Server `tsconfig.json`:** add `"paths": { "@shared/*": ["../../shared/*"] }`
- **Client `vite/config.dev.mjs`:** add `'@shared': path.resolve('../shared')` to `resolve.alias`
  (only needed for constants — no TS types on the client side)

---

## Phase 2 — Colyseus Schemas + Room Stubs

**Goal:** all synced state classes registered and working end-to-end.

### `server/src/schemas/`

All with `@colyseus/schema` v4 (`import { Schema, type, MapSchema } from "@colyseus/schema"`):

| Schema | Fields |
|---|---|
| `InventoryItemSchema` | `itemId: string`, `quantity: number` |
| `PlayerSchema` | `sessionId`, `username`, `x`(f32), `y`(f32), `gold`, `hp`(u16), `maxHp`(u16), `energy`(u8), `maxEnergy`(u8), `xp`(u32), `level`(u8), `currentRoom`, `inventory: MapSchema<InventoryItemSchema>` |
| `FarmTileSchema` | `x`(u8), `y`(u8), `tilled`, `watered`, `cropId`, `growthStage`(u8), `plantedAt` |
| `ResourceSchema` | `id`, `type`, `x`(u8), `y`(u8), `quantity`, `respawnAt` |
| `AnimalSchema` | `id`, `type`, `x`(f32), `y`(f32), `fed`, `productReady` |
| `FloorItemSchema` | `id`, `itemId`, `quantity`, `x`(f32), `y`(f32) |
| `EnemySchema` | `id`, `type`, `x`(f32), `y`(f32), `hp`(u16), `maxHp`(u16), `state`(`'idle'\|'patrol'\|'chase'\|'dead'`), `targetSessionId` |
| `TradeOfferSchema` | `id`, `fromSessionId`, `toSessionId`, `offeredItems: MapSchema<InventoryItemSchema>`, `requestedItems: MapSchema<InventoryItemSchema>`, `status`(`'pending'\|'accepted'\|'declined'\|'cancelled'`) |
| `FarmRoomState` | `ownerId`, `day`(u16), `tiles: MapSchema<FarmTileSchema>`, `animals: MapSchema<AnimalSchema>` |
| `ZoneRoomState` | `players: MapSchema<PlayerSchema>`, `resources: MapSchema<ResourceSchema>`, `floorItems: MapSchema<FloorItemSchema>`, `enemies: MapSchema<EnemySchema>` |

### Room stubs in `app.config.ts`
```ts
rooms: {
  my_room:  defineRoom(MyRoom),   // ✅ hub
  farm:     defineRoom(FarmRoom),
  zone:     defineRoom(ZoneRoom), // option: { type: 'forest' | 'beach' | 'mines' }
}
```

---

## Phase 3 — Farm Room Logic

**Goal:** authoritative farm interactions + growth loop + persistence.

### `FarmManager.ts`
- `loadOrCreate(ownerId)` → query `PlayerFarm`, hydrate `FarmRoomState`, default empty 32×32
- `save(ownerId, state)` → upsert `PlayerFarm` document
- `tick(state)` → for each tile with `growthStage < 4` and `watered = true`: increment stage, set `watered = false`

### `FarmRoom.ts` message handlers (all server-authoritative)

| Message | Payload | Validates | Effect |
|---|---|---|---|
| `move` | `{x,y}` | bounds 0–511 | update `PlayerSchema.x/y` |
| `till` | `{x,y}` | not tilled, player ≤48px from tile | `tile.tilled = true` |
| `water` | `{x,y}` | tile tilled, not yet watered | `tile.watered = true` |
| `plant` | `{x,y,cropId}` | tilled + empty + seed in inventory | deduct seed, set cropId, stage=0, plantedAt=now |
| `harvest` | `{x,y}` | `growthStage === 4` | add yield to inventory, reset tile |

- Growth tick: `this.clock.setInterval(() => FarmManager.tick(state), 60_000)`
- Auto-save: `this.clock.setInterval(() => FarmManager.save(ownerId, state), 30_000)`
- `onDispose`: final save
- Visitors: any player can join farm with `{ ownerId }` option; only owner's actions validate

---

## Phase 4 — Zone Room Logic

**Goal:** shared harvesting with respawning resources + enemy spawning groundwork.

### `ZoneManager.ts`
- `spawnResources(state, config)` → populate `state.resources` from `IZoneConfig.resources`
- `scheduleRespawn(room, resource, config)` → `room.clock.setTimeout(() => { resource.quantity = def.count }, def.respawnMs)`

### `ZoneRoom.ts` message handlers

| Message | Payload | Validates | Effect |
|---|---|---|---|
| `move` | `{x,y}` | bounds check | update player x/y |
| `harvest` | `{resourceId}` | player ≤48px, quantity > 0 | decrement qty, add item to inventory, schedule respawn if qty=0 |
| `drop` | `{itemId,qty}` | item in inventory | remove from inventory, add `FloorItemSchema` to state |
| `pickup` | `{floorItemId}` | player ≤32px, item exists | add to inventory, remove floor item |
| `attack` | `{enemyId}` | weapon equipped, player ≤`weaponRange`px, enemy alive, cooldown elapsed | `CombatManager.playerHitsEnemy()` |
| `trade-request` | `{targetSessionId}` | target exists in room | create `TradeOfferSchema`, notify target |
| `trade-update` | `{offeredItems[]}` | active trade offer exists | update offer items |
| `trade-accept` | `{tradeId}` | both sides have items, trade pending | swap inventories atomically |
| `trade-decline` | `{tradeId}` | — | remove offer, notify both parties |

Zone resource tables (defined in `shared/constants/zones.js`):
- **Forest:** trees → Wood, Pine Cone; mushroom patches → Fawn Mushroom, Violet Webcap
- **Beach:** water spots → Fresh Water Snail, Clam, Water Bottle; flower patches
- **Mines:** rock nodes → Stone, Copper/Silver/Gold Nugget, Diamond, Ruby, Emerald

---

## Phase 4b — Combat & Enemies

**Goal:** server-authoritative combat with bat_purple as the first enemy type.

### `shared/constants/enemies.js`
Already defined in Phase 1 — `ENEMY_DEFS.bat_purple` with loot table, aggro range, stats.

### `server/src/managers/EnemyManager.ts`

```ts
spawnEnemies(room: ZoneRoom, state: ZoneRoomState, zoneType: string): void
  // place enemies at random walkable tiles, avoid player spawn area

aiTick(room: ZoneRoom, state: ZoneRoomState): void
  // called every 200ms via room.clock.setInterval
  // for each enemy:
  //   'idle'   → random wander every 2–4s
  //   'patrol' → walk toward a random waypoint
  //   'chase'  → move toward targetPlayer; attack if in range
  //   'dead'   → skip
  // transition idle→chase when a player enters aggroRange
  // transition chase→idle when no player within aggroRange * 1.5

attackPlayer(enemy: EnemySchema, player: PlayerSchema, room: ZoneRoom): void
  // validate cooldown, apply damage to player.hp
  // if player.hp ≤ 0: respawn player at zone entrance with 1hp
  // emit 'player-damaged' to that client (flash red on client)
```

### `server/src/managers/CombatManager.ts`

```ts
playerHitsEnemy(player: PlayerSchema, enemy: EnemySchema, weaponId: string): ICombatResult
  // look up WEAPON_STATS[weaponId]
  // roll damage in [min, max]
  // apply knockback vector to enemy position
  // decrement enemy.hp
  // if enemy.hp ≤ 0: killEnemy()
  // return { damage, killed }

killEnemy(enemy: EnemySchema, player: PlayerSchema, state: ZoneRoomState, room: ZoneRoom): void
  // enemy.state = 'dead'
  // roll loot from ENEMY_DEFS[enemy.type].loot — add to player inventory
  // award xp to player; check for level-up (level = floor(sqrt(xp / 50)))
  // schedule removal from state after die animation (~600ms)
  // schedule respawn via ZoneManager after 30s
```

### ZoneRoom wiring

```ts
onCreate() {
  EnemyManager.spawnEnemies(this, this.state, zoneType);
  this.clock.setInterval(() => EnemyManager.aiTick(this, this.state), 200);
}
```

### Enemy AI state machine

```
[idle] ──── player enters aggroRange ────► [chase]
  │                                           │
  └── random wander timer ──► [patrol]        └── player leaves aggroRange*1.5 ──► [idle]
                                              │
                                              └── player in attackRange + cooldown elapsed ──► attack()
```

### Bat purple — zone assignment
- Spawn in **Forest** (3–5 bats) and **Mines** (2–4 bats)
- Not in Beach or Town

---

## Phase 5 — Phaser Game Scene

> Read: `skills/tilemaps`, `skills/sprites-and-images`, `skills/animations`, `skills/cameras`, `skills/input-keyboard-mouse-touch`, `skills/groups-and-containers`

### Phaser config (`game/main.js`)
```js
{
  type: Phaser.AUTO,
  width: 512, height: 512,
  render: { pixelArt: true, antialias: false },
  backgroundColor: '#2d5a27',
  scene: [Boot, Preloader, GameScene, FarmScene, ZoneScene],
  parent: 'game-container'
}
```

### `game/entities/LocalPlayer.js`
Encapsulates the local player container, input, and attack:
- Layered Container as described in player asset section
- `update(cursors, joystickDir)` — movement + animation
- `swing(weaponId)` — plays a one-shot arc tween on a weapon sprite child, sends `attack` message to nearest enemy in range

### `game/entities/RemotePlayer.js`
- Same layered container, no input
- `syncTo(x, y)` — smooth tween to new server position
- **Click / tap to inspect:** `container.setInteractive()` → `'pointerdown'` → `EventBus.emit('player-clicked', { sessionId, username, x, y })`
- Vue `PlayerContextMenu.vue` listens to this event and shows the popup

### `game/entities/Enemy.js`
```js
// client/src/game/entities/Enemy.js
export class Enemy {
  constructor(scene, schema) { /* load bat_purple spritesheet, create sprite */ }
  syncTo(schema)  { /* tween to schema.x/y, update anim based on schema.state + direction */ }
  showDamage(amount) { /* floating damage number tween, red flash */ }
  die() { /* play die anim once, then destroy after 600ms */ }
  updateHpBar(hp, maxHp) { /* Phaser.GameObjects.Graphics bar above sprite */ }
}
```

### `GameScene.js` additions

**Tilemap** — 32×32 grid, tile size 16px (unchanged)

**Enemy rendering (ZoneScene only)**
```js
state.enemies.onAdd((enemy, key) => {
  const e = new Enemy(this, enemy);
  this.enemies.set(key, e);
  $(enemy).listen('hp',    v => e.updateHpBar(v, enemy.maxHp));
  $(enemy).listen('state', v => { if (v === 'dead') e.die(); });
  $(enemy).listen('x',     _ => e.syncTo(enemy));
  $(enemy).listen('y',     _ => e.syncTo(enemy));
});
state.enemies.onRemove((_, key) => this.enemies.get(key)?.destroy());
```

**Attack input**
- Space / left-click on enemy when weapon type is selected in ItemBar
- Weapon range visualised as brief arc sprite tween
- If nearest enemy is within `WEAPON_STATS[activeItem].range` px → `room.send('attack', { enemyId })`
- Server responds by updating `enemy.hp` in state → triggers `showDamage` tween on client

**Click on remote player**
```js
// in RemotePlayer.js
this.container.on('pointerdown', () => {
  EventBus.emit('player-clicked', { sessionId, username, x: this.container.x, y: this.container.y });
});
```

**Camera** — `startFollow(container)`, zoom 2×, bounded to 512×512 (unchanged)

---

## Phase 6 — Vue UI Overlay

> Vue owns ALL UI. Phaser only emits events, never touches the DOM.

### Mobile-first layout
```
┌──────────────────────────────────────┐
│  TopMenu  [Farm·Town·Forest·Beach·Mines]  [🛒][📈][🎒]  │  48px
├──────────────────────────────────────┤
│                                      │
│           Phaser Canvas              │  flex-grow
│                                      │
│  [Joystick ⬤]           [ItemBar]  │  mobile bottom strip
└──────────────────────────────────────┘
```

### `GameOverlay.vue`
```vue
<div style="position:fixed;inset:0;pointer-events:none;z-index:10">
  <TopMenu />
  <ItemBar />
  <Joystick v-if="isMobile" />
  <InteractionHint />
  <!-- modals via Teleport -->
</div>
```

### `TopMenu.vue`
- Tab buttons: Farm · Town · Forest · Beach · Mines
- Icon buttons: 🛒 Shop · 📈 Market · 🎒 Inventory
- Click tab → `EventBus.emit('change-room', RoomType)`
- Mobile: `overflow-x: auto`, icon-only below 480px

### `ItemBar.vue`
- 10 slots, vertical column, right edge
- Each slot: 48×48px, item icon + quantity badge
- Active slot: glowing border
- Feeds from `room.state.players[mySessionId].inventory` via `getStateCallbacks`
- Click → select active item → `EventBus.emit('active-item-changed', itemId)`

### `Joystick.vue`
- Rendered only if `'ontouchstart' in window`
- Touch `pointerdown` / `pointermove` / `pointerup`
- Emits `EventBus.emit('joystick-move', { dx, dy })` on every `pointermove`
- GameScene reads this same as keyboard input

### `InteractionHint.vue`
- Listens `EventBus.on('interaction-available', …)` → shows pill
- Listens `EventBus.on('interaction-gone')` → hides pill
- Text examples: "E — Till" · "E — Plant" · "E — Harvest" · "E — Pick up"
- CSS fade transition; auto-dismiss after 3s

### `PlayerHud.vue` (top-left strip)
- HP bar (red), Energy bar (green), Gold counter, Level badge
- Listens `EventBus.on('player-stats', …)` to update values reactively
- Thin bars, pixel-art style, always visible

### `PlayerContextMenu.vue`
- Listens `EventBus.on('player-clicked', { sessionId, username, x, y })`
- Appears near the clicked player's screen position (clamped to viewport edges)
- Options:
  - **🌾 Visit Farm** → `EventBus.emit('change-room', { type: 'farm', ownerId: sessionId })`
  - **🤝 Trade** → `room.send('trade-request', { targetSessionId })` + open `TradeModal`
  - *(Future) ⚔️ Duel* — placeholder, disabled for now
- Closes on `Escape` or click-outside

### `TradeModal.vue`
Opens after both players accept the trade request (server sends confirmation).

```
┌──────────────────────────────────────────────┐
│  Trade with PlayerName                    [X] │
├─────────────────────┬────────────────────────┤
│  Your offer         │  Their offer            │
│  [item slots 4×3]   │  [item slots 4×3]       │
│  [+ Add Item]       │  (read-only)            │
├─────────────────────┴────────────────────────┤
│  [❌ Decline]              [✅ Accept]        │
└──────────────────────────────────────────────┘
```

- Local player drags items from inventory into "Your offer" panel
- `room.send('trade-update', { offeredItems })` on every change
- Server broadcasts updated `TradeOfferSchema` to both clients
- Both must click Accept for the swap to execute
- Either can Decline at any time — items returned, modal closes

### Updated modals table

| Modal | Opens with | Key data source |
|---|---|---|
| `InventoryModal.vue` | `I` key / 🎒 button | `room.state.players[myId].inventory` |
| `ShopModal.vue` | 🛒 button | `shared/constants/items.js` prices |
| `MarketModal.vue` | 📈 button | `MyRoom` state listings |
| `CraftingModal.vue` | crafting bench interaction | `shared/constants/recipes.js` |
| `PlayerContextMenu.vue` | click remote player sprite | EventBus `player-clicked` event |
| `TradeModal.vue` | trade-request accepted by both | `ZoneRoomState.tradeOffers` MapSchema |

**Keyboard shortcuts** (wired in `App.vue` `@keydown`):
`I` = Inventory · `M` = Market · `C` = Crafting · `Escape` = close all · `E` = interact · `1-9` = hotbar slots · `Space` = attack (when weapon equipped)

---

## Phase 7 — Farm Scene (Client)

### `FarmScene.js`
- Connect: `client.joinOrCreate('farm', { ownerId: myUserId })`
- Render base tileset layer (grass/path) via `TilemapGPULayer`
- Crop sprites from `farming/crops.png` (16×16), placed on tile centre:
  - Frame index = `cropColIndex * 5 + growthStage`
- `state.tiles.onAdd / onChange` → update or create crop sprite
- Wet tile tint: check `tile.watered`, apply blue tint to soil tile
- Active tool from `EventBus.on('active-item-changed')` drives click behaviour:
  - **Hoe** + click → `room.send('till', {x, y})`
  - **Watering can** + click tilled tile → `room.send('water', {x, y})`
  - **Seed** + click tilled+empty tile → `room.send('plant', {x, y, cropId})`
  - **Hand** + click stage-4 crop → `room.send('harvest', {x, y})`

---

## Phase 8 — Items, Drops & Pickup

- `FloorItemSchema` already in `ZoneRoomState`
- Client: render floor items as small sprites from `ui/items.png`; click = `room.send('pickup', …)`
- Server validates proximity (≤32px)
- Item `use` behaviours (in `shared/constants/items.ts`):
  - **Seed** → auto-select + opens plant mode
  - **Tool** → set active tool in ItemBar
  - **Food/potion** → `room.send('use-item', { itemId })`; server restores energy/health
  - **No use** → can drop: `room.send('drop', { itemId, qty: 1 })`

---

## Phase 9 — Polish

- **Player walk animations:** all 6 layers in sync via container
- **Crop grow pop:** `this.tweens.add({ scale: 1.3 → 1.0, duration: 200 })` on stage change
- **Harvest VFX:** particle burst from `skills/particles/SKILL.md`
- **Sound:** `this.sound.play('sfx_till')` etc. — `skills/audio-and-sound/SKILL.md`
- **Animal idle animations:** load per `info.txt` frame rates
- **Responsive:** Vue `window.innerWidth` watcher; compact TopMenu + bottom ItemBar row on mobile
- **Accessibility:** `role="button"`, `aria-label` on all interactive Vue elements

---

## Phase 10 — Cleanup & Docs

- `server/src/db/seed.ts`: seed test player + default empty farm
- Root `README.md`: setup steps, controls table, env vars, architecture diagram
- `server/README.md`: all Colyseus message types documented
- Zero `// TODO` comments
- `npm run dev` (client + server) with zero errors/warnings

---

## 🔌 EventBus Contract

| Direction | Event | Payload |
|---|---|---|
| Phaser → Vue | `current-scene-ready` | `scene` |
| Phaser → Vue | `player-stats` | `{ hp, maxHp, energy, maxEnergy, gold, xp, level }` |
| Phaser → Vue | `interaction-available` | `{ type, label }` |
| Phaser → Vue | `interaction-gone` | — |
| Phaser → Vue | `player-clicked` | `{ sessionId, username, x, y }` — opens PlayerContextMenu |
| Phaser → Vue | `player-damaged` | `{ amount, remainingHp }` — flash red, update HUD |
| Phaser → Vue | `enemy-killed` | `{ type, xp }` — XP popup, update HUD |
| Phaser → Vue | `trade-incoming` | `{ fromSessionId, username }` — show accept/decline banner |
| Vue → Phaser | `joystick-move` | `{ dx, dy }` (−1 to 1) |
| Vue → Phaser | `change-room` | `{ type: RoomType, ownerId? }` |
| Vue → Phaser | `active-item-changed` | `itemId` string |
| Vue → Phaser | `interact` | — |
| Vue → Phaser | `attack` | — (swing with active weapon, find nearest enemy) |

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

On tab click: Vue emits `change-room`. GameScene calls `this.scene.start(target, opts)`.
Each scene joins its room `onCreate()` and leaves on `shutdown` / `onDestroy`.

---

## 📋 Checklist

- [x] Phase 0 — Foundation (Colyseus + Vue + DB + player count)
- [ ] Phase 1 — Shared constants + server types (crops, items, zones, enemies, combat)
- [ ] Phase 2 — Colyseus schemas + room stubs (incl. EnemySchema, TradeOfferSchema, extended PlayerSchema)
- [ ] Phase 3 — FarmRoom + FarmManager
- [ ] Phase 4 — ZoneRoom + ZoneManager (resources + trade messages)
- [ ] Phase 4b — Combat: EnemyManager + CombatManager + bat_purple first
- [ ] Phase 5 — Phaser GameScene (tilemap + layered player + RemotePlayer click + Enemy entity)
- [ ] Phase 6 — Vue UI overlay (TopMenu, ItemBar, Joystick, PlayerHud, PlayerContextMenu, TradeModal)
- [ ] Phase 7 — FarmScene client (crop grid + tool interactions)
- [ ] Phase 8 — Items, floor drops, pickup
- [ ] Phase 9 — Polish (animations, VFX, sound, responsive)
- [ ] Phase 10 — Cleanup, seed script, docs
