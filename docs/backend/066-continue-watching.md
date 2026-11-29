# BE-066 — Continue Watching query

- **Status:** Implemented (in review)
- **Refs:** US-05; FR-003; BE-061; BE-051
- **SQL reference:** `app.v_continue_watching` in `db/migrations/001_postgres_schema.sql`

## Goals

1. Home “Continuar viendo” carousel over profile-scoped `playback_states`.
2. Only **in-progress** rows: `NOT completed`, `position_sec > 0`, not tombstoned.
3. Ordered by **last played** (`updated_at` DESC).
4. Enriched with **catalog metadata** (title, type, artwork).
5. **Consistent across devices** via the same profile-scoped sync store (BE-061 conflict rules).

## Contract

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/sync/continue-watching` | Continue Watching list for `x-profile-id` |

Auth (Sprint 0): `x-account-id` + `x-profile-id` (same as other sync reads).

Optional query: `limit` (default **20**, max **50**).

### Response item

`ContinueWatchingItem`: `contentId`, `type`, `title`, `artwork`, `positionSec`, `durationSec`, `progressPct`, `sourceId`, `lastPlayedAt`, `syncVersion`.

Rows without a merged catalog hit are omitted (INNER JOIN with catalog, matching the SQL view). Indexed catalog rows are treated as available.

## Separation

| Concern | Store / endpoint |
| --- | --- |
| Continue Watching (this task) | `playback_states` → `GET /sync/continue-watching` |
| Raw progress export | `GET /sync/playback-history` (includes completed / zero position) |
| Watch history (privacy) | `watch_history` → `/profiles/{id}/history` (BE-105) |

## Follow-ups

- Extra min-progress / completion-% thresholds: **PRD-014** app settings.
- Episode `parent_id` / season / episode fields when the TS catalog models episodes.
- Postgres adapter can `SELECT … FROM app.v_continue_watching`.
