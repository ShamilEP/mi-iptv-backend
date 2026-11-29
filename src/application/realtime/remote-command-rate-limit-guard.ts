import type { RedisClient } from '../ports/redis-client.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import {
  REMOTE_COMMAND_RATE_LIMIT_MAX,
  REMOTE_COMMAND_RATE_LIMIT_WINDOW_SECONDS,
} from '../../domain/realtime/remote-command-limits.js';

/**
 * Per sender-device remote-command budget (BE-079).
 * Keys: `rl:remote:{accountId}:{senderDeviceId}`.
 */
export class RemoteCommandRateLimitGuard {
  constructor(
    private readonly redis: RedisClient,
    private readonly maxRequests: number = REMOTE_COMMAND_RATE_LIMIT_MAX,
    private readonly windowSeconds: number = REMOTE_COMMAND_RATE_LIMIT_WINDOW_SECONDS,
  ) {}

  async consume(accountId: string, senderDeviceId: string): Promise<void> {
    const key = `rl:remote:${accountId}:${senderDeviceId}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, this.windowSeconds);
    }
    if (count > this.maxRequests) {
      const ttl = await this.redis.ttl(key);
      const retryAfter = ttl > 0 ? ttl : this.windowSeconds;
      throw new DomainError(
        `Remote command rate limit exceeded — retry in ${retryAfter}s`,
        'REMOTE_COMMAND_RATE_LIMITED',
      );
    }
  }
}
