<script setup>
/**
 * SeedPickerModal — shown when the player taps the Plant FAB without a seed selected.
 * Listens for 'open-seed-picker' { tx, ty, seeds[] } emitted by FarmScene.
 * Emits 'seed-picked' { seedId, tx, ty } back to FarmScene via EventBus.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const visible = ref(false);
const tx      = ref(0);
const ty      = ref(0);
const seeds   = ref([]); // [{ itemId, name, quantity, spriteFrame }]

const SEED_SHEET_URL  = '/assets/assets/farming/seeds.png';
const SEED_COLS       = 7;   // seeds.png is 7 columns wide (frames 0-9 wrap)
const FW = 16, FH = 16, SCALE = 2;

function seedStyle(frame) {
  const col = frame % SEED_COLS;
  const row = Math.floor(frame / SEED_COLS);
  return {
    backgroundImage:    `url(${SEED_SHEET_URL})`,
    backgroundRepeat:   'no-repeat',
    backgroundSize:     `${FW * SEED_COLS * SCALE}px auto`,
    backgroundPosition: `-${col * FW * SCALE}px -${row * FH * SCALE}px`,
    imageRendering:     'pixelated',
    width:  `${FW * SCALE}px`,
    height: `${FH * SCALE}px`,
    flexShrink: 0,
  };
}

function onOpen({ tx: t, ty: u, seeds: s }) {
  tx.value     = t;
  ty.value     = u;
  seeds.value  = s;
  visible.value = true;
}

function pick(seedId) {
  EventBus.emit('seed-picked', { seedId, tx: tx.value, ty: ty.value });
  visible.value = false;
}

function close() { visible.value = false; }

onMounted(()   => EventBus.on('open-seed-picker',  onOpen));
onUnmounted(() => EventBus.off('open-seed-picker', onOpen));
</script>

<template>
  <Transition name="seed-picker">
    <div
      v-if="visible"
      class="seed-picker-backdrop pointer-events-auto"
      @pointerdown.self="close"
    >
      <div class="seed-picker-panel">
        <div class="seed-picker-header">
          <span>🌱 Choose a seed to plant</span>
          <button class="seed-picker-close" @pointerdown.stop="close" aria-label="Close">✕</button>
        </div>

        <div v-if="seeds.length === 0" class="seed-picker-empty">
          No seeds in inventory
        </div>

        <div v-else class="seed-picker-grid">
          <button
            v-for="s in seeds"
            :key="s.itemId"
            class="seed-picker-item"
            @pointerdown.stop="pick(s.itemId)"
            :aria-label="s.name"
          >
            <div :style="seedStyle(s.spriteFrame)" />
            <span class="seed-picker-name">{{ s.name.replace(' Seed', '') }}</span>
            <span class="seed-picker-qty">×{{ s.quantity }}</span>
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.seed-picker-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 50;
  padding-bottom: 180px; /* clear FAB + ItemBar */
}

.seed-picker-panel {
  background: rgba(15, 15, 15, 0.96);
  border: 2px solid rgba(255, 255, 255, 0.18);
  border-radius: 16px;
  padding: 14px;
  width: min(340px, 90vw);
  box-shadow: 0 8px 32px rgba(0,0,0,0.7);
}

.seed-picker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 13px;
  color: rgba(255,255,255,0.9);
  font-weight: 600;
}

.seed-picker-close {
  background: none;
  border: none;
  color: rgba(255,255,255,0.5);
  font-size: 14px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 6px;
  transition: color 0.15s;
}
.seed-picker-close:hover { color: white; }

.seed-picker-empty {
  text-align: center;
  color: rgba(255,255,255,0.4);
  font-size: 12px;
  padding: 12px 0;
}

.seed-picker-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.seed-picker-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  border-radius: 10px;
  padding: 8px 10px;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s, transform 0.1s;
  min-width: 64px;
  -webkit-tap-highlight-color: transparent;
}
.seed-picker-item:hover  { background: rgba(255,255,255,0.13); border-color: rgba(255,255,255,0.30); }
.seed-picker-item:active { transform: scale(0.93); background: rgba(255,255,255,0.18); }

.seed-picker-name {
  font-size: 9px;
  color: rgba(255,255,255,0.85);
  font-weight: 600;
  text-align: center;
  line-height: 1.2;
  letter-spacing: 0.3px;
}

.seed-picker-qty {
  font-size: 8px;
  color: rgba(180,220,130,0.9);
  font-weight: 600;
}

.seed-picker-enter-active, .seed-picker-leave-active { transition: opacity 0.18s, transform 0.18s; }
.seed-picker-enter-from, .seed-picker-leave-to       { opacity: 0; transform: translateY(12px); }
</style>

