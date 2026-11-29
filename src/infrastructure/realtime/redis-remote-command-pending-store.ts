import type {
  RemoteCommandPending,
  RemoteCommandPendingStore,
} from '../../application/ports/remote-command-pending-store.js';
import type { RedisClient } from '../../application/ports/redis-client.js';

/**
 * Redis-backed pending command map so TV acks route across BFF nodes (BE-079 / BE-078).
 * Keys: `rt:cmd:{commandId}` — short TTL.
 */
export class RedisRemoteCommandPendingStore
  implements RemoteCommandPendingStore
{
  constructor(private readonly redis: RedisClient) {}

  async put(
    pending: RemoteCommandPending,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(pendingKey(pending.commandId), JSON.stringify(pending), {
      ttlSeconds: Math.max(1, ttlSeconds),
    });
  }

  async take(commandId: string): Promise<RemoteCommandPending | null> {
    const key = pendingKey(commandId);
    const raw = await this.redis.get(key);
    if (raw === null) {
      return null;
    }
    await this.redis.del(key);
    try {
      const parsed = JSON.parse(raw) as RemoteCommandPending;
      if (
        typeof parsed.accountId !== 'string' ||
        typeof parsed.senderDeviceId !== 'string' ||
        typeof parsed.targetDeviceId !== 'string' ||
        typeof parsed.clientSentAt !== 'string' ||
        typeof parsed.commandId !== 'string'
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }
}

function pendingKey(commandId: string): string {
  return `rt:cmd:${commandId}`;
}
