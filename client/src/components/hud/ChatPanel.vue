<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, defineExpose } from 'vue';
import { colyseusService } from '../../game/ColyseusClient.js';
import { EventBus } from '../../game/EventBus.js';

const props = defineProps({ visible: { type: Boolean, default: false } });
const emit  = defineEmits(['close']);

const messages  = ref([]);
const inputText = ref('');
const listEl    = ref(null);
const inputEl   = ref(null);   // bound to the <input> element
const panelEl   = ref(null);  // root element ref for click-outside detection
const _boundRoom = ref(null);

const room = computed(() => colyseusService.currentRoom);

function onChatMessage(msg) {
  messages.value.push({
    ...msg,
    self: msg.sessionId === room.value?.sessionId,
  });
  if (messages.value.length > 50) messages.value.splice(0, messages.value.length - 50);
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight;
  });
}

// Re-subscribe when room changes (room-joined event)
function bindRoom() {
  const r = colyseusService.currentRoom;
  if (!r || r === _boundRoom.value) return;
  _boundRoom.value = r;
  messages.value = [];   // clear old room's messages
  r.onMessage('chat', onChatMessage);
}

onMounted(() => {
  bindRoom();
  EventBus.on('room-joined', bindRoom);
  EventBus.on('current-scene-ready', bindRoom);
  document.addEventListener('pointerdown', onDocClick, true);
});

onUnmounted(() => {
  EventBus.off('room-joined', bindRoom);
  EventBus.off('current-scene-ready', bindRoom);
  document.removeEventListener('pointerdown', onDocClick, true);
});

function onDocClick(e) {
  if (panelEl.value && !panelEl.value.contains(e.target)) {
    inputEl.value?.blur();
  }
}

function sendMessage() {
  const text = inputText.value.trim();
  if (!text || !room.value) return;
  room.value.send('chat', { text });
  inputText.value = '';
}

function onKeydown(e) {
  // Prevent game hotkeys from firing while typing
  e.stopPropagation();
  if (e.key === 'Enter') sendMessage();
}

function onFocus()  { EventBus.emit('chat-input-focused', true);  }
function onBlur()   { EventBus.emit('chat-input-focused', false); }

function focusInput() {
  nextTick(() => inputEl.value?.focus());
}

defineExpose({ focusInput });
</script>

<template>
  <div
    ref="panelEl"
    v-show="visible"
    class="chat-panel pointer-events-auto"
    role="region"
    aria-label="Room Chat"
  >
    <div class="chat-header">
      <span>💬 Chat</span>
      <button class="chat-close" aria-label="Close chat" @click="emit('close')">×</button>
    </div>

    <div class="chat-messages" ref="listEl">
      <div
        v-for="(msg, i) in messages"
        :key="i"
        :class="['chat-msg', msg.self ? 'self' : '']"
      >
        <span class="chat-name">{{ msg.self ? 'You' : msg.username }}</span>
        <span class="chat-text">: {{ msg.text }}</span>
      </div>
      <div v-if="messages.length === 0" class="chat-empty">No messages yet…</div>
    </div>

    <div class="chat-input-row">
      <input
        ref="inputEl"
        v-model="inputText"
        class="chat-input"
        type="text"
        placeholder="Say something…"
        maxlength="120"
        aria-label="Chat message"
        @keydown="onKeydown"
        @focus="onFocus"
        @blur="onBlur"
      />
      <button
        class="chat-send"
        role="button"
        aria-label="Send chat message"
        @click="sendMessage"
      >Send</button>
    </div>
  </div>
</template>

<style scoped>
.chat-panel {
  position: fixed;
  /* Clear bottom hotbar + home gesture bar on Android / iOS */
  bottom: calc(76px + env(safe-area-inset-bottom, 0px));
  left: max(8px, env(safe-area-inset-left, 0px));
  width: min(300px, calc(100vw - 16px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  height: min(220px, 40dvh);
  display: flex;
  flex-direction: column;
  background: rgba(15, 15, 20, 0.92);
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 6px;
  z-index: 28;
  overflow: hidden;
  font-family: monospace;
}

.chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  font-size: 11px;
  color: #aaa;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}

.chat-close {
  background: none;
  border: none;
  color: #888;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
  transition: color 0.1s;
}
.chat-close:hover { color: #fff; }

.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.chat-messages::-webkit-scrollbar { width: 4px; }
.chat-messages::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 2px; }

.chat-msg { font-size: 10px; line-height: 1.4; color: #ccc; word-break: break-word; }
.chat-msg.self .chat-name { color: #6ee7b7; }
.chat-name { color: #93c5fd; font-weight: bold; }
.chat-text { color: #e5e7eb; }
.chat-empty { font-size: 10px; color: #555; font-style: italic; }

.chat-input-row {
  display: flex;
  gap: 4px;
  padding: 4px 6px;
  border-top: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
}

.chat-input {
  flex: 1;
  background: rgba(255,255,255,0.08);
  border: 1px solid rgba(255,255,255,0.15);
  border-radius: 4px;
  color: #e5e7eb;
  font-size: 10px;
  padding: 3px 6px;
  outline: none;
  font-family: monospace;
}
.chat-input:focus { border-color: rgba(110,231,183,0.5); }
.chat-input::placeholder { color: #555; }

.chat-send {
  background: rgba(110,231,183,0.2);
  border: 1px solid rgba(110,231,183,0.4);
  border-radius: 4px;
  color: #6ee7b7;
  font-size: 10px;
  padding: 3px 8px;
  cursor: pointer;
  font-family: monospace;
  transition: background 0.1s;
}
.chat-send:hover { background: rgba(110,231,183,0.35); }
</style>



