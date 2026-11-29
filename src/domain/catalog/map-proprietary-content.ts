import type { CatalogSourceRef } from './canonical-content.js';
import {
  collectDraft,
  createCanonicalDraft,
  type CanonicalDraft,
  type CatalogMapResult,
} from './canonical-draft.js';
import type { ProprietaryCatalogSnapshot } from './proprietary-catalog.js';

export function mapProprietaryCatalog(
  ref: CatalogSourceRef,
  catalog: ProprietaryCatalogSnapshot,
): CatalogMapResult {
  const drafts: CanonicalDraft[] = [];
  let skippedCount = 0;

  for (const channel of catalog.channels) {
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'channel',
        title: channel.name,
        genres: channel.genres,
        poster: channel.logoUrl,
        providerItemId: channel.id,
        protocolHint: channel.protocol,
        group: channel.group,
        source: source(ref, channel.streamUrl),
      }),
    );
  }

  for (const movie of catalog.movies) {
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'vod_movie',
        title: movie.title,
        year: movie.year,
        genres: movie.genres,
        poster: movie.posterUrl,
        banner: movie.bannerUrl,
        providerItemId: movie.id,
        protocolHint: movie.protocol,
        synopsis: movie.synopsis,
        durationSec: movie.durationSeconds,
        source: source(ref, movie.streamUrl),
      }),
    );
  }

  for (const series of catalog.series) {
    skippedCount += collectDraft(
      drafts,
      createCanonicalDraft({
        type: 'vod_series',
        title: series.title,
        year: series.year,
        genres: series.genres,
        poster: series.posterUrl,
        banner: series.bannerUrl,
        providerItemId: series.id,
        synopsis: series.synopsis,
        source: source(ref, null),
      }),
    );
  }

  return { drafts, skippedCount };
}

function source(
  ref: CatalogSourceRef,
  streamUri: string | null,
): CanonicalDraft['source'] {
  return {
    sourceId: ref.sourceId,
    kind: ref.kind,
    streamUri,
    protocol: null,
    priority: ref.priority,
  };
}
