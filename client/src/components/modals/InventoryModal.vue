<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }   from '../../game/EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const allItems    = ref([]);
const pinnedSlot  = ref(null); // click-pinned item — shows the action tooltip
let _room         = null;
let _sessionId    = null;

// Types that can be sold (mirrors MarketModal)
const SELLABLE_TYPES = new Set(['crop', 'resource', 'animal_product', 'misc', 'seed', 'consumable']);

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400', weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400', consumable: 'text-green-300',
};

const SHEETS = {
  items: { url: '/assets/assets/ui/items.png',      cols: 10, fw: 16, fh: 16, scale: 2 },
  seeds: { url: '/assets/assets/farming/seeds.png', cols:  7, fw: 16, fh: 16, scale: 2 },
  tools: { url: '/assets/assets/farming/tools.png', cols:  5, fw: 32, fh: 32, scale: 1 },
};

function iconStyle(def, scale = 1) {
  if (!def) return {};
  const s = SHEETS[def.spriteKey];
  if (!s) return {};
  const col  = def.spriteFrame % s.cols;
  const row  = Math.floor(def.spriteFrame / s.cols);
  const sc   = s.scale * scale;
  return {
    backgroundImage:    `url(${s.url})`,
    backgroundRepeat:   'no-repeat',
    backgroundSize:     `${s.fw * s.cols * sc}px auto`,
    backgroundPosition: `-${col * s.fw * sc}px -${row * s.fh * sc}px`,
    imageRendering:     'pixelated',
    width:  `${s.fw * sc}px`,
    height: `${s.fh * sc}px`,
    flexShrink: 0,
  };
}

function tooltipEffects(def) {
  if (!def) return [];
  const lines = [];
  if (def.healHp)     lines.push(`❤️ +${def.healHp} HP`);
  if (def.healEnergy) lines.push(`⚡ +${def.healEnergy} Energy`);
  if (def.desc)       lines.push(def.desc);
  return lines;
}

function isSellable(def) {
  return def && SELLABLE_TYPES.has(def.type) && def.value > 0;
}

function rebuildItems(inventory) {
  const next = [];
  for (const [itemId, entry] of inventory) {
    next.push({ itemId, quantity: entry.quantity, def: ITEM_BY_ID[itemId] });
  }
  allItems.value = next;
}

const COLS = 4;
const ROWS = 9;
const slots = computed(() => {
  const grid = Array(COLS * ROWS).fill(null);
  allItems.value.slice(0, COLS * ROWS).forEach((item, i) => { grid[i] = item; });
  return grid;
});

function togglePin(slot) {
  if (!slot) return;
  pinnedSlot.value = pinnedSlot.value?.itemId === slot.itemId ? null : slot;
}

function closePin() { pinnedSlot.value = null; }

function dropItem(slot) {
  if (!slot || !_room) return;
  _room.send('drop', { itemId: slot.itemId, qty: 1 });
  closePin();
}

function useItem(slot) {
  if (!slot?.def?.usable || !_room) return;
  _room.send('use-item', { itemId: slot.itemId });
  closePin();
}

function sellItem(slot, qty) {
  if (!slot || !_room || qty < 1) return;
  _room.send('sell', { itemId: slot.itemId, qty });
  closePin();
}

function onRoomReady({ room, sessionId }) {
  _room = room; _sessionId = sessionId;
  const $ = getStateCallbacks(room);
  const myPlayer = room.state.players.get(sessionId);
  if (!myPlayer) return;
  rebuildItems(myPlayer.inventory);
  $(myPlayer.inventory).onAdd((item) => {
    $(item).listen('quantity', () => rebuildItems(myPlayer.inventory));
    rebuildItems(myPlayer.inventory);
  });
  $(myPlayer.inventory).onRemove(() => rebuildItems(myPlayer.inventory));
  room.onStateChange(() => {
    const p = room.state.players?.get(sessionId);
    if (p) rebuildItems(p.inventory);
  });
}

