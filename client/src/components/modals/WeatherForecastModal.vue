<script setup>
/**
 * Weather forecast popup — today + next 6 in-game days.
 * Weather is deterministic from day index (same rolls as the server).
 */
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import {
  DAY_MS,
  buildForecast,
  formatClockLabel,
  msUntilNextDay,
  timeOfDayFromNow,
} from '@shared/constants/weather.js';
import { atmosphere, tickClockFromWall } from '../../game/atmosphereState.js';

const props = defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const nowLabel = ref('');
const untilNext = ref('');
let tickTimer = null;

const forecast = computed(() => {
  // Recompute when open so day roll is fresh; day tracked via atmosphere.
  if (!props.open) return [];
  tickClockFromWall();
  return buildForecast(atmosphere.day, 7);
});

function refreshLive() {
  tickClockFromWall();
  nowLabel.value = formatClockLabel(timeOfDayFromNow(), atmosphere.weather);
  const ms = msUntilNextDay();
  const mins = Math.ceil(ms / 60_000);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    untilNext.value = m > 0 ? `${h}h ${m}m` : `${h}h`;
  } else {
    untilNext.value = `${Math.max(1, mins)}m`;
  }
}

function dayCaption(entry) {
  if (entry.isToday) return 'Today';
  if (entry.day === atmosphere.day + 1) return 'Tomorrow';
  return `Day ${entry.day}`;
}

function growthTip(entry) {
  if (entry.growthMod > 1.05) return `Crops +${Math.round((entry.growthMod - 1) * 100)}%`;
  if (entry.growthMod < 0.95) return `Crops ${Math.round((entry.growthMod - 1) * 100)}%`;
  if (entry.wet) return 'Auto-waters farm';
  return 'Normal growth';
}

function windStrength(entry) {
  return `${entry.windDir} ${entry.windLabel}`;
}

watch(() => props.open, (open) => {
  if (open) {
    refreshLive();
    tickTimer = setInterval(refreshLive, 1000);
  } else if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
});

onMounted(() => {
  if (props.open) {
    refreshLive();
    tickTimer = setInterval(refreshLive, 1000);
  }
});
onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
});

// silence unused DAY_MS if tree-shaken — used for copy below
const dayLengthHint = `1 game day = ${DAY_MS / 3_600_000} real hour`;
</script>

<template>
  <div
    v-if="open"
    class="pointer-events-auto fixed inset-0 z-40 flex items-start justify-end bg-black/40 p-3"
    :style="{ paddingTop: 'calc(var(--hud-top-h, 3.5rem) + 0.5rem)' }"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-xs rounded-lg border border-gray-600 bg-gray-900/95 shadow-xl
             text-white select-none overflow-hidden"
      role="dialog"
      aria-label="Weather forecast"
    >
      <!-- Header -->
      <div class="flex items-center justify-between px-3 py-2 border-b border-gray-700 bg-gray-800/80">
        <div class="min-w-0">
          <div class="font-bold text-sm flex items-center gap-1.5">
            <span aria-hidden="true">🌤️</span>
            <span>Forecast</span>
          </div>
          <div class="text-[11px] text-amber-200/90 font-mono tabular-nums">
            {{ nowLabel }} · day {{ atmosphere.day }}
          </div>
        </div>
        <button
          type="button"
          class="px-2 py-1 text-xs rounded bg-gray-700 hover:bg-gray-600 focus:outline-none"
          aria-label="Close forecast"
          @click="emit('close')"
        >✕</button>
      </div>

      <!-- Next day countdown -->
      <div class="px-3 py-1.5 text-[11px] text-gray-400 border-b border-gray-800 flex justify-between gap-2">
        <span>Next day in <span class="text-gray-200 font-mono">{{ untilNext }}</span></span>
        <span class="text-gray-500">{{ dayLengthHint }}</span>
      </div>

      <!-- Day list -->
      <ul class="max-h-[min(60vh,22rem)] overflow-y-auto py-1">
        <li
          v-for="entry in forecast"
          :key="entry.day"
          class="flex items-center gap-2 px-3 py-2 border-b border-gray-800/80 last:border-0"
          :class="entry.isToday ? 'bg-emerald-900/25' : 'hover:bg-gray-800/40'"
        >
          <span class="text-xl w-8 text-center shrink-0" aria-hidden="true">{{ entry.icon }}</span>
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-2">
              <span
                class="text-xs font-semibold"
                :class="entry.isToday ? 'text-emerald-300' : 'text-gray-200'"
              >{{ dayCaption(entry) }}</span>
              <span class="text-[10px] text-gray-500 font-mono">#{{ entry.day }}</span>
            </div>
            <div class="text-xs text-gray-300">{{ entry.label }}</div>
            <div class="flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5 text-[10px] text-gray-400">
              <span>{{ windStrength(entry) }}</span>
              <span>·</span>
              <span :class="entry.wet ? 'text-sky-300' : entry.growthMod > 1 ? 'text-lime-300/90' : entry.growthMod < 1 ? 'text-orange-300/90' : ''">
                {{ growthTip(entry) }}
              </span>
            </div>
          </div>
        </li>
      </ul>

      <div class="px-3 py-2 text-[10px] text-gray-500 border-t border-gray-800 leading-snug">
        Rain and storms water your farm automatically. Storms slow crop growth.
      </div>
    </div>
  </div>
</template>
