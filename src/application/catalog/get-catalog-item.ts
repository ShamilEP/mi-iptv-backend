import type { CatalogArtworkCdnConfig } from '../../domain/catalog/catalog-artwork-cdn.js';
import { DEFAULT_CATALOG_CACHE_TTL_SECONDS } from '../../domain/catalog/catalog-cache.js';
import {
  CatalogItemError,
  parseCatalogItemId,
} from '../../domain/catalog/catalog-item.js';
import type { CatalogCache } from '../ports/catalog-cache.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import { cachedCatalogRead } from './cached-catalog-read.js';
import {
  toCatalogItemPublicView,
  type CatalogItemPublicView,
} from './catalog-item-public-view.js';

export type GetCatalogItemInput = {
  readonly accountId: string;
  readonly contentId: unknown;
};

/**
 * GET /api/v1/catalog/items/{id} — content detail (BE-051 / FR-012).
 * Redis page cache with TTL when a CatalogCache is wired (BE-053).
 */
export class GetCatalogItem {
  constructor(
    private readonly catalog: CatalogItemRepository,
    private readonly cache: CatalogCache | null = null,
    private readonly cacheTtlSeconds: number = DEFAULT_CATALOG_CACHE_TTL_SECONDS,
    private readonly artworkCdn: CatalogArtworkCdnConfig | null = null,
  ) {}

  async execute(input: GetCatalogItemInput): Promise<CatalogItemPublicView> {
    const accountId = input.accountId.trim();
    if (accountId.length === 0) {
      throw new CatalogItemError(
        'accountId is required',
        'CATALOG_ACCOUNT_REQUIRED',
      );
    }
    const contentId = parseCatalogItemId(input.contentId);

    const load = async (): Promise<CatalogItemPublicView> => {
      const item = await this.catalog.getById({ accountId, contentId });
      if (item === null) {
        throw new CatalogItemError(
          'catalog item not found',
          'CATALOG_ITEM_NOT_FOUND',
        );
      }
      return toCatalogItemPublicView(item, this.artworkCdn ?? undefined);
    };

    if (this.cache === null) {
      return load();
    }
    return cachedCatalogRead({
      cache: this.cache,
      scope: 'item',
      accountId,
      query: { contentId },
      ttlSeconds: this.cacheTtlSeconds,
      load,
    });
  }
}
