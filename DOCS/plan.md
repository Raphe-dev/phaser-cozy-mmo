# CozzyMMO — Live Backlog & Plan

> Living document. Update when a slice ships or priorities change.  
> **Last updated:** 2026-08-06 (ground-loot plan locked for next session; PLV-1 still primary long-term)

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

### Design constraints (cozy MMO, not homework)

- **One primary goal** on the quest tracker for new players; veterans may pin up to ~3.
- **No empty walking tax** until authored maps exist — transitions stay short; flavor is in *why* you travel, not transit time.
- **Shared zones stay friendly** — personal quest credit; no kill-stealing rage design.
- **Rewards: cosmetic + convenience ≥ raw power** so multiplayer doesn’t become gear score.
- **Server-authoritative** quest complete / inventory remove / gold grant.
- **Data-driven content** (`npcs.js`, `quests.js`, recipes later) so new content is content, not code.
- **Tiled maps are a manual quality pass later** — do not block living systems on map art.

---

## North star — what makes this game great

CozzyMMO wins when a session looks like:

> Check crops → pet animals → read the board (“Jonah needs shells”) → beach in the rain → turn in → buy a seed → visit a friend’s farm → chat → log off with something growing.

### Three pillars

| Pillar | What it is | Emotion |
|--------|------------|---------|
| **A — Home (farm)** | Ownership, routine, beauty, animals, build | “my place” |
| **B — Outing (zones)** | Short goals; tools matter; weather/time flavor; light danger | “I went somewhere” |
| **C — People (town + multiplayer)** | NPCs with memory; players with farms; trade; visits; festivals | “someone noticed” |

Everything new should feed at least one pillar. **Tiled maps polish how B looks; quests + animals + travel fiction + events polish how A/B/C feel.**

### Core rhythm (alive world)

| Loop | Cadence | Systems |
|------|---------|---------|
| Morning chores | every login / every day | farm, animals, wilt/care |
| Outing | 10–20 min | zones, tools, soft combat, fishing later |
| Turn-in / market | back in town | NPCs, board, shop, prices |
| Social | optional | farm visit, trade, chat, emotes |
| Overnight change | while offline / between days | day clock, weather, respawns, produce, mail |

**Shipped today:** strong chores + atmosphere + animal care + farm overview + equip UX + mobile HUD.  
**Open hole:** outing *purpose* (NPCs/quests), turn-in, overnight change, and travel fiction beyond top tabs.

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
| **P2 Living world juice** | Footstep dust/splash; tree/scarecrow wind sway; fireflies (clear night); procedural ambient audio beds |
| **P2 UX** | Weather forecast modal (click clock); camera fade map transitions |
| **P0 Tool tiers** | Basic/Iron/Steel (`toolFamily` + `tier`); cast speed, hit power, yield; scythe harvest bonus; shop sells upgrades |
| **P0 Tool art** | Generated `farm_tools.png` (5 tools × 3 tiers); hotbar/inventory/shop wired to `farm_tools` |
| **P0 Level-up FX** | In-world ring + sparkles + DOM float; sheet flash + toast |
| **Item icons** | Shared `itemIcon.js` + SVG letter-tile placeholder; floor-item letter fallback |
| **P1 Trees** | `tree_nodes.png` canopy + trunk-scale stump; chop FX; trunk/stump solids; respawn restores tree |
| **Gather UX** | Auto multi-hit channel until depleted; tools work from **inventory/hotbar** (no equip required); best-tier cast bonus |
| **Navigation (utility)** | TopMenu tabs: Farm / Town / Forest / Beach / Mines → `SceneTransition` + Colyseus rooms |
| **P3 Animals** | Happiness/hunger, pet/feed (hay), produce floor drops (egg/truffle), hearts VFX; animals persist to Mongo + offline care; rename; growth |
| **P3 Farm Home UI** | `FarmOverviewModal` (F / Home) — crops + animals from anywhere via `/api/farm-status`; live on farm; `AnimalInfoModal` on click |
| **P3 Animal FAB** | Near animal → action button **Feed** (has hay + fullness &lt; 80%) or **Pet** (full ≥ 80% or no food + happiness &lt; 90%); Space / E same rules |
| **Item icons** | Animal inventory icons (dedicated 16px extracts); `weapons.png` sword/axe/dagger sheet; `iconUrl` + encoded CSS urls |
| **Hotbar equip** | Manual hotbar layout (localStorage); inventory **Equip** / assign slots 1–0 / double-click; remove from bar; no auto-shuffle after customize |
| **Inventory popover** | Fixed viewport-clamped item popover (desktop + mobile) — does not shift grid |
| **Mobile / Capacitor HUD** | Safe-area insets; two-row TopMenu; bottom horizontal hotbar; FAB/chat/joystick/toasts/modals fit small screens + notches |
| **P4 Ground loot** | Zone gather → floor drops; magnet vacuum; Model B chips (max 2); 30s private; outline VFX; procedural pop/tick SFX |

