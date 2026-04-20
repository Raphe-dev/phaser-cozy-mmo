<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }   from '../../game/EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const allItems    = ref([]);
const hoverItem   = ref(null); // item row being hovered → shows detail tooltip
const lastSold    = ref(null); // { name, qty, gold } — flash feedback
let _room         = null;
let _sessionId    = null;
let _feedbackTimer = null;

// Types that can be sold — excludes tools and weapons
const SELLABLE_TYPES = new Set(['crop', 'resource', 'animal_product', 'misc', 'seed', 'consumable']);

const SHEETS = {
  items: { url: '/assets/assets/ui/items.png',      cols: 10, fw: 16, fh: 16, scale: 2 },
  seeds: { url: '/assets/assets/farming/seeds.png', cols:  7, fw: 16, fh: 16, scale: 2 },
  tools: { url: '/assets/assets/farming/tools.png', cols:  5, fw: 32, fh: 32, scale: 1 },
};

const TYPE_LABELS = {
  crop: '🌿 Crop', resource: '⛏ Resource', animal_product: '🐄 Animal',
  seed: '🌱 Seed', misc: '✨ Misc', consumable: '🍎 Food',
};

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400',  weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400',  consumable: 'text-green-300',
};

function iconStyle(def, scale = 1) {
  if (!def) return {};
  const s = SHEETS[def.spriteKey];
  if (!s) return {};
  const col = def.spriteFrame % s.cols;
  const row = Math.floor(def.spriteFrame / s.cols);
  const sc  = s.scale * scale;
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

function rebuildItems(inventory) {
  const next = [];
  for (const [itemId, entry] of inventory) {
    const def = ITEM_BY_ID[itemId];
    if (!def || !SELLABLE_TYPES.has(def.type) || def.value <= 0) continue;
    next.push({ itemId, quantity: entry.quantity, def });
  }
  // Sort: by type category then by name
  next.sort((a, b) => {
    const ta = a.def.type, tb = b.def.type;
    if (ta !== tb) return ta.localeCompare(tb);
    return (a.def.name ?? '').localeCompare(b.def.name ?? '');
  });
  allItems.value = next;
}

const totalValue = computed(() =>
  allItems.value.reduce((s, item) => s + item.quantity * item.def.value, 0)
);

function sell(item, qty) {
  if (!_room || qty < 1) return;
  _room.send('sell', { itemId: item.itemId, qty });
  // Optimistic feedback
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

function onRoomReady({ room, sessionId }) {
  _room = room;
  _sessionId = sessionId;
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
});
onUnmounted(() => {
  clearTimeout(_feedbackTimer);
  EventBus.removeListener('room-ready', onRoomReady);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      @click.self="emit('close')"
    >
      <!-- relative so the hover tooltip can use absolute right-full positioning -->
      <div class="bg-gray-900 border border-gray-600 rounded-lg p-4 w-80 shadow-2xl
                  max-h-[80vh] flex flex-col gap-3 relative">

        <!-- Header -->
        <div class="flex items-center justify-between">
          <div>
            <span class="text-white font-semibold text-sm">📈 Market</span>
            <span class="text-gray-500 text-[10px] ml-2">Sell your goods</span>
          </div>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="emit('close')">×</button>
        </div>

        <!-- Hover tooltip — floats LEFT of the panel, shows details + sell actions -->
        <Transition name="tip">
          <div
            v-if="hoverItem"
            class="absolute right-full mr-3 top-12 w-44 bg-gray-950 border border-gray-600
                   rounded-lg p-3 shadow-2xl pointer-events-none z-10 select-none"
          >
            <!-- Big icon + name -->
            <div class="flex items-center gap-2 mb-2">
              <div :style="iconStyle(hoverItem.def, 1.5)" />
              <span class="text-white text-xs font-bold leading-tight">
                {{ hoverItem.def?.name ?? hoverItem.itemId }}
              </span>
            </div>

            <!-- Type badge -->
            <div v-if="hoverItem.def?.type" class="mb-1.5">
              <span
                class="text-[9px] font-semibold uppercase"
                :class="TYPE_COLORS[hoverItem.def.type] ?? 'text-gray-400'"
              >{{ hoverItem.def.type.replace('_', ' ') }}</span>
            </div>

            <!-- Effects / description -->
            <div v-if="tooltipEffects(hoverItem.def).length" class="mb-1.5 flex flex-col gap-0.5">
              <span
                v-for="(line, li) in tooltipEffects(hoverItem.def)"
                :key="li"
                class="text-[9px] text-gray-300"
              >{{ line }}</span>
            </div>

            <!-- Value + qty -->
            <div class="flex items-center justify-between border-t border-gray-700 pt-1.5 mt-1 mb-2">
              <span class="text-yellow-400 text-[10px] font-semibold">{{ hoverItem.def.value }} G each</span>
              <span class="text-gray-400 text-[9px]">×{{ hoverItem.quantity }}</span>
            </div>

            <!-- Sell actions inside the tooltip -->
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

        <!-- Sell feedback flash -->
        <Transition name="sold">
          <div
            v-if="lastSold"
            class="text-center text-xs bg-green-900/60 border border-green-700 rounded px-3 py-1.5"
          >
            <span class="text-green-300 font-semibold">Sold {{ lastSold.qty }}× {{ lastSold.name }}</span>
            <span class="text-yellow-400 font-bold ml-2">+{{ lastSold.gold }} G</span>
          </div>
        </Transition>

        <!-- Sell All footer info -->
        <div v-if="allItems.length" class="flex items-center justify-between text-xs bg-gray-800 rounded px-3 py-2">
          <span class="text-gray-400">Total in bag:</span>
          <span class="text-yellow-400 font-bold">{{ totalValue }} G</span>
          <button
            class="bg-yellow-600 hover:bg-yellow-500 text-white text-[10px] px-2 py-1 rounded
                   font-semibold transition-colors"
            @click="sellAllItems"
          >Sell All</button>
        </div>

        <!-- Item list -->
        <div class="overflow-y-auto flex-1 flex flex-col gap-1 pr-0.5">
          <div
            v-for="item in allItems"
            :key="item.itemId"
            class="flex items-center gap-2 px-2 py-1.5 rounded bg-gray-800
                   border border-gray-700 hover:border-gray-500 transition-colors cursor-pointer"
            @mouseenter="hoverItem = item"
            @mouseleave="hoverItem = null"
          >
            <!-- Icon -->
            <div :style="iconStyle(item.def)" />

            <!-- Info -->
            <div class="flex-1 min-w-0">
              <div class="text-white text-xs font-medium truncate">{{ item.def.name }}</div>
              <div class="flex items-center gap-1.5 mt-0.5">
                <span class="text-[9px] text-gray-400">{{ TYPE_LABELS[item.def.type] ?? item.def.type }}</span>
                <span class="text-yellow-400 text-[9px] font-semibold">{{ item.def.value }} G each</span>
              </div>
            </div>

            <!-- Qty + quick sell buttons (still available inline for speed) -->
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
