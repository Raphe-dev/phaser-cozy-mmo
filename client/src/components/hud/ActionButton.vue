<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const action = ref(null);

const onContext = (ctx) => { action.value = ctx; };

function triggerAction() {
  if (!action.value) return;
  EventBus.emit('mobile-action', action.value);
}

/** Desktop: Space performs the same action as the FAB. */
function onKey(e) {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
  if (!action.value) return;
  e.preventDefault(); // stop page scroll
  e.stopPropagation();
  triggerAction();
}

onMounted(() => {
  EventBus.on('action-context', onContext);
  window.addEventListener('keydown', onKey, { capture: true });
});
onUnmounted(() => {
  EventBus.off('action-context', onContext);
  window.removeEventListener('keydown', onKey, { capture: true });
});
</script>

<template>
  <Transition name="fab">
    <button
      v-if="action"
      class="fab-button pointer-events-auto"
      @pointerdown.stop="triggerAction"
      :aria-label="action.label"
      :title="`${action.label} (Space)`"
    >
      <span class="fab-icon">{{ action.icon }}</span>
      <span class="fab-label">{{ action.label }}</span>
      <span class="fab-hint">Space</span>
    </button>
  </Transition>
</template>

