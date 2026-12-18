# BE-049: Catalog refresh jobs and source health

- **Status:** Implemented (awaiting review)
- **Refs:** FR-024, FR-027
- **Task:** BE-049
- **Date:** 2026-11-29

## Goal

Scheduled and on-demand catalog ingest with change detection, plus per-source
availability on `GET /sources`.

## Behavior

| Piece | Rule |
| --- | --- |
| On-demand | `POST /api/v1/sources/{id}/refresh` (optional `{ force: true }`) |
| Scheduled | In-process interval → `RefreshDueSourceCatalogs` for due M3U/Xtream rows |
| Change detection | SHA-256 `contentHash` on the source row; unchanged payload skips index rewrite |
| Account indexes | When hash changes, merge this source in batches (BE-054) into the existing account index (siblings kept) |
| Health | Success → `status: ok`, `itemCount`, `lastIngestedAt`; failure with prior ingest → `status: degraded` (BE-056); first failure → `status: error` + classified reason (catalog kept) |
| Availability | `catalogStatus`: `pending` \| `ready` \| `stale` \| `error` derived for FR-024 |
| Secrets | Responses never include URIs from streams, credentials, or ciphertext |

## Env names (no secrets)

| Name | Default | Role |
| --- | --- | --- |
| `SOURCE_CATALOG_INGEST_INTERVAL_MS` | 6h | Due window for scheduler |
| `SOURCE_CATALOG_STALE_AFTER_MS` | 12h | Stale threshold for `catalogStatus` |
| `SOURCE_CATALOG_REFRESH_BATCH_LIMIT` | 20 | Max sources per scheduler tick |
| `SOURCE_CATALOG_SCHEDULER_INTERVAL_MS` | 6h | In-process timer; `0` disables |

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-content-hash.ts`, `catalog-availability.ts`, `UserSource.contentHash` |
| Application | `RefreshSourceCatalog`, `RefreshDueSourceCatalogs`, extended `SourcePublicView` |
| Infrastructure | `listDueForIngest`, `IntervalSourceCatalogRefreshScheduler` |
| Presentation | `POST /sources/{id}/refresh`, OpenAPI `SourcePublic` + refresh schemas |

## Out of scope

- Postgres `catalog_*` adapter (in-memory replace APIs only)
- Shared proprietary provider ingest job credentials wiring
- Play-time stream URI resolution
