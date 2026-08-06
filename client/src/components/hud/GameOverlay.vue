<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import TopMenu          from './TopMenu.vue';
import ItemBar          from './ItemBar.vue';
import Joystick         from './Joystick.vue';
import PlayerHud        from './PlayerHud.vue';
import InventoryModal   from '../modals/InventoryModal.vue';
import ShopModal        from '../modals/ShopModal.vue';
import MarketModal      from '../modals/MarketModal.vue';
import CharacterSheetModal from '../modals/CharacterSheetModal.vue';
import WeatherForecastModal from '../modals/WeatherForecastModal.vue';
import FarmOverviewModal from '../modals/FarmOverviewModal.vue';
import AnimalInfoModal  from '../modals/AnimalInfoModal.vue';
import PlayerContextMenu from '../modals/PlayerContextMenu.vue';
import TradeModal       from '../modals/TradeModal.vue';
import ChatPanel        from './ChatPanel.vue';
import ActionButton     from './ActionButton.vue';
import ToastNotification from './ToastNotification.vue';
import SeedPickerModal  from '../modals/SeedPickerModal.vue';
import FloatingTextLayer from './FloatingTextLayer.vue';
import CastLabel        from './CastLabel.vue';

const activeModal  = ref(null); // 'inventory' | 'shop' | 'market' | 'character' | 'forecast' | 'farm' | null
const windowWidth  = ref(window.innerWidth);
const isMobile     = computed(() => 'ontouchstart' in window || windowWidth.value < 768);
const tradeOpen    = ref(false);
const chatOpen     = ref(false);
const chatPanelRef = ref(null);

const inventoryOpen = computed(() => activeModal.value === 'inventory');
const shopOpen      = computed(() => activeModal.value === 'shop');
const marketOpen    = computed(() => activeModal.value === 'market');
const characterOpen = computed(() => activeModal.value === 'character');
const forecastOpen  = computed(() => activeModal.value === 'forecast');
const farmOpen      = computed(() => activeModal.value === 'farm');

function openModal(name)  {
  // Clicking weather/time again closes the forecast popup.
  if (name === 'forecast' && activeModal.value === 'forecast') {
    activeModal.value = null;
    return;
  }
  activeModal.value = name;
}
function closeModal()     { activeModal.value = null; }
function openTrade()      { tradeOpen.value = true; }
function closeTrade()     { tradeOpen.value = false; }
function toggleModal(name) {
  activeModal.value = activeModal.value === name ? null : name;
}

function onResize() { windowWidth.value = window.innerWidth; }

// Keyboard shortcuts (I=inventory, C=character, Escape=close)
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
  if (e.key === 'i' || e.key === 'I') { toggleModal('inventory'); return; }
  if (e.key === 'm' || e.key === 'M') { toggleModal('market');    return; }
  if (e.key === 'c' || e.key === 'C') { toggleModal('character'); return; }
  if (e.key === 'f' || e.key === 'F') { toggleModal('farm');      return; }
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

    <!-- Top navigation bar (sets --hud-top-h for safe layout) -->
    <TopMenu @open-modal="openModal" :compact="isMobile" @toggle-chat="chatOpen = !chatOpen" />

    <!-- Player stats — sits just below top bar (includes notch safe-area) -->
    <div
      class="absolute left-0 z-[15]"
      :style="{
        top: 'var(--hud-top-h, 48px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
      }"
    >
      <PlayerHud :compact="isMobile" />
    </div>

    <!-- Hotbar: right column desktop · bottom dock mobile -->
    <ItemBar :mobile="isMobile" />

    <!-- Mobile joystick (bottom-left, above hotbar) -->
    <Joystick v-if="isMobile" />


    <!-- Modals (pointer-events handled inside each) -->
    <InventoryModal      :open="inventoryOpen"  @close="closeModal" />
    <ShopModal           :open="shopOpen"       @close="closeModal" />
    <MarketModal         :open="marketOpen"     @close="closeModal" />
    <CharacterSheetModal :open="characterOpen"  @close="closeModal" />
    <WeatherForecastModal :open="forecastOpen"  @close="closeModal" />
    <FarmOverviewModal   :open="farmOpen"       @close="closeModal" />
    <AnimalInfoModal />
    <TradeModal          :open="tradeOpen"      @close="closeTrade" @open-trade="openTrade" />
    <PlayerContextMenu   @open-trade="openTrade" />

    <!-- Chat Panel (bottom-left, toggled via TopMenu) -->
    <ChatPanel ref="chatPanelRef" :visible="chatOpen" @close="chatOpen = false" />

    <!-- Global toast alerts -->
    <ToastNotification />

    <!-- Crisp DOM loot / damage popups (pixelArt canvas text is unreadable) -->
    <FloatingTextLayer />

    <!-- Crisp DOM cast label + bar ("Gathering…") -->
    <CastLabel />

    <!-- Context action FAB (bottom-right) — always mounted, shown when context is available -->
    <ActionButton />

    <!-- Seed picker (shown when tapping Plant FAB without a seed selected) -->
    <SeedPickerModal />
  </div>
</template>
