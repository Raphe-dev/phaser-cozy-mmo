<script setup>
/**
 * Crisp DOM cast label ("Gathering…", "Harvesting…").
 * Progress bar stays in Phaser; only the text is DOM so pixelArt doesn't crush it.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const cast = ref(null); // { x, y, label, progress } | null

function onCastUi(payload) {
  if (!payload || payload.visible === false) {
    cast.value = null;
    return;
  }
  cast.value = {
    x: payload.x ?? 0,
    y: payload.y ?? 0,
    label: payload.label ?? '',
    progress: Math.max(0, Math.min(1, payload.progress ?? 0)),
  };
}

onMounted(() => EventBus.on('cast-ui', onCastUi));
onUnmounted(() => EventBus.removeListener('cast-ui', onCastUi));
</script>

<template>
  <div
    v-if="cast"
    class="cast-wrap"
    :style="{ left: cast.x + 'px', top: cast.y + 'px' }"
  >
    <div class="cast-label">{{ cast.label }}</div>
    <div class="cast-bar">
      <div class="cast-fill" :style="{ width: (cast.progress * 100) + '%' }" />
    </div>
  </div>
</template>

<style scoped>
.cast-wrap {
  position: fixed;
  transform: translate(-50%, -100%);
  pointer-events: none;
  z-index: 41;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-width: 72px;
}

.cast-label {
  font-family: system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;
  font-size: 13px;
  font-weight: 700;
  color: #fffef5;
  letter-spacing: 0.02em;
  white-space: nowrap;
  text-shadow:
    0 0 2px #000,
    1px 0 0 #000,
    -1px 0 0 #000,
    0 1px 0 #000,
    0 -1px 0 #000,
    1px 1px 0 #000,
    -1px -1px 0 #000,
    0 2px 3px rgba(0, 0, 0, 0.5);
}

.cast-bar {
  width: 56px;
  height: 6px;
  border-radius: 3px;
  background: rgba(10, 10, 14, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.25);
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
}

.cast-fill {
  height: 100%;
  background: linear-gradient(180deg, #fde68a 0%, #f59e0b 100%);
  border-radius: 2px;
  transition: width 40ms linear;
}
</style>
