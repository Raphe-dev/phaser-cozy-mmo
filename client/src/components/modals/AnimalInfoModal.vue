<script setup>
/**
 * Animal care panel — open by clicking an animal on the farm.
 * Shows stats (happiness / hunger / produce) and Pet / Feed actions.
 */
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { EventBus } from '../../game/EventBus.js';
import { playerState } from '../../stores/playerState.js';
import { colyseusService } from '../../game/ColyseusClient.js';
import {
  ANIMAL_BY_ID,
  animalMood,
  animalStageLabel,
} from '@shared/constants/animals.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

const open = ref(false);
const animalId = ref(null);
const snap = ref(null); // last known stats from click / live sync
const isOwner = ref(false);
const renameMode = ref(false);
const renameDraft = ref('');

let _room = null;
let _unlisten = null;

const def = computed(() => (snap.value ? ANIMAL_BY_ID[snap.value.type] : null));
const mood = computed(() => animalMood(snap.value || {}));
const stage = computed(() => animalStageLabel(snap.value?.type));
const icon = computed(() => def.value?.icon || '🐾');
const displayName = computed(() => snap.value?.name || def.value?.displayName || 'Animal');

const hasHay = computed(() => {
  const list = playerState.inventoryList?.value ?? [];
  const slot = list.find((i) => i.itemId === 'hay');
  return (slot?.quantity ?? 0) > 0;
});
const feedItemName = computed(() => {
  const id = def.value?.feedItemId || 'hay';
  return ITEM_BY_ID[id]?.name || 'Hay';
});

const productLabel = computed(() => {
  const pid = def.value?.product?.itemId;
  if (!pid) return null;
  return ITEM_BY_ID[pid]?.name || pid;
});

const produceCountdown = computed(() => {
  const at = snap.value?.nextProduceAt;
  if (!at || !def.value?.product) return null;
  if (snap.value?.productReady) return 'Ready soon!';
  const ms = at - Date.now();
  if (ms <= 0) return 'Ready when cared for';
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `~${h}h ${m}m`;
});

const happinessPct = computed(() => Math.round(snap.value?.happiness ?? 0));
const hungerPct = computed(() => Math.round(snap.value?.hunger ?? 0));
// UI: fullness bar is inverse of hunger (full = good)
const fullnessPct = computed(() => 100 - hungerPct.value);

function barColor(pct, invert = false) {
  const v = invert ? 100 - pct : pct;
  if (v >= 70) return 'bg-green-500';
  if (v >= 40) return 'bg-amber-400';
  return 'bg-red-500';
}

function close() {
  open.value = false;
  animalId.value = null;
  snap.value = null;
  renameMode.value = false;
  cleanupListen();
}

function cleanupListen() {
  if (typeof _unlisten === 'function') {
    try { _unlisten(); } catch (_) { /* */ }
  }
  _unlisten = null;
}

function applyFromSchema(schema) {
  if (!schema) return;
  snap.value = {
    animalId: schema.id,
    type: schema.type,
    name: schema.name,
    happiness: schema.happiness,
    hunger: schema.hunger,
    fed: schema.fed,
    productReady: schema.productReady,
    nextProduceAt: schema.nextProduceAt,
    age: schema.age,
    isSleeping: schema.isSleeping,
  };
}

function wireLive(id) {
  cleanupListen();
  if (!_room?.state?.animals) return;
  const schema = _room.state.animals.get(id);
  if (!schema) return;
  applyFromSchema(schema);

  // Poll lightly — Colyseus schema listen can be flaky for nested uints across versions
  const timer = setInterval(() => {
    const s = _room?.state?.animals?.get(id);
    if (!s) { close(); return; }
    applyFromSchema(s);
  }, 500);
  _unlisten = () => clearInterval(timer);
}

function onAnimalClicked(payload) {
  if (!payload?.animalId) return;
  animalId.value = payload.animalId;
  snap.value = { ...payload };
  open.value = true;
  renameMode.value = false;

  // Owner check — ownerId is userId (username) in this project
  const ownerId = _room?.state?.ownerId;
  const me = colyseusService.userId;
  isOwner.value = !ownerId || ownerId === me;

  // Prefer live schema
  if (_room?.state?.animals?.has(payload.animalId)) {
    wireLive(payload.animalId);
  }
}

function pet() {
  if (!_room || !animalId.value) return;
  _room.send('pet-animal', { animalId: animalId.value });
}

function feed() {
  if (!_room || !animalId.value) return;
  if (!hasHay.value) {
    EventBus.emit('toast', { message: 'You need Hay to feed animals', type: 'error' });
    return;
  }
  _room.send('feed-animal', { animalId: animalId.value });
}

function startRename() {
  if (!isOwner.value) return;
  renameDraft.value = displayName.value;
  renameMode.value = true;
}

function commitRename() {
  if (!_room || !animalId.value) return;
  const name = renameDraft.value.trim().slice(0, 16);
  if (!name) { renameMode.value = false; return; }
  _room.send('rename-animal', { animalId: animalId.value, name });
  if (snap.value) snap.value = { ...snap.value, name };
  renameMode.value = false;
}

function onRoomReady({ room, sceneKey }) {
  _room = room;
  if (sceneKey !== 'FarmScene') {
    // Left farm — close panel
    if (open.value) close();
  }
}

function onKey(e) {
  if (!open.value) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    close();
  }
}