---

## Session recap — 2026-08-05 → 2026-08-06

### Animals & farm life (P3 core)
- Extended `AnimalSchema` + `AnimalManager`: happiness, hunger, name, produce timer, pet cooldown, care decay, produce floor drops.
- Server: `pet-animal`, `feed-animal`, `rename-animal`; care/produce ticks; XP awards for pet/feed.
- Persist animals on `PlayerFarm` + offline care/produce catch-up on farm load.
- Client: click animal → `AnimalInfoModal` (stats, pet, feed, rename); hearts on pet; hay in shop **Supplies**.
- Produce: chicken → `white_egg` (~20 min), pig → `truffle` (~40 min) when cared for.
- Farm overview: **Home / F** modal; live Colyseus on own farm; `GET /api/farm-status` elsewhere.
- Action FAB near animals: **Feed** vs **Pet** from fullness / hay / happiness rules.

### Icons & catalogue
- Piglet/chick: real icons under `animals/icons/` (not flowers / empty frames).
- Weapons sheet `farming/weapons.png` (32×32 × 3) wired like `farm_tools`.
- `itemIcon.js`: safe `url("…")`, single-frame sheets, `iconUrl` override.

### Equip / hotbar / inventory UX
- User-controlled hotbar (`setHotbarSlot`, `equipItem`, `clearHotbarSlot`); persisted per username.
- Inventory: Equip, set slot, remove from bar; double-click equip; slot badges.
- Item detail is a **floating popover** (anchored + viewport-clamped) on all sizes.

### Mobile / Android readiness
- `viewport-fit=cover`, `100dvh`, CSS safe-area vars.
- Compact TopMenu: zone row + full-width action strip; publishes `--hud-top-h`.
- Hotbar: bottom dock + horizontal scroll on mobile.
- Joystick / FAB / chat / toasts / modals respect safe areas and small viewports.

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

---

### PLV — Living Village (primary focus — maps not required)

Highest leverage path to “great to play.” Data-driven; reuses inventory, skills, day/weather, rooms.

#### PLV-1 — NPCs + quest core

| Status | Item |
|--------|------|
| ⬜ | **`shared/constants/npcs.js`** — 4–6 town NPCs (name, sprite, tile pos, dialogue pools, quest ids) |
| ⬜ | **`shared/constants/quests.js`** — gather / do-action / kill / deliver / visit defs + rewards |
| ⬜ | **`QuestManager`** + player `activeQuests` / `completedQuests` (persist Mongo + session) |
| ⬜ | **`NpcEntity`** — clickable sprite, bobbing nametag |
| ⬜ | **`NpcDialogueModal`** — lines + Accept / Turn In |
| ⬜ | **`QuestTracker` HUD** — progress (e.g. `3/5 carrots`); pin primary goal |
| ⬜ | Server messages: `accept-quest`, `complete-quest`, progress hooks on gather/kill/skill events |

*Reference sketch: `plan-goingForward.prompt.md` Phase 23 (extend with types below).*

#### PLV-2 — Travel fiction

| Status | Item |
|--------|------|
| ⬜ | **Landmarks** — town signposts / dock / mine mouth → same `SceneTransition`, in-world click or proximity + `E` |
| ⬜ | **Soft gates** — energy cost, tool-tier hint, time-of-day *bonus* (not hard lock), quest unlock pins zone |
| ⬜ | **Social travel** — farm visit prominence (context menu + optional “online friends on farm” toast) |
| ⬜ | **Fast-travel unlocks** — complete intro quest once → pin zone on map/tab HUD |
| ⬜ | Optional slow-travel flavor vignette (2–4s) — polish only, never mandatory grind |
| ✅ | TopMenu tabs (keep as power-user / accessibility layer) |

