<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }   from '../../game/EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

const props = defineProps({ mobile: { type: Boolean, default: false } });

// On mobile we only show the first 5 slots — keeps it compact on the right side
const MOBILE_SLOTS = 5;

const slots      = ref(Array(10).fill(null));
const activeSlot = ref(0);
const panelOpen  = ref(false);
// 'drop' | 'sell' → shows qty picker sub-panel; null → shows main action buttons
const panelMode  = ref(null);
const qtyInput   = ref(1);

let _room = null;

// Types that can be sold (no tools / weapons)
const SELLABLE_TYPES = new Set(['crop', 'resource', 'animal_product', 'misc', 'seed', 'consumable']);
function isSellable(def) {
  return def && SELLABLE_TYPES.has(def.type) && (def.value ?? 0) > 0;
}

const SHEETS = {
  items: { url: '/assets/assets/ui/items.png',        cols: 10, fw: 16, fh: 16, scale: 2 },
  seeds: { url: '/assets/assets/farming/seeds.png',   cols:  7, fw: 16, fh: 16, scale: 2 },
  tools: { url: '/assets/assets/farming/tools.png',   cols:  5, fw: 32, fh: 32, scale: 1 },
};

const TYPE_COLORS = {
  crop: 'text-green-400', seed: 'text-lime-400', resource: 'text-amber-400',
  tool: 'text-blue-400',  weapon: 'text-red-400', animal_product: 'text-yellow-400',
  misc: 'text-gray-400',  consumable: 'text-green-300',
};

function iconStyle(def) {
  if (!def) return {};
  const s = SHEETS[def.spriteKey];
  if (!s) return {};
  const col = def.spriteFrame % s.cols;
  const row = Math.floor(def.spriteFrame / s.cols);
  return {
    backgroundImage:    `url(${s.url})`,
    backgroundRepeat:   'no-repeat',
    backgroundSize:     `${s.fw * s.cols * s.scale}px auto`,
    backgroundPosition: `-${col * s.fw * s.scale}px -${row * s.fh * s.scale}px`,
    imageRendering:     'pixelated',
    width:              `${s.fw * s.scale}px`,
    height:             `${s.fh * s.scale}px`,
  };
}

function tooltipLines(def) {
  if (!def) return [];
  const lines = [];
  if (def.healHp)     lines.push(`❤️ +${def.healHp} HP`);
  if (def.healEnergy) lines.push(`⚡ +${def.healEnergy} Energy`);
  if (def.desc)       lines.push(def.desc);
  return lines;
}

const activeItem    = computed(() => slots.value[activeSlot.value]);
// On mobile show only the first MOBILE_SLOTS items so the column fits the screen
const displaySlots  = computed(() => props.mobile ? slots.value.slice(0, MOBILE_SLOTS) : slots.value);

function rebuildSlots(inventory) {
  const next = Array(10).fill(null);
  let i = 0;
  for (const [itemId, entry] of inventory) {
    if (i >= 10) break;
    const def = ITEM_BY_ID[itemId];
    next[i++] = { itemId, quantity: entry.quantity, def };
  }
  slots.value = next;
  // Let LocalPlayer know which weapons are in the hotbar so it can auto-attack
  EventBus.emit('hotbar-slots-update', next);
}

function emitActiveTool() {
  const slot = slots.value[activeSlot.value];
  EventBus.emit('active-item-changed', slot ? slot.itemId : null);
}

function selectSlot(i, event) {
  event?.stopPropagation();
  if (activeSlot.value === i && panelOpen.value) {
    panelOpen.value = false;
    panelMode.value = null;
  } else {
    activeSlot.value = i;
    panelMode.value  = null;
    panelOpen.value  = !!slots.value[i];
    emitActiveTool();
  }
}

function useActive() {
  const slot = activeItem.value;
  if (!slot?.def?.usable || !_room) return;
  _room.send('use-item', { itemId: slot.itemId });
  panelOpen.value = false;
  panelMode.value = null;
}

// Open qty-picker — skip straight to action when stack size is 1
function openDrop() {
  if (activeItem.value?.quantity === 1) { _room?.send('drop', { itemId: activeItem.value.itemId, qty: 1 }); panelOpen.value = false; return; }
  qtyInput.value = 1; panelMode.value = 'drop';
}
function openSell() {
  if (activeItem.value?.quantity === 1) { _room?.send('sell', { itemId: activeItem.value.itemId, qty: 1 }); panelOpen.value = false; return; }
  qtyInput.value = 1; panelMode.value = 'sell';
}
function cancelQty() { panelMode.value = null; }

function clampQty() {
  const max = activeItem.value?.quantity ?? 1;
  qtyInput.value = Math.max(1, Math.min(max, Math.floor(+qtyInput.value) || 1));
}

