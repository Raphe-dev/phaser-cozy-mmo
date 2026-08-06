/**
 * Shared reactive player state for Vue HUD/modals.
 *
 * Wired once from room-ready; survives Phaser scene teardowns so inventory,
 * gold, and hotbar layout do not flash empty on map changes.
 */
import { reactive, computed, readonly } from 'vue';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus } from '../game/EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';
import { SKILL_IDS, SKILL_META, xpProgress } from '@shared/constants/skills.js';

const SELLABLE_TYPES = new Set(['crop', 'resource', 'animal_product', 'misc', 'seed', 'consumable']);

function emptySkills() {
  const o = {};
  for (const id of SKILL_IDS) o[id] = { xp: 0, level: 1 };
  return o;
}

const state = reactive({
  // Connection
  room: null,
  sessionId: null,
  sceneKey: null,
  transitioning: false,

  // Stats
  hp: 100,
  maxHp: 100,
  energy: 100,
  maxEnergy: 100,
  gold: 0,
  xp: 0,
  level: 1,
  username: 'Adventurer',

  // Per-skill progression
  skills: emptySkills(),

  // Inventory as plain object { [itemId]: quantity }
  inventory: {},
  // Stable hotbar layout (10 slots of itemId | null) — user-controlled
  hotbarOrder: Array(10).fill(null),
  activeSlot: 0,
  /** Once true, inventory changes never auto-fill empty hotbar slots. */
  hotbarCustomized: false,

  _wiredKey: null,
  _unwire: null,
  _sig: '',
});

const HOTBAR_STORAGE_PREFIX = 'cozzymmo_hotbar_v1_';

function hotbarStorageKey() {
  const id = state.username || 'default';
  return HOTBAR_STORAGE_PREFIX + id;
}

function loadHotbarFromStorage() {
  try {
    const raw = localStorage.getItem(hotbarStorageKey());
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.order) || data.order.length !== 10) return false;
    state.hotbarOrder = data.order.map((id) => (typeof id === 'string' ? id : null));
    state.hotbarCustomized = !!data.customized;
    if (Number.isInteger(data.activeSlot) && data.activeSlot >= 0 && data.activeSlot <= 9) {
      state.activeSlot = data.activeSlot;
    }
    return true;
  } catch {
    return false;
  }
}

function saveHotbarToStorage() {
  try {
    localStorage.setItem(hotbarStorageKey(), JSON.stringify({
      order: [...state.hotbarOrder],
      customized: state.hotbarCustomized,
      activeSlot: state.activeSlot,
    }));
  } catch { /* quota / private mode */ }
}

function inventorySignature(inv) {
  if (!inv) return '';
  const parts = [];
  if (typeof inv.forEach === 'function') {
    inv.forEach((entry, itemId) => {
      if (entry?.quantity > 0) parts.push(`${itemId}:${entry.quantity}`);
    });
  } else {
    for (const [itemId, qty] of Object.entries(inv)) {
      if (qty > 0) parts.push(`${itemId}:${qty}`);
    }
  }
  parts.sort();
  return parts.join('|');
}

function mapSchemaToObject(inventory) {
  const out = {};
  if (!inventory) return out;
  if (typeof inventory.forEach === 'function') {
    inventory.forEach((entry, itemId) => {
      if (entry?.quantity > 0) out[itemId] = entry.quantity;
    });
  } else {
    for (const [itemId, qty] of Object.entries(inventory)) {
      if (qty > 0) out[itemId] = qty;
    }
  }
  return out;
}

/**
 * Sync hotbar with inventory:
 * - Keep items still owned in their slots
 * - Drop items that were consumed / sold
 * - Auto-fill empty slots only until the player customizes the bar
 */
