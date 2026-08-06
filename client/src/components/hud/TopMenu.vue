<script setup>
/**
 * Top navigation — zone tabs + clock + menu actions.
 * Desktop: single row with labels.
 * Compact (mobile / Capacitor): two rows + safe-area padding so nothing
 * sits under the status bar or overflows a ~360px phone width.
 */
import { ref, watch, onMounted, onUnmounted } from 'vue';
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

const ACTIONS = [
  { modal: 'chat',      icon: '💬', label: 'Chat',     emit: 'chat' },
  { modal: 'shop',      icon: '🛒', label: 'Shop',     emit: 'modal' },
  { modal: 'market',    icon: '📦', label: 'Market',   emit: 'modal' },
  { modal: 'character', icon: '👤', label: 'Skills',   emit: 'modal' },
  { modal: 'farm',      icon: '🏡', label: 'Home',     emit: 'modal' },
  { modal: 'inventory', icon: '🎒', label: 'Bag', emit: 'modal' },
];

const activeTab = ref('farm');
const clockLabel = ref(atmosphere.label);
const clockDay   = ref(atmosphere.day);
const weather    = ref(atmosphere.weather);
const weatherIco = ref(weatherIcon());
const weatherTip = ref(weatherLabel());

let clockTimer = null;
const rootEl = ref(null);

function refreshClock() {
  tickClockFromWall();
  clockLabel.value = atmosphere.label;
  clockDay.value   = atmosphere.day;
  if (atmosphere.weather !== weather.value) {
    weather.value    = atmosphere.weather;
    weatherIco.value = WEATHER_ICON[atmosphere.weather] ?? weatherIcon();
    weatherTip.value = weatherLabel();
  }
}

/** Publish top-bar height so PlayerHud / toasts can clear it. */
function publishHeight() {
  const el = rootEl.value;
  if (!el) return;
  const h = Math.ceil(el.getBoundingClientRect().height);
  document.documentElement.style.setProperty('--hud-top-h', `${h}px`);
  // Also on #app for components that read from there
  document.getElementById('app')?.style.setProperty('--hud-top-h', `${h}px`);
}

function goTo(key) {
  const opts = { type: key };
  if (key === 'farm') opts.ownerId = colyseusService.userId;
  EventBus.emit('change-room', opts);
}

function onAction(a) {
  if (a.emit === 'chat') emit('toggle-chat');
  else emit('open-modal', a.modal);
}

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

function onDayNightTick(payload = {}) {
  if (payload.weather) {
    weather.value    = payload.weather;
    weatherIco.value = WEATHER_ICON[payload.weather] ?? '☀️';
    weatherTip.value = weatherLabel();
  }
  if (Number.isFinite(payload.day)) clockDay.value = payload.day;
  refreshClock();
}

watch(() => props.compact, () => {
  requestAnimationFrame(publishHeight);
});

onMounted(() => {
  EventBus.on('room-ready', onRoomReady);
  EventBus.on('day-night-tick', onDayNightTick);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  if (EventBus.lastDayNight) onDayNightTick(EventBus.lastDayNight);
  refreshClock();
  clockTimer = setInterval(refreshClock, 1000);
  requestAnimationFrame(publishHeight);
  window.addEventListener('resize', publishHeight);
  // Status bar / orientation can change insets after first paint
  window.visualViewport?.addEventListener('resize', publishHeight);
});
onUnmounted(() => {
  EventBus.removeListener('room-ready', onRoomReady);
  EventBus.removeListener('day-night-tick', onDayNightTick);
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
  window.removeEventListener('resize', publishHeight);
  window.visualViewport?.removeEventListener('resize', publishHeight);
});
</script>

