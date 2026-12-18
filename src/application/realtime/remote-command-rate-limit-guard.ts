import type { RedisClient } from '../ports/redis-client.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import {
  REMOTE_COMMAND_RATE_LIMIT_MAX,
  REMOTE_COMMAND_RATE_LIMIT_WINDOW_SECONDS,
  REMOTE_COMMAND_TEXT_RATE_LIMIT_MAX,
  REMOTE_COMMAND_TEXT_RATE_LIMIT_WINDOW_SECONDS,
} from '../../domain/realtime/remote-command-limits.js';

/**
 * Per sender-device remote-command budgets (BE-079 / SEC-035).
 * General: `rl:remote:{accountId}:{senderDeviceId}`
 * Text:    `rl:remote-text:{accountId}:{senderDeviceId}` (stricter, stacked)
 */
export class RemoteCommandRateLimitGuard {
  constructor(
    private readonly redis: RedisClient,
    private readonly maxRequests: number = REMOTE_COMMAND_RATE_LIMIT_MAX,
    private readonly windowSeconds: number = REMOTE_COMMAND_RATE_LIMIT_WINDOW_SECONDS,
    private readonly textMaxRequests: number = REMOTE_COMMAND_TEXT_RATE_LIMIT_MAX,
    private readonly textWindowSeconds: number = REMOTE_COMMAND_TEXT_RATE_LIMIT_WINDOW_SECONDS,
  ) {}

  async consume(accountId: string, senderDeviceId: string): Promise<void> {
    await this.consumeKey(
      `rl:remote:${accountId}:${senderDeviceId}`,
      this.maxRequests,
      this.windowSeconds,
      'REMOTE_COMMAND_RATE_LIMITED',
      'Remote command rate limit exceeded',
    );
  }

  /** Stricter keyboard / text-input budget (SEC-035). */
  async consumeText(accountId: string, senderDeviceId: string): Promise<void> {
    await this.consumeKey(
      `rl:remote-text:${accountId}:${senderDeviceId}`,
      this.textMaxRequests,
      this.textWindowSeconds,
      'REMOTE_COMMAND_TEXT_RATE_LIMITED',
      'Remote text input rate limit exceeded',
    );
  }

  private async consumeKey(
    key: string,
    maxRequests: number,
    windowSeconds: number,
    code: string,
    messagePrefix: string,
  ): Promise<void> {
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, windowSeconds);
    }
    if (count > maxRequests) {
      const ttl = await this.redis.ttl(key);
      const retryAfter = ttl > 0 ? ttl : windowSeconds;
      throw new DomainError(
        `${messagePrefix} — retry in ${retryAfter}s`,
        code,
      );
    }
  }
}
