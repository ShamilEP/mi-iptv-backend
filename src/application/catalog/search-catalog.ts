import {
  buildCursorPage,
  parsePaginationQuery,
  SEARCH_PAGINATION,
  type CursorPage,
} from '../../domain/api/pagination.js';
import type { CatalogChannel } from '../../domain/catalog/catalog-channel.js';
import type { CatalogItem } from '../../domain/catalog/catalog-item.js';
import {
  CatalogSearchError,
  parseCatalogSearchQuery,
  type CatalogSearchHit,
} from '../../domain/catalog/catalog-search.js';
import type { CatalogChannelRepository } from '../ports/catalog-channel-repository.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import {
  toCatalogSearchPublicView,
  type CatalogSearchPublicView,
} from './catalog-search-public-view.js';
import { pageOrderedSections } from './page-ordered-sections.js';

export type SearchCatalogInput = {
  readonly accountId: string;
  readonly q?: unknown;
  readonly cursor?: unknown;
  readonly limit?: unknown;
};

/**
 * GET /api/v1/catalog/search — title / channel / genre exact+prefix (BE-052).
 */
export class SearchCatalog {
  constructor(
    private readonly channels: CatalogChannelRepository,
    private readonly items: CatalogItemRepository,
  ) {}

  async execute(
    input: SearchCatalogInput,
  ): Promise<CursorPage<CatalogSearchPublicView>> {
    const accountId = input.accountId.trim();
    if (accountId.length === 0) {
      throw new CatalogSearchError(
        'accountId is required',
        'CATALOG_ACCOUNT_REQUIRED',
      );
    }
    const foldedQuery = parseCatalogSearchQuery(input.q);
    const page = parsePaginationQuery(
      { cursor: input.cursor, limit: input.limit },
      SEARCH_PAGINATION,
    );

    const ordered = pageOrderedSections({
      sections: [
        mapSection(
          this.channels.iterateSearchChannels({ accountId, foldedQuery }),
          channelToHit,
        ),
        mapVod(
          this.items.iterateSearchVod({
            accountId,
            foldedQuery,
            type: 'vod_movie',
          }),
        ),
        mapVod(
          this.items.iterateSearchVod({
            accountId,
            foldedQuery,
            type: 'vod_series',
          }),
        ),
      ],
      cursor: page.cursor,
      limit: page.limit,
      contentId: (hit) => hit.contentId,
      invalidCursor: () =>
        new CatalogSearchError(
          'cursor does not match a search hit in this result set',
          'CATALOG_CURSOR_INVALID',
        ),
    });

    return buildCursorPage(
      ordered.items.map(toCatalogSearchPublicView),
      ordered.nextCursor,
    );
  }
}

function channelToHit(channel: CatalogChannel): CatalogSearchHit {
  return {
    contentId: channel.contentId,
    type: 'channel',
    title: channel.title,
    artwork: channel.artwork,
    genres: channel.genres,
  };
}

function vodToHit(item: CatalogItem): CatalogSearchHit | null {
  if (item.type !== 'vod_movie' && item.type !== 'vod_series') {
    return null;
  }
  return {
    contentId: item.contentId,
    type: item.type,
    title: item.title,
    artwork: item.artwork,
    genres: item.genres,
  };
}

function* mapSection(
  source: Iterable<CatalogChannel>,
  map: (value: CatalogChannel) => CatalogSearchHit,
): Generator<CatalogSearchHit> {
  for (const value of source) {
    yield map(value);
  }
}

function* mapVod(source: Iterable<CatalogItem>): Generator<CatalogSearchHit> {
  for (const item of source) {
    const hit = vodToHit(item);
    if (hit !== null) {
      yield hit;
    }
  }
}