onMounted(() => {
  EventBus.on('animal-clicked', onAnimalClicked);
  EventBus.on('room-ready', onRoomReady);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  window.addEventListener('keydown', onKey);
});
onUnmounted(() => {
  EventBus.removeListener('animal-clicked', onAnimalClicked);
  EventBus.removeListener('room-ready', onRoomReady);
  window.removeEventListener('keydown', onKey);
  cleanupListen();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && snap"
      class="pointer-events-auto fixed inset-0 z-50 flex items-end sm:items-center justify-center
             bg-black/40 p-3"
      @click.self="close"
    >
      <div
        class="w-full max-w-sm rounded-lg border border-gray-600 bg-gray-900/95 shadow-xl
               text-white select-none overflow-hidden"
        role="dialog"
        :aria-label="displayName"
      >
        <!-- Header -->
        <div class="flex items-center justify-between px-3 py-2 border-b border-gray-700 bg-gray-800/80">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-2xl leading-none">{{ icon }}</span>
            <div class="min-w-0">
              <div v-if="!renameMode" class="font-bold text-sm truncate flex items-center gap-1">
                {{ displayName }}
                <button
                  v-if="isOwner"
                  class="text-[10px] text-gray-400 hover:text-white px-1"
                  title="Rename"
                  @click="startRename"
                >✏️</button>
              </div>
              <form v-else class="flex gap-1" @submit.prevent="commitRename">
                <input
                  v-model="renameDraft"
                  maxlength="16"
                  class="bg-gray-800 border border-gray-600 rounded px-1.5 py-0.5 text-xs w-28
                         focus:outline-none focus:border-amber-400"
                  @keydown.escape.prevent="renameMode = false"
                />
                <button type="submit" class="text-[10px] bg-green-700 px-1.5 rounded">OK</button>
              </form>
              <div class="text-[11px] text-gray-400">
                {{ def?.displayName || snap.type }} · {{ stage }}
                <span class="ml-1">{{ mood.emoji }} {{ mood.label }}</span>
              </div>
            </div>
          </div>
          <button
            class="px-2 py-1 text-xs rounded bg-gray-700 hover:bg-gray-600 focus:outline-none"
            @click="close"
          >✕</button>
        </div>

        <div class="p-3 flex flex-col gap-3">
          <!-- Happiness -->
          <div>
            <div class="flex justify-between text-[11px] mb-0.5">
              <span class="text-pink-300">💖 Happiness</span>
              <span class="text-gray-400">{{ happinessPct }}%</span>
            </div>
            <div class="h-2.5 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
              <div
                class="h-full transition-all duration-300"
                :class="barColor(happinessPct)"
                :style="{ width: happinessPct + '%' }"
              />
            </div>
          </div>

          <!-- Hunger (shown as fullness) -->
          <div>
            <div class="flex justify-between text-[11px] mb-0.5">
              <span class="text-amber-300">🌾 Fullness</span>
              <span class="text-gray-400">{{ fullnessPct }}%</span>
            </div>
            <div class="h-2.5 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
              <div
                class="h-full transition-all duration-300"
                :class="barColor(fullnessPct)"
                :style="{ width: fullnessPct + '%' }"
              />
            </div>
            <div v-if="hungerPct >= 55" class="text-[10px] text-amber-400/90 mt-0.5">
              Hungry — feed with {{ feedItemName }}
            </div>
          </div>

          <!-- Produce -->
          <div
            v-if="productLabel"
            class="rounded border border-gray-700 bg-gray-800/50 px-2 py-1.5 text-[11px]"
          >
            <div class="flex justify-between">
              <span class="text-gray-300">Produces <strong class="text-yellow-300">{{ productLabel }}</strong></span>
              <span
                class="font-semibold"
                :class="snap.productReady ? 'text-green-400' : 'text-gray-400'"
              >{{ produceCountdown }}</span>
            </div>
            <p class="text-[10px] text-gray-500 mt-0.5">
              Drops on the ground when happy &amp; fed. Walk over and press E to pick up.
            </p>
          </div>
          <div
            v-else
            class="rounded border border-gray-700 bg-gray-800/40 px-2 py-1.5 text-[11px] text-gray-400"
          >
            Grows up in {{ def?.growDays ?? '?' }} farm day(s) — then produces goods.
          </div>

          <!-- Actions -->
          <div class="flex gap-2 pt-1">
            <button
              class="flex-1 py-2 rounded text-xs font-semibold bg-pink-700/90 hover:bg-pink-600
                     border border-pink-500/50 transition-colors focus:outline-none"
              @click="pet"
            >
              🤝 Pet
            </button>
            <button
              class="flex-1 py-2 rounded text-xs font-semibold border transition-colors focus:outline-none"
              :class="hasHay && isOwner
                ? 'bg-amber-700/90 hover:bg-amber-600 border-amber-500/50'
                : 'bg-gray-800 border-gray-600 text-gray-500 cursor-not-allowed'"
              :disabled="!hasHay || !isOwner"
              :title="!isOwner ? 'Only the farm owner can feed' : (!hasHay ? 'Need hay' : 'Feed')"
              @click="feed"
            >
              🌾 Feed
              <span class="text-[10px] opacity-80">(1 {{ feedItemName }})</span>
            </button>
          </div>

          <p class="text-[10px] text-gray-500 text-center">
            Stand close · Hay is sold in the Shop
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>