function rebuildHotbar(invObj) {
  const owned = new Set(
    Object.entries(invObj).filter(([, qty]) => qty > 0).map(([id]) => id),
  );
  const next = Array(10).fill(null);
  const used = new Set();

  for (let i = 0; i < 10; i++) {
    const prevId = state.hotbarOrder[i];
    if (prevId && owned.has(prevId) && !used.has(prevId)) {
      next[i] = prevId;
      used.add(prevId);
    }
  }

  // Seed / auto-fill only when player hasn't manually arranged the bar
  if (!state.hotbarCustomized) {
    // Prefer equippable / actionable items first for a useful default bar
    const priority = (id) => {
      const t = ITEM_BY_ID[id]?.type;
      if (t === 'tool') return 0;
      if (t === 'weapon') return 1;
      if (t === 'seed') return 2;
      if (t === 'animal') return 3;
      if (t === 'consumable') return 4;
      return 5;
    };
    const remaining = [...owned].filter((id) => !used.has(id))
      .sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
    let ri = 0;
    for (let i = 0; i < 10 && ri < remaining.length; i++) {
      if (next[i]) continue;
      next[i] = remaining[ri++];
    }
  }

  state.hotbarOrder = next;
}

function notifyHotbar() {
  EventBus.emit('hotbar-slots-update', hotbarSlotsRaw());
  emitActiveTool();
  saveHotbarToStorage();
}

function applyInventory(inventory, { force = false } = {}) {
  const invObj = mapSchemaToObject(inventory);
  const sig = inventorySignature(invObj);
  if (!force && sig === state._sig) return;
  state._sig = sig;
  state.inventory = invObj;
  rebuildHotbar(invObj);
  notifyHotbar();
}

function applySkills(skillsSchema) {
  if (!skillsSchema) return;
  for (const id of SKILL_IDS) {
    const sk = skillsSchema[id];
    if (!sk) continue;
    state.skills[id] = {
      xp: sk.xp ?? state.skills[id]?.xp ?? 0,
      level: sk.level ?? state.skills[id]?.level ?? 1,
    };
  }
}

function applyStats(ps) {
  if (!ps) return;
  state.hp        = ps.hp        ?? state.hp;
  state.maxHp     = ps.maxHp     ?? state.maxHp;
  state.energy    = ps.energy    ?? state.energy;
  state.maxEnergy = ps.maxEnergy ?? state.maxEnergy;
  state.gold      = ps.gold      ?? state.gold;
  state.xp        = ps.xp        ?? state.xp;
  state.level     = ps.level     ?? state.level;
  if (ps.username) state.username = ps.username;
  applySkills(ps.skills);

  EventBus.emit('player-stats', {
    hp: state.hp, maxHp: state.maxHp,
    energy: state.energy, maxEnergy: state.maxEnergy,
    gold: state.gold, xp: state.xp, level: state.level,
  });
}

function hotbarSlotsRaw() {
  return state.hotbarOrder.map((itemId) => {
    if (!itemId) return null;
    const qty = state.inventory[itemId];
    if (!(qty > 0)) return null;
    return { itemId, quantity: qty, def: ITEM_BY_ID[itemId] };
  });
}

function emitActiveTool() {
  const itemId = state.hotbarOrder[state.activeSlot];
  const qty = itemId ? state.inventory[itemId] : 0;
  EventBus.emit('active-item-changed', (itemId && qty > 0) ? itemId : null);
}

function wirePlayer(room, sessionId, myPlayer) {
  const $ = getStateCallbacks(room);

  const refreshInv = () => {
    const p = room.state?.players?.get(sessionId) ?? myPlayer;
    applyInventory(p?.inventory);
  };
  const refreshStats = () => {
    const p = room.state?.players?.get(sessionId) ?? myPlayer;
    applyStats(p);
  };

  $(myPlayer.inventory).onAdd((item) => {
    $(item).listen('quantity', refreshInv);
    refreshInv();
  });
  myPlayer.inventory.forEach((item) => $(item).listen('quantity', refreshInv));
  $(myPlayer.inventory).onRemove(refreshInv);

  ['hp', 'energy', 'gold', 'xp', 'level', 'maxHp', 'maxEnergy', 'username'].forEach((k) => {
    $(myPlayer).listen(k, refreshStats);
  });

  // Nested skill listeners
  if (myPlayer.skills) {
    for (const id of SKILL_IDS) {
      const sk = myPlayer.skills[id];
      if (!sk) continue;
      $(sk).listen('xp', refreshStats);
      $(sk).listen('level', refreshStats);
    }
  }

  const onLevelUp = (payload = {}) => {
    EventBus.emit('skill-level-up', payload);
    const skill = payload.skill;
    const name = skill === 'global'
      ? 'Character'
      : (SKILL_META[skill]?.label ?? skill);
    EventBus.emit('toast', {
      message: `${name} level up! → Lv ${payload.newLevel}`,
      type: 'success',
    });
    refreshStats();
  };
  room.onMessage('level-up', onLevelUp);

  const onState = () => {
    const p = room.state?.players?.get(sessionId);
    if (!p) return;
    applyInventory(p.inventory);
    applyStats(p);
  };
  room.onStateChange(onState);

  return () => {
    try { room.onStateChange.remove(onState); } catch (_) { /* room dead */ }
  };
}

