# BE-121 — Integration tests against Postgres and Redis

- **Status:** Implemented
- **Refs:** SRS §22; BE-010; `db/migrations`

## What CI runs

The `integration` job in `.github/workflows/pr-validation.yml` starts `postgres:16` and `redis:7`, applies `npm run db:migrate`, then runs `npm run test:integration`.

`tests/integration/core-endpoints-be121.test.ts` skips unless `DATABASE_URL` and `REDIS_URL` are set, so `npm test` stays container-free.

## Endpoints covered

| Area | HTTP | Persistence checked |
| --- | --- | --- |
| Auth | `POST /api/v1/auth/register`, `/login`, `/refresh`, `/logout` | `app.accounts` Argon2id hash, `app.profiles`, `app.refresh_tokens` revoke, Redis `rl:register:ip:*` and `jwt:deny:{jti}` |
| Sources | `POST` and `GET /api/v1/sources` | `credentials_encrypted` and `uri_enc` are ciphertext; the API body does not contain the password |
| Sync | `POST /api/v1/sync/playback-state`, `GET /api/v1/sync/playback-history` | `app.playback_states.position_sec` |
| Devices | `POST /api/v1/devices/register`, `GET /api/v1/devices` | `app.devices` row for the TV |

The test boots the real route modules on `Pg*` repositories and `ioredis`. `src/main.ts` still selects in-memory repositories when the process starts; switching that composition root is a follow-up.

## Schema notes the adapters honor

- Refresh tokens reference `app.devices`. Register/login insert an `auth-session` companion row when the client device id is not registered yet. `deviceId` must be a UUID.
- M3U/Xtream rows store the playlist URL as AES-256-GCM `uri_enc` (`{ token: uri }`). `uri_ref` remains the non-secret UI copy.
- Playback `content_id` must already exist in `app.catalog_items`. The integration test seeds that row.