onMounted(() => {
  EventBus.on('room-ready', onRoomReady);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  window.addEventListener('click', closePin);
});
onUnmounted(() => {
  EventBus.removeListener('room-ready', onRoomReady);
  window.removeEventListener('click', closePin);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      @click.self="emit('close')"
    >
      <div class="bg-gray-900 border border-gray-600 rounded-lg p-4 w-72 shadow-2xl relative">
        <!-- Header -->
        <div class="flex items-center justify-between mb-3">
          <span class="text-white font-semibold text-sm">🎒 Inventory</span>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="emit('close')">×</button>
        </div>

        <!-- Pinned tooltip — same style as ItemBar action panel, floats LEFT of modal -->
        <Transition name="tip">
          <div
            v-if="pinnedSlot"
            class="absolute right-full mr-3 top-2 w-44 bg-gray-950 border border-gray-600
                   rounded-lg p-3 shadow-2xl pointer-events-auto z-10 select-none"
            @click.stop
          >
            <!-- Big icon + name -->
            <div class="flex items-center gap-2 mb-2">
              <div :style="iconStyle(pinnedSlot.def, 1.5)" />
              <span class="text-white text-xs font-bold leading-tight">
                {{ pinnedSlot.def?.name ?? pinnedSlot.itemId }}
              </span>
            </div>

            <!-- Type badge + value -->
            <div v-if="pinnedSlot.def?.type" class="mb-2">
              <span
                class="text-[9px] font-semibold uppercase"
                :class="TYPE_COLORS[pinnedSlot.def.type] ?? 'text-gray-400'"
              >{{ pinnedSlot.def.type.replace('_', ' ') }}</span>
              <span v-if="pinnedSlot.def?.value" class="text-yellow-400 text-[9px] ml-2">
                {{ pinnedSlot.def.value }} G
              </span>
            </div>

            <!-- Effects / description -->
            <div v-if="tooltipEffects(pinnedSlot.def).length" class="mb-2 flex flex-col gap-0.5">
              <span
                v-for="(line, li) in tooltipEffects(pinnedSlot.def)"
                :key="li"
                class="text-[9px] text-gray-300"
              >{{ line }}</span>
            </div>

            <!-- Actions -->
            <div class="flex flex-col gap-1 pt-2 border-t border-gray-700">
              <button
                v-if="pinnedSlot.def?.usable"
                class="w-full text-[10px] py-1 px-2 rounded bg-green-700 hover:bg-green-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Use item"
                @click="useItem(pinnedSlot)"
              >🍎 Use</button>

              <button
                v-if="isSellable(pinnedSlot.def)"
                class="w-full text-[10px] py-1 px-2 rounded bg-yellow-700 hover:bg-yellow-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Sell one"
                @click="sellItem(pinnedSlot, 1)"
              >💰 Sell ×1</button>

              <button
                v-if="isSellable(pinnedSlot.def) && pinnedSlot.quantity > 1"
                class="w-full text-[10px] py-1 px-2 rounded bg-yellow-600 hover:bg-yellow-500
                       text-white font-semibold transition-colors"
                role="button" :aria-label="`Sell all ${pinnedSlot.quantity}`"
                @click="sellItem(pinnedSlot, pinnedSlot.quantity)"
              >💰 Sell All (×{{ pinnedSlot.quantity }})</button>

              <button
                class="w-full text-[10px] py-1 px-2 rounded bg-gray-700 hover:bg-gray-600
                       text-white transition-colors"
                role="button" aria-label="Drop one"
                @click="dropItem(pinnedSlot)"
              >🗑 Drop (×1)</button>
            </div>

            <!-- Qty -->
            <p class="text-gray-600 text-[9px] mt-1.5 text-right">×{{ pinnedSlot.quantity }}</p>
          </div>
        </Transition>

        <!-- Grid 4 × 9 -->
        <div class="grid gap-1" style="grid-template-columns: repeat(4, 1fr)">
          <div
            v-for="(slot, i) in slots"
            :key="i"
            class="relative w-14 h-14 rounded border border-gray-600 bg-gray-800
                   flex items-center justify-center overflow-hidden transition-colors"
            :class="[
              slot ? 'cursor-pointer' : '',
              pinnedSlot?.itemId === slot?.itemId
                ? 'border-yellow-400 shadow-[0_0_4px_rgba(250,204,21,0.6)]'
                : slot ? 'hover:border-gray-400' : ''
            ]"
            :title="slot ? (slot.def?.name ?? slot.itemId) : ''"
            @click.stop="togglePin(slot)"
          >
            <div v-if="slot && slot.def" :style="iconStyle(slot.def)" />
            <span v-else-if="slot" class="text-[7px] text-gray-400 text-center px-0.5">{{ slot.itemId }}</span>

            <!-- Quantity badge -->
            <span
              v-if="slot && slot.quantity > 1"
              class="absolute bottom-0.5 right-0.5 text-[9px] text-white font-bold bg-gray-900/70 px-0.5 rounded-sm"
            >{{ slot.quantity }}</span>
          </div>
        </div>

        <p class="text-gray-600 text-[9px] mt-2">Click item to inspect · Use / Sell / Drop</p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tip-enter-active, .tip-leave-active { transition: opacity 0.1s, transform 0.1s; }
.tip-enter-from, .tip-leave-to       { opacity: 0; transform: translateX(4px); }
</style>
