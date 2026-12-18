# BE-052: GET /catalog/search

- **Status:** Implemented (awaiting review)
- **Refs:** Backend §2.2; OpenAPI `searchCatalog`; US-07; FR-018
- **Task:** BE-052
- **Date:** 2026-11-29

## Goal

Basic catalog search by title, live channel name, and genre: exact and prefix
matches on folded text, results grouped by content type, with a documented
index strategy for Postgres (Sprint 0 uses the in-memory indexes).

## Behavior

| Piece | Rule |
| --- | --- |
| Auth | JWT required; account from verified claims |
| Query | Required `q` (min 1 after normalize/fold) |
| Match fields | Title (channels + VOD) and genres; case/diacritic-folded |
| Match kinds | **Exact** (`folded === q`) then **prefix** (`folded.startsWith(q)`) |
| Merge | Account-private ∪ shared proprietary; same `contentId` → account wins |
| Grouping | Ordered blocks: `channel` → `vod_movie` → `vod_series`; within a type, exact before prefix, then title |
| Pagination | BE-005 `SEARCH_PAGINATION`: limit default 20 (1–100); optional `cursor` (last `contentId`) |
| Response | `{ items: CatalogItemSummary[], nextCursor }` |

## Index strategy

Aligned with `db/migrations/001_postgres_schema.sql` on `app.catalog_items`:

| Index | MVP role |
| --- | --- |
| `ix_items_title_prefix` (`title_norm text_pattern_ops`) | Exact + prefix on title (`title_norm = $q` / `LIKE $q \|\| '%'`) |
| `ix_items_genres` (GIN `genres`) | Genre membership / prefix via array ops + `norm_text` |
| `ix_items_account_type` / `ix_items_provider_type` | Scope + type grouping (`channel` / movie / series) |
| `ix_items_title_trgm` / `ix_items_tsv` | **Release 1** typo tolerance / full-text — not used for MVP exact+prefix |

Sprint 0 in-memory adapters apply the same match semantics with a cached
title/genre index (BE-054). Search walks exact then prefix and stops after
the requested page instead of sorting every merged row.

When a Postgres adapter lands, search should:

1. Filter by account ∪ shared provider visibility (RLS / scope predicates).
2. Predicate: `title_norm = :q OR title_norm LIKE :q || '%' OR EXISTS genre prefix/exact`.
3. `ORDER BY type_rank, match_rank, title_norm, id` then cursor-page.

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `catalog-search.ts` — parse, match, compare |
| Application | `SearchCatalog`; port `searchChannels` / `searchVod` |
| Infrastructure | In-memory channel + item repository search |
| Presentation | `GET /api/v1/catalog/search` |

## Out of scope

- Fuzzy / trigram / tsvector ranking (Release 1)
- Kid-mode content evaluation (SEC-044 follow-up)
- Postgres catalog search adapter
