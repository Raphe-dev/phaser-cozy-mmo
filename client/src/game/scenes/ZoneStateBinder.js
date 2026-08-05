/**
 * ZoneStateBinder — all Colyseus state subscriptions for ZoneScene.
 * Extracted to keep ZoneScene.js under the 300-line budget.
 * Call bindZoneState(scene, room, $) inside ZoneScene._bindState().
 */
import { getStateCallbacks } from '@colyseus/sdk';
import { RemotePlayer }  from '../entities/RemotePlayer.js';
import { Enemy }         from '../entities/Enemy.js';
import { ResourceNode }  from '../entities/ResourceNode.js';
import { FloorItem }     from '../entities/FloorItem.js';
import { EventBus }      from '../EventBus.js';
import { floatText }     from '../WorldText.js';
import { COMBAT }        from '@shared/constants/combat.js';

const WORLD_PX = 512;

export function bindZoneState(scene, room) {
  if (!scene._active) return;

  const $ = getStateCallbacks(room);
  const trackedSessions = new Set();

  // ── Players ────────────────────────────────────────────────────────────
  const processPlayer = (ps, sessionId) => {
    if (!scene._active || trackedSessions.has(sessionId)) return;
    trackedSessions.add(sessionId);

    if (sessionId === room.sessionId) {
      const payload = { room, sessionId, sceneKey: 'ZoneScene' };
      EventBus.lastRoomReady = payload;
      EventBus.emit('room-ready', payload);
      const emitStats = () => {
        if (!scene._active) return;
        EventBus.emit('player-stats', {
          hp: ps.hp, maxHp: ps.maxHp,
          energy: ps.energy, maxEnergy: ps.maxEnergy,
          gold: ps.gold, xp: ps.xp, level: ps.level,
        });
      };
      emitStats();
      ['hp', 'energy', 'gold', 'xp', 'level'].forEach(k => $(ps).listen(k, emitStats));
      $(ps).listen('lastMessage', (text) => { if (text && scene._active) scene._player?.showBubble(text); });
      return;
    }

    const rp = new RemotePlayer(scene, ps.x || WORLD_PX / 2, ps.y || WORLD_PX / 2, ps.username || 'Unknown', sessionId);
    scene._remotePlayers.set(sessionId, rp);
    $(ps).listen('x', (x) => { if (scene._active) rp.syncTo(x, ps.y); });
    $(ps).listen('y', (y) => { if (scene._active) rp.syncTo(ps.x, y); });
    $(ps).listen('lastMessage', (text) => { if (text && scene._active) rp.showBubble(text); });
  };

  $(room.state.players).onAdd(processPlayer);
  room.state.players?.forEach(processPlayer);
  room.onStateChange((state) => {
    if (!scene._active) return;
    state.players?.forEach(processPlayer);
    for (const sid of [...scene._remotePlayers.keys()]) {
      if (!state.players?.has(sid)) {
        scene._remotePlayers.get(sid)?.destroy();
        scene._remotePlayers.delete(sid);
        trackedSessions.delete(sid);
      }
    }
  });
  $(room.state.players).onRemove((_ps, sessionId) => {
    scene._remotePlayers.get(sessionId)?.destroy();
    scene._remotePlayers.delete(sessionId);
    trackedSessions.delete(sessionId);
  });

  // ── Enemies ────────────────────────────────────────────────────────────
  const addEnemy = (es, key) => {
    if (!scene._active || scene._enemies.has(key)) return;
    const enemy = new Enemy(scene, es);
    scene._enemies.set(key, enemy);
    $(es).listen('x',     () => { if (scene._active) enemy.syncTo(es); });
    $(es).listen('y',     () => { if (scene._active) enemy.syncTo(es); });
    $(es).listen('hp',    (v) => { if (scene._active) enemy.updateHpBar(v, es.maxHp); });
    $(es).listen('state', (v) => {
      if (!scene._active) return;
      // windup / attack telegraphs + death
      enemy.onCombatState(v);
    });
  };
  $(room.state.enemies).onAdd(addEnemy);
  room.state.enemies?.forEach(addEnemy);
  room.onStateChange((state) => { if (scene._active) state.enemies?.forEach(addEnemy); });
  $(room.state.enemies).onRemove((_es, key) => {
    scene._enemies.get(key)?.destroy();
    scene._enemies.delete(key);
  });

  // ── Resources ──────────────────────────────────────────────────────────
  const addResource = (rs, key) => {
    if (!scene._active || scene._resources.has(key)) return;
    const node = new ResourceNode(scene, rs);
    scene._resources.set(key, node);
    $(rs).listen('hp', (v) => { if (scene._active) node.onHit(v, rs.maxHp); });
    $(rs).listen('depleted', (v) => {
      if (!scene._active) return;
      if (v) node.onDeplete();
      else node.onRespawn(rs.hp, rs.maxHp);
    });
  };
  $(room.state.resources).onAdd(addResource);
  room.state.resources?.forEach(addResource);
  room.onStateChange((state) => { if (scene._active) state.resources?.forEach(addResource); });
  $(room.state.resources).onRemove((_rs, key) => {
    scene._resources.get(key)?.destroy();
    scene._resources.delete(key);
  });

  // ── Floor Items ────────────────────────────────────────────────────────
  const addFloorItem = (fi, id) => {
    if (!scene._active || scene._floorItems.has(id)) return;
    const item = new FloorItem(scene, fi);
    item.setQuantity(fi.quantity);
    scene._floorItems.set(id, item);
  };
  $(room.state.floorItems).onAdd(addFloorItem);
  room.state.floorItems?.forEach(addFloorItem);
  $(room.state.floorItems).onRemove((_fi, id) => {
    scene._floorItems.get(id)?.destroy();
    scene._floorItems.delete(id);
  });
  room.onStateChange((state) => {
    if (!scene._active) return;
    state.floorItems?.forEach(addFloorItem);
    for (const id of [...scene._floorItems.keys()]) {
      if (!state.floorItems?.has(id)) {
        scene._floorItems.get(id)?.destroy();
        scene._floorItems.delete(id);
      }
    }
  });

  // ── Messages ───────────────────────────────────────────────────────────
  room.onMessage('player-swing', (payload = {}) => {
    if (!scene._active) return;
    const { sessionId, tx, ty, dir } = payload;
    if (!sessionId || sessionId === room.sessionId) return;
    scene._remotePlayers.get(sessionId)?.playSwing({ tx, ty, dir });
  });
  room.onMessage('hit-confirmed', ({ enemyId, damage, killed, xp }) => {
    if (!scene._active) return;
    const enemy = scene._enemies.get(enemyId);
    if (enemy) {
      enemy.showHit();
      enemy.showDamage(damage);
    }
    // XP popup on kill (DOM float — crisp)
    if (killed && xp > 0 && scene._player) {
      floatText(scene, scene._player.x, scene._player.y - 36, `+${xp} XP`, {
        color: '#a78bfa',
        rise: 48,
        duration: 1100,
      });
    }
  });
  room.onMessage('player-damaged', (payload = {}) => {
    if (!scene._active) return;
    const { damage, hp, fromX, fromY, knockback } = payload;
    EventBus.emit('player-damaged', { amount: damage, remainingHp: hp });
    scene._player?.applyHit({ damage, fromX, fromY, knockback });
    // Light camera shake only (no full-screen flash)
    scene.cameras?.main?.shake(
      COMBAT.cameraShakeDurationMs ?? 80,
      COMBAT.cameraShakeIntensity ?? 0.0012,
    );
  });
  room.onMessage('player-died', (payload = {}) => {
    if (!scene._active) return;
    EventBus.emit('player-died', payload);
    scene._player?.applyDeath(payload);
    // Soft shake on death — no white camera flash
    scene.cameras?.main?.shake(120, 0.002);
  });
  room.onMessage('gather-yield', ({ itemId, qty, x, y }) => {
    if (!scene._active) return;
    // Node finished — end multi-hit auto loop (avoid a phantom extra cast)
    scene._stopAutoGather?.();
    scene._showGatherText(itemId, qty, x, y);
  });
  room.onMessage('gather-failed', ({ reason, tool } = {}) => {
    if (!scene._active) return;
    // Stop multi-hit auto-loop
    scene.onGatherFailed?.({ reason, tool });
    const toolName = tool
      ? ((typeof tool === 'string' && tool) || 'tool')
      : 'tool';
    const msg = reason === 'no_tool'   ? `Need a ${toolName} in your inventory!`
              : reason === 'no_energy' ? 'Too tired to gather!'
              : 'Cannot gather here';
    EventBus.emit('toast', { message: msg, type: 'warning' });
  });
  room.onMessage('trade-request', ({ tradeId, fromSessionId }) => {
    EventBus.emit('trade-incoming', { tradeId, fromSessionId, room });
  });
  $(room.state.tradeOffers).onAdd((offer, tradeId) => {
    if (offer.fromSessionId === room.sessionId) {
      // We initiated this trade — show the "offer sent" modal with live item updates
      EventBus.emit('trade-offer-active', { tradeId, offer, room });
    } else if (offer.toSessionId === room.sessionId) {
      // State arrived (possibly after the direct message) — wire up item subscriptions
      EventBus.emit('trade-offer-state-ready', { tradeId, offer, room });
    }
  });
}

