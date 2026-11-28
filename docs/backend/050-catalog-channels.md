# BE-050: GET /catalog/channels

- **Status:** Implemented (awaiting review)
- **Refs:** Backend §2.2; OpenAPI `listCatalogChannels`
- **Task:** BE-050
- **Date:** 2026-11-28

## Goal

Return a normalized live-channel page for an account: merge private user-source
rows with the shared proprietary catalog, support `group` / `language` /
`country` filters, and paginate with `cursor` + `limit` (`CatalogListResponse`).

## Behavior

| Piece | Rule |
| --- | --- |
| Auth | JWT required; account from verified claims |
| Merge | Account-private index ∪ all shared provider indexes; same `contentId` → account wins |
| Filters | Optional exact match (case-insensitive fold) on `group`, `language`, `country` |
| Pagination | BE-005 catalog defaults: limit 50 (1–200); cursor is the previous page’s last `contentId` |
| Response | `{ items: CatalogItemSummary[], nextCursor }`; summary has `id`, `type: channel`, `title`, `artwork`, `genres` |
| Sort | Folded title, then `contentId` |

Filter metadata lives on the channel index (`group` from M3U group-title /
proprietary `group` / Xtream live category). `language` and `country` are
stored when present (schema columns); playlist formats do not always supply
them, so filters simply exclude rows with a null field.

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-channel.ts`; canonical `group` / `language` / `country` on channels |
| Application | `ListCatalogChannels`; `CatalogChannelRepository` port |
| Infrastructure | `InMemoryCatalogChannelRepository` (Sprint 0) |
| Presentation | `GET /api/v1/catalog/channels` |

Ingest/refresh (BE-049) is expected to call `replaceAccountChannels` /
`replaceSharedChannels` after `NormalizeCanonicalCatalog`. This task only
implements the read path and the in-memory index.

## Out of scope

- Live fetch on each GET
- VOD / search / content detail (BE-051+)
- Postgres `catalog_items` adapter
