<script setup>
/**
 * Farm Status — view crops + animals from anywhere in the game.
 * On your farm: live Colyseus state. Elsewhere: GET /api/farm-status.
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
import { CROP_BY_ID, cropStageLabel } from '@shared/constants/crops.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

const props = defineProps({ open: Boolean });
const emit = defineEmits(['close', 'open-animal']);

const tab = ref('summary'); // summary | crops | animals
const loading = ref(false);
const error = ref('');
const live = ref(false);
const source = ref('api'); // 'live' | 'api'
const crops = ref([]);
const animals = ref([]);
const summary = ref({
  cropCount: 0,
  readyCrops: 0,
  animalCount: 0,
  needCare: 0,
  productReady: 0,
});

let _room = null;
let _sceneKey = null;
let _pollTimer = null;
let _refreshTimer = null;

const COLYSEUS_WS_URL =
  import.meta.env.VITE_COLYSEUS_WS_URL || 'ws://localhost:2567';
function httpBase() {
  return COLYSEUS_WS_URL.replace(/^ws/i, 'http');
}

const isOnOwnFarm = computed(() => {
  if (_sceneKey !== 'FarmScene' || !_room) return false;
  const ownerId = _room.state?.ownerId;
  const me = colyseusService.userId;
  return !ownerId || ownerId === me;
});

function animalIcon(type) {
  return ANIMAL_BY_ID[type]?.icon || '🐾';
}

function cropName(id) {
  return CROP_BY_ID[id]?.displayName || ITEM_BY_ID[id]?.name || id;
}

function stageBar(stage) {
  return Math.round((Math.min(5, Math.max(0, stage)) / 5) * 100);
}

function fullness(hunger) {
  return 100 - (hunger ?? 0);
}

function moodOf(a) {
  return animalMood(a);
}

function productName(type) {
  const pid = ANIMAL_BY_ID[type]?.product?.itemId;
  return pid ? (ITEM_BY_ID[pid]?.name || pid) : null;
}

function produceEta(a) {
  if (!ANIMAL_BY_ID[a.type]?.product) return '—';
  if (a.productReady) return 'Ready';
  const at = a.nextProduceAt;
  if (!at) return '…';
  const ms = at - Date.now();
  if (ms <= 0) return 'Soon';
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `~${mins}m`;
  return `~${Math.floor(mins / 60)}h`;
}

function clearPoll() {
  if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
  if (_refreshTimer) { clearInterval(_refreshTimer); _refreshTimer = null; }
}

/** Pull live farm room state into local lists. */
function pullLive() {
  if (!_room?.state) return false;
  const state = _room.state;
  const cropList = [];
  let ready = 0;
  state.tiles?.forEach((tile) => {
    if (!tile.tilled || !tile.cropId) return;
    const stage = tile.growthStage ?? 0;
    if (stage >= 5) ready++;
    cropList.push({
      cropId: tile.cropId,
      x: tile.x,
      y: tile.y,
      growthStage: stage,
      watered: !!tile.watered || (tile.wateredStagesLeft > 0),
      wateredStagesLeft: tile.wateredStagesLeft ?? 0,
      ready: stage >= 5,
      displayName: cropName(tile.cropId),
    });
  });
  cropList.sort((a, b) => (b.growthStage - a.growthStage) || a.cropId.localeCompare(b.cropId));

  const animalList = [];
  let needCare = 0;
  let productReady = 0;
  state.animals?.forEach((a) => {
    const hunger = a.hunger ?? 20;
    const happiness = a.happiness ?? 70;
    if (hunger >= 55 || happiness <= 35) needCare++;
    const pr = !!a.productReady;
    if (pr) productReady++;
    animalList.push({
      id: a.id,
      type: a.type,
      name: a.name || ANIMAL_BY_ID[a.type]?.displayName || a.type,
      happiness,
      hunger,
      fed: a.fed,
      productReady: pr,
      nextProduceAt: a.nextProduceAt ?? 0,
      isSleeping: !!a.isSleeping,
      age: a.age ?? 0,
      adultType: a.adultType ?? '',
    });
  });
  animalList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  crops.value = cropList;
  animals.value = animalList;
  summary.value = {
    cropCount: cropList.length,
    readyCrops: ready,
    animalCount: animalList.length,
    needCare,
    productReady,
  };
  live.value = true;
  source.value = 'live';
  return true;
}

