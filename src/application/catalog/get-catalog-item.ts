import {
  CatalogItemError,
  parseCatalogItemId,
} from '../../domain/catalog/catalog-item.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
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
 */
export class GetCatalogItem {
  constructor(private readonly catalog: CatalogItemRepository) {}

  async execute(input: GetCatalogItemInput): Promise<CatalogItemPublicView> {
    const accountId = input.accountId.trim();
    if (accountId.length === 0) {
      throw new CatalogItemError(
        'accountId is required',
        'CATALOG_ACCOUNT_REQUIRED',
      );
    }
    const contentId = parseCatalogItemId(input.contentId);
    const item = await this.catalog.getById({ accountId, contentId });
    if (item === null) {
      throw new CatalogItemError(
        'catalog item not found',
        'CATALOG_ITEM_NOT_FOUND',
      );
    }
    return toCatalogItemPublicView(item);
  }
}
