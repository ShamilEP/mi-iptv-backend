import {
  catalogCacheAccountGenerationKey,
} from '../../domain/catalog/catalog-cache.js';
import type { CatalogCache } from '../../application/ports/catalog-cache.js';
import type { RedisClient } from '../../application/ports/redis-client.js';

/**
 * Catalog page cache on the cache Redis instance (INF-022 `cache:catalog:*`).
 */
export class RedisCatalogCache implements CatalogCache {
  constructor(private readonly redis: RedisClient) {}

  async get(key: string): Promise<string | null> {
    return await this.redis.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(key, value, {
      ttlSeconds: Math.max(1, Math.floor(ttlSeconds)),
    });
  }

  async accountGeneration(accountId: string): Promise<number> {
    const raw = await this.redis.get(
      catalogCacheAccountGenerationKey(accountId),
    );
    if (raw === null) {
      return 0;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async invalidateAccount(accountId: string): Promise<void> {
    const key = catalogCacheAccountGenerationKey(accountId);
    await this.redis.incr(key);
  }
}
