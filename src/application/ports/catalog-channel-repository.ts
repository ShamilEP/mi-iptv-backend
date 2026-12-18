import type {
  CatalogChannel,
  CatalogChannelFilters,
} from '../../domain/catalog/catalog-channel.js';
import type { CursorPage } from '../../domain/api/pagination.js';

/**
 * Merged live-channel index for an account (user sources + shared proprietary).
 * Ingest / refresh (BE-049) writes rows; GET /catalog/channels reads them.
 */
export interface CatalogChannelRepository {
  /**
   * Replace the account-private channel index (M3U / Xtream ingest).
   * De-duplicates by contentId within the batch (last write wins).
   */
  replaceAccountChannels(
    accountId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void>;

  /**
   * Account-private rows only (no shared providers) — used by ingest merge (BE-049).
   */
  listAccountChannels(accountId: string): Promise<readonly CatalogChannel[]>;

  /**
   * Replace the shared proprietary provider channel index.
   * Visible to every account when merged on list.
   */
  replaceSharedChannels(
    providerId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void>;

  /**
   * Merge account-private + all shared channels, apply filters, cursor-page.
   * Same contentId across scopes collapses to the account row when present.
   */
  listChannels(input: {
    readonly accountId: string;
    readonly filters: CatalogChannelFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogChannel>>;

  /**
   * Merge one source's channels into the account index in batches (BE-054).
   * `retainedContentIds` are channel rows that must survive (this source plus
   * siblings). Missing ids are dropped. When both rows exist, incoming
   * group / language / country win and the previous value fills a null.
   * Sibling metadata is kept when this ingest does not include that id.
   */
  ingestAccountSourceChannels(input: {
    readonly accountId: string;
    readonly channels: readonly CatalogChannel[];
    readonly retainedContentIds: readonly string[];
  }): Promise<{ readonly batchCount: number }>;

  /**
   * Merge scopes and return channels whose title or genre exact/prefix-matches
   * the already-folded query (BE-052). Prefer {@link iterateSearchChannels}
   * when paging so large playlists are not materialized.
   */
  searchChannels(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Promise<readonly CatalogChannel[]>;

  /**
   * Search hits in exact-then-prefix title order (BE-054). Lazy.
   */
  iterateSearchChannels(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Iterable<CatalogChannel>;
}
