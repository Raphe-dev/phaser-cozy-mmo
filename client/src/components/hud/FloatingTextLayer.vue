<script setup>
/**
 * DOM-based floating combat/loot text.
 * Phaser pixelArt nearest-neighbor makes canvas Text unreadable —
 * we project world positions to screen once and animate in CSS.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const items = ref([]);
let _seq = 0;

function onFloat(payload) {
  if (!payload?.message) return;
  const id = ++_seq;
  const entry = {
    id,
    x: payload.x ?? 0,
    y: payload.y ?? 0,
    message: payload.message,
    color: payload.color || '#ffffff',
    rise: payload.rise ?? 40,
    duration: payload.duration ?? 1100,
  };
  items.value = [...items.value, entry];
  window.setTimeout(() => {
    items.value = items.value.filter((t) => t.id !== id);
  }, entry.duration + 50);
}

onMounted(() => EventBus.on('float-text', onFloat));
onUnmounted(() => EventBus.removeListener('float-text', onFloat));
</script>

<template>
  <div class="float-layer" aria-hidden="true">
    <div
      v-for="t in items"
      :key="t.id"
      class="float-item"
      :style="{
        left: t.x + 'px',
        top: t.y + 'px',
        color: t.color,
        '--rise': t.rise + 'px',
        '--dur': t.duration + 'ms',
      }"
    >{{ t.message }}</div>
  </div>
</template>

<style scoped>
.float-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 40;
  overflow: hidden;
}

.float-item {
  position: absolute;
  transform: translate(-50%, -100%);
  font-family: system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.1;
  white-space: nowrap;
  /* Fake stroke — crisp on any display */
  text-shadow:
    0 0 2px #000,
    1px 0 0 #000,
    -1px 0 0 #000,
    0 1px 0 #000,
    0 -1px 0 #000,
    1px 1px 0 #000,
    -1px 1px 0 #000,
    1px -1px 0 #000,
    -1px -1px 0 #000,
    0 2px 4px rgba(0, 0, 0, 0.55);
  animation: float-up var(--dur) cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
  will-change: transform, opacity;
}

@keyframes float-up {
  0% {
    opacity: 1;
    transform: translate(-50%, -100%) scale(0.85);
  }
  12% {
    opacity: 1;
    transform: translate(-50%, calc(-100% - 6px)) scale(1.08);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, calc(-100% - var(--rise))) scale(1);
  }
}
</style>
