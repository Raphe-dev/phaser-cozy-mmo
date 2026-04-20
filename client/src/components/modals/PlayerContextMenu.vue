<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';

const emit = defineEmits(['open-trade']);

const visible     = ref(false);
const username    = ref('');
const sessionId   = ref('');
const menuX       = ref(0);
const menuY       = ref(0);

let _room = null;

function show({ sessionId: sid, username: uname, x, y }) {
  sessionId.value = sid;
  username.value  = uname;
  // Clamp position to viewport
  menuX.value = Math.min(x, window.innerWidth  - 160);
  menuY.value = Math.min(y, window.innerHeight - 120);
  visible.value = true;
}

function close() { visible.value = false; }

function visitFarm() {
  close();
  // Use username as the stable farm ownerId (sessionId changes on reconnect)
  EventBus.emit('change-room', { type: 'farm', ownerId: username.value });
}

function requestTrade() {
  if (!_room) return;
  _room.send('trade-request', { targetSessionId: sessionId.value });
  emit('open-trade');
  close();
}

function onKey(e) { if (e.key === 'Escape') close(); }

function onRoomReady({ room }) { _room = room; }

onMounted(() => {
  EventBus.on('player-clicked', show);
  EventBus.on('room-ready',     onRoomReady);
  window.addEventListener('keydown', onKey);
});
onUnmounted(() => {
  EventBus.removeListener('player-clicked', show);
  EventBus.removeListener('room-ready',     onRoomReady);
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-40"
      @click="close"
    />
    <div
      v-if="visible"
      class="fixed z-50 bg-gray-900 border border-gray-600 rounded-lg shadow-2xl py-1 w-40"
      :style="{ left: menuX + 'px', top: menuY + 'px' }"
    >
      <div class="px-3 py-1.5 text-gray-400 text-xs border-b border-gray-700 truncate">
        {{ username }}
      </div>
      <button
        class="w-full text-left px-3 py-1.5 text-sm text-white hover:bg-gray-700 transition-colors"
        @click="visitFarm"
      >
        Visit Farm
      </button>
      <button
        class="w-full text-left px-3 py-1.5 text-sm text-white hover:bg-gray-700 transition-colors"
        @click="requestTrade"
      >
        Trade
      </button>
      <button
        disabled
        class="w-full text-left px-3 py-1.5 text-sm text-gray-600 cursor-not-allowed"
      >
        Duel (soon)
      </button>
    </div>
  </Teleport>
</template>
