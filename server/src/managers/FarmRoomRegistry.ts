/**
 * In-process registry: farm ownerId → live Colyseus roomId.
 *
 * Colyseus 0.17 matchmaking does not reliably filter joinOrCreate by custom
 * options (class `filterBy` is ignored with defineRoom). Visitors must
 * joinById the owner's live room — this map is the lookup.
 */
class FarmRoomRegistryImpl {
  private readonly _byOwner = new Map<string, string>();

  register(ownerId: string, roomId: string): void {
    if (!ownerId || !roomId) return;
    this._byOwner.set(ownerId, roomId);
  }

  /** Only clear if still pointing at this room (avoids races on recreate). */
  unregister(ownerId: string, roomId: string): void {
    if (!ownerId) return;
    if (this._byOwner.get(ownerId) === roomId) {
      this._byOwner.delete(ownerId);
    }
  }

  getRoomId(ownerId: string): string | null {
    if (!ownerId) return null;
    return this._byOwner.get(ownerId) ?? null;
  }
}

export const FarmRoomRegistry = new FarmRoomRegistryImpl();
