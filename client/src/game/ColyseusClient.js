import { Client } from "@colyseus/sdk";

const COLYSEUS_WS_URL =
  import.meta.env.VITE_COLYSEUS_WS_URL || "ws://localhost:2567";

/** HTTP base for server REST helpers (farm room lookup). */
function colyseusHttpBase() {
  return COLYSEUS_WS_URL.replace(/^ws/i, "http");
}

/** Generate or reuse a readable username for this browser tab.
 *  sessionStorage is tab-scoped: each new tab starts with an empty store and
 *  generates its own username, so two tabs are always separate players.
 *  It also survives page refreshes within the same tab, so the player keeps
 *  their identity if they accidentally hit F5.
 *  (localStorage was tried first but is shared across all tabs in the same
 *   browser profile, causing every tab to get the same username → duplicate
 *   player entries on the server.) */
function getSessionUsername() {
  const key = 'cozzymmo_username';
  let name = sessionStorage.getItem(key);
  if (!name) {
    const adj  = ['Swift','Brave','Calm','Wild','Bold','Keen','Cool','Sage','Nimble','Fierce'];
    const noun = ['Fox','Bear','Wolf','Deer','Hawk','Lynx','Owl','Elk','Panda','Otter'];
    const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
    name = `${rand(adj)}${rand(noun)}${Math.floor(Math.random() * 9000) + 1000}`;
    sessionStorage.setItem(key, name);
  }
  return name;
}

/**
 * Singleton Colyseus service.
 * Each named room is cached so scenes can join/leave independently.
 * Inventory + gold are captured before leaving a room and restored when
 * joining the next one, so they persist across room changes within a session.
 *
 * Cache keys: plain room name for shared rooms (my_room, zone_*),
 * composite "farm:<ownerId>" for farm rooms so each player's farm is isolated.
 */
class ColyseusService {
  _client = new Client(COLYSEUS_WS_URL);
  _rooms  = new Map(); // cacheKey → Room instance

  // In-flight join promises — deduplicates concurrent joinRoom calls for the same key.
  // Without this, rapid navigation emits joinOrCreate N times before any resolves,
  // causing the server to log N onJoin calls for the same player.
  _pending       = new Map(); // cacheKey → Promise<Room>
  // Promises that should self-destruct on resolve (leaveRoom called while pending).
  _abandonedJoins = new Set(); // Set<Promise<Room>>

  // In-memory state carried between rooms (session-scoped).
  // _hasInventorySnapshot is false until the first successful capture so the
  // server can fall through to MongoDB / starter pack on the very first join.
  // After that, even an empty bag is a valid snapshot (prevents stale DB reload).
  _savedInventory      = {}; // { [itemId]: quantity }
  _savedGold           = 0;
  _savedHp             = 100; // persist HP so it doesn't flash to 100 on room switch
  _hasInventorySnapshot = false;

  // Unique username for this browser tab/session — used as the stable userId
  _username = getSessionUsername();

  /** Stable identifier for this player (same as username, persisted in sessionStorage). */
  get userId() { return this._username; }

  /** Compute the Map cache key: "farm:<ownerId>" for farm, plain name otherwise. */
  _cacheKey(name, ownerId) {
    return ownerId ? `${name}:${ownerId}` : name;
  }

  /** Snapshot the current player's inventory/gold/hp from a room before leaving. */
  _captureInventory(cacheKey) {
    try {
      const room = this._rooms.get(cacheKey);
      if (!room) return;
      const myPlayer = room.state?.players?.get(room.sessionId);
      if (!myPlayer) return;
      const inv = {};
      myPlayer.inventory.forEach((entry, itemId) => {
        if (entry.quantity > 0) inv[itemId] = entry.quantity;
      });
      this._savedInventory       = inv;
      this._savedGold           = myPlayer.gold ?? 0;
      this._savedHp             = myPlayer.hp   ?? 100;
      this._hasInventorySnapshot = true;
    } catch (_) { /* ignore */ }
  }

  /**
   * Join (or return cached) a room by name.
   * For farm rooms pass opts.ownerId so each player gets their own isolated room.
   * Passes userId + saved inventory so the server can restore state.
   *
   * Farm rooms use create+joinById instead of joinOrCreate to guarantee isolation:
   * filterBy proved unreliable with defineRoom in Colyseus 0.17.
   */
  async joinRoom(name, opts = {}) {
    const cacheKey = this._cacheKey(name, opts.ownerId);

    // 1. Already connected — return the live room immediately.
    if (this._rooms.has(cacheKey)) return this._rooms.get(cacheKey);

    // 2. A join is already in-flight for this key — return the same promise so
    //    concurrent callers all await the single real joinOrCreate call.
    if (this._pending.has(cacheKey)) return this._pending.get(cacheKey);

    // 3. Start a new join and register it as pending.
    const joinOpts = {
      ...opts,
      userId:               this._username,
      username:             this._username,
      savedInventory:       this._savedInventory,
      savedGold:            this._savedGold,
      savedHp:              this._savedHp,
      hasInventorySnapshot: this._hasInventorySnapshot,
    };

    // Use a holder so the promise can reference itself (for abandon detection).
    const holder = { promise: null };
    holder.promise = (async () => {
      try {
        let room;
        if (name === 'farm' && opts.ownerId) {
          room = await this._joinOrCreateFarm(opts.ownerId, joinOpts);
        } else {
          room = await this._client.joinOrCreate(name, joinOpts);
        }

        // If leaveRoom was called while we were awaiting, leave immediately
        // instead of caching — this is the abandon path.
        if (this._abandonedJoins.has(holder.promise)) {
          this._abandonedJoins.delete(holder.promise);
          room.leave().catch(() => {});
          throw new Error(`[ColyseusService] Abandoned join for "${name}" — left immediately`);
        }

        this._rooms.set(cacheKey, room);
        console.log(`✅ Joined Colyseus room: ${name} (${room.roomId}) cacheKey=${cacheKey}`);
        return room;
      } catch (err) {
        // Re-throw so callers (scene create()) receive the rejection.
        throw err;
      } finally {
        // Remove ourselves from pending only if we are still the registered promise
        // (leaveRoom may have already removed it and registered a newer one).
        if (this._pending.get(cacheKey) === holder.promise) {
          this._pending.delete(cacheKey);
        }
      }
    })();

    this._pending.set(cacheKey, holder.promise);
    return holder.promise;
  }

