import type { CatalogItem } from '../../domain/catalog/catalog-item.js';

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
): CatalogItemPublicView {
  const streams: CatalogStreamPublicView[] = [];
  for (const stream of item.streams) {
    if (stream.protocol === null) {
      continue;
    }
    streams.push({
      sourceId: stream.sourceId,
      protocol: stream.protocol,
      priority: stream.priority,
    });
  }
  return {
    id: item.contentId,
    type: item.type,
    title: item.title,
    synopsis: item.synopsis,
    durationSec: item.durationSec,
    artwork: {
      poster: item.artwork.poster,
      banner: item.artwork.banner,
    },
    genres: [...item.genres],
    streams,
  };
}
