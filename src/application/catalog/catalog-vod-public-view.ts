import {
  rewriteCatalogArtwork,
  type CatalogArtworkCdnConfig,
} from '../../domain/catalog/catalog-artwork-cdn.js';
import type { CatalogVodItem } from '../../domain/catalog/catalog-vod.js';

/** OpenAPI `CatalogItemSummary` for VOD home rows. */
export type CatalogVodPublicView = {
  readonly id: string;
  readonly type: 'vod_movie' | 'vod_series';
  readonly title: string;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly genres: readonly string[];
};

export function toCatalogVodPublicView(
  item: CatalogVodItem,
  artworkCdn?: CatalogArtworkCdnConfig,
): CatalogVodPublicView {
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
    artwork,
    genres: [...item.genres],
  };
}
