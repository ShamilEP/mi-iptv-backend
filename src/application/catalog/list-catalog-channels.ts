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
import type { CatalogChannelRepository } from '../ports/catalog-channel-repository.js';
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
 */
export class ListCatalogChannels {
  constructor(private readonly catalog: CatalogChannelRepository) {}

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
    const result = await this.catalog.listChannels({
      accountId,
      filters,
      cursor: page.cursor,
      limit: page.limit,
    });
    return buildCursorPage(
      result.items.map(toCatalogChannelPublicView),
      result.nextCursor,
    );
  }
}
