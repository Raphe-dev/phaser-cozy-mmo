<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';
import { colyseusService } from '../../game/ColyseusClient.js';
import {
  atmosphere,
  tickClockFromWall,
  weatherIcon,
  weatherLabel,
} from '../../game/atmosphereState.js';
import { WEATHER_ICON } from '@shared/constants/weather.js';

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
/** In-game clock — driven by wall-clock interval (not room messages). */
const clockLabel = ref(atmosphere.label);
const clockDay   = ref(atmosphere.day);
const weather    = ref(atmosphere.weather);
const weatherIco = ref(weatherIcon());
const weatherTip = ref(weatherLabel());

let clockTimer = null;

function refreshClock() {
  tickClockFromWall();
  clockLabel.value = atmosphere.label;
  clockDay.value   = atmosphere.day;
  // Keep weather icon in sync if day rolled locally before server message.
  if (atmosphere.weather !== weather.value) {
    weather.value    = atmosphere.weather;
    weatherIco.value = WEATHER_ICON[atmosphere.weather] ?? weatherIcon();
    weatherTip.value = weatherLabel();
  }
}

function goTo(key) {
  // Don't optimistically set activeTab here — only room-ready updates the
  // highlight. Otherwise a failed/ignored transition leaves the tab stuck
  // on a destination we never reached, and re-clicks become no-ops.
  const opts = { type: key };
  if (key === 'farm') opts.ownerId = colyseusService.userId;
  EventBus.emit('change-room', opts);
}

/** Keep tab highlight in sync when scene changes from context menu etc. */
function onRoomReady({ sceneKey, room }) {
  if (sceneKey === 'FarmScene') { activeTab.value = 'farm'; return; }
  if (sceneKey === 'GameScene') { activeTab.value = 'town'; return; }
  if (sceneKey === 'ZoneScene') {
    const name = room?.name ?? '';
    if (name.includes('beach'))      activeTab.value = 'beach';
    else if (name.includes('mines')) activeTab.value = 'mines';
    else                             activeTab.value = 'forest';
  }
}

/** Server weather / day payload (time still comes from wall clock). */
function onDayNightTick(payload = {}) {
  if (payload.weather) {
    weather.value    = payload.weather;
    weatherIco.value = WEATHER_ICON[payload.weather] ?? '☀️';
    weatherTip.value = weatherLabel();
  }
  if (Number.isFinite(payload.day)) clockDay.value = payload.day;
  // Prefer live wall-clock label so minutes keep advancing.
  refreshClock();
}

onMounted(() => {
  EventBus.on('room-ready', onRoomReady);
  EventBus.on('day-night-tick', onDayNightTick);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  if (EventBus.lastDayNight) onDayNightTick(EventBus.lastDayNight);
  refreshClock();
  // Independent 1 Hz clock — does not depend on Phaser scene lifecycle.
  clockTimer = setInterval(refreshClock, 1000);
});
onUnmounted(() => {
  EventBus.removeListener('room-ready', onRoomReady);
  EventBus.removeListener('day-night-tick', onDayNightTick);
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
});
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

    <!-- Weather + in-game clock — click opens forecast -->
    <button
      type="button"
      class="flex items-center gap-1.5 px-2 py-1 rounded text-xs font-mono tabular-nums
             text-amber-100/90 bg-gray-800/70 border border-gray-600/60 whitespace-nowrap
             select-none mr-1 hover:bg-gray-700/90 hover:border-gray-500
             transition-colors focus:outline-none focus:ring-1 focus:ring-amber-400/50"
      :title="`${weatherTip} · day ${clockDay} — click for forecast`"
      aria-label="Weather and time — open forecast"
      @click="emit('open-modal', 'forecast')"
    >
      <span class="text-sm leading-none" aria-hidden="true">{{ weatherIco }}</span>
      <span>{{ clockLabel.replace(/^[^\s]+\s/, '') }}</span>
    </button>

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
        aria-label="Character sheet (C)"
        class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
               transition-colors focus:outline-none"
        @click="emit('open-modal', 'character')"
      >
        <span>👤</span><span v-if="!compact" class="ml-1">Skills</span>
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
