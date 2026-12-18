import type { RedisClient } from '../ports/redis-client.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import { REMOTE_COMMAND_REPLAY_TTL_SECONDS } from '../../domain/realtime/remote-command-limits.js';

/**
 * Reject duplicate remote-command envelopes by `commandId` (SEC-035).
 * Keys: `rt:seen:{accountId}:{commandId}` — TTL covers late replays after ack.
 */
export class RemoteCommandReplayGuard {
  constructor(
    private readonly redis: RedisClient,
    private readonly ttlSeconds: number = REMOTE_COMMAND_REPLAY_TTL_SECONDS,
  ) {}

  /**
   * Atomically claim a commandId for this account.
   * First call succeeds; subsequent calls within TTL throw replay.
   */
  async claim(accountId: string, commandId: string): Promise<void> {
    const key = `rt:seen:${accountId}:${commandId}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, Math.max(1, this.ttlSeconds));
      return;
    }
    throw new DomainError(
      'Remote command commandId was already processed',
      'REMOTE_COMMAND_REPLAY',
    );
  }
}
