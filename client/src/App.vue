<script setup>
import { onMounted, onUnmounted } from 'vue';
import PhaserGame    from './PhaserGame.vue';
import GameOverlay   from './components/hud/GameOverlay.vue';
import { colyseusService } from './game/ColyseusClient.js';
import { playerState } from './stores/playerState.js';
import { initSceneRouter, destroySceneRouter } from './game/SceneTransition.js';

onMounted(() => {
  initSceneRouter();
  playerState.init();
});
onUnmounted(() => {
  destroySceneRouter();
  playerState.destroy();
  colyseusService.leaveAll();
});
</script>

<template>
  <div class="relative w-full h-full">
    <PhaserGame />
    <GameOverlay />
  </div>
</template>
