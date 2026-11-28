# BE-090: POST /diagnostics/qoe ingestion

- **Status:** Implemented (awaiting review)
- **Refs:** FR-029; Infra §4.2; SEC-040; ADR-010; BE-006
- **Task:** BE-090

## Goal

Accept batched QoE samples so dashboards can track TTFF, rebuffers, and stream
errors by source provider — with anonymous session ids only.

## Endpoint

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| `POST` | `/api/v1/diagnostics/qoe` | JWT (gateway default) | `202` |

### Body (`IngestQoeRequest`)

| Field | Required | Notes |
| --- | --- | --- |
| `anonymousSessionId` | yes | UUID (maps to `telemetry.qoe_events.session_id`) |
| `events` | yes | 1–100 `QoeEvent` items |
| `telemetryOptIn` | no | Consent flag. `false` discards the batch and remembers the opt-out (BE-093). |
| `appVersion` | no | batch-level |
| `deviceModel` | no | batch-level |
| `network` | no | batch-level label (`wifi`, `ethernet`, `cellular`, …); not an IP |

### `QoeEvent`

| Field | Required |
| --- | --- |
| `sourceProvider` | yes |
| `timeToFirstFrameMs` | no (≥ 0) |
| `rebufferEventsCount` | no (≥ 0) |
| `rebufferDurationMs` | no (≥ 0) |
| `streamErrorsCount` | no (≥ 0) |

Unknown properties rejected. Infra snake_case names map to these camelCase fields.

## Privacy

- Persist/log **only** anonymous session id + metrics + optional app/device labels
- **Never** store `accountId`, email, push tokens, or source credentials
- JWT authenticates the caller for abuse control / rate limits; account id is not written

## Persistence

Sprint 0: `InMemoryQoeEventRepository`. Postgres `telemetry.qoe_events` adapter is follow-up (insert-only role already in schema).

## Out of scope

- Hourly rollup / Grafana scrape (implemented in BE-091: `GET /metrics/qoe`)
- Remembered session opt-out is BE-093 (`docs/backend/093-telemetry-opt-out.md`)
- `GET /diagnostics/network` (BE-092)