async function fetchApi() {
  const ownerId = colyseusService.userId;
  if (!ownerId) return;
  loading.value = true;
  error.value = '';
  try {
    const url = `${httpBase()}/api/farm-status?ownerId=${encodeURIComponent(ownerId)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    crops.value = (data.crops || []).map((c) => ({
      ...c,
      displayName: c.displayName || cropName(c.cropId),
      ready: c.ready ?? c.growthStage >= 5,
    }));
    animals.value = (data.animals || []).map((a) => ({
      ...a,
      name: a.name || ANIMAL_BY_ID[a.type]?.displayName || a.type,
    }));
    summary.value = data.summary || {
      cropCount: crops.value.length,
      readyCrops: crops.value.filter((c) => c.ready).length,
      animalCount: animals.value.length,
      needCare: animals.value.filter((a) => a.hunger >= 55 || a.happiness <= 35).length,
      productReady: animals.value.filter((a) => a.productReady).length,
    };
    live.value = !!data.live;
    source.value = 'api';
  } catch (e) {
    error.value = 'Could not load farm status';
    console.warn('[FarmOverview]', e);
  } finally {
    loading.value = false;
  }
}

async function refresh() {
  if (isOnOwnFarm.value && pullLive()) {
    // keep polling live while open
    return;
  }
  await fetchApi();
}

function startRefreshLoop() {
  clearPoll();
  refresh();
  _refreshTimer = setInterval(() => {
    if (!props.open) return;
    if (isOnOwnFarm.value) pullLive();
    else fetchApi();
  }, isOnOwnFarm.value ? 1500 : 8000);
}

function goToFarm() {
  emit('close');
  EventBus.emit('change-room', { type: 'farm', ownerId: colyseusService.userId });
}

function selectAnimal(a) {
  if (isOnOwnFarm.value) {
    emit('close');
    EventBus.emit('animal-clicked', {
      animalId: a.id,
      type: a.type,
      name: a.name,
      happiness: a.happiness,
      hunger: a.hunger,
      fed: a.fed,
      productReady: a.productReady,
      nextProduceAt: a.nextProduceAt,
      age: a.age,
      isSleeping: a.isSleeping,
    });
  }
}

function onRoomReady({ room, sceneKey }) {
  _room = room;
  _sceneKey = sceneKey;
  if (props.open) startRefreshLoop();
}

watch(() => props.open, (v) => {
  if (v) {
    tab.value = 'summary';
    startRefreshLoop();
  } else {
    clearPoll();
  }
});

onMounted(() => {
  EventBus.on('room-ready', onRoomReady);
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
});
onUnmounted(() => {
  EventBus.removeListener('room-ready', onRoomReady);
  clearPoll();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
      @click.self="emit('close')"
    >
      <div
        class="w-full max-w-md rounded-lg border border-gray-600 bg-gray-900/95 shadow-xl
               text-white select-none overflow-hidden flex flex-col max-h-[min(85dvh,40rem)]"
        role="dialog"
        aria-label="Farm status"
      >
        <!-- Header -->
        <div class="flex items-center justify-between px-3 py-2 border-b border-gray-700 bg-gray-800/80 shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-lg">🏡</span>
            <div class="min-w-0">
              <div class="font-bold text-sm">My Farm</div>
              <div class="text-[10px] text-gray-400">
                <span v-if="source === 'live'" class="text-green-400">● Live</span>
                <span v-else-if="live" class="text-amber-300">● Farm open · snapshot</span>
                <span v-else class="text-gray-500">○ Offline snapshot</span>
                <span v-if="loading" class="ml-1 text-gray-500">loading…</span>
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button
              class="px-2 py-1 text-[10px] rounded bg-gray-700 hover:bg-gray-600"
              title="Refresh"
              @click="refresh"
            >↻</button>
            <button
              class="px-2 py-1 text-xs rounded bg-gray-700 hover:bg-gray-600"
              @click="emit('close')"
            >✕</button>
          </div>
        </div>

        <!-- Tabs -->
        <div class="flex gap-1 px-2 pt-2 shrink-0">
          <button
            v-for="t in [
              { key: 'summary', label: 'Overview' },
              { key: 'crops', label: `Crops (${summary.cropCount})` },
              { key: 'animals', label: `Animals (${summary.animalCount})` },
            ]"
            :key="t.key"
            class="flex-1 text-[11px] py-1.5 rounded border transition-colors"
            :class="tab === t.key
              ? 'bg-green-700/80 border-green-500 text-white'
              : 'bg-gray-800 border-gray-600 text-gray-300 hover:border-gray-400'"
            @click="tab = t.key"
          >{{ t.label }}</button>
        </div>

        <div class="p-3 overflow-y-auto flex-1 min-h-0">
          <p v-if="error" class="text-red-400 text-xs text-center py-4">{{ error }}</p>

          <!-- Summary -->
          <div v-else-if="tab === 'summary'" class="flex flex-col gap-2">
            <div class="grid grid-cols-2 gap-2">
              <div class="rounded border border-gray-700 bg-gray-800/50 p-2">
                <div class="text-[10px] text-gray-400">Crops ready</div>
                <div class="text-xl font-bold text-green-400">
                  {{ summary.readyCrops }}
                  <span class="text-xs text-gray-500 font-normal">/ {{ summary.cropCount }}</span>
                </div>
              </div>
              <div class="rounded border border-gray-700 bg-gray-800/50 p-2">
                <div class="text-[10px] text-gray-400">Need care</div>
                <div
                  class="text-xl font-bold"
                  :class="summary.needCare > 0 ? 'text-amber-400' : 'text-green-400'"
                >{{ summary.needCare }}</div>
              </div>
              <div class="rounded border border-gray-700 bg-gray-800/50 p-2">
                <div class="text-[10px] text-gray-400">Animals</div>
                <div class="text-xl font-bold text-pink-300">{{ summary.animalCount }}</div>
              </div>
              <div class="rounded border border-gray-700 bg-gray-800/50 p-2">
                <div class="text-[10px] text-gray-400">Produce ready</div>
                <div class="text-xl font-bold text-yellow-300">{{ summary.productReady }}</div>
              </div>
            </div>

            <div
              v-if="summary.readyCrops > 0 || summary.needCare > 0"
              class="rounded border border-amber-700/40 bg-amber-900/20 px-2 py-1.5 text-[11px] text-amber-100/90"
            >
              <span v-if="summary.readyCrops > 0">🌾 {{ summary.readyCrops }} crop(s) ready to harvest. </span>
              <span v-if="summary.needCare > 0">🐾 {{ summary.needCare }} animal(s) need attention.</span>
            </div>
            <div
              v-else-if="summary.cropCount === 0 && summary.animalCount === 0"
              class="text-center text-gray-500 text-xs py-6"
            >
              Your farm is empty — plant seeds or buy a chick/piglet in the shop!
            </div>
            <div v-else class="text-center text-green-400/80 text-xs py-2">
              Everything looks cozy ✨
            </div>

            <button
              v-if="!isOnOwnFarm"
              class="mt-1 w-full py-2 rounded text-xs font-semibold bg-green-700 hover:bg-green-600
                     border border-green-500/50 transition-colors"
              @click="goToFarm"
            >
              🌾 Go to my farm
            </button>
            <p v-else class="text-[10px] text-gray-500 text-center">
              Click an animal on the map (or in Animals tab) to pet &amp; feed
            </p>
          </div>

          <!-- Crops -->
          <div v-else-if="tab === 'crops'" class="flex flex-col gap-1.5">
            <div
              v-if="crops.length === 0"
              class="text-center text-gray-500 text-xs py-6"
            >No crops planted</div>
            <div
              v-for="(c, i) in crops"
              :key="`${c.x},${c.y},${i}`"
              class="rounded border border-gray-700 bg-gray-800/40 px-2 py-1.5"
            >
              <div class="flex items-center justify-between text-xs mb-1">
                <span class="font-semibold">
                  🌱 {{ c.displayName || cropName(c.cropId) }}
                </span>
                <span
                  class="text-[10px] font-semibold"
                  :class="c.ready || c.growthStage >= 5 ? 'text-green-400' : 'text-gray-400'"
                >
                  {{ cropStageLabel(c.growthStage) }}
                  <span v-if="c.watered" class="ml-1 text-sky-400">💧</span>
                </span>
              </div>
              <div class="h-1.5 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
                <div
                  class="h-full transition-all"
                  :class="(c.ready || c.growthStage >= 5) ? 'bg-green-500' : 'bg-lime-600'"
                  :style="{ width: stageBar(c.growthStage) + '%' }"
                />
              </div>
              <div class="text-[9px] text-gray-500 mt-0.5">Tile {{ c.x }}, {{ c.y }}</div>
            </div>
          </div>

          <!-- Animals -->
          <div v-else class="flex flex-col gap-1.5">
            <div
              v-if="animals.length === 0"
              class="text-center text-gray-500 text-xs py-6"
            >No animals yet — buy a chick or piglet in the shop</div>
            <button
              v-for="a in animals"
              :key="a.id"
              type="button"
              class="rounded border border-gray-700 bg-gray-800/40 px-2 py-2 text-left
                     transition-colors w-full"
              :class="isOnOwnFarm ? 'hover:border-pink-500/60 cursor-pointer' : 'cursor-default'"
              @click="selectAnimal(a)"
            >
              <div class="flex items-start gap-2">
                <span class="text-xl leading-none">{{ animalIcon(a.type) }}</span>
                <div class="flex-1 min-w-0">
                  <div class="flex justify-between gap-2">
                    <span class="font-semibold text-xs truncate">{{ a.name }}</span>
                    <span class="text-[10px] text-gray-400 shrink-0">
                      {{ moodOf(a).emoji }} {{ moodOf(a).label }}
                    </span>
                  </div>
                  <div class="text-[10px] text-gray-500">
                    {{ ANIMAL_BY_ID[a.type]?.displayName || a.type }}
                    · {{ animalStageLabel(a.type) }}
                  </div>
                  <!-- mini bars -->
                  <div class="mt-1 flex flex-col gap-0.5">
                    <div class="flex items-center gap-1">
                      <span class="text-[9px] text-pink-300 w-8">♥</span>
                      <div class="flex-1 h-1.5 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
                        <div
                          class="h-full bg-pink-500"
                          :style="{ width: Math.round(a.happiness) + '%' }"
                        />
                      </div>
                      <span class="text-[9px] text-gray-500 w-6 text-right">{{ Math.round(a.happiness) }}</span>
                    </div>
                    <div class="flex items-center gap-1">
                      <span class="text-[9px] text-amber-300 w-8">🍽</span>
                      <div class="flex-1 h-1.5 rounded-sm bg-gray-900 overflow-hidden border border-gray-700">
                        <div
                          class="h-full bg-amber-500"
                          :style="{ width: Math.round(fullness(a.hunger)) + '%' }"
                        />
                      </div>
                      <span class="text-[9px] text-gray-500 w-6 text-right">{{ Math.round(fullness(a.hunger)) }}</span>
                    </div>
                  </div>
                  <div
                    v-if="productName(a.type)"
                    class="text-[9px] mt-1"
                    :class="a.productReady ? 'text-yellow-300' : 'text-gray-500'"
                  >
                    {{ productName(a.type) }} · {{ produceEta(a) }}
                  </div>
                </div>
              </div>
            </button>
            <p v-if="animals.length && !isOnOwnFarm" class="text-[10px] text-gray-500 text-center pt-1">
              Visit your farm to pet &amp; feed
            </p>
          </div>
        </div>

        <div class="px-3 py-1.5 border-t border-gray-800 text-[10px] text-gray-500 text-center shrink-0">
          Press <kbd class="px-1 bg-gray-800 rounded border border-gray-600">F</kbd> to toggle
        </div>
      </div>
    </div>
  </Teleport>
</template>
