# BE-054: Make large playlists performant

- **Status:** Implemented (awaiting review)
- **Refs:** SRS §22; BE-050; BE-051; BE-052
- **Task:** BE-054
- **Date:** 2026-12-17

## Goal

Home (`GET /catalog/channels`, `GET /catalog/vod`) and Search stay bounded when an account playlist holds tens of thousands of entries: cursor pages, batched source ingest, and title/genre indexes.

## Behavior

| Piece | Rule |
| --- | --- |
| Ingest batch | `CATALOG_INGEST_BATCH_SIZE` (1000) slices per source refresh |
| Source merge | Replace only that source’s stream bindings; sibling sources stay |
| Channel filters | Incoming `group` / `language` / `country` win; a null keeps the previous value. Sibling rows not in this ingest are unchanged |
| Removed rows | Bindings for content ids absent from the new payload are dropped in memory. Postgres must flip `available` instead of `DELETE` (FR-034) |
| Home page | Cached title order. Unfiltered first page seeks the cursor and returns `limit` rows — it does not sort the catalog again |
| Filters | Same title order; non-matches are skipped while filling the page |
| Search | Exact title/genre, then prefix, grouped `channel` → `vod_movie` → `vod_series`. The iterator stops after the page |
| Index cache | Rebuilt on the next read after an account or shared write |

## Postgres indexes

`db/migrations/006_catalog_large_playlist_indexes.sql` (partial, `available = true`):

| Index | Query |
| --- | --- |
| `ix_items_home_account_title` | Home pages: `(account_id, type, title_norm, id)` |
| `ix_items_home_provider_title` | Shared Home pages |
| `ix_items_search_account_title` | Account title exact/prefix (`text_pattern_ops`) |
| `ix_items_channel_group` | Channel Home filtered by `group_title` |
| `ix_streams_source_item` | Incremental ingest prune by source |

Sprint 0 still serves from the in-memory indexes. A later Postgres adapter should page with these indexes and upsert per batch inside one transaction.

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-ingest-batch.ts`, `catalog-search-index.ts` |
| Application | `RefreshSourceCatalog` batch merge; `SearchCatalog` lazy sections |
| Infrastructure | In-memory channel and item repositories |
| Persistence | Migration `006_catalog_large_playlist_indexes.sql` |

## Out of scope

- Postgres catalog repository
- Trigram / tsvector search (Release 1)
- Raising the M3U parser byte cap