function onRoomReady({ room, sessionId, sceneKey }) {
  state.room = room;
  state.sessionId = sessionId;
  state.sceneKey = sceneKey ?? state.sceneKey;
  state.transitioning = false;

  const myPlayer = room.state?.players?.get(sessionId);
  if (!myPlayer) return;

  // Apply username first so hotbar storage key is correct
  if (myPlayer.username) state.username = myPlayer.username;
  // Restore saved layout once per session (before inventory merge)
  if (!playerState._hotbarLoaded) {
    loadHotbarFromStorage();
    playerState._hotbarLoaded = true;
  }

  applyInventory(myPlayer.inventory, { force: true });
  applyStats(myPlayer);
  emitActiveTool();

  const wireKey = `${room.roomId ?? room.id}:${sessionId}`;
  if (state._wiredKey === wireKey) return;
  state._wiredKey = wireKey;

  if (typeof state._unwire === 'function') {
    state._unwire();
    state._unwire = null;
  }
  state._unwire = wirePlayer(room, sessionId, myPlayer);
}

function onTransitionStart() {
  state.transitioning = true;
  // Keep inventory/gold visible — do not clear during map change
}

function onSceneReady() {
  // New LocalPlayer was just constructed — re-broadcast so it gets tools/weapons
  EventBus.emit('hotbar-slots-update', hotbarSlotsRaw());
  emitActiveTool();
}

// ── Public API ────────────────────────────────────────────────────────────

