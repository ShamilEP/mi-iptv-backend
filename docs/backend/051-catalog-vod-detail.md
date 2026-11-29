# BE-051: GET /catalog/vod and content detail

- **Status:** Implemented (awaiting review)
- **Refs:** FR-004, FR-012; OpenAPI `listCatalogVod`, `getCatalogItem`; ADR-010
- **Task:** BE-051
- **Date:** 2026-11-28

## Goal

Return VOD home rows filtered by type, source, and genre, plus a content-detail
endpoint with synopsis, artwork, duration, and stream metadata (no clear source
credentials or stream URIs).

## Behavior

### `GET /api/v1/catalog/vod`

| Piece | Rule |
| --- | --- |
| Auth | JWT required; account from verified claims |
| Merge | Account-private index ∪ all shared provider indexes; same `contentId` → account wins |
| Types | Only `vod_movie` and `vod_series` (channels excluded) |
| Filters | Optional `type` (`vod_movie` \| `vod_series`), case-insensitive `genre`, exact `sourceId` |
| Pagination | BE-005 catalog defaults: limit 50 (1–200); cursor is previous page’s last `contentId` |
| Response | `{ items: CatalogItemSummary[], nextCursor }` |
| Sort | Folded title, then `contentId` |

### `GET /api/v1/catalog/items/{id}`

| Piece | Rule |
| --- | --- |
| Auth | JWT required |
| Lookup | Merged account + shared indexes; account wins on clash |
| Response | `CatalogItemDetail`: id, type, title, synopsis, durationSec, artwork, genres, streams |
| Streams | `sourceId`, `protocol`, `priority` only when protocol is `hls` \| `dash` \| `ts`; ordered for failover (BE-048). Same `contentId` across account/shared unions stream refs |
| Missing | `404` / `CATALOG_ITEM_NOT_FOUND` |

Canonical content now carries `synopsis` and `durationSec` (from proprietary
payloads and positive M3U EXTINF durations). Stream URIs stay off the index and
off the detail response.

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-vod.ts`, `catalog-item.ts`; canonical synopsis / duration |
| Application | `ListCatalogVod`, `GetCatalogItem`; `CatalogItemRepository` port |
| Infrastructure | `InMemoryCatalogItemRepository` (Sprint 0) |
| Presentation | `GET /api/v1/catalog/vod`, `GET /api/v1/catalog/items/{id}` |

## Out of scope

- Live fetch on each GET
- Catalog search (BE-052)
- Episode expansion
- Postgres `catalog_items` adapter
