import type { CursorPage } from '../../domain/api/pagination.js';
import type { CatalogItem } from '../../domain/catalog/catalog-item.js';
import type {
  CatalogVodFilters,
  CatalogVodItem,
} from '../../domain/catalog/catalog-vod.js';

/**
 * Merged catalog index for VOD list + content detail (BE-051).
 * Ingest / refresh (BE-049) writes rows; GET /catalog/vod and /items/{id} read them.
 */
export interface CatalogItemRepository {
  /**
   * Replace the account-private catalog index (M3U / Xtream ingest).
   * De-duplicates by contentId within the batch (last write wins).
   */
  replaceAccountItems(
    accountId: string,
    items: readonly CatalogItem[],
  ): Promise<void>;

  /**
   * Account-private rows only (no shared providers) — used by ingest merge (BE-049).
   */
  listAccountItems(accountId: string): Promise<readonly CatalogItem[]>;

  /**
   * Replace the shared proprietary provider catalog index.
   * Visible to every account when merged on list / get.
   */
  replaceSharedItems(
    providerId: string,
    items: readonly CatalogItem[],
  ): Promise<void>;

  /**
   * Merge account-private + all shared VOD rows, apply filters, cursor-page.
   * Same contentId across scopes collapses to the account row when present.
   */
  listVod(input: {
    readonly accountId: string;
    readonly filters: CatalogVodFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogVodItem>>;

  /**
   * Resolve one merged catalog item by contentId for the account.
   * Account metadata wins on clash; playable stream refs are unioned and
   * ordered by source priority then stream priority (BE-048 / US-04).
   * Returns null when missing from both account and shared indexes.
   */
  getById(input: {
    readonly accountId: string;
    readonly contentId: string;
  }): Promise<CatalogItem | null>;

  /**
   * Merge scopes and return VOD rows whose title or genre exact/prefix-matches
   * the already-folded query (BE-052). Caller sorts and pages across types.
   */
  searchVod(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Promise<readonly CatalogItem[]>;
}
