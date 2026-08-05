# CozzyMMO — Live Backlog & Plan

> Living document. Update when a slice ships or priorities change.  
> **Last updated:** 2026-08-05 (session: progression + tools/trees/gather UX)

---

## How to use this file

1. Pick the highest open **P-tier** item that matches the current focus.
2. Implement one coherent slice (shippable, no half-wired systems).
3. Move items into **Shipped** with a short note; bump “Last updated”.
4. Prefer server-authoritative game state; **client JS (not TS)**; Colyseus **0.17** patterns.

### Stack constraints (do not fight these)

| Layer | Notes |
|-------|--------|
| Client | Phaser 4 + Vue 3, plain JS under `client/src/` |
| Server | TypeScript, Colyseus rooms under `server/src/rooms/` |
| Shared | `shared/constants/*` (skills, combat, crops, zones, weather, …) |
| Pixel art | `render.pixelArt: true` → use **DOM** for crisp float/cast UI (`WorldText`, `FloatingTextLayer`, `CastLabel`) |
| Farms | **Never** `joinOrCreate('farm')` for isolation — use `FarmRoomRegistry` + `joinById` / `create` (see Multiplayer) |

---

## Shipped (verified)

| Area | What landed |
|------|-------------|
| **Sync / rooms** | `PlayerSessionStore`, shared `playerState` HUD, soft scene router, leave timeouts |
| **Farm / gather** | Crop centering + growth bars, `ActionChannel`, fast harvest/plant, DOM cast labels |
| **Combat juice** | I-frames, light camera shake, tiny knockback, directional swipe VFX |
| **Enemy tackle** | Local sine-bump dash (proxy tween), frozen walk frame, resume chase (no idle flash) |
| **Presentation** | Zoom/scale, DOM loot/dmg/XP floats, nametags, remote chat bubbles |
| **P0 Progression (core)** | Skills + global XP, awards, character sheet (`C` / Skills), level-up toasts, session + Mongo persist |
| **Remote attack VFX** | `swing` message → broadcast `player-swing` → `RemotePlayer.playSwing` + shared `SwingVfx.js` |
| **Farm multiplayer** | `RemotePlayer`s on farm; **`FarmRoomRegistry`** (`ownerId → roomId`); `GET /api/farm-room`; client join by registry / cache / create — **isolated personal farms + visit works** |
| **P2 Day/night** | Wall-clock day (1 real hour = 1 day); `DayNightManager` + room `day-night`; ColorMatrix + night overlay + stars; live TopMenu clock |
| **P2 Weather** | Daily deterministic roll (sunny/cloudy/rain/storm) + wind; strict profiles; farm auto-water + growth/move mods |
| **P2 Atmosphere polish** | World-space rain/shadows/shafts; rain velocity-aligned; cloud haze without white flash; weather crossfade ~2.6s |
| **P2 Living world** | Footstep dust/splash; tree/scarecrow wind sway; fireflies (clear night); procedural ambient audio beds |
| **P2 UX** | Weather forecast modal (click clock); camera fade map transitions |
| **P0 Tool tiers** | Basic/Iron/Steel (`toolFamily` + `tier`); cast speed, hit power, yield; scythe harvest bonus; shop sells upgrades |
| **P0 Tool art** | Generated `farm_tools.png` (5 tools × 3 tiers); hotbar/inventory/shop wired to `farm_tools` |
| **P0 Level-up FX** | In-world ring + sparkles + DOM float; sheet flash + toast |
| **Item icons** | Shared `itemIcon.js` + SVG letter-tile placeholder; floor-item letter fallback |
| **P1 Trees** | `tree_nodes.png` canopy + trunk-scale stump; chop FX; trunk/stump solids; respawn restores tree |
| **Gather UX** | Auto multi-hit channel until depleted; tools work from **inventory/hotbar** (no equip required); best-tier cast bonus |

---

## Priority backlog (open)

### P0 — Progression leftovers

| Status | Item |
|--------|------|
| ✅ | **Tool tiers** — Basic/Iron/Steel; cast / hits / yield |
| ✅ | Level-up fanfare VFX |
| ✅ | Generated tool sprites + icon placeholders |
| ✅ | Auto-continue multi-hit gather + inventory tool ownership |

*P0 progression slice is closed for now.*

### P1 — World identity

| Status | Item |
|--------|------|
| ⬜ | **Tiled maps** (edges, props, tile collision layers) |
| ✅ | Tree chop → stump → respawn (sprites + solids) |
| ⬜ | Dress forest / beach / mines (paths, rocks, water edge) |
| ⬜ | Optional: ore/rock sprites (still procedural gems/circles) |
| ⬜ | Optional: pine visual variant on some wood nodes |

*Reference: `plan-goingForward.prompt.md` Phase 15.*

### P2 — Cozy atmosphere

