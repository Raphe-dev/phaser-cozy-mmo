<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { EventBus }       from '../../game/EventBus.js';
import { ITEM_CATALOGUE, ITEM_BY_ID } from '@shared/constants/items.js';
import { ANIMAL_DEFS, BABY_ANIMAL_IDS } from '@shared/constants/animals.js';
import { iconStyle, tooltipLines, tierBadge } from '../../utils/itemIcon.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

let _room = null;

const search  = ref('');
const tab     = ref('tool');
const isOnFarm = ref(false);

const TABS = [
  { key: 'tool',   label: '🪓 Tools'   },
  { key: 'seed',   label: '🌱 Seeds'   },
  { key: 'weapon', label: '⚔️  Weapons' },
  { key: 'animal', label: '🐾 Animals' },
  { key: 'misc',   label: '📦 Supplies' },
];

/** Supplies tab: hay + other misc feed / farm supplies. */
const SUPPLY_IDS = new Set(['hay']);

const shopItems = computed(() => {
  let list;
  if (tab.value === 'misc') {
    list = ITEM_CATALOGUE.filter(i => SUPPLY_IDS.has(i.id) && i.value > 0);
  } else {
    list = ITEM_CATALOGUE.filter(i => i.type === tab.value && i.value > 0);
  }
  return list
    .filter(i => !search.value || i.name.toLowerCase().includes(search.value.toLowerCase()))
    .slice()
    .sort((a, b) => {
      const fa = a.toolFamily || a.id;
      const fb = b.toolFamily || b.id;
      if (fa !== fb) return String(fa).localeCompare(String(fb));
      return (a.tier || 0) - (b.tier || 0);
    });
});

const animalItems = computed(() =>
  BABY_ANIMAL_IDS
    .map(id => ANIMAL_DEFS[id])
    .filter(a => !search.value || a.displayName.toLowerCase().includes(search.value.toLowerCase()))
);

function buy(item) {
  if (!_room) return;
  _room.send('buy', { itemId: item.id, qty: 1 });
}

function buyAnimal(animalType) {
  if (!_room || !isOnFarm.value) return;
  _room.send('buy-animal', { animalType });
}

function onRoomReady({ room, sceneKey }) {
  _room = room;
  isOnFarm.value = sceneKey === 'FarmScene';
}

onMounted(() => {
  EventBus.on('room-ready', onRoomReady);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
});
onUnmounted(() => EventBus.removeListener('room-ready', onRoomReady));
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
                  max-h-[min(85dvh,36rem)] flex flex-col">
        <!-- Header -->
        <div class="flex items-center justify-between mb-3">
          <span class="text-white font-semibold text-sm">🛒 Shop</span>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="emit('close')">×</button>
        </div>

        <!-- Category tabs -->
        <div class="flex gap-1 mb-2 flex-wrap">
          <button
            v-for="t in TABS" :key="t.key"
            class="flex-1 text-[10px] py-1 rounded border transition-colors"
            :class="tab === t.key
              ? 'bg-yellow-600 border-yellow-500 text-white'
              : 'bg-gray-800 border-gray-600 text-gray-300 hover:border-gray-400'"
            @click="tab = t.key"
          >{{ t.label }}</button>
        </div>

        <!-- Search -->
        <input
          v-model="search"
          class="mb-2 w-full bg-gray-800 border border-gray-600 rounded px-2 py-1 text-white text-xs
                 focus:outline-none focus:border-gray-400 placeholder-gray-500"
          placeholder="Search…"
        />

        <!-- Item list (tools / seeds / weapons) -->
        <div v-if="tab !== 'animal'" class="overflow-y-auto flex-1 flex flex-col gap-1 pr-0.5">
          <div
            v-for="item in shopItems"
            :key="item.id"
            class="flex items-center gap-2 px-2 py-1.5 rounded bg-gray-800 hover:bg-gray-750
                   border border-gray-700 hover:border-gray-500 transition-colors group"
          >
            <!-- Icon -->
            <div :style="iconStyle(item)" class="flex-shrink-0" />

            <!-- Info -->
            <div class="flex-1 min-w-0">
              <div class="text-white text-xs font-medium truncate">
                {{ item.name }}
                <span v-if="tierBadge(item)" class="text-amber-300 text-[9px] ml-1">{{ tierBadge(item) }}</span>
              </div>
              <div class="text-gray-400 text-[9px] truncate leading-tight">{{ item.desc }}</div>
              <div
                v-for="(line, li) in tooltipLines(item).filter(l => l.startsWith('⚡') || l.startsWith('💥') || l.startsWith('📦'))"
                :key="li"
                class="text-sky-300/90 text-[8px] leading-tight"
              >{{ line }}</div>
              <div class="text-yellow-400 text-[10px] font-semibold mt-0.5">{{ item.value }} G</div>
            </div>

            <!-- Buy button -->
            <button
              class="text-xs bg-green-700 hover:bg-green-600 active:bg-green-800 text-white
                     px-2 py-1 rounded transition-colors flex-shrink-0 font-medium"
              role="button"
              :aria-label="`Buy ${item.name}`"
              @click="buy(item)"
            >Buy</button>
          </div>

          <p v-if="shopItems.length === 0" class="text-gray-500 text-xs text-center py-4">
            No items found
          </p>
        </div>

        <!-- Animals tab -->
        <div v-else class="overflow-y-auto flex-1 flex flex-col gap-1 pr-0.5">
          <p v-if="!isOnFarm" class="text-yellow-500 text-xs text-center py-2">
            🐾 Visit your farm to buy animals
          </p>
          <div
            v-for="animal in animalItems"
            :key="animal.id"
            class="flex items-center gap-2 px-2 py-1.5 rounded bg-gray-800
                   border border-gray-700 hover:border-gray-500 transition-colors"
          >
            <div
              :style="iconStyle(ITEM_BY_ID[animal.id] || { id: animal.id, type: 'animal', name: animal.displayName })"
              class="flex-shrink-0"
            />
            <div class="flex-1 min-w-0">
              <div class="text-white text-xs font-medium">{{ animal.displayName }}</div>
              <div class="text-gray-400 text-[9px]">Grows up in {{ animal.growDays }} days</div>
              <div class="text-yellow-400 text-[10px] font-semibold mt-0.5">{{ animal.shopPrice }} G</div>
            </div>
            <button
              class="text-xs px-2 py-1 rounded transition-colors flex-shrink-0 font-medium"
              :class="isOnFarm
                ? 'bg-green-700 hover:bg-green-600 active:bg-green-800 text-white'
                : 'bg-gray-700 text-gray-500 cursor-not-allowed'"
              :disabled="!isOnFarm"
              role="button"
              :aria-label="`Buy ${animal.displayName}`"
              @click="buyAnimal(animal.id)"
            >Buy</button>
          </div>
          <p v-if="animalItems.length === 0" class="text-gray-500 text-xs text-center py-4">No animals found</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>
