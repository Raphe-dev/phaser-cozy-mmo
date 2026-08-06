/**
 * Single global room/scene router.
 *
 * Scenes register themselves while active. TopMenu (and others) emit
 * `change-room` once; only the active scene's leave + start run.
 * Soft camera fade-out / fade-in between maps.
 */
import { EventBus } from './EventBus.js';
import { colyseusService } from './ColyseusClient.js';

/** @type {{ scene: any, leaveFn: () => Promise<void>, key: string } | null} */
let _active = null;
let _busy = false;
let _inited = false;

const FADE_OUT_MS = 220;
const FADE_IN_MS  = 280;
const FADE_RGB    = [18, 28, 22];

function sceneKeyOf(scene) {
  return scene?.sys?.settings?.key
    ?? scene?.scene?.key
    ?? scene?.key
    ?? '';
}

function fadeOut(scene, ms = FADE_OUT_MS) {
  return new Promise((resolve) => {
    const cam = scene?.cameras?.main;
    if (!cam || typeof cam.fadeOut !== 'function') {
      resolve();
      return;
    }
    // If already faded, skip.
    cam.once('camerafadeoutcomplete', () => resolve());
    cam.fadeOut(ms, FADE_RGB[0], FADE_RGB[1], FADE_RGB[2]);
    // Safety timeout
    setTimeout(resolve, ms + 80);
  });
}

/**
 * Register the currently running gameplay scene.
 * Call at the end of create() (or after systems are ready).
 */
export function registerScene(scene, leaveFn) {
  _active = {
    scene,
    leaveFn: typeof leaveFn === 'function' ? leaveFn : async () => {},
    key: sceneKeyOf(scene),
  };
}

/** Call from shutdown() so a stopped scene never owns transitions. */
export function unregisterScene(scene) {
  if (_active?.scene === scene) _active = null;
}

/**
 * Leave current room (with inventory capture) then start the destination scene.
 * Safe to call from the global change-room handler.
 */
export async function transitionTo(dest) {
  if (_busy) {
    console.warn('[SceneTransition] ignored (busy)', dest);
    return;
  }
  if (!_active?.scene) {
    console.warn('[SceneTransition] no active scene for', dest);
    return;
  }

  const { scene, leaveFn, key } = _active;
  const { type, ownerId } = dest ?? {};
  if (!type) return;

  // Already on the requested destination — no-op.
  if (type === 'town' && key === 'GameScene') return;
  if (type === 'farm' && key === 'FarmScene') {
    const targetOwner = ownerId || colyseusService.userId;
    if (scene._ownerId === targetOwner) return;
  }
  if (['forest', 'beach', 'mines'].includes(type) && key === 'ZoneScene') {
    if (scene._zoneType === type) return;
  }

  _busy = true;
  scene._active = false;
  // Let the active scene cancel casts / auto-gather before leave (ZoneScene listens).
  EventBus.emit('room-transition-start', dest);
  EventBus.emit('action-context', null);
  EventBus.emit('cast-ui', { visible: false });

  // Soft fade before tear-down so the cut feels intentional.
  try {
    await fadeOut(scene, FADE_OUT_MS);
  } catch { /* ok */ }

  // Drop ownership immediately so shutdown() of the old scene can't race
  // a second leave / re-register.
  _active = null;

  try {
    await Promise.race([
      leaveFn(),
      new Promise((resolve) => setTimeout(resolve, 2000)), // never hang forever
    ]);
  } catch (err) {
    console.warn('[SceneTransition] leave failed:', err);
  }

  // ScenePlugin.start() shuts down the calling scene then starts the target.
  // Prefer that over game.scene.start(), which can run scenes in parallel.
  const plugin = scene.scene;
  const manager = scene.game?.scene;
  try {
    const start = (targetKey, data) => {
      if (plugin && typeof plugin.start === 'function') {
        plugin.start(targetKey, data);
        return;
      }
      // Fallback: explicitly stop the current scene, then start the next.
      const fromKey = sceneKeyOf(scene);
      if (manager) {
        if (fromKey) manager.stop(fromKey);
        manager.start(targetKey, data);
      }
    };

    if (type === 'town') {
      start('GameScene');
    } else if (type === 'farm') {
      start('FarmScene', { ownerId: ownerId || colyseusService.userId });
    } else if (['forest', 'beach', 'mines'].includes(type)) {
      // start() (not restart) so init({ type }) always gets fresh zone data
      start('ZoneScene', { type });
    } else {
      console.warn('[SceneTransition] unknown dest type:', type);
    }
  } catch (err) {
    console.error('[SceneTransition] scene start failed:', err);
  } finally {
    // Small delay so the next click can't interleave with create()
    // (fade-in runs in the destination scene's create)
    setTimeout(() => { _busy = false; }, FADE_IN_MS + 80);
  }
}

/** Wire the global listener once (idempotent). */
export function initSceneRouter() {
  if (_inited) return;
  _inited = true;
  EventBus.on('change-room', onChangeRoom);
}

function onChangeRoom(dest) {
  // Fire-and-forget; transitionTo guards concurrency.
  transitionTo(dest);
}

export function destroySceneRouter() {
  if (!_inited) return;
  EventBus.removeListener('change-room', onChangeRoom);
  _inited = false;
  _active = null;
  _busy = false;
}
