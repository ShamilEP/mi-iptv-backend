import type {
  RemoteCommandPending,
  RemoteCommandPendingStore,
} from '../../application/ports/remote-command-pending-store.js';

type Entry = {
  readonly pending: RemoteCommandPending;
  readonly expiresAtMs: number;
};

/**
 * Process-local pending command map (Sprint 0 / tests). Redis adapter can replace later.
 */
export class InMemoryRemoteCommandPendingStore
  implements RemoteCommandPendingStore
{
  private readonly byId = new Map<string, Entry>();

  async put(
    pending: RemoteCommandPending,
    ttlSeconds: number,
  ): Promise<void> {
    this.byId.set(pending.commandId, {
      pending,
      expiresAtMs: Date.now() + Math.max(1, ttlSeconds) * 1000,
    });
  }

  async take(commandId: string): Promise<RemoteCommandPending | null> {
    const entry = this.byId.get(commandId);
    if (entry === undefined) {
      return null;
    }
    this.byId.delete(commandId);
    if (entry.expiresAtMs <= Date.now()) {
      return null;
    }
    return entry.pending;
  }
}
