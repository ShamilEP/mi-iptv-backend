# BE-053: Cache catalog data

- **Status:** Implemented (awaiting review)
- **Refs:** Backend §5.2; Infra §2.2 (INF-022, INF-031)
- **Task:** BE-053
- **Date:** 2026-12-18

## Goal

Redis TTL cache for catalog list / search / detail pages (and frequent home-row
aggregations), plus Cache-Control / CDN artwork URL wiring for posters and banners.

## Behavior

| Piece | Rule |
| --- | --- |
| Cache Redis | `REDIS_CACHE_URL` (`mi-iptv/{env}/redis_cache_url`); in-memory when unset |
| Keyspace | `cache:catalog:{scope}:{queryHash}` on the **cache** instance (not session) |
| Scopes | `channels`, `vod`, `search`, `item` (+ `aggregations` reserved) |
| Query hash | SHA-256 of stable JSON (account, filters, cursor, limit, **generation**) |
| Invalidation | `INCR cache:catalog:gen:{accountId}` after successful catalog ingest |
| TTL | Default 300s; override `CATALOG_CACHE_TTL_SECONDS` |
| Artwork CDN | When `ARTWORK_CDN_BASE_URL` set, rewrite to `/artwork/{id}/{variant}.webp` |
| HTTP headers | `Cache-Control: private, max-age=<ttl>`; `X-Artwork-Cache-Control` = INF-031 policy |

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-cache.ts`, `catalog-artwork-cdn.ts` |
| Application | `CatalogCache` port; `cachedCatalogRead`; limits loader; use-case wiring |
| Infrastructure | `RedisCatalogCache` over `RedisClient` |
| Presentation | Catalog routes emit private + artwork cache headers |
| Composition | Separate `cacheRedis` client; invalidate from `RefreshSourceCatalog` |

## Out of scope

- Serving artwork bytes from the BFF (CloudFront + S3 from INF-031)
- On-the-fly image resize query params (deferred in INF-031)
- EPG-specific cache keys (same keyspace; dedicated EPG task later)
