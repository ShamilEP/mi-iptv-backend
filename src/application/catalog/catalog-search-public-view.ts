import {
  rewriteCatalogArtwork,
  type CatalogArtworkCdnConfig,
} from '../../domain/catalog/catalog-artwork-cdn.js';
import type { CatalogSearchHit } from '../../domain/catalog/catalog-search.js';

/** OpenAPI `CatalogItemSummary` for search hits. */
export type CatalogSearchPublicView = {
  readonly id: string;
  readonly type: 'channel' | 'vod_movie' | 'vod_series';
  readonly title: string;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly genres: readonly string[];
};

export function toCatalogSearchPublicView(
  hit: CatalogSearchHit,
  artworkCdn?: CatalogArtworkCdnConfig,
): CatalogSearchPublicView {
  const artwork = artworkCdn
    ? rewriteCatalogArtwork({
        contentId: hit.contentId,
        artwork: hit.artwork,
        cdn: artworkCdn,
      })
    : {
        poster: hit.artwork.poster,
        banner: hit.artwork.banner,
      };
  return {
    id: hit.contentId,
    type: hit.type,
    title: hit.title,
    artwork,
    genres: [...hit.genres],
  };
}
