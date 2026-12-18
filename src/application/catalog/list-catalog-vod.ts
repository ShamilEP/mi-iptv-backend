import {
  buildCursorPage,
  CATALOG_PAGINATION,
  parsePaginationQuery,
  type CursorPage,
} from '../../domain/api/pagination.js';
import type { CatalogArtworkCdnConfig } from '../../domain/catalog/catalog-artwork-cdn.js';
import { DEFAULT_CATALOG_CACHE_TTL_SECONDS } from '../../domain/catalog/catalog-cache.js';
import {
  CatalogVodError,
  parseCatalogVodFilters,
} from '../../domain/catalog/catalog-vod.js';
import type { CatalogCache } from '../ports/catalog-cache.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import { cachedCatalogRead } from './cached-catalog-read.js';
import {
  toCatalogVodPublicView,
  type CatalogVodPublicView,
} from './catalog-vod-public-view.js';

export type ListCatalogVodInput = {
  readonly accountId: string;
  readonly type?: unknown;
  readonly genre?: unknown;
  readonly sourceId?: unknown;
  readonly cursor?: unknown;
  readonly limit?: unknown;
};

/**
 * GET /api/v1/catalog/vod — merged VOD home rows by type / source / genre (BE-051).
 * Redis page cache with TTL when a CatalogCache is wired (BE-053).
 */
export class ListCatalogVod {
  constructor(
    private readonly catalog: CatalogItemRepository,
    private readonly cache: CatalogCache | null = null,
    private readonly cacheTtlSeconds: number = DEFAULT_CATALOG_CACHE_TTL_SECONDS,
    private readonly artworkCdn: CatalogArtworkCdnConfig | null = null,
  ) {}

  async execute(
    input: ListCatalogVodInput,
  ): Promise<CursorPage<CatalogVodPublicView>> {
    const accountId = input.accountId.trim();
    if (accountId.length === 0) {
      throw new CatalogVodError(
        'accountId is required',
        'CATALOG_ACCOUNT_REQUIRED',
      );
    }
    const filters = parseCatalogVodFilters({
      type: input.type,
      genre: input.genre,
      sourceId: input.sourceId,
    });
    const page = parsePaginationQuery(
      { cursor: input.cursor, limit: input.limit },
      CATALOG_PAGINATION,
    );

    const load = async (): Promise<CursorPage<CatalogVodPublicView>> => {
      const result = await this.catalog.listVod({
        accountId,
        filters,
        cursor: page.cursor,
        limit: page.limit,
      });
      return buildCursorPage(
        result.items.map((item) =>
          toCatalogVodPublicView(item, this.artworkCdn ?? undefined),
        ),
        result.nextCursor,
      );
    };

    if (this.cache === null) {
      return load();
    }
    return cachedCatalogRead({
      cache: this.cache,
      scope: 'vod',
      accountId,
      query: {
        type: filters.type,
        genre: filters.genre,
        sourceId: filters.sourceId,
        cursor: page.cursor,
        limit: page.limit,
      },
      ttlSeconds: this.cacheTtlSeconds,
      load,
    });
  }
}
