<script setup>
/**
 * Inventory — inspect, equip to hotbar, use, sell, drop.
 *
 * Item detail is always a floating popover (fixed, viewport-clamped),
 * never in-flow layout that shifts the grid.
 */
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { playerState, SELLABLE_TYPES } from '../../stores/playerState.js';
import { iconStyle, tooltipLines, tierBadge } from '../../utils/itemIcon.js';

const props = defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const allItems   = playerState.inventoryList;
const pinnedSlot = ref(null);
const assignMode = ref(false);
/** Fixed popover position (viewport coords). */
const popoverStyle = ref({ top: '0px', left: '0px' });
const popoverEl = ref(null);
const panelEl = ref(null);

const POPOVER_W = 208; // ~13rem
const POPOVER_GAP = 8;
const VIEW_PAD = 8;

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400', weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400', consumable: 'text-green-300', animal: 'text-pink-300',
};

const HOTBAR_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

function tooltipEffects(def) {
  return tooltipLines(def);
}

function isSellable(def) {
  return def && SELLABLE_TYPES.has(def.type) && def.value > 0;
}

function canEquip(def) {
  return !!def;
}

const COLS = 4;
const ROWS = 9;
const slots = computed(() => {
  const grid = Array(COLS * ROWS).fill(null);
  allItems.value.slice(0, COLS * ROWS).forEach((item, i) => { grid[i] = item; });
  return grid;
});

const hotbarSlots = playerState.hotbarSlots;

function hotbarIndex(itemId) {
  return playerState.hotbarIndexOf(itemId);
}

/**
 * Place popover next to the clicked slot, clamped inside the viewport.
 * Prefers right of slot → left → below → above.
 */
