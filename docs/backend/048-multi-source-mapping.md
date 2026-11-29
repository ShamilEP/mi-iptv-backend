# BE-048: Multi-source mapping per channel

- **Status:** Implemented (awaiting review)
- **Refs:** FR-009; US-04
- **Task:** BE-048
- **Date:** 2026-11-29

## Goal

Keep ordered playable stream references on each catalog item (especially live
channels) so clients can switch source when playback fails.

## Behavior

| Piece | Rule |
| --- | --- |
| Identity | Channels that share an EPG / `tvg-id` already collapse in BE-047; each surviving item keeps one `sources[]` row per distinct playable binding |
| Stream refs | Indexed / API rows store `sourceId`, `protocol` (`hls` \| `dash` \| `ts`), `priority` (account source preference), and internal `streamPriority` |
| Order | Ascending `priority`, then `streamPriority`, then `sourceId`, then `protocol` |
| Dedup | Same `sourceId` + `protocol` keeps the better priority pair |
| Scope merge | When the same `contentId` exists in account-private and shared indexes, metadata prefers the account row; stream refs are **unioned** for failover |
| API | `GET /catalog/items/{id}` returns OpenAPI `CatalogStreamRef[]` without URIs or credentials; array order is the failover order |
| Lists | Channel / VOD list endpoints still omit streams |

This mirrors `app.v_item_streams` (`ORDER BY source_priority, stream_priority`)
without requiring the Postgres adapter yet.

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-stream-mapping.ts`; `mergeCatalogItemStreams` on `catalog-item.ts` |
| Application | `toCatalogItemPublicView` re-sorts streams before response |
| Infrastructure | `InMemoryCatalogItemRepository` unions streams on list/get merge |
| Presentation | Existing detail route — no new path |

## Out of scope

- Play-time URI / credential resolution
- Postgres `catalog_streams` adapter
- Catalog refresh / ingest scheduling (BE-049)
