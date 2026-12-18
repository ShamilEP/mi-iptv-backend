# BE-007: DB migration tooling and seed data

- **Status:** Accepted (Sprint 0)
- **Refs:** NFR-014; BE-002; INF-020; INF-024 (later pipeline hardening)
- **Task:** BE-007
- **Date:** 2026-11-11

## Goal

Provide **versioned, backward-compatible** SQL migrations that can run from **CI**, plus **seed data for DEV and QA** (never PROD by default).

## Design

| Concern | Choice |
| --- | --- |
| Format | Numbered SQL files under `db/migrations/` (`NNN_description.sql`) |
| Ledger | `public.schema_migrations` (version + checksum + applied_at) |
| Runner | `scripts/db-migrate.ts` / `migrate-cli` via approved **`pg`** + `DATABASE_URL` |
| Seeds | `db/seeds/{dev,qa}/*.sql` via `scripts/db-seed.ts` |
| CI | PR job `migrations` — Postgres 16 service, migrate, then seed DEV + QA |
| Deploy | INF-024 migrate-before-deploy (ECS one-off) before ECS service update |
| Compatibility | Forward-only expand/contract; no destructive drops in the same release as the app that still needs the column |

### Why `pg`

In-process SQL uses approved **`pg`** behind `RelationalDatabase` / `PgPoolRelationalDatabase` — see `docs/dev/proposed-packages-BE-007.md`. The same client applies migrations in PR CI and in ECS migrate tasks (no `psql` required in the API image).

### Backward compatibility

1. Prefer additive migrations (`ADD COLUMN … NULL`, new tables/indexes).
2. Do not `DROP` / rename in the same deploy that still runs old app code (expand → migrate app → contract).
3. Re-applying an already-recorded version is a no-op; checksum mismatch fails the run.

### Commands

```bash
# Requires psql on PATH and DATABASE_URL (never commit real URLs).
npm run db:migrate
APP_ENV=dev npm run db:seed
APP_ENV=qa npm run db:seed
```

### Seeds

| Env | Purpose |
| --- | --- |
| `dev` | Internal smoke account + default profile |
| `qa` | Contract-test account + default profile |
| `prod` | **Refused** by `db:seed` unless `ALLOW_PROD_SEED=1` (not used in Sprint 0) |

Seeds are idempotent (`ON CONFLICT DO NOTHING`) and use placeholder password hashes (not real login material until BE-021).

### Relation to BE-010 / INF-024

- `001_postgres_schema.sql` is the current baseline SQL; **BE-010** finalized §5.1 core tables (`user_sources.credentials_encrypted`, etc.) — see `docs/backend/010-core-schema.md`.
- `002_constraints_indexes_timestamps.sql` (**BE-012**) adds unique-email guard, FK polish, `updated_at`/`sync_version` delta indexes, and server-forced timestamps — see `docs/backend/012-constraints-indexes-timestamps.md`.
- `003_missing_srs_tables.sql` (**BE-011**) adds favorites.`type`, `profile_settings`, and `sync_log` view — see `docs/backend/011-missing-srs-tables.md`.
- `005_watch_history.sql` (**BE-105**) adds `app.watch_history` + `profiles.history_enabled` — see `docs/backend/105-watch-history.md`.
- `006_catalog_large_playlist_indexes.sql` (**BE-054**) adds Home/Search partial indexes — see `docs/backend/054-large-playlists.md`.
- **INF-024** — migrate-before-deploy + rollback notes: `docs/infra/024-db-migrations-pipeline.md`.

## Verification checklist (DoD)

- [x] Versioned migrations with ledger + checksum
- [x] Backward-compatible policy documented
- [x] Runnable from CI (`migrations` job on PR validation)
- [x] Seed data for DEV and QA