| Status | Item |
|--------|------|
| ✅ | Global day/night cycle |
| ✅ | Day/night HUD clock + forecast popup |
| ✅ | Weather (profiles, rain, clouds, wind, shadows, shafts) |
| ✅ | Living-world juice (footsteps, sway, fireflies, ambient audio) |
| ✅ | Weather crossfade + scene fade transitions |
| ⬜ | Seasons (Phase 20 — after maps or with crop gating) |
| ⬜ | Optional: real SFX loops under `assets/assets/sfx/` (procedural ambients work without files) |

*Reference: Phases 14, 19, 20.*

### P3 — Farm life depth

| Status | Item |
|--------|------|
| ⬜ | Build mode (fences, placed objects, ghost tile) |
| ⬜ | Animal panel (pet, feed, produce drops, hearts) |
| ⬜ | Breeding (later) |

*Reference: Phases 16 & 18.*

### P4 — Combat content

| Status | Item |
|--------|------|
| ⬜ | Spawn / use more enemy types (`bat_black`, `bat_red` defs exist) |
| ⬜ | Crit / weak-hit feedback differentiation |
| ⬜ | Aggro leash / multiplayer threat polish |
| ⬜ | Server cast-duration validation (anti-cheat parity) |

### P5 — Polish / ops

| Status | Item |
|--------|------|
| ⬜ | More authored SFX (footsteps, UI) — procedural ambient already covers weather beds |
| ⬜ | Death / respawn UX polish |
| ⬜ | Trade UX polish |
| ⬜ | Mongo indexes / backup notes |

---

## Suggested next sprints

| Order | Focus | Why |
|-------|--------|-----|
| **1** | **P1 tiled maps** | Biggest remaining world upgrade; real edges, props, collision tiles |
| **2** | **P1 zone dressing** | Paths/water/rocks once tile pipeline exists (or light procedural dress) |
| **3** | **P3 farm build + animals** | Cozy non-combat loop depth |
| **4** | **P4 combat content** | Juice is solid; enemy roster is thin |
| **5** | **P2 seasons** | After maps or with crop gating |

### Recommended default for next session: **P1 tiled maps**

**Why:** Progression + gather feel solid. Trees already chop/stump/block. The open hole is **authored world** (Tiled layers, terrain edges, real collision grid) rather than flat procedural grass.

**This session — quick ref (tools / trees / gather):**
- `farm_tools.png` — hoe/can/scythe/axe/pick × basic/iron/steel
- `tree_nodes.png` — full tree + trunk-scale stump (pine frames ready)
- Tools: inventory ownership (not active slot); auto multi-hit gather until done
- Solids: trunk/stump/rock circle collision on zones (client-side slide)
- Cast/hit/yield: `shared/constants/actions.js` + skill levels

---

## Key architecture notes (for the next agent)

### Atmosphere / day-night / weather

| Concept | Detail |
|---------|--------|
| Day length | **1 real hour = 1 game day** (`DAY_MS = 3_600_000`) |
| Time source | Wall clock `(Date.now() % DAY_MS) / DAY_MS` — client HUD ticks live; server broadcasts weather/day |
| Weather | Deterministic per day: `rollWeatherForDay(day)` in `shared/constants/weather.js` |
| Profiles | **sunny** = shafts+dust; **cloudy** = haze+shadows only; **rain/storm** = rain; **no camera lightning flash** |
| Cloud ground shadows | Depth **1** (above tiles, **under** players/props) |
| Rain alignment | `RainAlignedParticle` sets angle from velocity after update (Phaser sets rotate before velocity on emit) |
| Crossfade | ~2.6s on weather change (`WeatherSystem._xfade`) |
| Ambient audio | Procedural Web Audio (`AmbientAudio.js`); unlock on first click/key |
| Forecast | Click TopMenu clock → `WeatherForecastModal` |

**Strict weather rules (do not regress):**
- Cloudy must **not** rain or flash white.
- Particle `alpha` custom ops need **`onEmit: () => 0`** (default emit alpha is 1 → white pop).
- Prefer `killAll()` when turning emitters off.

### Skills / XP

| Skill | Awards XP on |
|-------|----------------|
| **Farming** | Till, water, plant, harvest; bare-hand forage |
| **Woodcutting** | Axe node deplete (+ small hit XP) |
| **Mining** | Pickaxe node deplete (+ small hit XP) |
| **Combat** | Enemy kill (`xpReward` via `XpManager`) |

- Formula: `xpForLevel(n) = 100 * n²`, max level **50** (`shared/constants/skills.js`)
- Skill awards also grant **10%** (min 1) to global `player.xp`
- Manager: `server/src/managers/XpManager.ts`
- UI: `CharacterSheetModal.vue`, key **`C`**, TopMenu **Skills**

### Farms (critical)

```
Owner opens farm  → create (if no live room) → FarmRoomRegistry.register(ownerId, roomId)
Visitor visits    → GET /api/farm-room?ownerId=… → joinById(roomId)
Reopen after F5   → localStorage cozzymmo_farm_v3_${ownerId} → joinById, else registry, else create
```

- **Do not** reintroduce `joinOrCreate('farm')` without a working filter — it collapsed all players into one farm.
- Visit farm uses **username as ownerId** (same as `userId` / session username in this project).
- `FarmScene` spawns `RemotePlayer`s for other sessions in the same room.
- Rain auto-waters tilled crops via `FarmManager.applyRainWater` while wet.

