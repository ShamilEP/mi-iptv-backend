import {
  rewriteCatalogArtwork,
  type CatalogArtworkCdnConfig,
} from '../../domain/catalog/catalog-artwork-cdn.js';
import type { CatalogChannel } from '../../domain/catalog/catalog-channel.js';

/** OpenAPI `CatalogItemSummary` for live channels. */
export type CatalogChannelPublicView = {
  readonly id: string;
  readonly type: 'channel';
  readonly title: string;
  readonly artwork: {
    readonly poster: string | null;
    readonly banner: string | null;
  };
  readonly genres: readonly string[];
};

export function toCatalogChannelPublicView(
  channel: CatalogChannel,
  artworkCdn?: CatalogArtworkCdnConfig,
): CatalogChannelPublicView {
  const artwork = artworkCdn
    ? rewriteCatalogArtwork({
        contentId: channel.contentId,
        artwork: channel.artwork,
        cdn: artworkCdn,
      })
    : {
        poster: channel.artwork.poster,
        banner: channel.artwork.banner,
      };
  return {
    id: channel.contentId,
    type: 'channel',
    title: channel.title,
    artwork,
    genres: [...channel.genres],
  };
}
