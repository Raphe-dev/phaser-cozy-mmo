import * as Phaser from 'phaser';

// Used to emit events between components, HTML and Phaser scenes
export const EventBus = new Phaser.Events.EventEmitter();

// Cache the most-recent room-ready payload so components that mount after the
// event fires (race condition on game start) can still initialize correctly.
EventBus.lastRoomReady = null;
/** Latest day-night / weather tick for late-mounting HUD listeners. */
EventBus.lastDayNight = null;
