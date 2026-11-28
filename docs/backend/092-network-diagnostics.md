# BE-092: GET /diagnostics/network

- **Status:** Implemented (awaiting review)
- **Refs:** FR-028; ADR-010; BE-006
- **Task:** BE-092

## Goal

Give the client diagnostics screen a cheap round-trip probe. The app records
the time from request send to response receive. The body is only the server
clock so the screen can show latency without a database or catalog call.

## Endpoint

| Method | Path | Auth | Status |
| --- | --- | --- | --- |
| `GET` | `/api/v1/diagnostics/network` | JWT (gateway default) | `200` |

### Response (`NetworkDiagnosticsResponse`)

| Field | Notes |
| --- | --- |
| `serverTimestamp` | ISO-8601 UTC from the server clock (`date-time`) |

`Cache-Control: no-store` so intermediaries do not reuse a previous probe.
No query parameters and no request body. Unknown callers receive `401`
`AUTH_ACCESS_INVALID`.

## Privacy

The response contains no account id, device id, source credentials, or client
address. The handler does not log the request.

## Out of scope

- Client-side RTT math and the diagnostics screen UI (FR-028 client)
- Source reachability (`POST /sources/{id}/test`)
- QoE ingest and Grafana scrape (BE-090 / BE-091)
