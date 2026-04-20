<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const visible = ref(false);
const label   = ref('');
let   timer   = null;

function show({ label: text }) {
  label.value   = text;
  visible.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => { visible.value = false; }, 3000);
}

function hide() {
  clearTimeout(timer);
  visible.value = false;
}

onMounted(() => {
  EventBus.on('interaction-available', show);
  EventBus.on('interaction-gone',       hide);
});
onUnmounted(() => {
  EventBus.removeListener('interaction-available', show);
  EventBus.removeListener('interaction-gone',       hide);
  clearTimeout(timer);
});
</script>

<template>
  <Transition name="hint">
    <div
      v-if="visible"
      class="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2
             bg-gray-900/90 text-white text-xs px-3 py-1.5 rounded-full
             border border-gray-600 shadow-lg select-none"
    >
      {{ label }}
    </div>
  </Transition>
</template>

<style scoped>
.hint-enter-active, .hint-leave-active { transition: opacity 0.15s, transform 0.15s; }
.hint-enter-from, .hint-leave-to      { opacity: 0; transform: translateX(-50%) translateY(4px); }
</style>
