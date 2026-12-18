import {
  buildCursorPage,
  CATALOG_PAGINATION,
  parsePaginationQuery,
  type CursorPage,
} from '../../domain/api/pagination.js';
import {
  CatalogChannelError,
  parseCatalogChannelFilters,
} from '../../domain/catalog/catalog-channel.js';
import type { CatalogArtworkCdnConfig } from '../../domain/catalog/catalog-artwork-cdn.js';
import { DEFAULT_CATALOG_CACHE_TTL_SECONDS } from '../../domain/catalog/catalog-cache.js';
import type { CatalogCache } from '../ports/catalog-cache.js';
import type { CatalogChannelRepository } from '../ports/catalog-channel-repository.js';
import { cachedCatalogRead } from './cached-catalog-read.js';
import {
  toCatalogChannelPublicView,
  type CatalogChannelPublicView,
} from './catalog-channel-public-view.js';

export type ListCatalogChannelsInput = {
  readonly accountId: string;
  readonly group?: unknown;
  readonly language?: unknown;
  readonly country?: unknown;
  readonly cursor?: unknown;
  readonly limit?: unknown;
};

/**
 * GET /api/v1/catalog/channels — merged normalized live channels (BE-050).
 * Redis page cache with TTL when a CatalogCache is wired (BE-053).
 */
export class ListCatalogChannels {
  constructor(
    private readonly catalog: CatalogChannelRepository,
    private readonly cache: CatalogCache | null = null,
    private readonly cacheTtlSeconds: number = DEFAULT_CATALOG_CACHE_TTL_SECONDS,
    private readonly artworkCdn: CatalogArtworkCdnConfig | null = null,
  ) {}

  async execute(
    input: ListCatalogChannelsInput,
  ): Promise<CursorPage<CatalogChannelPublicView>> {
    const accountId = input.accountId.trim();
    if (accountId.length === 0) {
      throw new CatalogChannelError(
        'accountId is required',
        'CATALOG_ACCOUNT_REQUIRED',
      );
    }
    const filters = parseCatalogChannelFilters({
      group: input.group,
      language: input.language,
      country: input.country,
    });
    const page = parsePaginationQuery(
      { cursor: input.cursor, limit: input.limit },
      CATALOG_PAGINATION,
    );

    const load = async (): Promise<CursorPage<CatalogChannelPublicView>> => {
      const result = await this.catalog.listChannels({
        accountId,
        filters,
        cursor: page.cursor,
        limit: page.limit,
      });
      return buildCursorPage(
        result.items.map((channel) =>
          toCatalogChannelPublicView(channel, this.artworkCdn ?? undefined),
        ),
        result.nextCursor,
      );
    };

    if (this.cache === null) {
      return load();
    }
    return cachedCatalogRead({
      cache: this.cache,
      scope: 'channels',
      accountId,
      query: {
        group: filters.group,
        language: filters.language,
        country: filters.country,
        cursor: page.cursor,
        limit: page.limit,
      },
      ttlSeconds: this.cacheTtlSeconds,
      load,
    });
  }
}
