import { createHash } from 'node:crypto';

/**
 * Catalog Redis cache keyspace (INF-022 / Backend §5.2 / BE-053).
 * Keys live on the cache instance (`REDIS_CACHE_URL`), not session Redis.
 *
 * Pattern: `cache:catalog:{scope}:{queryHash}`
 * Account generation: `cache:catalog:gen:{accountId}` (bump on ingest).
 */

export const CATALOG_CACHE_KEY_PREFIX = 'cache:catalog' as const;

export type CatalogCacheScope =
  | 'channels'
  | 'vod'
  | 'search'
  | 'item'
  | 'aggregations';

/** Default TTL for catalog list / search / detail pages (minutes → seconds). */
export const DEFAULT_CATALOG_CACHE_TTL_SECONDS = 5 * 60;

/**
 * CDN object Cache-Control hint (INF-031).
 * Applied by CloudFront response headers; also exported for API docs / clients.
 */
export const ARTWORK_CDN_CACHE_CONTROL =
  'public, max-age=86400, s-maxage=604800' as const;

/** Authenticated catalog JSON — private browser/app cache aligned with Redis TTL. */
export function catalogJsonCacheControl(
  ttlSeconds: number = DEFAULT_CATALOG_CACHE_TTL_SECONDS,
): string {
  const maxAge = Math.max(1, Math.floor(ttlSeconds));
  return `private, max-age=${maxAge}`;
}

export function catalogCacheAccountGenerationKey(accountId: string): string {
  return `${CATALOG_CACHE_KEY_PREFIX}:gen:${accountId.trim()}`;
}

export function buildCatalogCacheRedisKey(
  scope: CatalogCacheScope,
  queryHash: string,
): string {
  return `${CATALOG_CACHE_KEY_PREFIX}:${scope}:${queryHash}`;
}

/**
 * Stable SHA-256 hex of sorted query parts (account, filters, cursor, gen, …).
 */
export function hashCatalogCacheQuery(
  parts: Readonly<Record<string, unknown>>,
): string {
  const hash = createHash('sha256');
  hash.update(stableStringify(parts), 'utf8');
  return hash.digest('hex');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const body = keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',');
  return `{${body}}`;
}
