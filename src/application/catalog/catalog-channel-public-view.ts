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
): CatalogChannelPublicView {
  return {
    id: channel.contentId,
    type: 'channel',
    title: channel.title,
    artwork: {
      poster: channel.artwork.poster,
      banner: channel.artwork.banner,
    },
    genres: [...channel.genres],
  };
}
