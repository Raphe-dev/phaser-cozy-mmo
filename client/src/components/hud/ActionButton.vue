<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const action = ref(null);

const onContext = (ctx) => { action.value = ctx; };
onMounted(()   => EventBus.on('action-context',  onContext));
onUnmounted(() => EventBus.off('action-context', onContext));

function triggerAction() {
  if (!action.value) return;
  EventBus.emit('mobile-action', action.value);
}
</script>

<template>
  <Transition name="fab">
    <button
      v-if="action"
      class="fab-button pointer-events-auto"
      @pointerdown.stop="triggerAction"
      :aria-label="action.label"
    >
      <span class="fab-icon">{{ action.icon }}</span>
      <span class="fab-label">{{ action.label }}</span>
    </button>
  </Transition>
</template>

