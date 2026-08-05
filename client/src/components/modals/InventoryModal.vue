<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { playerState, SELLABLE_TYPES } from '../../stores/playerState.js';
import { iconStyle, tooltipLines, tierBadge } from '../../utils/itemIcon.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const allItems   = playerState.inventoryList;
const pinnedSlot = ref(null);

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400', weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400', consumable: 'text-green-300',
};

/** @deprecated alias — tooltips now include tier lines */
function tooltipEffects(def) {
  return tooltipLines(def);
}

function isSellable(def) {
  return def && SELLABLE_TYPES.has(def.type) && def.value > 0;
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

onMounted(() => window.addEventListener('click', closePin));
onUnmounted(() => window.removeEventListener('click', closePin));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      @click.self="emit('close')"
    >
      <div class="bg-gray-900 border border-gray-600 rounded-lg p-4 w-72 shadow-2xl relative">
        <div class="flex items-center justify-between mb-3">
          <span class="text-white font-semibold text-sm">🎒 Inventory</span>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="emit('close')">×</button>
        </div>

        <Transition name="tip">
          <div
            v-if="pinnedSlot"
            class="absolute right-full mr-3 top-2 w-44 bg-gray-950 border border-gray-600
                   rounded-lg p-3 shadow-2xl pointer-events-auto z-10 select-none"
            @click.stop
          >
            <div class="flex items-center gap-2 mb-2">
              <div :style="iconStyle(pinnedSlot.def, 1.5)" />
              <span class="text-white text-xs font-bold leading-tight">
                {{ pinnedSlot.def?.name ?? pinnedSlot.itemId }}
              </span>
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

            <p class="text-gray-600 text-[9px] mt-1.5 text-right">×{{ pinnedSlot.quantity }}</p>
          </div>
        </Transition>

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
            <div
              v-if="slot"
              :style="iconStyle(slot.def || { name: slot.itemId, type: 'misc' })"
            />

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

        <p class="text-gray-600 text-[9px] mt-2">Click item to inspect · Use / Sell / Drop</p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tip-enter-active, .tip-leave-active { transition: opacity 0.1s, transform 0.1s; }
.tip-enter-from, .tip-leave-to       { opacity: 0; transform: translateX(4px); }
</style>