function confirmQty() {
  const slot = activeItem.value;
  if (!slot || !_room) return;
  clampQty();
  const qty = qtyInput.value;
  if (panelMode.value === 'drop') _room.send('drop', { itemId: slot.itemId, qty });
  if (panelMode.value === 'sell') _room.send('sell', { itemId: slot.itemId, qty });
  panelMode.value = null;
  panelOpen.value = false;
}

function closePanel() { panelOpen.value = false; panelMode.value = null; }

function onKey(e) {
  if (e.key === 'Escape') { panelOpen.value = false; return; }
  const n = e.key === '0' ? 9 : parseInt(e.key) - 1;
  if (n >= 0 && n <= 9) selectSlot(n);
}

const _wiredKeys = new Set();

function onRoomReady({ room, sessionId }) {
  _room = room;
  const $ = getStateCallbacks(room);
  const myPlayer = room.state.players.get(sessionId);
  if (!myPlayer) return;

  rebuildSlots(myPlayer.inventory);
  emitActiveTool();

  const wireKey = `${room.roomId ?? room.id}:${sessionId}`;
  if (_wiredKeys.has(wireKey)) return;
  _wiredKeys.add(wireKey);

  let initialSyncDone = false;
  $(myPlayer.inventory).onAdd((item) => {
    $(item).listen('quantity', () => { rebuildSlots(myPlayer.inventory); emitActiveTool(); });
    rebuildSlots(myPlayer.inventory);
    if (initialSyncDone) emitActiveTool();
  });
  initialSyncDone = true;
  $(myPlayer.inventory).onRemove(() => { rebuildSlots(myPlayer.inventory); emitActiveTool(); });
  room.onStateChange(() => {
    const p = room.state.players?.get(sessionId);
    if (p) rebuildSlots(p.inventory);
  });
}

onMounted(() => {
  if (EventBus.lastRoomReady) onRoomReady(EventBus.lastRoomReady);
  EventBus.on('room-ready', onRoomReady);
  window.addEventListener('keydown', onKey);
  window.addEventListener('click', closePanel);
});
onUnmounted(() => {
  _wiredKeys.clear();
  EventBus.removeListener('room-ready', onRoomReady);
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('click', closePanel);
});
</script>

