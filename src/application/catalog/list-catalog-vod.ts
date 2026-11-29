import {
  buildCursorPage,
  CATALOG_PAGINATION,
  parsePaginationQuery,
  type CursorPage,
} from '../../domain/api/pagination.js';
import {
  CatalogVodError,
  parseCatalogVodFilters,
} from '../../domain/catalog/catalog-vod.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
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
 */
export class ListCatalogVod {
  constructor(private readonly catalog: CatalogItemRepository) {}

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
    const result = await this.catalog.listVod({
      accountId,
      filters,
      cursor: page.cursor,
      limit: page.limit,
    });
    return buildCursorPage(
      result.items.map(toCatalogVodPublicView),
      result.nextCursor,
    );
  }
}
