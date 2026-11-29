import type { CatalogItemRepository } from '../../application/ports/catalog-item-repository.js';
import {
  buildCursorPage,
  type CursorPage,
} from '../../domain/api/pagination.js';
import {
  mergeCatalogItemStreams,
  type CatalogItem,
} from '../../domain/catalog/catalog-item.js';
import { matchesCatalogSearch } from '../../domain/catalog/catalog-search.js';
import {
  CatalogVodError,
  compareCatalogVodItems,
  matchesCatalogVodFilter,
  type CatalogVodFilters,
  type CatalogVodItem,
  type CatalogVodType,
} from '../../domain/catalog/catalog-vod.js';

/**
 * Sprint 0 in-memory merged catalog index (BE-051 / BE-048).
 * Shared proprietary rows are visible to every account; account metadata wins
 * on id clash, while playable stream refs are unioned for source failover.
 */
export class InMemoryCatalogItemRepository implements CatalogItemRepository {
  private readonly byAccount = new Map<string, Map<string, CatalogItem>>();
  private readonly byProvider = new Map<string, Map<string, CatalogItem>>();

  async replaceAccountItems(
    accountId: string,
    items: readonly CatalogItem[],
  ): Promise<void> {
    this.byAccount.set(accountId, indexByContentId(items));
  }

  async listAccountItems(accountId: string): Promise<readonly CatalogItem[]> {
    return [...(this.byAccount.get(accountId)?.values() ?? [])];
  }

  async replaceSharedItems(
    providerId: string,
    items: readonly CatalogItem[],
  ): Promise<void> {
    this.byProvider.set(providerId, indexByContentId(items));
  }

  async listVod(input: {
    readonly accountId: string;
    readonly filters: CatalogVodFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogVodItem>> {
    const merged = mergeItems(
      this.byAccount.get(input.accountId),
      this.byProvider.values() as Iterable<Map<string, CatalogItem>>,
    );
    const filtered = merged
      .map(toVodItem)
      .filter((item): item is CatalogVodItem => item !== null)
      .filter((item) => matchesCatalogVodFilter(item, input.filters))
      .sort(compareCatalogVodItems);

    const start = resolveStartIndex(filtered, input.cursor);
    const slice = filtered.slice(start, start + input.limit);
    const nextCursor =
      start + input.limit < filtered.length
        ? (slice[slice.length - 1]?.contentId ?? null)
        : null;
    return buildCursorPage(slice, nextCursor);
  }

  async getById(input: {
    readonly accountId: string;
    readonly contentId: string;
  }): Promise<CatalogItem | null> {
    let found: CatalogItem | null = null;
    for (const provider of this.byProvider.values()) {
      const shared = provider.get(input.contentId);
      if (shared === undefined) {
        continue;
      }
      found = found === null ? shared : mergeCatalogItemStreams(shared, found);
    }
    const account = this.byAccount.get(input.accountId)?.get(input.contentId);
    if (account === undefined) {
      return found;
    }
    if (found === null) {
      return account;
    }
    return mergeCatalogItemStreams(account, found);
  }

  async searchVod(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Promise<readonly CatalogItem[]> {
    const merged = mergeItems(
      this.byAccount.get(input.accountId),
      this.byProvider.values() as Iterable<Map<string, CatalogItem>>,
    );
    return merged.filter(
      (item) =>
        (item.type === 'vod_movie' || item.type === 'vod_series') &&
        matchesCatalogSearch(item.title, item.genres, input.foldedQuery),
    );
  }
}

function indexByContentId(
  items: readonly CatalogItem[],
): Map<string, CatalogItem> {
  const map = new Map<string, CatalogItem>();
  for (const item of items) {
    map.set(item.contentId, item);
  }
  return map;
}

function mergeItems(
  account: Map<string, CatalogItem> | undefined,
  providers: Iterable<Map<string, CatalogItem>>,
): CatalogItem[] {
  const merged = new Map<string, CatalogItem>();
  for (const provider of providers) {
    for (const [id, item] of provider) {
      const existing = merged.get(id);
      merged.set(
        id,
        existing === undefined ? item : mergeCatalogItemStreams(item, existing),
      );
    }
  }
  if (account !== undefined) {
    for (const [id, item] of account) {
      const existing = merged.get(id);
      merged.set(
        id,
        existing === undefined ? item : mergeCatalogItemStreams(item, existing),
      );
    }
  }
  return [...merged.values()];
}

function toVodItem(item: CatalogItem): CatalogVodItem | null {
  if (item.type !== 'vod_movie' && item.type !== 'vod_series') {
    return null;
  }
  const type: CatalogVodType = item.type;
  const sourceIds: string[] = [];
  const seen = new Set<string>();
  for (const stream of item.streams) {
    if (seen.has(stream.sourceId)) {
      continue;
    }
    seen.add(stream.sourceId);
    sourceIds.push(stream.sourceId);
  }
  return {
    contentId: item.contentId,
    type,
    title: item.title,
    artwork: item.artwork,
    genres: item.genres,
    sourceIds,
  };
}

function resolveStartIndex(
  items: readonly CatalogVodItem[],
  cursor: string | null,
): number {
  if (cursor === null) {
    return 0;
  }
  const index = items.findIndex((item) => item.contentId === cursor);
  if (index < 0) {
    throw new CatalogVodError(
      'cursor does not match a VOD item in this result set',
      'CATALOG_CURSOR_INVALID',
    );
  }
  return index + 1;
}
