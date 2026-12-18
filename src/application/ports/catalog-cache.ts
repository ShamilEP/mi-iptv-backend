/**
 * Redis-backed catalog page cache (BE-053 / Backend §5.2).
 * Infrastructure: `RedisCatalogCache` on `REDIS_CACHE_URL` (or in-memory stand-in).
 */
export interface CatalogCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  /**
   * Current account generation included in query hashes.
   * Missing key → generation `0`.
   */
  accountGeneration(accountId: string): Promise<number>;
  /**
   * Bump generation so prior `cache:catalog:*` entries for this account miss
   * without SCAN/KEYS (ingest / shared catalog replace).
   */
  invalidateAccount(accountId: string): Promise<void>;
}
