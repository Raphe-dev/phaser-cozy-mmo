<script setup>
/**
 * Character sheet — overall level + four skills with XP bars.
 * Open via TopMenu / C key. Data from shared playerState.
 */
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { playerState } from '../../stores/playerState.js';
import { EventBus } from '../../game/EventBus.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close']);

const skills = playerState.skillsView;
const flashSkill = ref(null);
let flashTimer = null;

function onLevelUp({ skill } = {}) {
  flashSkill.value = skill === 'global' ? 'overall' : skill;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashSkill.value = null; }, 900);
}

onMounted(() => EventBus.on('skill-level-up', onLevelUp));
onUnmounted(() => {
  EventBus.removeListener('skill-level-up', onLevelUp);
  clearTimeout(flashTimer);
});

// Close on Escape is handled by GameOverlay; keep focus trap light
watch(() => skills.value.overall.level, () => {});
</script>

<template>
  <div
    v-if="open"
    class="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3"
    @click.self="emit('close')"
  >
    <div
      class="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-900/95 shadow-xl
             text-white select-none overflow-hidden max-h-[min(90dvh,36rem)] overflow-y-auto"
      role="dialog"
      aria-label="Character sheet"
    >
      <!-- Header -->
      <div class="flex items-center justify-between px-3 py-2 border-b border-gray-700 bg-gray-800/80">
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-lg">👤</span>
          <div class="min-w-0">
            <div class="font-bold text-sm truncate">{{ skills.username }}</div>
            <div class="text-[11px] text-amber-300">Character Lv {{ skills.overall.level }}</div>
          </div>
        </div>
        <button
          class="px-2 py-1 text-xs rounded bg-gray-700 hover:bg-gray-600 focus:outline-none"
          @click="emit('close')"
        >✕</button>
      </div>

      <div class="p-3 flex flex-col gap-3">
        <!-- Overall XP -->
        <div
          class="rounded border border-gray-700 bg-gray-800/60 p-2 transition-shadow"
          :class="flashSkill === 'overall' ? 'ring-2 ring-amber-400 shadow-amber-400/30' : ''"
        >
          <div class="flex justify-between text-xs mb-1">
            <span class="text-gray-300">Overall XP</span>
            <span class="text-gray-400">{{ skills.overall.current }} / {{ skills.overall.needed }}</span>
          </div>
          <div class="h-2 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
            <div
              class="h-full bg-amber-400 transition-all duration-300"
              :style="{ width: Math.round(skills.overall.ratio * 100) + '%' }"
            />
          </div>
        </div>

        <!-- Skills -->
        <div
          v-for="row in skills.rows"
          :key="row.id"
          class="rounded border border-gray-700 bg-gray-800/40 p-2 transition-shadow"
          :class="flashSkill === row.id ? 'ring-2 ring-green-400 shadow-green-400/30' : ''"
        >
          <div class="flex items-center justify-between text-xs mb-1">
            <span class="font-semibold">
              <span class="mr-1">{{ row.icon }}</span>{{ row.label }}
            </span>
            <span class="text-green-300 font-bold">Lv {{ row.level }}</span>
          </div>
          <div class="h-2 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
            <div
              class="h-full bg-green-500 transition-all duration-300"
              :style="{ width: Math.round(row.ratio * 100) + '%' }"
            />
          </div>
          <div class="mt-0.5 text-[10px] text-gray-500 text-right">
            {{ row.current }} / {{ row.needed }} xp
          </div>
        </div>

        <p class="text-[10px] text-gray-500 text-center pt-1">
          Press <kbd class="px-1 bg-gray-800 rounded border border-gray-600">C</kbd> to toggle
        </p>
      </div>
    </div>
  </div>
</template>
