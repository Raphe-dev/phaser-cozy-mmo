<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { playerState, SELLABLE_TYPES } from '../../stores/playerState.js';
import { iconStyle, tooltipLines, tierBadge } from '../../utils/itemIcon.js';

const props = defineProps({ mobile: { type: Boolean, default: false } });
const MOBILE_SLOTS = 5;

const panelOpen  = ref(false);
const panelMode  = ref(null); // 'drop' | 'sell' | null
const qtyInput   = ref(1);

const slots       = playerState.hotbarSlots;
const activeSlot  = computed({
  get: () => playerState.activeSlot,
  set: (v) => { playerState.activeSlot = v; },
});
const activeItem  = computed(() => slots.value[activeSlot.value] ?? null);
const displaySlots = computed(() =>
  props.mobile ? slots.value.slice(0, MOBILE_SLOTS) : slots.value,
);

function isSellable(def) {
  return def && SELLABLE_TYPES.has(def.type) && (def.value ?? 0) > 0;
}

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400',  weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400',  consumable: 'text-green-300',
};

function selectSlot(i, event) {
  event?.stopPropagation();
  if (activeSlot.value === i && panelOpen.value) {
    panelOpen.value = false;
    panelMode.value = null;
  } else {
    playerState.selectSlot(i);
    panelMode.value  = null;
    panelOpen.value  = !!slots.value[i];
  }
}

function useActive() {
  const slot = activeItem.value;
  if (!slot?.def?.usable) return;
  playerState.send('use-item', { itemId: slot.itemId });
  panelOpen.value = false;
  panelMode.value = null;
}

function openDrop() {
  if (activeItem.value?.quantity === 1) {
    playerState.send('drop', { itemId: activeItem.value.itemId, qty: 1 });
    panelOpen.value = false;
    return;
  }
  qtyInput.value = 1;
  panelMode.value = 'drop';
}

function openSell() {
  if (activeItem.value?.quantity === 1) {
    playerState.send('sell', { itemId: activeItem.value.itemId, qty: 1 });
    panelOpen.value = false;
    return;
  }
  qtyInput.value = 1;
  panelMode.value = 'sell';
}

function cancelQty() { panelMode.value = null; }

function clampQty() {
  const max = activeItem.value?.quantity ?? 1;
  qtyInput.value = Math.max(1, Math.min(max, Math.floor(+qtyInput.value) || 1));
}

function confirmQty() {
  const slot = activeItem.value;
  if (!slot) return;
  clampQty();
  const qty = qtyInput.value;
  if (panelMode.value === 'drop') playerState.send('drop', { itemId: slot.itemId, qty });
  if (panelMode.value === 'sell') playerState.send('sell', { itemId: slot.itemId, qty });
  panelMode.value = null;
  panelOpen.value = false;
}

function closePanel() { panelOpen.value = false; panelMode.value = null; }

function onKey(e) {
  if (e.key === 'Escape') { panelOpen.value = false; return; }
  const n = e.key === '0' ? 9 : parseInt(e.key) - 1;
  if (n >= 0 && n <= 9) selectSlot(n);
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('click', closePanel);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('click', closePanel);
});
</script>

