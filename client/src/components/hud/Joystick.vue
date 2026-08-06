<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const RADIUS = 48; // outer ring radius px
const NUB_R  = 18; // nub radius px

// Joystick spawn position + active state
const active  = ref(false);
const originX = ref(0);
const originY = ref(0);
const nubDX   = ref(0);
const nubDY   = ref(0);

let pointerId = null;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function onPointerDown(e) {
  if (pointerId !== null) return;
  if (e.clientX > window.innerWidth * 0.60) return;
  // Only the lower half (zone already clips top); ignore if somehow outside
  if (e.clientY < window.innerHeight * 0.50) return;
  if (e.target !== e.currentTarget) return;

  pointerId = e.pointerId;
  active.value  = true;
  originX.value = e.clientX;
  originY.value = e.clientY;
  nubDX.value   = 0;
  nubDY.value   = 0;
  // Capture so we keep receiving events even when finger leaves the overlay
  e.currentTarget.setPointerCapture(e.pointerId);
}

function onPointerMove(e) {
  if (e.pointerId !== pointerId) return;
  let dx = e.clientX - originX.value;
  let dy = e.clientY - originY.value;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist > RADIUS) { dx = dx / dist * RADIUS; dy = dy / dist * RADIUS; }
  nubDX.value = dx;
  nubDY.value = dy;
  EventBus.emit('joystick-move', { dx: dx / RADIUS, dy: dy / RADIUS });
}

function onPointerUp(e) {
  if (e.pointerId !== pointerId) return;
  pointerId     = null;
  active.value  = false;
  nubDX.value   = 0;
  nubDY.value   = 0;
  EventBus.emit('joystick-move', { dx: 0, dy: 0 });
}

onMounted(() => {
  // Nothing special — all listeners are on the template element
});
onUnmounted(() => {
  EventBus.emit('joystick-move', { dx: 0, dy: 0 });
});
</script>

<template>
  <!--
    Full-screen transparent overlay (left 65%).
    pointer-events:auto so touches are captured.
    A ghost ring is always shown at the bottom-left as a hint.
    When the user touches, the active ring spawns at the touch point.
  -->
  <div
    class="joystick-zone pointer-events-auto select-none touch-none"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <!-- Ghost ring — visible only when joystick is idle -->
    <div
      v-show="!active"
      class="joystick-ring joystick-ring--ghost"
      :style="{
        width:  RADIUS * 2 + 'px',
        height: RADIUS * 2 + 'px',
      }"
    >
      <div
        class="joystick-nub joystick-nub--ghost"
        :style="{
          width:  NUB_R * 2 + 'px',
          height: NUB_R * 2 + 'px',
          left:  RADIUS - NUB_R + 'px',
          top:   RADIUS - NUB_R + 'px',
        }"
      />
    </div>

    <!-- Active floating ring — spawns at touch origin -->
    <Transition name="joy">
      <div
        v-if="active"
        class="joystick-ring joystick-ring--active"
        :style="{
          left: originX + 'px',
          top:  originY + 'px',
          width:  RADIUS * 2 + 'px',
          height: RADIUS * 2 + 'px',
          marginLeft: -RADIUS + 'px',
          marginTop:  -RADIUS + 'px',
        }"
      >
        <!-- Nub -->
        <div
          class="joystick-nub"
          :style="{
            width:  NUB_R * 2 + 'px',
            height: NUB_R * 2 + 'px',
            left:  RADIUS - NUB_R + nubDX + 'px',
            top:   RADIUS - NUB_R + nubDY + 'px',
          }"
        />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.joystick-zone {
  position: fixed;
  /* Left lower quadrant — leave room for bottom hotbar + home indicator */
  top: 55%;
  bottom: calc(64px + env(safe-area-inset-bottom, 0px));
  left: env(safe-area-inset-left, 0px);
  right: 40%;
  z-index: 20;
}

/* Shared ring base */
.joystick-ring {
  border-radius: 50%;
  pointer-events: none;
}

/* Ghost ring — fixed bottom-left, always shown at low opacity */
.joystick-ring--ghost {
  position: absolute;
  bottom: 12px;
  left: 16px;
  background: rgba(30, 30, 30, 0.20);
  border: 2px solid rgba(255, 255, 255, 0.15);
}

/* Active ring — spawned at touch point */
.joystick-ring--active {
  position: fixed;
  background: rgba(30, 30, 30, 0.55);
  border: 2px solid rgba(255, 255, 255, 0.40);
  box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.07);
}

.joystick-nub {
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.80);
  border: 2px solid rgba(200, 200, 200, 0.6);
  box-shadow: 0 2px 6px rgba(0,0,0,0.5);
  pointer-events: none;
}

/* Ghost nub is very faint */
.joystick-nub--ghost {
  background: rgba(255, 255, 255, 0.20);
  border-color: rgba(255, 255, 255, 0.15);
  box-shadow: none;
}

.joy-enter-active { transition: opacity 0.08s, transform 0.08s; }
.joy-leave-active { transition: opacity 0.15s, transform 0.15s; }
.joy-enter-from, .joy-leave-to { opacity: 0; transform: scale(0.6); }
</style>
