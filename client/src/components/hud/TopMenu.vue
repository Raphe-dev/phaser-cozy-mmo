<script setup>
import { ref } from 'vue';
import { EventBus } from '../../game/EventBus.js';
import { colyseusService } from '../../game/ColyseusClient.js';

const props = defineProps({ compact: { type: Boolean, default: false } });
const emit = defineEmits(['open-modal', 'toggle-chat']);

const TABS = [
  { key: 'farm',   label: 'Farm',   icon: '🌾' },
  { key: 'town',   label: 'Town',   icon: '🏘️' },
  { key: 'forest', label: 'Forest', icon: '🌲' },
  { key: 'beach',  label: 'Beach',  icon: '🏖️' },
  { key: 'mines',  label: 'Mines',  icon: '⛏️' },
];

const activeTab = ref('farm');

function goTo(key) {
  activeTab.value = key;
  const opts = { type: key };
  if (key === 'farm') opts.ownerId = colyseusService.userId;
  EventBus.emit('change-room', opts);
}
</script>

<template>
  <div class="pointer-events-auto absolute top-0 left-0 right-0 h-12 flex items-center
              bg-gray-900/80 backdrop-blur-sm border-b border-gray-700 px-2 gap-1 z-20">

    <!-- Zone tabs -->
    <div class="flex items-center gap-1 overflow-x-auto">
      <button
        v-for="tab in TABS"
        :key="tab.key"
        role="button"
        :aria-label="tab.label"
        class="px-2 py-1 rounded text-xs font-semibold whitespace-nowrap transition-colors
               focus:outline-none"
        :class="activeTab === tab.key
          ? 'bg-green-600 text-white'
          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'"
        @click="goTo(tab.key)"
      >
        <span>{{ tab.icon }}</span>
        <span v-if="!compact" class="ml-1">{{ tab.label }}</span>
      </button>
    </div>

    <!-- Spacer -->
    <div class="flex-1" />

    <!-- Action buttons -->
    <div class="flex items-center gap-1">
      <button
        role="button"
        aria-label="Toggle chat panel"
        class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
               transition-colors focus:outline-none"
        @click="emit('toggle-chat')"
      >
        <span>💬</span><span v-if="!compact" class="ml-1">Chat</span>
      </button>

      <button
        class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
               transition-colors focus:outline-none"
        @click="emit('open-modal', 'shop')"
      >
        <span>🛒</span><span v-if="!compact" class="ml-1">Shop</span>
      </button>

      <button
        role="button"
        aria-label="Market — sell your goods (M)"
        class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
               transition-colors focus:outline-none"
        @click="emit('open-modal', 'market')"
      >
        <span>📦</span><span v-if="!compact" class="ml-1">Market</span>
      </button>

      <button
        role="button"
        aria-label="Inventory (I)"
        class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
               transition-colors focus:outline-none"
        @click="emit('open-modal', 'inventory')"
      >
        <span>🎒</span><span v-if="!compact" class="ml-1">Bag</span>
      </button>
    </div>
  </div>
</template>
