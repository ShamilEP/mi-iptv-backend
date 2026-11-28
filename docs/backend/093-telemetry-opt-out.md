# BE-093: Honor telemetry opt-out

- **Status:** Implemented (awaiting review)
- **Refs:** NFR-006; Security §6; BE-090; SEC-040
- **Task:** BE-093

## Goal

Respect the client's telemetry consent flag. When consent is disabled, QoE events are not stored.

## Rules

| Client signal | Stored consent for `anonymousSessionId` | Result |
| --- | --- | --- |
| `telemetryOptIn: false` | Set opted out | `202` `{ accepted: 0, skippedOptOut: true }`. Event fields are not parsed or inserted. |
| Flag omitted | Already opted out | Same no-op. Nothing is inserted. |
| Flag omitted | No prior opt-out | Batch is validated and stored (OpenAPI default). |
| `telemetryOptIn: true` | Cleared after a successful insert | Batch is stored. |
| Flag present but not a boolean | Unchanged | `400` `QOE_CONSENT_INVALID`. The batch is not stored. |

Consent is keyed only by the anonymous session id (normalized UUID). The consent store does not keep event payloads, account ids, or email.

A disabled batch is acknowledged even when `events` is missing or invalid, so a client that turned telemetry off does not have to upload metrics to register the opt-out.

## Privacy

Security §6 requires QoE to stay dissociated from personal data. Opt-out memory is a session id set, separate from `QoeEventRepository`. `insertMany` is not called while consent is disabled, so those samples never reach aggregates (`GET /metrics/qoe`).

Sprint 0 memory is in-process (`InMemoryTelemetryConsentRepository`). A restart forgets opt-outs until the client sends `telemetryOptIn: false` again.
