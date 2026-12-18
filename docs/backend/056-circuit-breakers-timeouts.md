# BE-056: Circuit breakers and timeouts for external sources

- **Status:** Implemented (awaiting review)
- **Refs:** Infra §5; SRS §21 (NFR-004 / provider circuit breakers)
- **Task:** BE-056
- **Date:** 2026-12-18

## Goal

Protect the backend from slow or failing M3U, Xtream, and proprietary provider
endpoints, and degrade gracefully to the last cached catalog when refresh fails.

## Behavior

| Piece | Rule |
| --- | --- |
| Per-hop timeout | Existing `SOURCE_HTTP_TIMEOUT_MS` (default 15s) on `SourceHttpClient` |
| Refresh wall clock | Existing refresh/test `withTimeout` using the same timeout budget |
| Circuit breaker | Per-hostname closed → open → half-open around all outbound source HTTP |
| Trip conditions | Transport/timeout errors and HTTP **5xx**; **4xx** does not open |
| Open window | Skip further calls; throw `SOURCE_CIRCUIT_OPEN` |
| Half-open | After `SOURCE_CIRCUIT_OPEN_MS`, allow a probe; success closes, failure re-opens |
| Graceful degrade | Refresh failure with prior `lastIngestedAt` → `status: degraded`; catalog kept |
| First failure | No prior ingest → `status: error` |
| Availability | `degraded` maps to `ready`/`stale` from freshness (not hard `error`) |

## Env names (no secrets)

| Name | Default | Role |
| --- | --- | --- |
| `SOURCE_HTTP_TIMEOUT_MS` | `15000` | Per-hop outbound timeout (BE-041) |
| `SOURCE_CIRCUIT_FAILURE_THRESHOLD` | `5` | Failures before open |
| `SOURCE_CIRCUIT_OPEN_MS` | `60000` | Open duration before half-open probe |
| `SOURCE_CIRCUIT_HALF_OPEN_SUCCESS_THRESHOLD` | `1` | Successes to close from half-open |

## Layers

| Layer | Artifact |
| --- | --- |
| Domain | `source-circuit-breaker.ts`, `SourceCircuitOpenError`, `resolveSourceFailureStatus` |
| Application | port `SourceCircuitBreaker`, env limits, classify + refresh degrade |
| Infrastructure | `InMemorySourceCircuitBreaker`, `CircuitBreakingSourceHttpClient` |
| Composition | `main.ts` wraps `NodeSourceHttpClient` for M3U / Xtream / proprietary |

## Out of scope

- Redis-backed shared breaker state across processes
- Third-party resilience libraries (in-house state machine only)
- Changing client Room/SQLite offline cache (device-side Infra §5 fallback)
