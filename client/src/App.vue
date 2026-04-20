<script setup>
import { onUnmounted } from 'vue';
import PhaserGame    from './PhaserGame.vue';
import GameOverlay   from './components/hud/GameOverlay.vue';
import { colyseusService } from './game/ColyseusClient.js';

onUnmounted(() => colyseusService.leaveAll());
</script>

<template>
  <div class="relative w-full h-full">
    <PhaserGame />
    <GameOverlay />
  </div>
</template>