#### PLV-3 — Notice board + mail

| Status | Item |
|--------|------|
| ⬜ | **Town notice board** — 3 rotating **dailies** from day number + weather bias |
| ⬜ | **Mailbox** (town and/or farm) — quest parcels, visitor notes, “Vera bought your copper” flavor later |
| ⬜ | Daily refresh tied to existing wall-clock day (`DayNightManager.getDay()`) |

#### PLV-4 — NPC life juice

| Status | Item |
|--------|------|
| ⬜ | Dialogue lines vary by **weather** and **time of day** |
| ⬜ | Simple **relationship rank** 0–5 after turn-ins → shop discount or unique daily |
| ⬜ | Short idle paths / face-player (2 waypoints enough) |
| ⬜ | Ambient non-quest NPCs (kid, dog, bird) — one-line click |
| ⬜ | Rain: optional umbrella prop on outdoor NPCs |
| ⬜ | Night town: lit windows (even simple rect lights) |

#### PLV-5 — Events & market breath

| Status | Item |
|--------|------|
| ⬜ | **Market price drift** — weather / day / quest demand tables (even deterministic fake demand) |
| ⬜ | **Clock events** — golden-hour XP bonus; weekly harvest festival window |
| ⬜ | **Festival grounds** room (event-only) — market, contest hooks |
| ⬜ | Rare world chatter broadcast (“A golden pine cone appeared in the forest”) |
| ⬜ | Soft **titles** / cosmetics as quest rewards (“Forest Friend”, “Night Miner”) |

---

### P1 — World identity (visual / spatial)

| Status | Item |
|--------|------|
| ⬜ | **Tiled maps** — **manual quality pass later** (edges, props, tile collision layers). Do **not** block PLV. |
| ✅ | Tree chop → stump → respawn (sprites + solids) |
| ⬜ | **Procedural zone dressing** (no Tiled): prop scatter, landmark sprites (well, dock, mine entrance), zone-colored ground tint |
| ⬜ | Dress forest / beach / mines once tiles exist (paths, rocks, water edge) |
| ⬜ | Ore/rock sprites (still procedural gems/circles until then) |
| ⬜ | Optional: pine visual variant on some wood nodes |
| ⬜ | **Zone identity rules** (gameplay, ship anytime): night bat density; rain → more mushrooms; storm beach rares; mines always dark |

*Reference: Phase 15 for Tiled workflow when ready. Identity first via rules + props.*

---

### P2 — Cozy atmosphere

| Status | Item |
|--------|------|
| ✅ | Global day/night cycle |
| ✅ | Day/night HUD clock + forecast popup |
| ✅ | Weather (profiles, rain, clouds, wind, shadows, shafts) |
| ✅ | Living-world juice (footsteps, sway, fireflies, ambient audio) |
| ✅ | Weather crossfade + scene fade transitions |
| ⬜ | Seasons (Phase 20 — crop gating + palette; after farm depth or with board bias) |
| ⬜ | Optional: real SFX loops under `assets/assets/sfx/` (procedural ambients work without files) |
| ⬜ | Dynamic torch / lantern lighting (Phase 22) — mines permanent dark |

*Reference: Phases 14, 19, 20, 22.*

---

### P3 — Farm life depth (Home pillar)

| Status | Item |
|--------|------|
| ✅ | **Animal panel** — pet, feed, produce floor drops, hearts (happiness/hunger); rename; stats |
| ✅ | **Farm overview (Home / F)** — crops + animals from anywhere (`/api/farm-status` + live on farm) |
| ✅ | Animal persistence + offline care catch-up on farm load |
| ✅ | Animal FAB context (feed/pet); weapon + animal inventory icons; equip/hotbar UX; mobile HUD |
| ⬜ | **Build mode** — fences, placed objects, ghost tile, workbench later |
| ⬜ | Farm **guestbook** / visitor notes / “favorite farm” list |
| ⬜ | Crop ready toast / soft cue on login |
| ⬜ | Breeding (later) |
| ⬜ | House / barn interior rooms (tiny static scenes when build exists) |

*Reference: Phases 16 & 18. Animal care loop is live; remaining P3 is build/social polish.*

---

### P4 — Outing verbs & combat content

