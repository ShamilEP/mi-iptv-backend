import type {
  CanonicalContentType,
  CatalogSourceRef,
} from './canonical-content.js';
import {
  collectDraft,
  createCanonicalDraft,
  type CanonicalDraft,
  type CatalogMapResult,
} from './canonical-draft.js';
import { foldIdentityText } from './canonical-identity.js';
import type { M3uEntry } from './m3u-entry.js';

const SERIES_GROUP = /(?:^| )(?:series|serie|seasons?)(?: |$)/;
const MOVIE_GROUP = /(?:^| )(?:movies?|vod|films?|peliculas?|cine)(?: |$)/;

/**
 * M3U rows are channels unless the group title says movie/series,
 * or a positive EXTINF duration marks a VOD asset.
 */
export function mapM3uEntries(
  ref: CatalogSourceRef,
  entries: readonly M3uEntry[],
): CatalogMapResult {
  const drafts: CanonicalDraft[] = [];
  let skippedCount = 0;
  for (const entry of entries) {
    const type = m3uContentType(entry);
    const tvgId = blankToNull(entry.tvgId);
    const providerItemId = tvgId ?? entry.streamUri;
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type,
        title: blankToNull(entry.tvgName) ?? entry.title,
        epgId: type === 'channel' ? tvgId : null,
        genres: entry.groupTitle === null ? [] : [entry.groupTitle],
        poster: entry.tvgLogo,
        providerItemId,
        group: type === 'channel' ? entry.groupTitle : null,
        durationSec:
          type === 'channel'
            ? null
            : entry.durationSec !== null && entry.durationSec > 0
              ? entry.durationSec
              : null,
        source: {
          sourceId: ref.sourceId,
          kind: ref.kind,
          streamUri: entry.streamUri,
          protocol: null,
          priority: ref.priority,
        },
      }),
    );
  }
  return { drafts, skippedCount };
}

function blankToNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function m3uContentType(entry: M3uEntry): CanonicalContentType {
  const group = foldIdentityText(entry.groupTitle ?? '');
  if (SERIES_GROUP.test(group)) {
    return 'vod_series';
  }
  if (MOVIE_GROUP.test(group)) {
    return 'vod_movie';
  }
  if (entry.durationSec !== null && entry.durationSec > 0) {
    return 'vod_movie';
  }
  return 'channel';
}