function placePopover(anchorEl) {
  if (!anchorEl) return;
  const r = anchorEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Estimate height; refine after mount with real size
  const estH = Math.min(vh * 0.7, 420);
  let left = r.right + POPOVER_GAP;
  let top = r.top;

  // Prefer left of slot if not enough room on the right
  if (left + POPOVER_W > vw - VIEW_PAD) {
    left = r.left - POPOVER_W - POPOVER_GAP;
  }
  // Still off-screen horizontally → center under/over slot
  if (left < VIEW_PAD || left + POPOVER_W > vw - VIEW_PAD) {
    left = Math.min(
      Math.max(VIEW_PAD, r.left + r.width / 2 - POPOVER_W / 2),
      vw - POPOVER_W - VIEW_PAD,
    );
    // Prefer below the cell
    top = r.bottom + POPOVER_GAP;
    if (top + estH > vh - VIEW_PAD) {
      top = r.top - estH - POPOVER_GAP;
    }
  }

  top = Math.min(Math.max(VIEW_PAD, top), Math.max(VIEW_PAD, vh - estH - VIEW_PAD));
  left = Math.min(Math.max(VIEW_PAD, left), Math.max(VIEW_PAD, vw - POPOVER_W - VIEW_PAD));

  popoverStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${POPOVER_W}px`,
  };

  // After paint, clamp with real popover height
  nextTick(() => {
    const el = popoverEl.value;
    if (!el) return;
    const pr = el.getBoundingClientRect();
    let t = pr.top;
    let l = pr.left;
    if (pr.bottom > vh - VIEW_PAD) t = Math.max(VIEW_PAD, vh - VIEW_PAD - pr.height);
    if (pr.top < VIEW_PAD) t = VIEW_PAD;
    if (pr.right > vw - VIEW_PAD) l = Math.max(VIEW_PAD, vw - VIEW_PAD - pr.width);
    if (pr.left < VIEW_PAD) l = VIEW_PAD;
    popoverStyle.value = {
      ...popoverStyle.value,
      top: `${Math.round(t)}px`,
      left: `${Math.round(l)}px`,
    };
  });
}

function togglePin(slot, event) {
  if (!slot) return;
  if (pinnedSlot.value?.itemId === slot.itemId) {
    closePin();
    return;
  }
  pinnedSlot.value = slot;
  assignMode.value = false;
  const anchor = event?.currentTarget ?? null;
  placePopover(anchor);
}

function closePin() {
  pinnedSlot.value = null;
  assignMode.value = false;
}

function refreshPinned() {
  if (!pinnedSlot.value) return;
  const found = allItems.value.find((i) => i.itemId === pinnedSlot.value.itemId);
  if (!found) closePin();
  else pinnedSlot.value = found;
}

function dropItem(slot) {
  if (!slot) return;
  playerState.send('drop', { itemId: slot.itemId, qty: 1 });
  closePin();
}

function useItem(slot) {
  if (!slot?.def?.usable) return;
  playerState.send('use-item', { itemId: slot.itemId });
  closePin();
}

function sellItem(slot, qty) {
  if (!slot || qty < 1) return;
  playerState.send('sell', { itemId: slot.itemId, qty });
  closePin();
}

function equipItem(slot) {
  if (!slot) return;
  playerState.equipItem(slot.itemId);
  refreshPinned();
}

function assignToSlot(slot, index) {
  if (!slot) return;
  playerState.setHotbarSlot(index, slot.itemId);
  playerState.selectSlot(index);
  assignMode.value = false;
  refreshPinned();
}

function removeFromHotbar(slot) {
  if (!slot) return;
  const idx = hotbarIndex(slot.itemId);
  if (idx >= 0) playerState.clearHotbarSlot(idx);
  refreshPinned();
}

function onItemDblClick(slot) {
  if (!slot) return;
  equipItem(slot);
}

function onKey(e) {
  if (!pinnedSlot.value) return;
  if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
  const n = e.key === '0' ? 9 : parseInt(e.key, 10) - 1;
  if (n >= 0 && n <= 9) {
    e.preventDefault();
    e.stopPropagation();
    assignToSlot(pinnedSlot.value, n);
  }
}

/** Close popover when clicking outside popover + inventory panel. */
function onDocPointerDown(e) {
  if (!pinnedSlot.value) return;
  const t = e.target;
  if (popoverEl.value?.contains(t)) return;
  if (panelEl.value?.contains(t)) {
    // Clicks on grid cells handle their own toggle; ignore bare panel chrome
    return;
  }
  closePin();
}

function onResize() {
  if (pinnedSlot.value) closePin();
}

watch(() => props.open, (v) => {
  if (!v) closePin();
});

onMounted(() => {
  window.addEventListener('pointerdown', onDocPointerDown, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
});
onUnmounted(() => {
  window.removeEventListener('pointerdown', onDocPointerDown, true);
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <Teleport to="body">
    <!-- Backdrop + inventory shell -->
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      @click.self="emit('close')"
    >
      <div
        ref="panelEl"
        class="bg-gray-900 border border-gray-600 rounded-lg p-3 sm:p-4
               w-[min(20rem,calc(100vw-1.5rem))] max-h-[min(90dvh,40rem)]
               shadow-2xl flex flex-col min-h-0"
        @click.stop
      >
        <div class="flex items-center justify-between mb-3 shrink-0">
          <span class="text-white font-semibold text-sm">🎒 Inventory</span>
          <button
            type="button"
            class="text-gray-400 hover:text-white text-lg leading-none"
            @click="emit('close')"
          >×</button>
        </div>

        <!-- Grid only — no in-flow detail (popover is teleported separately) -->
        <div class="overflow-y-auto min-h-0 flex-1">
          <div class="grid gap-1" style="grid-template-columns: repeat(4, 1fr)">
            <div
              v-for="(slot, i) in slots"
              :key="i"
              class="relative w-14 h-14 rounded border border-gray-600 bg-gray-800
                     flex items-center justify-center overflow-hidden transition-colors mx-auto"
              :class="[
                slot ? 'cursor-pointer' : '',
                pinnedSlot?.itemId === slot?.itemId
                  ? 'border-yellow-400 shadow-[0_0_4px_rgba(250,204,21,0.6)]'
                  : slot ? 'hover:border-gray-400' : '',
              ]"
              :title="slot
                ? `${slot.def?.name ?? slot.itemId}${hotbarIndex(slot.itemId) >= 0 ? ' · on hotbar' : ''} — double-click to equip`
                : ''"
              @click.stop="togglePin(slot, $event)"
              @dblclick.stop="onItemDblClick(slot)"
            >
              <div
                v-if="slot"
                :style="iconStyle(slot.def || { name: slot.itemId, type: 'misc' })"
              />

              <span
                v-if="slot && hotbarIndex(slot.itemId) >= 0"
                class="absolute top-0.5 left-0.5 text-[8px] font-bold text-sky-300
                       bg-gray-950/85 px-0.5 rounded-sm leading-tight border border-sky-700/50"
              >{{ hotbarIndex(slot.itemId) === 9 ? 0 : hotbarIndex(slot.itemId) + 1 }}</span>

              <span
                v-if="slot && tierBadge(slot.def)"
                class="absolute top-0.5 right-0.5 text-[8px] font-bold text-amber-300
                       bg-gray-950/80 px-0.5 rounded-sm leading-tight"
              >{{ tierBadge(slot.def) }}</span>

              <span
                v-if="slot && slot.quantity > 1"
                class="absolute bottom-0.5 right-0.5 text-[9px] text-white font-bold bg-gray-900/70 px-0.5 rounded-sm"
              >{{ slot.quantity }}</span>
            </div>
          </div>
        </div>

        <p class="text-gray-600 text-[9px] mt-2 leading-snug shrink-0">
          Click to inspect · <span class="text-gray-400">Double-click / Equip</span> for hotbar
        </p>
      </div>
    </div>

    <!-- Floating item popover (does not affect inventory layout) -->
    <Transition name="pop">
      <div
        v-if="open && pinnedSlot"
        ref="popoverEl"
        class="fixed z-[60] bg-gray-950 border border-gray-600 rounded-lg p-3
               shadow-2xl pointer-events-auto select-none
               max-h-[min(70dvh,28rem)] overflow-y-auto"
        :style="popoverStyle"
        role="dialog"
        :aria-label="pinnedSlot.def?.name ?? pinnedSlot.itemId"
        @click.stop
        @pointerdown.stop
      >
        <div class="flex items-start justify-between gap-2 mb-2">
          <div class="flex items-center gap-2 min-w-0">
            <div :style="iconStyle(pinnedSlot.def, 1.5)" class="shrink-0" />
            <div class="min-w-0">
              <span class="text-white text-xs font-bold leading-tight block truncate">
                {{ pinnedSlot.def?.name ?? pinnedSlot.itemId }}
              </span>
              <span
                v-if="hotbarIndex(pinnedSlot.itemId) >= 0"
                class="text-[9px] text-amber-300"
              >
                On hotbar · slot {{ hotbarIndex(pinnedSlot.itemId) === 9 ? 0 : hotbarIndex(pinnedSlot.itemId) + 1 }}
              </span>
            </div>
          </div>
          <button
            type="button"
            class="text-gray-500 hover:text-white text-sm leading-none shrink-0"
            aria-label="Close"
            @click="closePin"
          >×</button>
        </div>

        <div v-if="pinnedSlot.def?.type" class="mb-2">
          <span
            class="text-[9px] font-semibold uppercase"
            :class="TYPE_COLORS[pinnedSlot.def.type] ?? 'text-gray-400'"
          >{{ pinnedSlot.def.type.replace('_', ' ') }}</span>
          <span v-if="pinnedSlot.def?.value" class="text-yellow-400 text-[9px] ml-2">
            {{ pinnedSlot.def.value }} G
          </span>
        </div>

        <div v-if="tooltipEffects(pinnedSlot.def).length" class="mb-2 flex flex-col gap-0.5">
          <span
            v-for="(line, li) in tooltipEffects(pinnedSlot.def)"
            :key="li"
            class="text-[9px] text-gray-300"
          >{{ line }}</span>
        </div>

        <div class="flex flex-col gap-1 pt-2 border-t border-gray-700">
          <button
            v-if="canEquip(pinnedSlot.def)"
            type="button"
            class="w-full text-[10px] py-1.5 px-2 rounded bg-sky-700 hover:bg-sky-600
                   text-white font-semibold transition-colors"
            @click="equipItem(pinnedSlot)"
          >
            ⚔️ Equip
            <span class="font-normal opacity-80">(hotbar)</span>
          </button>

          <button
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded border transition-colors"
            :class="assignMode
              ? 'bg-amber-800/60 border-amber-500 text-amber-100'
              : 'bg-gray-800 border-gray-600 text-gray-200 hover:border-gray-400'"
            @click="assignMode = !assignMode"
          >
            🔢 Set hotbar slot…
          </button>

          <div v-if="assignMode" class="grid grid-cols-5 gap-1 py-1">
            <button
              v-for="(key, idx) in HOTBAR_KEYS"
              :key="key"
              type="button"
              class="relative h-9 rounded border text-[10px] font-bold transition-colors
                     flex flex-col items-center justify-center"
              :class="hotbarIndex(pinnedSlot.itemId) === idx
                ? 'border-amber-400 bg-amber-900/40 text-amber-200'
                : hotbarSlots[idx]
                  ? 'border-gray-600 bg-gray-800 text-gray-300 hover:border-sky-400'
                  : 'border-gray-700 bg-gray-900 text-gray-400 hover:border-sky-400'"
              :title="hotbarSlots[idx]
                ? `Replace ${hotbarSlots[idx].def?.name ?? hotbarSlots[idx].itemId}`
                : `Empty slot ${key}`"
              @click="assignToSlot(pinnedSlot, idx)"
            >
              <span class="text-[8px] text-gray-500 absolute top-0 left-0.5">{{ key }}</span>
              <div
                v-if="hotbarSlots[idx]"
                :style="iconStyle(hotbarSlots[idx].def || { name: hotbarSlots[idx].itemId }, 0.75)"
              />
              <span v-else class="text-gray-600">·</span>
            </button>
          </div>

          <button
            v-if="hotbarIndex(pinnedSlot.itemId) >= 0"
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded bg-gray-800 hover:bg-gray-700
                   text-gray-300 border border-gray-600 transition-colors"
            @click="removeFromHotbar(pinnedSlot)"
          >
            ✕ Remove from hotbar
          </button>

          <button
            v-if="pinnedSlot.def?.usable"
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded bg-green-700 hover:bg-green-600
                   text-white font-semibold transition-colors"
            @click="useItem(pinnedSlot)"
          >🍎 Use</button>

          <button
            v-if="isSellable(pinnedSlot.def)"
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded bg-yellow-700 hover:bg-yellow-600
                   text-white font-semibold transition-colors"
            @click="sellItem(pinnedSlot, 1)"
          >💰 Sell ×1</button>

          <button
            v-if="isSellable(pinnedSlot.def) && pinnedSlot.quantity > 1"
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded bg-yellow-600 hover:bg-yellow-500
                   text-white font-semibold transition-colors"
            @click="sellItem(pinnedSlot, pinnedSlot.quantity)"
          >💰 Sell All (×{{ pinnedSlot.quantity }})</button>

          <button
            type="button"
            class="w-full text-[10px] py-1 px-2 rounded bg-gray-700 hover:bg-gray-600
                   text-white transition-colors"
            @click="dropItem(pinnedSlot)"
          >🗑 Drop (×1)</button>
        </div>

        <p class="text-gray-600 text-[9px] mt-1.5 text-right">×{{ pinnedSlot.quantity }}</p>
        <p class="text-gray-600 text-[8px] mt-1 text-center leading-tight hidden sm:block">
          Press <kbd class="px-0.5 bg-gray-800 rounded border border-gray-600">1</kbd>–<kbd class="px-0.5 bg-gray-800 rounded border border-gray-600">0</kbd> to assign slot
        </p>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.pop-enter-active, .pop-leave-active { transition: opacity 0.12s, transform 0.12s; }
.pop-enter-from, .pop-leave-to       { opacity: 0; transform: scale(0.96); }
</style>