<template>
  <div
    :class="mobile
      ? 'pointer-events-auto absolute right-1 top-1/2 -translate-y-1/2 flex flex-col gap-1'
      : 'pointer-events-auto absolute right-1 top-1/2 -translate-y-1/2 flex flex-col gap-1'"
  >

    <!-- Action panel — appears to the LEFT of the active slot -->
    <Transition name="panel">
      <div
        v-if="panelOpen && activeItem"
        class="absolute right-full mr-2 top-1/2 -translate-y-1/2
               w-48 bg-gray-950/95 border border-gray-600 rounded-lg p-3 shadow-2xl
               select-none pointer-events-auto"
        @click.stop
      >
        <!-- Item header -->
        <div class="flex items-center gap-2 mb-2">
          <div :style="iconStyle(activeItem.def)" />
          <span class="text-white text-xs font-bold leading-tight">
            {{ activeItem.def?.name ?? activeItem.itemId }}
          </span>
        </div>

        <!-- Type badge -->
        <div v-if="activeItem.def?.type" class="mb-2">
          <span
            class="text-[9px] font-semibold uppercase"
            :class="TYPE_COLORS[activeItem.def.type] ?? 'text-gray-400'"
          >{{ activeItem.def.type.replace('_', ' ') }}</span>
          <span v-if="activeItem.def?.value" class="text-yellow-400 text-[9px] ml-2">
            {{ activeItem.def.value }} G each
          </span>
        </div>

        <!-- Description / effects -->
        <div v-if="tooltipLines(activeItem.def).length" class="mb-2 flex flex-col gap-0.5">
          <span
            v-for="(line, i) in tooltipLines(activeItem.def)"
            :key="i"
            class="text-[9px] text-gray-300"
          >{{ line }}</span>
        </div>

        <div class="pt-2 border-t border-gray-700">

          <!-- ── MAIN ACTIONS (default) ─────────────────────────────── -->
          <template v-if="!panelMode">
            <div class="flex flex-col gap-1">
              <button
                v-if="activeItem.def?.usable"
                class="w-full text-[10px] py-1 px-2 rounded bg-green-700 hover:bg-green-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Use item"
                @click="useActive"
              >🍎 Use</button>

              <button
                v-if="isSellable(activeItem.def)"
                class="w-full text-[10px] py-1 px-2 rounded bg-yellow-700 hover:bg-yellow-600
                       text-white font-semibold transition-colors"
                role="button" aria-label="Sell"
                @click="openSell"
              >💰 Sell{{ activeItem.quantity > 1 ? '…' : '' }}</button>

              <button
                class="w-full text-[10px] py-1 px-2 rounded bg-gray-700 hover:bg-gray-600
                       text-white transition-colors"
                role="button" aria-label="Drop"
                @click="openDrop"
              >🗑 Drop{{ activeItem.quantity > 1 ? '…' : '' }}</button>
            </div>
          </template>

          <!-- ── QTY PICKER (drop / sell) ───────────────────────────── -->
          <template v-else>
            <!-- Mode label + gold preview -->
            <div class="mb-2">
              <span class="text-[9px] text-gray-300 font-semibold">
                {{ panelMode === 'sell' ? '💰 Sell how many?' : '🗑 Drop how many?' }}
              </span>
              <span
                v-if="panelMode === 'sell' && activeItem.def?.value"
                class="block text-yellow-400 text-[9px] mt-0.5"
              >= {{ qtyInput * activeItem.def.value }} G</span>
            </div>

            <!-- Stepper row -->
            <div class="flex items-center gap-1 mb-2">
              <button
                class="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-xs
                       flex items-center justify-center flex-shrink-0 transition-colors"
                @click="qtyInput = Math.max(1, qtyInput - 1)"
              >−</button>
              <input
                v-model.number="qtyInput"
                type="number"
                :min="1"
                :max="activeItem.quantity"
                class="flex-1 min-w-0 text-center text-xs text-white bg-gray-800 border
                       border-gray-600 rounded py-0.5 focus:outline-none focus:border-yellow-500"
                @change="clampQty"
                @keydown.stop
              />
              <button
                class="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white text-xs
                       flex items-center justify-center flex-shrink-0 transition-colors"
                @click="qtyInput = Math.min(activeItem.quantity, qtyInput + 1)"
              >+</button>
            </div>

            <!-- Quick presets -->
            <div class="flex gap-1 mb-2">
              <button
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = 1"
              >×1</button>
              <button
                v-if="activeItem.quantity > 2"
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = Math.floor(activeItem.quantity / 2)"
              >½</button>
              <button
                class="flex-1 text-[9px] py-0.5 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-300 transition-colors"
                @click="qtyInput = activeItem.quantity"
              >All</button>
            </div>

            <!-- Cancel / Confirm -->
            <div class="flex gap-1">
              <button
                class="flex-1 text-[9px] py-1 rounded bg-gray-700 hover:bg-gray-600
                       text-gray-400 transition-colors"
                @click="cancelQty"
              >Cancel</button>
              <button
                class="flex-1 text-[9px] py-1 rounded font-semibold transition-colors text-white"
                :class="panelMode === 'sell'
                  ? 'bg-yellow-600 hover:bg-yellow-500'
                  : 'bg-red-800 hover:bg-red-700'"
                @click="confirmQty"
              >{{ panelMode === 'sell' ? 'Sell' : 'Drop' }}</button>
            </div>
          </template>

        </div>

        <!-- Qty -->
        <p class="text-gray-600 text-[9px] mt-1.5 text-right">×{{ activeItem.quantity }}</p>
      </div>
    </Transition>

    <!-- Hotbar slots -->
    <div
      v-for="(slot, i) in displaySlots"
      :key="i"
      class="relative w-12 h-12 rounded border-2 cursor-pointer flex items-center
             justify-center bg-gray-900/80 transition-colors"
      :class="activeSlot === i
        ? 'border-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.7)]'
        : 'border-gray-600 hover:border-gray-400'"
      :title="slot ? slot.def?.name ?? slot.itemId : ''"
      @click="selectSlot(i, $event)"
    >
      <span class="absolute top-0.5 left-1 text-gray-500 text-[9px] select-none">{{ i === 9 ? 0 : i + 1 }}</span>

      <div v-if="slot && slot.def" :style="iconStyle(slot.def)" />
      <span v-else-if="slot" class="text-[8px] text-gray-400 text-center leading-tight px-0.5">
        {{ slot.itemId.slice(0, 4) }}
      </span>

      <span
        v-if="slot && slot.quantity > 1"
        class="absolute bottom-0.5 right-0.5 text-[9px] text-white font-bold select-none
               bg-gray-900/70 px-0.5 rounded-sm leading-tight"
      >{{ slot.quantity }}</span>
    </div>
  </div>
</template>

<style scoped>
.panel-enter-active, .panel-leave-active { transition: opacity 0.12s, transform 0.12s; }
.panel-enter-from, .panel-leave-to       { opacity: 0; transform: translateX(6px); }
</style>

