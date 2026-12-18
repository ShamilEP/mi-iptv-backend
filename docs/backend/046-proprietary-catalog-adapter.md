# BE-046: Proprietary catalog adapter

- **Status:** Implemented (awaiting review)
- **Refs:** FR-038; SRS §16; PRD-002
- **Task:** BE-046
- **Date:** 2026-11-28

## Goal

Talk to the Mi IPTV proprietary catalog provider: authenticate, walk paginated
collections, honor rate limits, and refuse any API version other than the
frozen contract. No live provider environment exists (PRD-002), so this adapter
is contract-tested against an in-memory mock of that contract.

Canonical normalization into `contentId` / `sources[]` is BE-047.

## Frozen mock contract (v1)

| Piece | Rule |
| --- | --- |
| Version | Path prefix `/v1` and JSON `apiVersion: "1"` |
| Accept | `application/vnd.mi-iptv.catalog.v1+json` |
| Auth | `Authorization: Bearer <access token>` (header only; never in the URL or logs) |
| Pagination | `page` (1-based) and `pageSize` (1..200) |
| Rate limit | `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `Retry-After` on 429 |
| Redirects | Not followed (the bearer token must not be sent to another host) |

### Endpoints

| Method and path | 200 body |
| --- | --- |
| `GET /v1/session` | `{ apiVersion, authenticated, subject, expiresAt }` |
| `GET /v1/channels` | Page envelope of channel items |
| `GET /v1/movies` | Page envelope of movie items |
| `GET /v1/series` | Page envelope of series items |

Page envelope: `{ apiVersion, page, pageSize, total, hasMore, items }`.

Channel item: `id`, `name`, `number`, `logoUrl`, `group`, `genres`, `streamUrl`, `protocol` (`hls` \| `dash` \| `ts`).

Movie item: `id`, `title`, `synopsis`, `posterUrl`, `bannerUrl`, `genres`, `year`, `durationSeconds`, `streamUrl`, `protocol`.

Series item: `id`, `title`, `synopsis`, `posterUrl`, `bannerUrl`, `genres`, `year`.

### Errors

| Signal | Client code |
| --- | --- |
| Missing token, HTTP 401/403, `authenticated !== true` | `PROPRIETARY_AUTH_FAILED` |
| HTTP 429, or `X-RateLimit-Remaining: 0` before the next page | `PROPRIETARY_RATE_LIMITED` (`retryAfterSeconds`) |
| HTTP 406 or `apiVersion` other than `1` | `PROPRIETARY_VERSION_UNSUPPORTED` |
| More than `maxPages` pages | `PROPRIETARY_PAGINATION_LIMIT` |
| Redirect (3xx) | `PROPRIETARY_HTTP_FAILED` (single hop) |

Unauthenticated and unsupported-version responses do not consume the mock rate limit. Authenticated calls do. The client walks session, then channels, movies, and series **sequentially** so a exhausted quota stops the next request.

## Design

| Piece | Role |
| --- | --- |
| `buildProprietaryCatalogUrl` | Versioned URL builder; rejects userinfo in the base URL |
| `HttpProprietaryCatalogClient` | One-hop client via `ValidateSourceUrl` + `SourceHttpClient` |
| `FetchProprietaryCatalog` | Application entry |
| `MockProprietaryCatalogApi` | Contract mock used by tests |

Outbound calls use the same SSRF guard as user-supplied sources (BE-041). Optional request headers on `SourceHttpClient` cannot override `Host` or `Connection`.

Operator credentials are arguments (`baseUrl`, `accessToken`). Suggested env **names** for a later ingest task: `PROPRIETARY_CATALOG_BASE_URL`, `PROPRIETARY_CATALOG_ACCESS_TOKEN`. This task does not read them.

## Out of scope

- Mapping into the canonical content model (BE-047)
- Persisting catalog rows
- `POST /sources/{id}/test` for `proprietary` (still `SOURCE_NOT_TESTABLE`)

Circuit breakers for this client are covered by BE-056 (`CircuitBreakingSourceHttpClient`).
