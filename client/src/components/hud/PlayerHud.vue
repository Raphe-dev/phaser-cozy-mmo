<script setup>
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';
import { playerState } from '../../stores/playerState.js';

const stats = playerState.stats;

const damagedFlash = ref(false);
const diedFlash    = ref(false);

// Gold gain feedback
const goldFlash = ref(false);
const goldGain  = ref(0);
let   goldTimer = null;

watch(() => stats.value.gold, (newVal, oldVal) => {
  if (newVal > oldVal) {
    const gain = newVal - oldVal;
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

function onDamaged() {
  // Subtle HP-bar nudge only — screen shake lives in the Phaser camera
  damagedFlash.value = true;
  setTimeout(() => { damagedFlash.value = false; }, 120);
}

function onDied() {
  diedFlash.value = true;
  setTimeout(() => { diedFlash.value = false; }, 350);
}

onMounted(() => {
  EventBus.on('player-damaged', onDamaged);
  EventBus.on('player-died',    onDied);
});
onUnmounted(() => {
  clearTimeout(goldTimer);
  EventBus.removeListener('player-damaged', onDamaged);
  EventBus.removeListener('player-died',    onDied);
});

const hpPct     = () => Math.max(0, Math.min(100, (stats.value.hp / stats.value.maxHp) * 100));
const energyPct = () => Math.max(0, Math.min(100, (stats.value.energy / stats.value.maxEnergy) * 100));
</script>

<template>
  <div
    class="pointer-events-none select-none absolute top-0 left-0 p-2 flex flex-col gap-1 transition-colors duration-150"
    :class="diedFlash ? 'died-pulse' : damagedFlash ? 'hurt-nudge' : ''"
  >
    <div class="pointer-events-auto inline-flex items-center gap-1 relative">
      <span class="bg-yellow-500 text-black text-xs font-bold px-1.5 py-0.5 rounded">Lv{{ stats.level }}</span>

      <span
        class="text-white text-xs drop-shadow gold-text"
        :class="{ 'gold-gain': goldFlash }"
      >{{ stats.gold }} G</span>

      <Transition name="gold-float">
        <span
          v-if="goldGain > 0"
          class="absolute left-full ml-2 top-0 text-yellow-400 text-[10px] font-bold
                 whitespace-nowrap pointer-events-none drop-shadow"
        >+{{ goldGain }} G</span>
      </Transition>
    </div>

    <div class="flex items-center gap-1">
      <span class="text-red-400 text-xs w-4">HP</span>
      <div class="relative w-24 h-2 bg-gray-800 rounded-sm overflow-hidden border border-gray-600">
        <div class="absolute inset-y-0 left-0 bg-red-500 transition-all duration-150"
             :style="{ width: hpPct() + '%' }" />
      </div>
      <span class="text-white text-xs">{{ stats.hp }}/{{ stats.maxHp }}</span>
    </div>

    <div class="flex items-center gap-1">
      <span class="text-green-400 text-xs w-4">EN</span>
      <div class="relative w-24 h-2 bg-gray-800 rounded-sm overflow-hidden border border-gray-600">
        <div class="absolute inset-y-0 left-0 bg-green-500 transition-all duration-150"
             :style="{ width: energyPct() + '%' }" />
      </div>
      <span class="text-white text-xs">{{ stats.energy }}/{{ stats.maxEnergy }}</span>
    </div>
  </div>
</template>

<style scoped>
.gold-text { display: inline-block; }

@keyframes gold-gain-anim {
  0%   { transform: scale(1);    color: #ffffff; }
  30%  { transform: scale(1.35); color: #fbbf24; filter: drop-shadow(0 0 5px #fbbf24); }
  65%  { transform: scale(1.15); color: #fde68a; }
  100% { transform: scale(1);    color: #ffffff; }
}
.gold-gain { animation: gold-gain-anim 0.6s ease-out forwards; }

.gold-float-enter-active { transition: opacity 0.15s, transform 0.15s; }
.gold-float-leave-active { transition: opacity 0.5s 0.3s, transform 0.55s 0.3s; }
.gold-float-enter-from   { opacity: 0; transform: translateY(4px); }
.gold-float-leave-to     { opacity: 0; transform: translateY(-14px); }

/* Tiny HUD shake — no full-screen red flash */
@keyframes hurt-nudge-anim {
  0%, 100% { transform: translate(0, 0); }
  25%      { transform: translate(-1px, 0); }
  75%      { transform: translate(1px, 0); }
}
.hurt-nudge { animation: hurt-nudge-anim 0.12s ease-out; }

@keyframes died-pulse-anim {
  0%   { opacity: 1; }
  40%  { opacity: 0.7; }
  100% { opacity: 1; }
}
.died-pulse { animation: died-pulse-anim 0.35s ease-out; }
</style>