<template>
  <!--
    Desktop: one row (zones | spacer | clock | actions)
    Compact: two rows so zone icons + 6 menu buttons never fight for width
  -->
  <div
    ref="rootEl"
    class="pointer-events-auto absolute top-0 left-0 right-0 z-20
           bg-gray-900/85 backdrop-blur-sm border-b border-gray-700
           flex flex-col"
    :class="compact ? 'top-menu--compact' : 'top-menu--desktop'"
    :style="{
      paddingTop: 'env(safe-area-inset-top, 0px)',
      paddingLeft: 'env(safe-area-inset-left, 0px)',
      paddingRight: 'env(safe-area-inset-right, 0px)',
    }"
  >
    <!-- Row 1: zones + clock (compact) / everything (desktop) -->
    <div
      class="flex items-center gap-1 px-1.5"
      :class="compact ? 'h-10 min-h-10' : 'h-12 min-h-12 px-2'"
    >
      <!-- Zone tabs — always horizontally scrollable if tight -->
      <div
        class="flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto no-scrollbar"
        style="-webkit-overflow-scrolling: touch;"
      >
        <button
          v-for="tab in TABS"
          :key="tab.key"
          type="button"
          role="button"
          :aria-label="tab.label"
          class="shrink-0 rounded text-xs font-semibold whitespace-nowrap transition-colors
                 focus:outline-none active:scale-95"
          :class="[
            compact ? 'px-2 py-1.5 min-w-[2.25rem]' : 'px-2 py-1',
            activeTab === tab.key
              ? 'bg-green-600 text-white'
              : 'bg-gray-700 text-gray-300 hover:bg-gray-600',
          ]"
          @click="goTo(tab.key)"
        >
          <span class="text-sm leading-none">{{ tab.icon }}</span>
          <span v-if="!compact" class="ml-1">{{ tab.label }}</span>
        </button>
      </div>

      <!-- Clock -->
      <button
        type="button"
        class="shrink-0 flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-mono tabular-nums
               text-amber-100/90 bg-gray-800/70 border border-gray-600/60 whitespace-nowrap
               select-none hover:bg-gray-700/90 transition-colors
               focus:outline-none focus:ring-1 focus:ring-amber-400/50"
        :class="compact ? 'ml-1' : 'mr-1 ml-1 text-xs gap-1.5 px-2'"
        :title="`${weatherTip} · day ${clockDay} — click for forecast`"
        aria-label="Weather and time — open forecast"
        @click="emit('open-modal', 'forecast')"
      >
        <span class="text-sm leading-none" aria-hidden="true">{{ weatherIco }}</span>
        <span>{{ clockLabel.replace(/^[^\s]+\s/, '') }}</span>
      </button>

      <!-- Desktop actions inline -->
      <div v-if="!compact" class="flex items-center gap-1 shrink-0">
        <button
          v-for="a in ACTIONS"
          :key="a.modal"
          type="button"
          class="px-2 py-1 rounded text-xs bg-gray-700 text-gray-200 hover:bg-gray-600
                 transition-colors focus:outline-none whitespace-nowrap"
          :aria-label="a.label"
          @click="onAction(a)"
        >
          <span>{{ a.icon }}</span>
          <span class="ml-1">{{ a.label }}</span>
        </button>
      </div>
    </div>

    <!-- Compact row 2: full-width action strip (equal cells, no overflow) -->
    <div
      v-if="compact"
      class="flex items-stretch border-t border-gray-800/80 h-10 min-h-10"
    >
      <button
        v-for="a in ACTIONS"
        :key="a.modal"
        type="button"
        class="flex-1 min-w-0 flex flex-col items-center justify-center gap-0
               text-gray-200 bg-transparent active:bg-gray-700/80
               transition-colors focus:outline-none border-0"
        :aria-label="a.label"
        @click="onAction(a)"
      >
        <span class="text-base leading-none">{{ a.icon }}</span>
        <span class="text-[8px] leading-tight text-gray-400 truncate max-w-full px-0.5">
          {{ a.label }}
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Hide horizontal scrollbar on zone strip (still scrollable) */
.no-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
</style>
