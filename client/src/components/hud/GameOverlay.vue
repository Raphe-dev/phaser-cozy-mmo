<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import TopMenu          from './TopMenu.vue';
import ItemBar          from './ItemBar.vue';
import Joystick         from './Joystick.vue';
import PlayerHud        from './PlayerHud.vue';
import InventoryModal   from '../modals/InventoryModal.vue';
import ShopModal        from '../modals/ShopModal.vue';
import MarketModal      from '../modals/MarketModal.vue';
import PlayerContextMenu from '../modals/PlayerContextMenu.vue';
import TradeModal       from '../modals/TradeModal.vue';
import ChatPanel        from './ChatPanel.vue';
import ActionButton     from './ActionButton.vue';
import ToastNotification from './ToastNotification.vue';
import SeedPickerModal  from '../modals/SeedPickerModal.vue';

const activeModal  = ref(null); // 'inventory' | 'shop' | 'trade' | null
const windowWidth  = ref(window.innerWidth);
const isMobile     = computed(() => 'ontouchstart' in window || windowWidth.value < 768);
const tradeOpen    = ref(false);
const chatOpen     = ref(false);
const chatPanelRef = ref(null);

const inventoryOpen = computed(() => activeModal.value === 'inventory');
const shopOpen      = computed(() => activeModal.value === 'shop');
const marketOpen    = computed(() => activeModal.value === 'market');

function openModal(name)  { activeModal.value = name; }
function closeModal()     { activeModal.value = null; }
function openTrade()      { tradeOpen.value = true; }
function closeTrade()     { tradeOpen.value = false; }

function onResize() { windowWidth.value = window.innerWidth; }

// Keyboard shortcuts (I=inventory, Escape=close)
// Note: S/W/A/D are reserved for WASD movement — do not bind them here
function onKey(e) {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'Escape') { closeModal(); closeTrade(); chatOpen.value = false; return; }
  if (e.key === 'Enter') {
    e.preventDefault();
    chatOpen.value = true;
    chatPanelRef.value?.focusInput();
    return;
  }
  if (e.key === 'i' || e.key === 'I') { openModal(activeModal.value === 'inventory' ? null : 'inventory'); return; }
  if (e.key === 'm' || e.key === 'M') { openModal(activeModal.value === 'market'    ? null : 'market');    return; }
}

onMounted(()   => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <!-- Root: pointer-events:none — only interactive children opt in -->
  <div class="fixed inset-0 pointer-events-none z-10 select-none">

    <!-- Top navigation bar -->
    <TopMenu @open-modal="openModal" :compact="isMobile" @toggle-chat="chatOpen = !chatOpen" />

    <!-- Player stats (top-left, below TopMenu) -->
    <div class="absolute top-12 left-0">
      <PlayerHud />
    </div>

    <!-- Hotbar: right column on desktop, bottom row on mobile -->
    <ItemBar :mobile="isMobile" />

    <!-- Mobile joystick (bottom-left) -->
    <Joystick v-if="isMobile" />


    <!-- Modals (pointer-events handled inside each) -->
    <InventoryModal   :open="inventoryOpen"  @close="closeModal" />
    <ShopModal        :open="shopOpen"       @close="closeModal" />
    <MarketModal      :open="marketOpen"     @close="closeModal" />
    <TradeModal       :open="tradeOpen"      @close="closeTrade" @open-trade="openTrade" />
    <PlayerContextMenu @open-trade="openTrade" />

    <!-- Chat Panel (bottom-left, toggled via TopMenu) -->
    <ChatPanel ref="chatPanelRef" :visible="chatOpen" @close="chatOpen = false" />

    <!-- Global toast alerts -->
    <ToastNotification />

    <!-- Context action FAB (bottom-right) — always mounted, shown when context is available -->
    <ActionButton />

    <!-- Seed picker (shown when tapping Plant FAB without a seed selected) -->
    <SeedPickerModal />
  </div>
</template>
