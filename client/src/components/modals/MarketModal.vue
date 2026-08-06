<script setup>
import { ref, computed, onUnmounted } from 'vue';
import { playerState } from '../../stores/playerState.js';
import { iconStyle, tooltipLines as tooltipEffects } from '../../utils/itemIcon.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const allItems     = playerState.sellableList;
const hoverItem    = ref(null);
const lastSold     = ref(null);
let _feedbackTimer = null;

const TYPE_LABELS = {
  crop: '🌿 Crop', resource: '⛏ Resource', animal_product: '🐄 Animal',
  seed: '🌱 Seed', misc: '✨ Misc', consumable: '🍎 Food',
};

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400',  weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400',  consumable: 'text-green-300',
};

const totalValue = computed(() =>
  allItems.value.reduce((s, item) => s + item.quantity * item.def.value, 0)
);

function sell(item, qty) {
  if (qty < 1) return;
  playerState.send('sell', { itemId: item.itemId, qty });
  const gold = item.def.value * qty;
  lastSold.value = { name: item.def.name, qty, gold };
  clearTimeout(_feedbackTimer);
  _feedbackTimer = setTimeout(() => { lastSold.value = null; }, 2000);
}

function sellAll(item) {
  sell(item, item.quantity);
}

function sellAllItems() {
  for (const item of allItems.value) {
    sell(item, item.quantity);
  }
}

onUnmounted(() => clearTimeout(_feedbackTimer));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      @click.self="emit('close')"
    >
      <div class="bg-gray-900 border border-gray-600 rounded-lg p-3 sm:p-4
                  w-[min(20rem,calc(100vw-1.5rem))] shadow-2xl
                  max-h-[min(85dvh,36rem)] flex flex-col gap-3 relative">

        <div class="flex items-center justify-between">
          <div>
            <span class="text-white font-semibold text-sm">📈 Market</span>
            <span class="text-gray-500 text-[10px] ml-2">Sell your goods</span>
          </div>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="emit('close')">×</button>
        </div>

        <Transition name="tip">
          <div
            v-if="hoverItem"
            class="absolute right-full mr-3 top-12 w-44 bg-gray-950 border border-gray-600
                   rounded-lg p-3 shadow-2xl pointer-events-none z-10 select-none"
          >
            <div class="flex items-center gap-2 mb-2">
              <div :style="iconStyle(hoverItem.def, 1.5)" />
              <span class="text-white text-xs font-bold leading-tight">
                {{ hoverItem.def?.name ?? hoverItem.itemId }}
              </span>
            </div>

            <div v-if="hoverItem.def?.type" class="mb-1.5">
              <span
                class="text-[9px] font-semibold uppercase"
                :class="TYPE_COLORS[hoverItem.def.type] ?? 'text-gray-400'"
              >{{ hoverItem.def.type.replace('_', ' ') }}</span>
            </div>

            <div v-if="tooltipEffects(hoverItem.def).length" class="mb-1.5 flex flex-col gap-0.5">
              <span
                v-for="(line, li) in tooltipEffects(hoverItem.def)"
                :key="li"
                class="text-[9px] text-gray-300"
              >{{ line }}</span>
            </div>

            <div class="flex items-center justify-between border-t border-gray-700 pt-1.5 mt-1 mb-2">
              <span class="text-yellow-400 text-[10px] font-semibold">{{ hoverItem.def.value }} G each</span>
              <span class="text-gray-400 text-[9px]">×{{ hoverItem.quantity }}</span>
            </div>

            <div class="flex flex-col gap-1">
              <div class="text-[8px] text-gray-500 uppercase font-semibold tracking-wide mb-0.5">Sell</div>
              <button
                class="pointer-events-auto w-full text-[10px] py-1 px-2 rounded
                       bg-yellow-700 hover:bg-yellow-600 text-white font-semibold transition-colors"
                role="button" aria-label="Sell one"
                @click.stop="sell(hoverItem, 1)"
              >💰 ×1 — {{ hoverItem.def.value }} G</button>
              <button
                v-if="hoverItem.quantity > 1"
                class="pointer-events-auto w-full text-[10px] py-1 px-2 rounded
                       bg-yellow-600 hover:bg-yellow-500 text-white font-semibold transition-colors"
                role="button" :aria-label="`Sell all ${hoverItem.quantity}`"
                @click.stop="sell(hoverItem, hoverItem.quantity)"
              >💰 All (×{{ hoverItem.quantity }}) — {{ hoverItem.quantity * hoverItem.def.value }} G</button>
            </div>
          </div>
        </Transition>

        <Transition name="sold">
          <div
            v-if="lastSold"
            class="text-center text-xs bg-green-900/60 border border-green-700 rounded px-3 py-1.5"
          >
            <span class="text-green-300 font-semibold">Sold {{ lastSold.qty }}× {{ lastSold.name }}</span>
            <span class="text-yellow-400 font-bold ml-2">+{{ lastSold.gold }} G</span>
          </div>
        </Transition>

        <div v-if="allItems.length" class="flex items-center justify-between text-xs bg-gray-800 rounded px-3 py-2">
          <span class="text-gray-400">Total in bag:</span>
          <span class="text-yellow-400 font-bold">{{ totalValue }} G</span>
          <button
            class="bg-yellow-600 hover:bg-yellow-500 text-white text-[10px] px-2 py-1 rounded
                   font-semibold transition-colors"
            @click="sellAllItems"
          >Sell All</button>
        </div>

        <div class="overflow-y-auto flex-1 flex flex-col gap-1 pr-0.5">
          <div
            v-for="item in allItems"
            :key="item.itemId"
            class="flex items-center gap-2 px-2 py-1.5 rounded bg-gray-800
                   border border-gray-700 hover:border-gray-500 transition-colors cursor-pointer"
            @mouseenter="hoverItem = item"
            @mouseleave="hoverItem = null"
          >
            <div :style="iconStyle(item.def)" />

            <div class="flex-1 min-w-0">
              <div class="text-white text-xs font-medium truncate">{{ item.def.name }}</div>
              <div class="flex items-center gap-1.5 mt-0.5">
                <span class="text-[9px] text-gray-400">{{ TYPE_LABELS[item.def.type] ?? item.def.type }}</span>
                <span class="text-yellow-400 text-[9px] font-semibold">{{ item.def.value }} G each</span>
              </div>
            </div>

            <div class="flex flex-col items-end gap-1 flex-shrink-0">
              <span class="text-gray-300 text-[10px]">×{{ item.quantity }}</span>
              <div class="flex gap-1">
                <button
                  class="text-[9px] px-1.5 py-0.5 rounded bg-gray-700 hover:bg-gray-600
                         text-white transition-colors"
                  @click.stop="sell(item, 1)"
                >×1</button>
                <button
                  v-if="item.quantity > 1"
                  class="text-[9px] px-1.5 py-0.5 rounded bg-green-700 hover:bg-green-600
                         text-white transition-colors font-semibold"
                  @click.stop="sellAll(item)"
                >All</button>
              </div>
            </div>
          </div>

          <p v-if="!allItems.length" class="text-gray-500 text-xs text-center py-6">
            Nothing to sell yet.<br>
            <span class="text-gray-600">Harvest crops or gather resources first.</span>
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.sold-enter-active, .sold-leave-active { transition: opacity 0.2s; }
.sold-enter-from, .sold-leave-to       { opacity: 0; }
.tip-enter-active, .tip-leave-active   { transition: opacity 0.1s, transform 0.1s; }
.tip-enter-from, .tip-leave-to         { opacity: 0; transform: translateX(4px); }
</style>