| Status | Item |
|--------|------|
| ✅ | **Ground loot + magnet pickup** — Stardew-style zone gather (Model B chips, 30s private, outline VFX) |
| ⬜ | **Fishing** minigame at beach (and farm pond later) — rainy-day verb (Phase 21) |
| ⬜ | **Mine depths** — same mines scene, `depth` param: harder spawns, better ore |
| ⬜ | Spawn / use more enemy types (`bat_black`, `bat_red` defs exist) |
| ⬜ | Crit / weak-hit feedback differentiation |
| ⬜ | Aggro leash / multiplayer threat polish |
| ⬜ | Server cast-duration validation (anti-cheat parity) |

---

## Ground loot (shipped)

> ✅ Implemented. Stardew-style zone gather: ground drops, magnet, 30s private, Model B chips, outline VFX.

| Piece | Behavior |
|-------|----------|
| Deplete | `rollYield` → scatter floor stacks (not bag insert); `gather-yield` float still shows |
| Chips | ~10%+/hit while node alive; +per tier; max **2**/node; pure bonus |
| Private | `ownerId` + `privateUntil` 30s; then free-for-all |
| Magnet | Server 150ms + on move; client lerp pull; `loot-pickup` SFX |
| Manual drop | Public (no private window) |
| VFX | Tight rounded outline on icon (not ground disc); private = dimmer |
| Constants | `shared/constants/loot.js` |

**Follow-ups:** farm harvest ground pops; enemy loot privacy; authored pop SFX files.

---

---

### P5 — Crafting & economy depth

| Status | Item |
|--------|------|
| ⬜ | **Crafting** — recipes, workbench, CraftingModal, quick-craft (Phase 24) |
| ⬜ | Craft-gated quest type (after crafting ships) |
| ⬜ | Trade UX polish |
| ⬜ | Bank / storage (if inventory pressure appears) |

---

### P6 — Polish / ops

| Status | Item |
|--------|------|
| ⬜ | More authored SFX (footsteps, UI, quest fanfare) |
| ⬜ | Death / respawn UX polish |
| ⬜ | Emotes / pose / photo-friendly framing |
| ⬜ | Friend-online toast (“Mira is on their farm”) |
| ⬜ | Mongo indexes / backup notes |

---

## Places to visit

### Existing rooms (densify before widening)

| Place | Why go today | Time / weather flavor |
|-------|--------------|------------------------|
| **Farm** | Crops, animals, decorate, host friends | Rain auto-waters; night quiet; visitors |
| **Town** | NPCs, shop, quests, board, chat hub | Day vs night lines; market hours later |
| **Forest** | Wood, forage, soft combat | Night: more bats / fireflies; rain: mushrooms |
| **Beach** | Shells, water, future fishing | Storm: rarer shells; dawn fishing bonus later |
| **Mines** | Ore tiers, combat, risk | Always dark (identity); depths as harder tier |

**Rule:** densify these five with reasons and soft rules before adding many new zones.

### Future destinations (only if they unlock a new verb)

| Place | Verb / role | Notes |
|-------|-------------|-------|
| Public garden / plaza | Social always-on | benches, board, seasonal props |
| Mine depths | Risk / reward | param on existing mines room |
| Festival grounds | Events | weekend / harvest fair only |
| Player house / barn interior | Expression | after build mode |
| Shared outing instance | Party gather | optional; same ZoneRoom is enough at first |

**Rule of thumb:** one new destination only if it unlocks a new verb (fish, bake, duel, dance, dive, decorate).

### Procedural identity without Tiled

- Zone-specific spawn tables (already partly in `ZONE_CONFIGS`)
- Prop scatter (rocks, driftwood, stumps)
- Signature landmark sprites (well, dock, mine entrance, signpost)
- Enemy density and loot table mods by time/weather
- Optional ground tint / palette per zone

---

## Ways to travel

| Layer | What | Status / plan |
|-------|------|----------------|
| **A. Tabs** | Instant room switch (TopMenu) | ✅ shipped — keep forever |
| **B. Landmarks** | Signpost, dock, mine mouth → fade + room change | ⬜ PLV-2 |
| **C. Soft gates** | Energy, tool tier, quest unlock, time *bonus* | ⬜ PLV-2 |
| **D. Social** | Visit farm; follow friend; party to town | partial (visit farm ✅); polish ⬜ |
| **E. Slow flavor** | Optional 2–4s travel vignette / “bus” | ⬜ polish only |