### Combat multiplayer

- Local: `LocalPlayer.swing` → `playSwingVfx` + `room.send('swing', …)` + optional `attack`
- Server `ZoneRoom`: broadcast `player-swing` except sender
- Remote: `RemotePlayer.playSwing` via `SwingVfx.js`

### Enemy tackle

- Client-scheduled after telegraph (`COMBAT.enemyTelegraphMs`); sine-bump offset (proxy tween), not sprite x/y yoyo
- Do not force idle after tackle — resume walk/chase

### Scene transitions

- `SceneTransition.transitionTo` fades camera out (~220ms), leaves room, starts next scene
- Destination scenes call `cameras.main.fadeIn(~280ms)` in `create`

---

## Important files (quick map)

| Path | Role |
|------|------|
| `DOCS/plan.md` | This backlog |
| `shared/constants/skills.js` | XP formula + awards |
| `shared/constants/combat.js` | Weapons, i-frames, shake, telegraph timings |
| `shared/constants/actions.js` | Cast durations, tier cast/hit/yield helpers |
| `shared/constants/weather.js` | Weather table, wind, forecast, growth/move mods |
| `shared/constants/items.js` | Item defs + `toolFamily` / `tier` + family helpers |
| `client/src/utils/itemIcon.js` | Shared Vue icon styles + missing-asset placeholders |
| `client/src/game/LevelUpFx.js` | In-world level-up fanfare |
| `client/public/assets/assets/farming/farm_tools.png` | Tool tier sprites (5×3 @ 32px) |
| `client/public/assets/assets/tiles/tree_nodes.png` | Tree + stump (and pine variants) |
| `client/src/game/entities/ResourceNode.js` | Tree sprites, stump, solids, chop/respawn VFX |
| `client/src/game/scenes/ZoneScene.js` | Auto-gather loop, inventory tools, solid resolve |
| `server/src/managers/DayNightManager.ts` | Global clock + weather + presence publish |
| `server/src/managers/FarmManager.ts` | Growth tick + rain auto-water |
| `server/src/managers/FarmRoomRegistry.ts` | Live farm room lookup |
| `server/src/managers/XpManager.ts` | Skill + global XP |
| `server/src/managers/PlayerSessionStore.ts` | Cross-room inventory/skills snapshot |
| `client/src/game/DayNightSystem.js` | Day grade, stars, hosts weather + ambient life |
| `client/src/game/WeatherSystem.js` | Weather profiles, rain, haze, shadows, shafts, crossfade |
| `client/src/game/atmosphereState.js` | Shared wall-clock + weather snapshot |
| `client/src/game/AmbientAudio.js` | Procedural weather/time beds |
| `client/src/game/AmbientLife.js` | Fireflies |
| `client/src/game/FootstepFx.js` | Walk dust / rain splash |
| `client/src/game/WindSway.js` | Prop sway from wind |
| `client/src/game/SceneTransition.js` | Room router + fade out |
| `client/src/game/ActionChannel.js` | Client cast channels (tool speed hooks) |
| `client/src/components/hud/TopMenu.vue` | Zone tabs + weather/clock chip |
| `client/src/components/modals/WeatherForecastModal.vue` | 7-day forecast |
| `plan-goingForward.prompt.md` | Detailed phase designs (15+) |

---

## Changelog

| Date | Note |
|------|------|
| 2026-03-26 | Created from session backlog |
| 2026-03-26 | P0 core: skills, XpManager, character sheet, persistence |
| 2026-03-26 | Remote swipes; farm remotes; joinOrCreate farm bug → FarmRoomRegistry |
| 2026-03-26 | **Verified multiplayer + farms OK; plan refreshed for next session** |
| 2026-08-05 | **P2 day/night:** DayNightManager + client DayNightSystem + TopMenu clock |
| 2026-08-05 | **P2 weather + live clock:** weather roll, WeatherSystem, farm auto-water; HUD wall-clock |
| 2026-08-05 | **P2 polish:** forecast modal; world-space FX; rain alignment; no lightning flash; cloud alpha fix |
| 2026-08-05 | **P2 living world:** footsteps, wind sway, fireflies, ambient audio, weather crossfade, scene fades |
| 2026-08-05 | **Session wrap:** P2 closed; next recommended = **P0 tool tiers** |
| 2026-08-05 | **P0 tool tiers + level-up FX:** iron/steel tools, cast/hit/yield, scythe harvest bonus, fanfare VFX, icon placeholders |
| 2026-08-05 | **Tool art:** generated `farm_tools.png` (basic/iron/steel), wired into catalogue/UI |
| 2026-08-05 | **P1 trees:** `tree_nodes.png` canopy + stump (trunk-scaled), chop FX, solids, respawn |
| 2026-08-05 | **Gather UX:** auto multi-hit until depleted; tools from inventory (not only active slot) |
| 2026-08-05 | **Session wrap:** P0 progression closed; next recommended = **P1 tiled maps** |
