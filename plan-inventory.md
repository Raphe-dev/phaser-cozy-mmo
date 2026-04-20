# 📦 Inventory / Combat Manager Separation

## Problem

`CombatManager` currently does two unrelated things:

| Method | Responsibility |
|---|---|
| `playerHitsEnemy` | Combat |
| `killEnemy` | Combat + loot drop (calls `addItem` internally) |
| `addItem` | **Inventory** |
| `removeItem` | **Inventory** |
| `applyStarterInventory` | **Inventory / onboarding** |

As the game grows (crafting, trading, quests, shops, bank, consumables…), all of those features will need inventory helpers. Putting them in `CombatManager` means non-combat code imports a combat file, and the file keeps growing with no logical boundary.

---

## Goal

Two managers with a clear single responsibility each:

| Manager | Owns |
|---|---|
| `InventoryManager` | `addItem`, `removeItem`, `applyStarterInventory` — and any future helpers (stackMerge, hasItem, hasGold, transferItem, …) |
| `CombatManager` | `playerHitsEnemy`, `killEnemy` — imports `InventoryManager` for loot drops |

Every room (`MyRoom`, `FarmRoom`, `ZoneRoom`) and any future room imports **`InventoryManager`** for inventory work and **`CombatManager`** only when combat is needed.

---

## Files affected

| File | Change |
|---|---|
| `server/src/managers/InventoryManager.ts` | **Create** — move `addItem`, `removeItem`, `applyStarterInventory` here |
| `server/src/managers/CombatManager.ts` | Remove the three inventory methods; import `InventoryManager`; update `killEnemy` loot call |
| `server/src/rooms/MyRoom.ts` | Replace `CombatManager` import with `InventoryManager` |
| `server/src/rooms/FarmRoom.ts` | Replace `CombatManager` import with `InventoryManager` |
| `server/src/rooms/ZoneRoom.ts` | Keep `CombatManager` for attack; replace inventory calls with `InventoryManager` |
| `plan.md` (Known pitfalls) | Add note: inventory ops → `InventoryManager`, combat → `CombatManager` |

---

## Step-by-step execution plan

### Step 1 — Create `InventoryManager.ts`

`server/src/managers/InventoryManager.ts`

```ts
import { PlayerSchema } from "../schemas/PlayerSchema.js";
import { InventoryItemSchema } from "../schemas/InventoryItemSchema.js";

export class InventoryManager {

  /** Add qty to a player's inventory slot, creating the slot if absent. */
  static addItem(player: PlayerSchema, itemId: string, qty: number): void { … }

  /** Remove qty from a slot. Deletes the slot when quantity reaches 0. */
  static removeItem(player: PlayerSchema, itemId: string, qty: number): void { … }

  /**
   * Restore a saved inventory (cross-room persistence) or issue the
   * starter pack for a brand-new player.
   * SINGLE source of truth for the default item list.
   */
  static applyStarterInventory(player: PlayerSchema, options: Record<string, any>): void { … }
}
```

Move the three method bodies verbatim from `CombatManager` — no logic changes.

---

### Step 2 — Update `CombatManager.ts`

1. Delete `addItem`, `removeItem`, `applyStarterInventory` method bodies.
2. Add import: `import { InventoryManager } from "./InventoryManager.js";`
3. In `killEnemy`, replace `CombatManager.addItem(player, …)` with `InventoryManager.addItem(player, …)`.

`CombatManager` now only imports schemas it actually uses for combat.
`InventoryItemSchema` import can be removed from `CombatManager` as well.

---

### Step 3 — Update `MyRoom.ts`

`MyRoom` never does combat; it should not import `CombatManager` at all.

- Remove: `import { CombatManager } from "../managers/CombatManager.js";`
- Add:    `import { InventoryManager } from "../managers/InventoryManager.js";`
- Replace all `CombatManager.*` calls → `InventoryManager.*`

---

### Step 4 — Update `FarmRoom.ts`

Same as `MyRoom` — no combat happens on the farm.

- Remove `CombatManager` import.
- Add `InventoryManager` import.
- Replace all `CombatManager.addItem / removeItem / applyStarterInventory` → `InventoryManager.*`

---

### Step 5 — Update `ZoneRoom.ts`

`ZoneRoom` needs **both** managers:

```ts
import { InventoryManager } from "../managers/InventoryManager.js";
import { CombatManager }   from "../managers/CombatManager.js";
```

- `applyStarterInventory`, `addItem`, `removeItem` → `InventoryManager.*`
- `playerHitsEnemy`, `killEnemy` → `CombatManager.*` (unchanged)

---

### Step 6 — Verify & update `plan.md`

Add to the **Known pitfalls** section:

> ❌ Adding inventory helpers to `CombatManager` → ✅ All inventory operations (`addItem`, `removeItem`, `applyStarterInventory`, and future helpers) belong in `InventoryManager`. `CombatManager` is imported only when a room handles player ↔ enemy combat.

---

## Done criteria

- [ ] `InventoryManager.ts` exists with `addItem`, `removeItem`, `applyStarterInventory`
- [ ] `CombatManager.ts` has zero inventory methods and imports `InventoryManager` for loot drops
- [ ] `MyRoom.ts` imports only `InventoryManager` (no `CombatManager`)
- [ ] `FarmRoom.ts` imports only `InventoryManager` (no `CombatManager`)
- [ ] `ZoneRoom.ts` imports both; combat calls use `CombatManager`, inventory calls use `InventoryManager`
- [ ] `npm run build` in `server/` passes with zero errors
- [ ] No `CombatManager.addItem / removeItem / applyStarterInventory` references remain anywhere

---

## Future additions

All of these belong in `InventoryManager`, never in `CombatManager`:

| Future helper | Description |
|---|---|
| `hasItem(player, itemId, qty)` | Boolean check before crafting / trading |
| `hasGold(player, cost)` | Boolean check before buying |
| `transferItem(from, to, itemId, qty)` | Atomic move used by trading |
| `mergeStacks(player)` | Normalise duplicate slots after state restore |
| `dropAll(player, state)` | Death penalty — drop everything as FloorItems |
| `grantQuestReward(player, rewards[])` | Quest system — batch addItem |