Implementation note: landmarks call the same `EventBus.emit('change-room', …)` / `SceneTransition` path as tabs — **fiction is UX, not a second router.**

---

## NPCs & quests (design)

### Starter cast (4–6 is enough)

| NPC | Role | Quest flavors |
|-----|------|----------------|
| **Eli** (farmer) | Crops, farm pride | gather carrots/wheat; water N tiles; deliver produce |
| **Vera** (smith) | Tools, mines | bring ore; “test the iron axe”; tool-tier soft gates |
| **Mira** (forager) | Forest, mushrooms | forage sets; night-only mushroom |
| **Jonah** (beach) | Shells, future fish | beach basket; storm shell |
| **Innkeep / Captain** | Social hub | visit 3 farms; chat once; deliver gift |
| **Warden** | Soft combat | clear 5 bats; bring wings |

Personality > roster size. Ambient one-line NPCs can pad the town later.

### Quest types (match current code; craft later)

| Type | Mechanic | Day-1? |
|------|----------|--------|
| **Gather** | Own N of item → turn-in removes items | ✅ |
| **Do action** | Till / water / chop / mine N times (progress on skill events) | ✅ |
| **Kill / clear** | Defeat N enemies of type | ✅ |
| **Deliver** | Parcel from A → B (forces travel) | ✅ |
| **Visit** | Enter farm / zone / talk to NPC | ✅ |
| **Daily board** | 3 rotating dailies from day + weather | ✅ with board |
| **Weekly story** | Chain of ~3 steps → cosmetic/title | mid |
| **Craft** | Recipe complete | after Phase 24 |

### Quest feel rules

- Always offer one gentle **primary nudge** on the tracker.
- Turn-in is theater: short dialogue, XP/gold floats, heart/emote.
- **Fail-soft** — free abandon; dailies refresh with day clock.
- Multiplayer-safe: personal progress in shared zones; delivers never soft-lock others.
- Rewards that matter now: gold, skill XP, seeds, tool vouchers, **titles**, **hat/scarf cosmetics**, farm decorations.
- Avoid: 40-step epics, exclusive BIS gear from quests, rare RNG walls.

### Data shape (sketch)

```js
// shared/constants/npcs.js
export const NPC_DEFS = {
  farmer_eli: {
    name: 'Eli',
    sprite: 'npc_eli',
    scene: 'town',
    tileX: 18, tileY: 12,
    dialogue: {
      default: ['Need fresh crops for the festival!'],
      rain: ['Stay dry out there.'],
      night: ['Early to bed for farmers…'],
    },
    quests: ['gather_carrots', 'gather_wheat'],
  },
};

// shared/constants/quests.js
export const QUEST_DEFS = {
  gather_carrots: {
    type: 'gather',
    label: 'Carrot Harvest',
    description: 'Bring Eli 5 carrots.',
    npcId: 'farmer_eli',
    require: { itemId: 'carrot', qty: 5 },
    reward: { gold: 80, skillXp: { farming: 50 } },
  },
  deliver_vera_ore: {
    type: 'deliver',
    label: 'Ore for Vera',
    description: 'Take Mira’s sample ore to Vera in town.',
    fromNpc: 'forager_mira',
    toNpc: 'blacksmith_vera',
    grantOnAccept: { itemId: 'quest_ore_sample', qty: 1 },
    require: { itemId: 'quest_ore_sample', qty: 1 },
    reward: { gold: 60, skillXp: { mining: 20 }, title: 'Courier' },
  },
};
```

Server: `acceptQuest` / `completeQuest` / progress listeners; persist on leave like skills.

---

## Living systems (world moves without you)

### Push existing systems into gameplay

| System | Living twist |
|--------|----------------|
| **Day/night** | NPC schedules & lines; mine night bonus; night forage; fireflies already sell night |
| **Weather** | Board bias (“rainy: mushroom run”); market prices; beach storm rares |
| **Resource respawn** | Shared scarcity in ZoneRooms — healthy multiplayer tension |
| **Farm rain water** | Keep; add multi-day neglect wilt when seasons/care exist |
| **Farm visits** | Guestbook, ratings, “favorite”, online toast |

### High-value living additions (priority order)

