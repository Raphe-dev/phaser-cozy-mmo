<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { getStateCallbacks } from '@colyseus/sdk';
import { EventBus }   from '../../game/EventBus.js';
import { ITEM_BY_ID } from '@shared/constants/items.js';

defineProps({ open: Boolean });
const emit = defineEmits(['close', 'open-trade']);

// Trade state
const tradeId       = ref(null);
const fromName      = ref('');
const theirItems    = ref([]);  // read-only: what the initiator is offering
const incoming      = ref(false); // true = this player is the target
const status        = ref('');    // 'pending' | 'accepted' | 'declined'

let _room = null;
let _sessionId = null;
let _offer = null;

const SHEETS = {
  items: { url: '/assets/assets/ui/items.png',      cols: 10, fw: 16, fh: 16, scale: 2 },
  seeds: { url: '/assets/assets/farming/seeds.png', cols: 7,  fw: 16, fh: 16, scale: 2 },
  tools: { url: '/assets/assets/farming/tools.png', cols: 16, fw: 32, fh: 32, scale: 1 },
};

function iconStyle(def) {
  const s = def && SHEETS[def.spriteKey];
  if (!s) return {};
  const col = def.spriteFrame % s.cols;
  const row = Math.floor(def.spriteFrame / s.cols);
  return {
    backgroundImage:    `url(${s.url})`,
    backgroundRepeat:   'no-repeat',
    backgroundSize:     `${s.fw * s.cols * s.scale}px auto`,
    backgroundPosition: `-${col * s.fw * s.scale}px -${row * s.fh * s.scale}px`,
    imageRendering:     'pixelated',
    width:  `${s.fw * s.scale}px`,
    height: `${s.fh * s.scale}px`,
  };
}

function rebuildTheirItems(offeredItems) {
  theirItems.value = [];
  for (const [itemId, entry] of offeredItems) {
    theirItems.value.push({ itemId, quantity: entry.quantity, def: ITEM_BY_ID[itemId] });
  }
}

// Called when another player sends a trade request to us (we are the target)
function onTradeIncoming({ tradeId: tid, fromSessionId, room }) {
  _room = room;
  tradeId.value = tid;

  // Resolve display name from live room state
  const senderState = room.state?.players?.get(fromSessionId);
  fromName.value = senderState?.username || fromSessionId;

  incoming.value = true;
  status.value = 'pending';

  // Try to subscribe immediately if offer is already in state
  // (may not be available yet if message arrived before state patch)
  const offer = room.state?.tradeOffers?.get(tid);
  if (offer) {
    _wireOfferSubscriptions(offer, room);
  }
  // trade-offer-state-ready will handle the case where state arrives later

  emit('open-trade');
}

// Called when the trade offer state arrives (may be before or after onTradeIncoming)
function onTradeOfferStateReady({ tradeId: tid, offer, room }) {
  if (tid !== tradeId.value) return; // not our trade
  if (_offer) return;                // already subscribed
  _wireOfferSubscriptions(offer, room);
}

function _wireOfferSubscriptions(offer, room) {
  _offer = offer;
  const $ = getStateCallbacks(room);
  $(offer).listen('status', (v) => { status.value = v; });
  $(offer.offeredItems).onAdd(() => rebuildTheirItems(offer.offeredItems));
  $(offer.offeredItems).onRemove(() => rebuildTheirItems(offer.offeredItems));
  rebuildTheirItems(offer.offeredItems);
}

// Called when the local player initiated a trade and offer is in state
function onTradeOfferActive({ tradeId: tid, offer, room }) {
  _room = room;
  _offer = offer;
  tradeId.value = tid;
  incoming.value = false;
  status.value = 'pending';
  const $ = getStateCallbacks(room);
  $(offer).listen('status', (v) => { status.value = v; });
  $(offer.offeredItems).onAdd(() => rebuildTheirItems(offer.offeredItems));
  $(offer.offeredItems).onRemove(() => rebuildTheirItems(offer.offeredItems));
}

function accept() {
  if (!_room || !tradeId.value) return;
  _room.send('trade-accept', { tradeId: tradeId.value });
  status.value = 'accepted';
  setTimeout(() => emit('close'), 800);
}

function decline() {
  // If we already have a tradeId, tell the server to decline/cancel
  if (_room && tradeId.value) {
    _room.send('trade-decline', { tradeId: tradeId.value });
  }
  // Always close the modal regardless
  tradeId.value = null;
  theirItems.value = [];
  incoming.value = false;
  status.value = '';
  _offer = null;
  emit('close');
}

function onRoomReady({ room, sessionId }) {
  _room = room;
  _sessionId = sessionId;
}

onMounted(() => {
  EventBus.on('room-ready',               onRoomReady);
  EventBus.on('trade-incoming',           onTradeIncoming);
  EventBus.on('trade-offer-active',       onTradeOfferActive);
  EventBus.on('trade-offer-state-ready',  onTradeOfferStateReady);
});
onUnmounted(() => {
  EventBus.removeListener('room-ready',               onRoomReady);
  EventBus.removeListener('trade-incoming',           onTradeIncoming);
  EventBus.removeListener('trade-offer-active',       onTradeOfferActive);
  EventBus.removeListener('trade-offer-state-ready',  onTradeOfferStateReady);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    >
      <div class="bg-gray-900 border border-gray-600 rounded-lg shadow-2xl w-80">
        <!-- Header -->
        <div class="flex items-center justify-between px-4 py-3 border-b border-gray-700">
          <span class="text-white font-semibold text-sm">
            {{ incoming ? `Trade offer from ${fromName}` : 'Trade offer sent' }}
          </span>
          <button class="text-gray-400 hover:text-white text-lg leading-none" @click="decline">×</button>
        </div>

        <!-- Status banner -->
        <div v-if="status === 'accepted'" class="px-4 py-2 bg-green-800/50 text-green-300 text-xs text-center">
          Trade accepted! Items swapped.
        </div>

        <!-- Their offer (read-only) -->
        <div class="px-4 py-3">
          <p class="text-gray-400 text-xs mb-2">Their offer:</p>
          <div class="flex flex-wrap gap-2 min-h-10">
            <div
              v-for="item in theirItems"
              :key="item.itemId"
              class="relative w-10 h-10 bg-gray-800 border border-gray-600 rounded flex items-center justify-center"
              :title="item.def?.name ?? item.itemId"
            >
              <div v-if="item.def" :style="iconStyle(item.def)" />
              <span v-else class="text-[7px] text-gray-400">{{ item.itemId.slice(0, 3) }}</span>
              <span v-if="item.quantity > 1"
                    class="absolute bottom-0 right-0.5 text-[8px] text-white font-bold">{{ item.quantity }}</span>
            </div>
            <p v-if="theirItems.length === 0" class="text-gray-600 text-xs self-center">
              Nothing offered yet
            </p>
          </div>
        </div>

        <!-- Actions (only receiver can accept) -->
        <div class="flex gap-2 px-4 pb-4">
          <button
            class="flex-1 py-1.5 rounded text-xs bg-gray-700 hover:bg-gray-600 text-white transition-colors"
            @click="decline"
          >
            Decline
          </button>
          <button
            v-if="incoming"
            class="flex-1 py-1.5 rounded text-xs bg-green-700 hover:bg-green-600 text-white transition-colors"
            :disabled="status !== 'pending'"
            @click="accept"
          >
            Accept
          </button>
          <span v-else class="flex-1 py-1.5 text-center text-xs text-gray-500">
            Waiting for response…
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>
