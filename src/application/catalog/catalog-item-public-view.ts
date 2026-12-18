import {
  rewriteCatalogArtwork,
  type CatalogArtworkCdnConfig,
} from '../../domain/catalog/catalog-artwork-cdn.js';
import type { CatalogItem } from '../../domain/catalog/catalog-item.js';
import { playableOrderedStreamRefs } from '../../domain/catalog/catalog-stream-mapping.js';

/** OpenAPI `CatalogStreamRef` — never includes stream URIs or credentials. */
export type CatalogStreamPublicView = {
  readonly sourceId: string;
  readonly protocol: 'hls' | 'dash' | 'ts';
  readonly priority: number;
};

/** OpenAPI `CatalogItemDetail`. */
export type CatalogItemPublicView = {
  readonly id: string;
  readonly type: 'channel' | 'vod_movie' | 'vod_series';
  readonly title: string;
  readonly synopsis: string | null;
  readonly durationSec: number | null;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly genres: readonly string[];
  readonly streams: readonly CatalogStreamPublicView[];
};

export function toCatalogItemPublicView(
  item: CatalogItem,
  artworkCdn?: CatalogArtworkCdnConfig,
): CatalogItemPublicView {
  // Playable-only, sorted for source failover (BE-048 / US-04).
  const streams = playableOrderedStreamRefs(item.streams).map((stream) => ({
    sourceId: stream.sourceId,
    protocol: stream.protocol,
    priority: stream.priority,
  }));
  const artwork = artworkCdn
    ? rewriteCatalogArtwork({
        contentId: item.contentId,
        artwork: item.artwork,
        cdn: artworkCdn,
      })
    : {
        poster: item.artwork.poster,
        banner: item.artwork.banner,
      };
  return {
    id: item.contentId,
    type: item.type,
    title: item.title,
    synopsis: item.synopsis,
    durationSec: item.durationSec,
    artwork,
    genres: [...item.genres],
    streams,
  };
}