1. **NPCs + quests + tracker** — routes players through existing systems ← **next**  
2. **Travel landmarks + visit UX** — purpose over tabs alone  
3. ~~**Animals with hearts**~~ — ✅ shipped (P3)  
4. **Board dailies + mail** — every day feels different  
5. **Fishing *or* build** — one new verb / expression  
6. **Events + market breath** — village has a calendar  
7. **Crafting** — longer goals + craft quests  
8. **Seasons** — crop identity + board/market  
9. **Manual Tiled maps** — places look as good as they play  

### Delight sprinkles (ship alongside features)

- NPC wave after completed quest when player walks by  
- Rain umbrella on outdoor NPCs  
- Night town window lights  
- First mines entry: one-line Warden tip  
- Friend online toast  
- Crop-ready soft toast on farm enter  
- Quest complete: skill + global XP floats + short fanfare (reuse level-up language)  
- Seasonal rename of board (“Spring Planting Board”) even before full seasons  

---

## Ideal session loop (acceptance fantasy)

Use as a playtest checklist when PLV slices ship:

1. Login → farm: crops state readable; animals need care (FAB feed/pet)  
2. Board or Eli offers a clear goal  
3. Outing uses tools / zone identity / weather  
4. Return to town → turn-in theater  
5. Optional: shop, visit a farm, chat  
6. Logout with growth or a daily still pending for next day  

---

## Suggested next sprints

| Order | Focus | Why |
|-------|--------|-----|
| **1** | **PLV-1 NPCs + quest core** | Biggest “alive” multiplier; routes through farm/zones/skills |
| **2** | **PLV-2 Travel fiction** | Landmarks + soft unlocks; tabs remain |
| **3** | **PLV-3 Board + mail** | Daily rhythm on existing day clock |
| **4** | **P3 Animals** | Home pillar retention |
| **5** | **P4 Fishing *or* P3 Build** | New verb / expression (pick one) |
| **6** | **PLV-5 Events + market breath** | Calendar + economy juice |
| **7** | **P5 Crafting** | Longer goals; craft quests |
| **8** | **P4 Combat content + mine depths** | Roster + risk tiers |
| **9** | **P2 Seasons** | After farm depth or with crop gating |
| **10** | **P1 Manual Tiled maps** | Quality art pass when gameplay loop is loved |

### Recommended default for next session: **PLV-1 NPCs + quest core**

**Why:** Progression + gather + atmosphere are solid. The open hole is **purpose and people** — not tiles. Ship 2–3 NPCs, gather + deliver quests, dialogue modal, tracker; then landmarks.

**Explicitly deferred:** full Tiled pipeline (manual later). Light procedural props OK anytime.

### Shippable first slice (PLV-1 MVP)

1. `npcs.js` + `quests.js` with Eli + Vera + Mira (3 NPCs)  
2. 4–6 quests: gather crops, gather ore, forage set, deliver town→town, kill bats, visit forest  
3. `QuestManager` + schema fields + persist  
4. `NpcEntity` in `GameScene` (town)  
5. `NpcDialogueModal` + `QuestTracker`  
6. Progress: inventory count for gather; kill hook for bats; visit on zone enter  

Do **not** block on craft quests, relationship ranks, or new art beyond simple NPC sprites / colored placeholders.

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

**Living hooks on this clock (future):**
- Dailies / board seed off `getDay()`  
- NPC dialogue pools by time segment + weather  
- Festival windows by day-of-week from day number  
- Market demand tables keyed by weather  

### Skills / XP

| Skill | Awards XP on |
|-------|----------------|
| **Farming** | Till, water, plant, harvest; bare-hand forage |
| **Woodcutting** | Axe node deplete (+ small hit XP) |
| **Mining** | Pickaxe node deplete (+ small hit XP) |
| **Combat** | Enemy kill (`xpReward` via `XpManager`) |
| **Fishing** | (planned) catch success |
| **Crafting** | (planned) craft complete |

- Formula: `xpForLevel(n) = 100 * n²`, max level **50** (`shared/constants/skills.js`)
- Skill awards also grant **10%** (min 1) to global `player.xp`
- Manager: `server/src/managers/XpManager.ts`
- UI: `CharacterSheetModal.vue`, key **`C`**, TopMenu **Skills**
- Quest rewards should call `XpManager` (never invent a second XP path)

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
- Future: guestbook / visitor list on farm enter; visit-type quests use registry presence.

