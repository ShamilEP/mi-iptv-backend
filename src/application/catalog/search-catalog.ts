import {
  buildCursorPage,
  parsePaginationQuery,
  SEARCH_PAGINATION,
  type CursorPage,
} from '../../domain/api/pagination.js';
import {
  CatalogSearchError,
  compareCatalogSearchHits,
  parseCatalogSearchQuery,
  type CatalogSearchHit,
} from '../../domain/catalog/catalog-search.js';
import type { CatalogChannel } from '../../domain/catalog/catalog-channel.js';
import type { CatalogItem } from '../../domain/catalog/catalog-item.js';
import type { CatalogChannelRepository } from '../ports/catalog-channel-repository.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import {
  toCatalogSearchPublicView,
  type CatalogSearchPublicView,
} from './catalog-search-public-view.js';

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

    const [channelRows, vodRows] = await Promise.all([
      this.channels.searchChannels({ accountId, foldedQuery }),
      this.items.searchVod({ accountId, foldedQuery }),
    ]);

    const hits: CatalogSearchHit[] = [
      ...channelRows.map(channelToHit),
      ...vodRows
        .map(vodToHit)
        .filter((hit): hit is CatalogSearchHit => hit !== null),
    ];
    hits.sort((left, right) =>
      compareCatalogSearchHits(left, right, foldedQuery),
    );

    const start = resolveStartIndex(hits, page.cursor);
    const slice = hits.slice(start, start + page.limit);
    const nextCursor =
      start + page.limit < hits.length
        ? (slice[slice.length - 1]?.contentId ?? null)
        : null;

    return buildCursorPage(slice.map(toCatalogSearchPublicView), nextCursor);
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

function resolveStartIndex(
  hits: readonly CatalogSearchHit[],
  cursor: string | null,
): number {
  if (cursor === null) {
    return 0;
  }
  const index = hits.findIndex((hit) => hit.contentId === cursor);
  if (index < 0) {
    throw new CatalogSearchError(
      'cursor does not match a search hit in this result set',
      'CATALOG_CURSOR_INVALID',
    );
  }
  return index + 1;
}