  /**
   * Farm rooms: one live instance per ownerId, shareable with visitors.
   *
   * Do NOT use joinOrCreate — Colyseus 0.17 defineRoom does not reliably filter
   * by ownerId, which put every player in a single mega-farm.
   *
   * Strategy:
   *   1. Server registry lookup GET /api/farm-room?ownerId=…
   *   2. joinById if a live room exists (owner or visitor)
   *   3. localStorage roomId (same browser, after refresh)
   *   4. create — only when no live room exists (first open of that farm)
   */
  async _joinOrCreateFarm(ownerId, joinOpts) {
    // v3 key: bust stale ids from the joinOrCreate mega-farm bug
    const lsKey = `cozzymmo_farm_v3_${ownerId}`;
    const opts  = { ...joinOpts, ownerId };

    const tryJoinById = async (roomId, label) => {
      if (!roomId) return null;
      try {
        const room = await this._client.joinById(roomId, opts);
        // Reject if we landed on a farm for a different owner (stale registry / storage)
        const liveOwner = room.state?.ownerId;
        if (liveOwner && liveOwner !== ownerId) {
          console.warn(`⚠️  Farm ${roomId} owner mismatch (${liveOwner} ≠ ${ownerId}) — leaving`);
          room.leave().catch(() => {});
          return null;
        }
        localStorage.setItem(lsKey, room.roomId);
        console.log(`✅ ${label} farm ${room.roomId} for ${ownerId}`);
        return room;
      } catch (err) {
        console.warn(`⚠️  ${label} failed for ${roomId}: ${err?.message ?? err}`);
        return null;
      }
    };

    // 1. Live room from server registry (authoritative for multiplayer visits)
    try {
      const url = `${colyseusHttpBase()}/api/farm-room?ownerId=${encodeURIComponent(ownerId)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const joined = await tryJoinById(data.roomId, 'Registry join');
        if (joined) return joined;
      }
    } catch (err) {
      console.warn('⚠️  Farm registry lookup failed:', err?.message ?? err);
    }

    // 2. Cached roomId from this browser (owner reopening after F5)
    const storedId = localStorage.getItem(lsKey);
    if (storedId) {
      const joined = await tryJoinById(storedId, 'Cached join');
      if (joined) return joined;
      localStorage.removeItem(lsKey);
    }

    // 3. No live farm — create a fresh isolated room for this ownerId
    const room = await this._client.create('farm', opts);
    localStorage.setItem(lsKey, room.roomId);
    console.log(`✅ Created farm ${room.roomId} for ${ownerId}`);
    return room;
  }

  /** Return a cached room by name (and optional ownerId), or null if not joined. */
  getRoom(name, ownerId = null) {
    return this._rooms.get(this._cacheKey(name, ownerId)) ?? null;
  }

  /** Return the most recently active room (last joined). Used by ChatPanel. */
  get currentRoom() {
    return [...this._rooms.values()].at(-1) ?? null;
  }

  /**
   * Leave a specific room (captures inventory first), remove from cache.
   * Pass the same ownerId used when joining (required for farm rooms).
   */
  async leaveRoom(name, ownerId = null) {
    const cacheKey = this._cacheKey(name, ownerId);

    // Mark any in-flight join for this key as abandoned so it self-destructs
    // when it eventually resolves instead of becoming the active room.
    const pending = this._pending.get(cacheKey);
    if (pending) {
      this._abandonedJoins.add(pending);
      this._pending.delete(cacheKey);
    }

    // Leave the already-cached room if one exists.
    const room = this._rooms.get(cacheKey);
    if (room) {
      this._captureInventory(cacheKey);
      this._rooms.delete(cacheKey);
      try {
        // Cap wait so a stuck websocket cannot freeze map switching forever.
        await Promise.race([
          room.leave(),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      } catch (_) { /* already closed */ }
    }
  }

  /** Leave all active rooms (called on app unmount). */
  async leaveAll() {
    // Abandon all in-flight joins first.
    for (const [, pending] of [...this._pending.entries()]) {
      this._abandonedJoins.add(pending);
    }
    this._pending.clear();

    for (const cacheKey of [...this._rooms.keys()]) {
      const room = this._rooms.get(cacheKey);
      if (room) {
        this._captureInventory(cacheKey);
        this._rooms.delete(cacheKey);
        await room.leave();
      }
    }
  }

  /** @deprecated Use joinRoom('my_room') */
  async joinLobby(roomName = "my_room") {
    return this.joinRoom(roomName);
  }

  /** @deprecated Use leaveAll() */
  async leave() {
    return this.leaveAll();
  }
}

export const colyseusService = new ColyseusService();