### Combat multiplayer

- Local: `LocalPlayer.swing` → `playSwingVfx` + `room.send('swing', …)` + optional `attack`
- Server `ZoneRoom`: broadcast `player-swing` except sender
- Remote: `RemotePlayer.playSwing` via `SwingVfx.js`
- Quest kill progress: server-side on confirmed kill only

### Enemy tackle

- Client-scheduled after telegraph (`COMBAT.enemyTelegraphMs`); sine-bump offset (proxy tween), not sprite x/y yoyo
- Do not force idle after tackle — resume walk/chase

### Scene transitions / travel

- `SceneTransition.transitionTo` fades camera out (~220ms), leaves room, starts next scene
- Destination scenes call `cameras.main.fadeIn(~280ms)` in `create`
- Tabs and future landmarks must share this path
- TopMenu tabs: `farm | town | forest | beach | mines` (`TopMenu.vue`)

### Quests (planned architecture)

| Piece | Role |
|-------|------|
| `shared/constants/npcs.js` | NPC defs |
| `shared/constants/quests.js` | Quest defs |
| `QuestManager.ts` | accept / progress / complete / rewards |
| `QuestProgressSchema` | per-quest progress fields |
| `PlayerSchema` | `activeQuests`, `completedQuests` (+ titles later) |
| Mongo + `PlayerSessionStore` | persist across rooms like skills/inventory |
| `NpcEntity.js` | world sprite |
| `NpcDialogueModal.vue` | dialogue + accept/turn-in |
| `QuestTracker.vue` | HUD progress |

### Zones (current)

See `shared/constants/zones.js`: **forest** (wood, pine cone, mushrooms), **beach** (shells, bottle), **mines** (stone → diamond). Tool family checks via `items.js` helpers.

---

## Important files (quick map)

| Path | Role |
|------|------|
| `DOCS/plan.md` | This backlog + living vision |
| `plan-goingForward.prompt.md` | Detailed phase designs (15–24) |
| `shared/constants/skills.js` | XP formula + awards |
| `shared/constants/combat.js` | Weapons, i-frames, shake, telegraph timings |
| `shared/constants/actions.js` | Cast durations, tier cast/hit/yield helpers |
| `shared/constants/weather.js` | Weather table, wind, forecast, growth/move mods |
| `shared/constants/items.js` | Item defs + `toolFamily` / `tier` + family helpers |
| `shared/constants/zones.js` | Zone resource tables |
| `shared/constants/animals.js` | Animal defs + care/produce + mood helpers |
| `server/src/managers/AnimalManager.ts` | Roam, growth, care, pet, feed, produce |
| `server/src/models/PlayerFarm.ts` | Crops + animals + lastCareAt |
| `client/src/components/modals/AnimalInfoModal.vue` | Pet / feed / stats panel (click animal) |
| `client/src/components/modals/FarmOverviewModal.vue` | Farm Home — crops + animals from anywhere |
| `client/src/components/modals/InventoryModal.vue` | Equip + floating item popover |
| `client/src/stores/playerState.js` | Hotbar order persist + equip API |
| `client/public/assets/assets/farming/weapons.png` | Weapon icons (sword / axe / dagger @ 32px) |
| `client/public/assets/assets/animals/icons/` | Inventory icons for piglet / chick |
| `GET /api/farm-status` | Snapshot of crops/animals for overview UI |
| `shared/constants/enemies.js` | Enemy defs (bats) |
| `shared/constants/npcs.js` | **(planned)** NPC defs |
| `shared/constants/quests.js` | **(planned)** Quest defs |
| `client/src/utils/itemIcon.js` | Shared Vue icon styles + missing-asset placeholders |
| `client/src/game/LevelUpFx.js` | In-world level-up fanfare |
| `client/public/assets/assets/farming/farm_tools.png` | Tool tier sprites (5×3 @ 32px) |
| `client/public/assets/assets/tiles/tree_nodes.png` | Tree + stump (and pine variants) |
| `client/src/game/entities/ResourceNode.js` | Tree sprites, stump, solids, chop/respawn VFX |
| `client/src/game/scenes/GameScene.js` | Town hub — **NPC spawn target** |
| `client/src/game/scenes/ZoneScene.js` | Auto-gather loop, inventory tools, solid resolve |
| `client/src/game/scenes/FarmScene.js` | Personal farm + visitors |
| `server/src/managers/DayNightManager.ts` | Global clock + weather + presence publish |
| `server/src/managers/FarmManager.ts` | Growth tick + rain auto-water |
| `server/src/managers/FarmRoomRegistry.ts` | Live farm room lookup |
| `server/src/managers/XpManager.ts` | Skill + global XP |
| `server/src/managers/PlayerSessionStore.ts` | Cross-room inventory/skills snapshot |
| `server/src/managers/QuestManager.ts` | **(planned)** |
| `client/src/game/DayNightSystem.js` | Day grade, stars, hosts weather + ambient life |
| `client/src/game/WeatherSystem.js` | Weather profiles, rain, haze, shadows, shafts, crossfade |
| `client/src/game/atmosphereState.js` | Shared wall-clock + weather snapshot |
| `client/src/game/AmbientAudio.js` | Procedural weather/time beds |
| `client/src/game/AmbientLife.js` | Fireflies |
| `client/src/game/FootstepFx.js` | Walk dust / rain splash |
| `client/src/game/WindSway.js` | Prop sway from wind |
| `client/src/game/SceneTransition.js` | Room router + fade out |
| `client/src/game/ActionChannel.js` | Client cast channels (tool speed hooks) |
| `client/src/components/hud/TopMenu.vue` | Zone tabs + weather/clock; compact two-row mobile layout |
| `client/src/components/hud/ItemBar.vue` | Hotbar (right desktop / bottom mobile) |
| `client/public/style.css` | Safe-area + FAB + dvh shell for Capacitor |
| `client/src/components/modals/WeatherForecastModal.vue` | 7-day forecast |
| `client/src/components/modals/ShopModal.vue` | Buy seeds/tools |
| `client/src/components/modals/TradeModal.vue` | Player trade |
| `client/src/components/modals/PlayerContextMenu.vue` | Visit farm · Trade |