export const playerState = {
  state: readonly(state),

  /** Mutable accessors for components that need to change selection. */
  get activeSlot() { return state.activeSlot; },
  set activeSlot(v) {
    state.activeSlot = v;
    emitActiveTool();
  },

  get room() { return state.room; },
  get sessionId() { return state.sessionId; },
  get sceneKey() { return state.sceneKey; },
  get transitioning() { return state.transitioning; },
  get inventory() { return state.inventory; },
  get gold() { return state.gold; },

  /** Hotbar slots for ItemBar (reactive via state). */
  hotbarSlots: computed(() => hotbarSlotsRaw()),

  /** Full inventory list sorted by id (InventoryModal). */
  inventoryList: computed(() => {
    const list = [];
    for (const itemId of Object.keys(state.inventory).sort()) {
      const quantity = state.inventory[itemId];
      if (quantity > 0) list.push({ itemId, quantity, def: ITEM_BY_ID[itemId] });
    }
    return list;
  }),

  /** Sellable items for MarketModal. */
  sellableList: computed(() => {
    const list = [];
    for (const [itemId, quantity] of Object.entries(state.inventory)) {
      if (!(quantity > 0)) continue;
      const def = ITEM_BY_ID[itemId];
      if (!def || !SELLABLE_TYPES.has(def.type) || !(def.value > 0)) continue;
      list.push({ itemId, quantity, def });
    }
    list.sort((a, b) => {
      if (a.def.type !== b.def.type) return a.def.type.localeCompare(b.def.type);
      return (a.def.name ?? '').localeCompare(b.def.name ?? '');
    });
    return list;
  }),

  /** Stats for PlayerHud. */
  stats: computed(() => ({
    hp: state.hp,
    maxHp: state.maxHp,
    energy: state.energy,
    maxEnergy: state.maxEnergy,
    gold: state.gold,
    xp: state.xp,
    level: state.level,
    username: state.username,
  })),

  /** Skills + progress bars for character sheet. */
  skillsView: computed(() => {
    const rows = SKILL_IDS.map((id) => {
      const sk = state.skills[id] ?? { xp: 0, level: 1 };
      const prog = xpProgress(sk.xp);
      return {
        id,
        ...SKILL_META[id],
        xp: sk.xp,
        level: sk.level,
        current: prog.current,
        needed: prog.needed,
        ratio: prog.ratio,
      };
    });
    const overall = xpProgress(state.xp);
    return {
      rows,
      overall: {
        xp: state.xp,
        level: state.level,
        current: overall.current,
        needed: overall.needed,
        ratio: overall.ratio,
      },
      username: state.username,
    };
  }),

  send(type, payload) {
    state.room?.send(type, payload);
  },

  selectSlot(i) {
    if (i < 0 || i > 9) return;
    state.activeSlot = i;
    emitActiveTool();
    saveHotbarToStorage();
  },

  /** Index of item on hotbar, or -1. */
  hotbarIndexOf(itemId) {
    if (!itemId) return -1;
    return state.hotbarOrder.indexOf(itemId);
  },

  /**
   * Place an item into a hotbar slot (0–9).
   * Same item is removed from any previous slot (one placement per item).
   * @returns {boolean}
   */
  setHotbarSlot(index, itemId) {
    if (index < 0 || index > 9) return false;
    if (!itemId || !(state.inventory[itemId] > 0)) return false;

    const next = [...state.hotbarOrder];
    // Remove duplicates of this item elsewhere
    for (let i = 0; i < 10; i++) {
      if (next[i] === itemId) next[i] = null;
    }
    // Swap: if target had something, leave it only if we didn't just clear same item
    next[index] = itemId;
    state.hotbarOrder = next;
    state.hotbarCustomized = true;
    notifyHotbar();
    return true;
  },

  /** Clear one hotbar slot without deleting the item from inventory. */
  clearHotbarSlot(index) {
    if (index < 0 || index > 9) return false;
    if (!state.hotbarOrder[index]) return false;
    const next = [...state.hotbarOrder];
    next[index] = null;
    state.hotbarOrder = next;
    state.hotbarCustomized = true;
    notifyHotbar();
    return true;
  },

  /**
   * Equip: put item on the hotbar (active slot if empty / replace active, else first free)
   * and select it so tools/weapons become the active action.
   * @returns {{ ok: boolean, slot: number }}
   */
  equipItem(itemId) {
    if (!itemId || !(state.inventory[itemId] > 0)) {
      return { ok: false, slot: -1 };
    }

    let slot = state.hotbarOrder.indexOf(itemId);
    if (slot < 0) {
      // Prefer replacing empty active slot
      if (!state.hotbarOrder[state.activeSlot]) {
        slot = state.activeSlot;
      } else {
        slot = state.hotbarOrder.findIndex((id) => !id);
        if (slot < 0) slot = state.activeSlot; // full bar → replace active
      }
      const next = [...state.hotbarOrder];
      for (let i = 0; i < 10; i++) {
        if (next[i] === itemId) next[i] = null;
      }
      next[slot] = itemId;
      state.hotbarOrder = next;
      state.hotbarCustomized = true;
    }

    state.activeSlot = slot;
    notifyHotbar();
    EventBus.emit('toast', {
      message: `Equipped ${ITEM_BY_ID[itemId]?.name ?? itemId}`,
      type: 'success',
      duration: 1600,
    });
    return { ok: true, slot };
  },

  /** Swap two hotbar slots. */
  swapHotbarSlots(a, b) {
    if (a < 0 || a > 9 || b < 0 || b > 9 || a === b) return false;
    const next = [...state.hotbarOrder];
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
    state.hotbarOrder = next;
    state.hotbarCustomized = true;
    notifyHotbar();
    return true;
  },

  /** Call once from App.vue (or any root) to bind EventBus. */
  init() {
    if (playerState._inited) return;
    playerState._inited = true;
    EventBus.on('room-ready', onRoomReady);
    EventBus.on('room-transition-start', onTransitionStart);
    EventBus.on('current-scene-ready', onSceneReady);
    if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  },

  destroy() {
    if (typeof state._unwire === 'function') {
      state._unwire();
      state._unwire = null;
    }
    EventBus.removeListener('room-ready', onRoomReady);
    EventBus.removeListener('room-transition-start', onTransitionStart);
    EventBus.removeListener('current-scene-ready', onSceneReady);
    playerState._inited = false;
    playerState._hotbarLoaded = false;
    state._wiredKey = null;
  },

  _inited: false,
  _hotbarLoaded: false,
};

export { SELLABLE_TYPES };
