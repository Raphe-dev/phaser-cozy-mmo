<script setup>
/**
 * ToastNotification — global alert/message overlay.
 *
 * Usage from anywhere:
 *   EventBus.emit('toast', 'Something went wrong')
 *   EventBus.emit('toast', { message: 'You need an axe!', type: 'warning' })
 *   EventBus.emit('toast', { message: 'You died!', type: 'error', icon: '💀' })
 *
 * Types: 'info' | 'warning' | 'error' | 'success'
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const toasts = ref([]); // [{ id, message, type, icon }]
let nextId = 0;

const TYPE_META = {
  info:    { icon: 'ℹ️',  bar: '#4a9eff' },
  warning: { icon: '⚠️',  bar: '#f5a623' },
  error:   { icon: '💀',  bar: '#e05252' },
  success: { icon: '✅',  bar: '#4caf50' },
};

function show(payload) {
  const raw     = typeof payload === 'string' ? { message: payload } : payload;
  const type    = raw.type ?? 'info';
  const meta    = TYPE_META[type] ?? TYPE_META.info;
  const id      = ++nextId;
  const icon    = raw.icon ?? meta.icon;

  // Keep at most 2 toasts — drop the oldest when a third arrives
  if (toasts.value.length >= 2) toasts.value.splice(0, 1);

  toasts.value.push({ id, message: raw.message, type, icon, bar: meta.bar });

  // Auto-dismiss after 3.5 s
  setTimeout(() => dismiss(id), raw.duration ?? 3500);
}

function dismiss(id) {
  const idx = toasts.value.findIndex(t => t.id === id);
  if (idx !== -1) toasts.value.splice(idx, 1);
}

onMounted(()   => EventBus.on('toast',  show));
onUnmounted(() => EventBus.off('toast', show));
</script>

<template>
  <TransitionGroup name="toast" tag="div" class="toast-stack">
    <div
      v-for="t in toasts"
      :key="t.id"
      class="toast-item"
      :class="`toast--${t.type}`"
      @pointerdown="dismiss(t.id)"
      role="alert"
    >
      <span class="toast-icon">{{ t.icon }}</span>
      <span class="toast-message">{{ t.message }}</span>
      <div class="toast-bar" :style="{ background: t.bar }" />
    </div>
  </TransitionGroup>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  /* Below dynamic top HUD (notch + 1–2 menu rows) */
  top: calc(var(--hud-top-h, 52px) + 4px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  z-index: 100;
  pointer-events: none;
  width: max-content;
  max-width: min(90vw, 22rem);
  padding-left: env(safe-area-inset-left, 0px);
  padding-right: env(safe-area-inset-right, 0px);
}

.toast-item {
  pointer-events: auto;
  cursor: pointer;
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px 13px; /* extra bottom for the colour bar */
  border-radius: 10px;
  background: rgba(12, 12, 12, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.7), inset 0 0 0 1px rgba(255,255,255,0.04);
  backdrop-filter: blur(6px);
  min-width: 200px;
  max-width: 320px;
  overflow: hidden;
  user-select: none;
}

.toast--warning { border-color: rgba(245,166,35,0.35); }
.toast--error   { border-color: rgba(224, 82, 82,0.40); }
.toast--success { border-color: rgba(76, 175, 80,0.35); }

.toast-icon {
  font-size: 18px;
  line-height: 1;
  flex-shrink: 0;
}

.toast-message {
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.92);
  line-height: 1.3;
  letter-spacing: 0.2px;
}

/* Coloured bottom bar acts as a type accent line */
.toast-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 3px;
  border-radius: 0 0 10px 10px;
  opacity: 0.85;
}

/* Shrink animation on the bar doubles as a dismiss timer hint */
@keyframes shrink {
  from { transform: scaleX(1); }
  to   { transform: scaleX(0); }
}
.toast-bar {
  transform-origin: left;
  animation: shrink 3.5s linear forwards;
}

/* TransitionGroup */
.toast-enter-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.toast-leave-active { transition: opacity 0.22s ease, transform 0.22s ease; }
.toast-enter-from   { opacity: 0; transform: translateY(-10px) scale(0.95); }
.toast-leave-to     { opacity: 0; transform: translateY(-6px)  scale(0.95); }
.toast-move         { transition: transform 0.2s ease; }
</style>


