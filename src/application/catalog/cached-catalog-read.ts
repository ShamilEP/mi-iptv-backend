import {
  buildCatalogCacheRedisKey,
  hashCatalogCacheQuery,
  type CatalogCacheScope,
} from '../../domain/catalog/catalog-cache.js';
import type { CatalogCache } from '../ports/catalog-cache.js';

/**
 * Shared get-or-load helper for catalog list / search / detail pages (BE-053).
 * Query hash includes account generation so ingest invalidation is O(1).
 */
export async function cachedCatalogRead<T>(input: {
  readonly cache: CatalogCache;
  readonly scope: CatalogCacheScope;
  readonly accountId: string;
  readonly query: Readonly<Record<string, unknown>>;
  readonly ttlSeconds: number;
  readonly load: () => Promise<T>;
}): Promise<T> {
  const generation = await input.cache.accountGeneration(input.accountId);
  const queryHash = hashCatalogCacheQuery({
    ...input.query,
    accountId: input.accountId,
    gen: generation,
  });
  const key = buildCatalogCacheRedisKey(input.scope, queryHash);
  const hit = await input.cache.get(key);
  if (hit !== null) {
    return JSON.parse(hit) as T;
  }
  const value = await input.load();
  await input.cache.set(key, JSON.stringify(value), input.ttlSeconds);
  return value;
}
