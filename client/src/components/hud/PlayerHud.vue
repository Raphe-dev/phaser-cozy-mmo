<script setup>
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const hp        = ref(100);
const maxHp     = ref(100);
const energy    = ref(100);
const maxEnergy = ref(100);
const gold      = ref(0);
const xp        = ref(0);
const level     = ref(1);
const damagedFlash = ref(false);
const diedFlash    = ref(false);

// Gold gain feedback
const goldFlash = ref(false);   // triggers pulse CSS animation
const goldGain  = ref(0);       // floating "+X G" toast value (0 = hidden)
let   goldTimer = null;

watch(gold, (newVal, oldVal) => {
  if (newVal > oldVal) {
    const gain = newVal - oldVal;
    // Reset then re-apply so animation restarts even for consecutive gains
    goldFlash.value = false;
    clearTimeout(goldTimer);
    nextTick(() => {
      goldFlash.value = true;
      goldGain.value  = gain;
      goldTimer = setTimeout(() => {
        goldFlash.value = false;
        goldGain.value  = 0;
      }, 1200);
    });
  }
});

function onStats(stats) {
  hp.value        = stats.hp        ?? hp.value;
  maxHp.value     = stats.maxHp     ?? maxHp.value;
  energy.value    = stats.energy    ?? energy.value;
  maxEnergy.value = stats.maxEnergy ?? maxEnergy.value;
  gold.value      = stats.gold      ?? gold.value;
  xp.value        = stats.xp       ?? xp.value;
  level.value     = stats.level     ?? level.value;
}

function onDamaged() {
  damagedFlash.value = true;
  setTimeout(() => { damagedFlash.value = false; }, 300);
}

function onDied() {
  diedFlash.value = true;
  setTimeout(() => { diedFlash.value = false; }, 500);
}

onMounted(() => {
  EventBus.on('player-stats',   onStats);
  EventBus.on('player-damaged', onDamaged);
  EventBus.on('player-died',    onDied);
});
onUnmounted(() => {
  clearTimeout(goldTimer);
  EventBus.removeListener('player-stats',   onStats);
  EventBus.removeListener('player-damaged', onDamaged);
  EventBus.removeListener('player-died',    onDied);
});

const hpPct     = () => Math.max(0, Math.min(100, (hp.value / maxHp.value) * 100));
const energyPct = () => Math.max(0, Math.min(100, (energy.value / maxEnergy.value) * 100));
</script>

<template>
  <div
    class="pointer-events-none select-none absolute top-0 left-0 p-2 flex flex-col gap-1 transition-colors duration-150"
    :class="diedFlash ? 'bg-white/30' : damagedFlash ? 'bg-red-600/30' : ''"
  >
    <!-- Level badge + gold -->
    <div class="pointer-events-auto inline-flex items-center gap-1 relative">
      <span class="bg-yellow-500 text-black text-xs font-bold px-1.5 py-0.5 rounded">Lv{{ level }}</span>

      <!-- Gold text — pulses on gain -->
      <span
        class="text-white text-xs drop-shadow gold-text"
        :class="{ 'gold-gain': goldFlash }"
      >{{ gold }} G</span>

      <!-- Floating "+X G" toast -->
      <Transition name="gold-float">
        <span
          v-if="goldGain > 0"
          class="absolute left-full ml-2 top-0 text-yellow-400 text-[10px] font-bold
                 whitespace-nowrap pointer-events-none drop-shadow"
        >+{{ goldGain }} G</span>
      </Transition>
    </div>

    <!-- HP bar -->
    <div class="flex items-center gap-1">
      <span class="text-red-400 text-xs w-4">HP</span>
      <div class="relative w-24 h-2 bg-gray-800 rounded-sm overflow-hidden border border-gray-600">
        <div class="absolute inset-y-0 left-0 bg-red-500 transition-all duration-150"
             :style="{ width: hpPct() + '%' }" />
      </div>
      <span class="text-white text-xs">{{ hp }}/{{ maxHp }}</span>
    </div>

    <!-- Energy bar -->
    <div class="flex items-center gap-1">
      <span class="text-green-400 text-xs w-4">EN</span>
      <div class="relative w-24 h-2 bg-gray-800 rounded-sm overflow-hidden border border-gray-600">
        <div class="absolute inset-y-0 left-0 bg-green-500 transition-all duration-150"
             :style="{ width: energyPct() + '%' }" />
      </div>
      <span class="text-white text-xs">{{ energy }}/{{ maxEnergy }}</span>
    </div>
  </div>
</template>

<style scoped>
/* Gold pulse: scale up + yellow glow on gain */
.gold-text { display: inline-block; }

@keyframes gold-gain-anim {
  0%   { transform: scale(1);    color: #ffffff; }
  30%  { transform: scale(1.35); color: #fbbf24; filter: drop-shadow(0 0 5px #fbbf24); }
  65%  { transform: scale(1.15); color: #fde68a; }
  100% { transform: scale(1);    color: #ffffff; }
}
.gold-gain { animation: gold-gain-anim 0.6s ease-out forwards; }

/* Floating toast: slides up and fades out */
.gold-float-enter-active { transition: opacity 0.15s, transform 0.15s; }
.gold-float-leave-active { transition: opacity 0.5s 0.3s, transform 0.55s 0.3s; }
.gold-float-enter-from   { opacity: 0; transform: translateY(4px); }
.gold-float-leave-to     { opacity: 0; transform: translateY(-14px); }
</style>