<template>
  <div
    class="pointer-events-auto absolute right-1 top-1/2 -translate-y-1/2 flex flex-col gap-1"
  >
    <Transition name="panel">
      <div
        v-if="panelOpen && activeItem"
        class="absolute right-full mr-2 top-1/2 -translate-y-1/2
               w-48 bg-gray-950/95 border border-gray-600 rounded-lg p-3 shadow-2xl
               select-none pointer-events-auto"
        @click.stop
      >
        <div class="flex items-center gap-2 mb-2">
          <div :style="iconStyle(activeItem.def)" />
          <span class="text-white text-xs font-bold leading-tight">
            {{ activeItem.def?.name ?? activeItem.itemId }}
          </span>
        </div>

        <div v-if="activeItem.def?.type" class="mb-2">
          <span
            class="text-[9px] font-semibold uppercase"
            :class="TYPE_COLORS[activeItem.def.type] ?? 'text-gray-400'"
          >{{ activeItem.def.type.replace('_', ' ') }}</span>
          <span v-if="activeItem.def?.value" class="text-yellow-400 text-[9px] ml-2">
            {{ activeItem.def.value }} G each
          </span>
        </div>

        <div v-if="tooltipLines(activeItem.def).length" class="mb-2 flex flex-col gap-0.5">
          <span
            v-for="(line, i) in tooltipLines(activeItem.def)"
            :key="i"
            class="text-[9px] text-gray-300"
          >{{ line }}</span>
        </div>

        <div class="pt-2 border-t border-gray-700">
          <template v-if="!panelMode">
            <div class="flex flex-col gap-1">
              <button
                v-if="activeItem.def?.usable"
                class="w-full text-[10px] py-1 px-2 rounded bg-green-700 hover:bg-green-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Use item"
                @click="useActive"
              >🍎 Use</button>

              <button
                v-if="isSellable(activeItem.def)"
                class="w-full text-[10px] py-1 px-2 rounded bg-yellow-700 hover:bg-yellow-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Sell"
                @click="openSell"
              >💰 Sell{{ activeItem.quantity > 1 ? '…' : '' }}</button>

              <button
                class="w-full text-[10px] py-1 px-2 rounded bg-gray-700 hover:bg-gray-600
                       text-white transition-colors"
                role="button" aria-label="Drop"
                @click="openDrop"
              >🗑 Drop{{ activeItem.quantity > 1 ? '…' : '' }}</button>
            </div>
          </template>

          <template v-else>
            <div class="mb-2">
              <span class="text-[9px] text-gray-300 font-semibold">
                {{ panelMode === 'sell' ? '💰 Sell how many?' : '🗑 Drop how many?' }}
              </span>
              <span
                v-if="panelMode === 'sell' && activeItem.def?.value"
                class="block text-yellow-400 text-[9px] mt-0.5"
              >= {{ qtyInput * activeItem.def.value }} G</span>
            </div>

            <div class="flex items-center gap-1 mb-2">
              <button
                class="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-xs
                       flex items-center justify-center flex-shrink-0 transition-colors"
                @click="qtyInput = Math.max(1, qtyInput - 1)"
              >−</button>
              <input
                v-model.number="qtyInput"
                type="number"
                :min="1"
                :max="activeItem.quantity"
                class="flex-1 min-w-0 text-center text-xs text-white bg-gray-800 border
                       border-gray-600 rounded py-0.5 focus:outline-none focus:border-yellow-500"
                @change="clampQty"
                @keydown.stop
              />
              <button
                class="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-xs
                       flex items-center justify-center flex-shrink-0 transition-colors"
                @click="qtyInput = Math.min(activeItem.quantity, qtyInput + 1)"
              >+</button>
            </div>

            <div class="flex gap-1 mb-2">
              <button
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = 1"
              >×1</button>
              <button
                v-if="activeItem.quantity > 2"
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = Math.floor(activeItem.quantity / 2)"
              >½</button>
              <button
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = activeItem.quantity"
              >All</button>
            </div>

            <div class="flex gap-1">
              <button
                class="flex-1 text-[9px] py-1 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-400 transition-colors"
                @click="cancelQty"
              >Cancel</button>
              <button
                class="flex-1 text-[9px] py-1 rounded font-semibold transition-colors text-white"
                :class="panelMode === 'sell'
                  ? 'bg-yellow-600 hover:bg-yellow-500'
                  : 'bg-red-800 hover:bg-red-700'"
                @click="confirmQty"
              >{{ panelMode === 'sell' ? 'Sell' : 'Drop' }}</button>
            </div>
          </template>
        </div>

        <p class="text-gray-600 text-[9px] mt-1.5 text-right">×{{ activeItem.quantity }}</p>
      </div>
    </Transition>

    <div
      v-for="(slot, i) in displaySlots"
      :key="i"
      class="relative w-12 h-12 rounded border-2 cursor-pointer flex items-center
             justify-center bg-gray-900/80 transition-colors"
      :class="activeSlot === i
        ? 'border-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.7)]'
        : 'border-gray-600 hover:border-gray-400'"
      :title="slot ? slot.def?.name ?? slot.itemId : ''"
      @click="selectSlot(i, $event)"
    >
      <span class="absolute top-0.5 left-1 text-gray-500 text-[9px] select-none">{{ i === 9 ? 0 : i + 1 }}</span>

      <div
        v-if="slot"
        :style="iconStyle(slot.def || { name: slot.itemId, type: 'misc' })"
      />

      <span
        v-if="slot && tierBadge(slot.def)"
        class="absolute top-0.5 right-0.5 text-[8px] font-bold text-amber-300
               bg-gray-950/80 px-0.5 rounded-sm leading-tight select-none"
      >{{ tierBadge(slot.def) }}</span>

      <span
        v-if="slot && slot.quantity > 1"
        class="absolute bottom-0.5 right-0.5 text-[9px] text-white font-bold select-none
               bg-gray-900/70 px-0.5 rounded-sm leading-tight"
      >{{ slot.quantity }}</span>
    </div>
  </div>
</template>

<style scoped>
.panel-enter-active, .panel-leave-active { transition: opacity 0.12s, transform 0.12s; }
.panel-enter-from, .panel-leave-to       { opacity: 0; transform: translateX(6px); }
</style>
