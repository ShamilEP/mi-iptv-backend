import type { CatalogItem } from '../../domain/catalog/catalog-item.js';
import { continueWatchingProgressPct } from '../../domain/sync/continue-watching.js';
import type { PlaybackState } from '../../domain/sync/playback-state.js';

/** OpenAPI `ContinueWatchingItem` — progress + catalog metadata for Home. */
export type ContinueWatchingPublicItem = {
  readonly contentId: string;
  readonly type: 'channel' | 'vod_movie' | 'vod_series';
  readonly title: string;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly positionSec: number;
  readonly durationSec: number | null;
  readonly progressPct: number | null;
  readonly sourceId: string | null;
  readonly lastPlayedAt: string;
  readonly syncVersion: number;
};

export function toContinueWatchingPublicItem(
  playback: PlaybackState,
  catalog: CatalogItem,
): ContinueWatchingPublicItem {
  return {
    contentId: playback.contentId,
    type: catalog.type,
    title: catalog.title,
    artwork: {
      poster: catalog.artwork.poster,
      banner: catalog.artwork.banner,
    },
    positionSec: playback.positionSec,
    durationSec: playback.durationSec,
    progressPct: continueWatchingProgressPct(
      playback.positionSec,
      playback.durationSec,
    ),
    sourceId: playback.sourceId,
    lastPlayedAt: playback.updatedAt.toISOString(),
    syncVersion: playback.syncVersion,
  };
}