---

## Phase cross-reference (`plan-goingForward.prompt.md`)

| Phase | Topic | Plan status |
|-------|--------|-------------|
| 14 | Day/night | ✅ shipped |
| 15 | Tiled maps | ⬜ deferred — **manual quality later** |
| 16 | Farm building | ⬜ P3 |
| 17 | Skills / sheet | ✅ core shipped (+ tool tiers) |
| 18 | Animals pet/feed/produce | ✅ P3 |
| 19 | Weather | ✅ shipped (snow → seasons) |
| 20 | Seasons | ⬜ P2 |
| 21 | Fishing | ⬜ P4 |
| 22 | Torch lighting | ⬜ P2 |
| 23 | NPCs & quests | ⬜ **PLV-1 (next)** — expanded in this doc |
| 24 | Crafting | ⬜ P5 |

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
| 2026-08-05 | **Session wrap:** P0 progression closed; next was tiled maps |
| 2026-08-05 | **Vision refresh:** living village north star; densify places; travel layers; NPC cast + quest types; board/mail; animals; events/market; delight list; **Tiled deferred to manual pass**; next recommended = **PLV-1 NPCs + quest core** |
| 2026-08-05 | **P3 Animals + Farm Home UI:** happiness/hunger stats; pet/feed/produce; Mongo persist; Farm Overview modal (F / Home); AnimalInfoModal click panel; hay in shop Supplies |
| 2026-08-06 | **Icons:** animal inventory icons; `weapons.png` sheet; itemIcon url/encoding fix |
| 2026-08-06 | **Hotbar equip:** manual slots, Equip/assign from inventory, localStorage layout, remove from bar |
| 2026-08-06 | **Mobile/Capacitor HUD:** safe areas, two-row top nav, bottom hotbar, modal/popover fixes |
| 2026-08-06 | **Animal FAB:** Feed vs Pet from fullness/hay/happiness; Space + E |
| 2026-08-06 | **Inventory popover:** fixed anchored panel (no grid shift); session wrap → next **PLV-1** |
| 2026-08-06 | **Plan: ground loot** — magnet pickup, Model B chips, 30s private, outline VFX |
| 2026-08-06 | **Shipped ground loot:** ZoneRoom floor spawn + chips + magnet; FloorItem outline; private 30s; `shared/constants/loot.js` |
