# BE-047: Canonical content model and normalizers

- **Status:** Implemented (awaiting review)
- **Refs:** Backend §4; FR-038
- **Task:** BE-047
- **Date:** 2026-11-28

## Goal

Map M3U, Xtream, and proprietary catalog rows onto one internal content model:
`contentId`, `type` (`channel | vod_movie | vod_series`), `title`, `artwork`,
`genres`, and `sources[]`. Identity is stable across re-ingest, and rows that
share an identity collapse into one item.

## Model

| Field | Rule |
| --- | --- |
| `contentId` | UUID from SHA-256 of `mi-iptv:canonical:v1:` + identity key (version nibble 5) |
| `type` | `channel`, `vod_movie`, or `vod_series` |
| `title` | Display text. The preferred source (lowest `priority`, then `sourceId`) wins |
| `artwork.poster` / `banner` | `http`/`https` only; otherwise null. Preferred source wins; gaps are filled |
| `genres` | Display labels, case-insensitive unique, cap 32 |
| `group` / `language` / `country` | Channel filters (BE-050). VOD rows keep these null. Preferred source wins; later rows fill gaps |
| `synopsis` / `durationSec` | Content detail (BE-051). Proprietary movies/series supply synopsis; movies also supply duration. Positive M3U EXTINF duration maps for VOD. Preferred source wins; later rows fill gaps |
| `sources[]` | `sourceId`, `kind`, `streamUri`, `protocol` (`hls \| dash \| ts \| null`), `priority` |

`streamUri` is null for Xtream and proprietary series containers (episode URLs are
out of scope). `protocol` is null for containers that are not hls, dash, or ts
(for example `.mp4`), unless the proprietary payload names a protocol.

Rows with an empty title, an empty provider id, or a channel/movie with no
playable URI are skipped (`skippedCount`). `javascript:`, `file:`, and `data:`
stream URIs are not playable.

## Identity and de-duplication

| Item | Identity key |
| --- | --- |
| Channel with EPG / `tvg-id` | `channel:epg:{lowercase id}` — merges across sources |
| Channel without an EPG id | `channel:source:{sourceId}:{providerItemId}` — not merged on title |
| Movie or series with a year | `{type}:title:{folded title}:{year}` |
| Movie or series without a year | `{type}:title:{folded title}` |

Folded titles are NFKD, case-folded, and punctuation-stripped (`Amélie` = `Amelie`).
A title that has no year does not merge into a different year of the same name.
Same source + same stream URI + same protocol keeps a single `sources[]` entry.
Different URIs for the same identity stay as separate source rows, ordered by
priority.

M3U provider item id is `tvg-id` when present, otherwise the stream URI.
Xtream ids are `streamId` / `seriesId`. Proprietary ids are the provider `id`.

### M3U type

Group title (folded) wins: series/serie/season → `vod_series`; movie/vod/film/
pelicula/cine → `vod_movie`. Otherwise a positive EXTINF duration is
`vod_movie`. Everything else is `channel`.

Xtream live, VOD, and series lists map to those three types. Category name is
the genre (and live `group`). Proprietary channels, movies, and series map
directly; proprietary `group` becomes channel `group`; movie and series years
come from the payload. M3U `group-title` is both a genre label and channel
`group` for live rows.

## Entry point

`NormalizeCanonicalCatalog.execute` accepts one or more source payloads and
returns the de-duplicated list. It does not fetch or persist.

`streamUri` may contain source credentials (Xtream path passwords). Callers
must not log it.

## Out of scope

- Persisting catalog rows
- Episode expansion (`get_series_info`)
- Ingest scheduling and `POST /sources/{id}/test`
