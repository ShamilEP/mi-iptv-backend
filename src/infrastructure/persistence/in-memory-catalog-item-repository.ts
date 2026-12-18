import type { CatalogItemRepository } from '../../application/ports/catalog-item-repository.js';
import {
  buildCursorPage,
  type CursorPage,
} from '../../domain/api/pagination.js';
import { forEachCatalogIngestBatch } from '../../domain/catalog/catalog-ingest-batch.js';
import {
  mergeCatalogItemStreams,
  type CatalogItem,
} from '../../domain/catalog/catalog-item.js';
import { mergeOrderedStreamBindings } from '../../domain/catalog/catalog-stream-mapping.js';
import {
  buildCatalogSearchIndex,
  compareTitleThenId,
  iterateIndexedSearch,
  pageSortedValues,
  type CatalogSearchIndex,
} from '../../domain/catalog/catalog-search-index.js';
import {
  CatalogVodError,
  compareCatalogVodItems,
  matchesCatalogVodFilter,
  type CatalogVodFilters,
  type CatalogVodItem,
  type CatalogVodType,
} from '../../domain/catalog/catalog-vod.js';

type ItemSnapshot = {
  readonly epoch: string;
  readonly vod: CatalogSearchIndex<CatalogVodItem>;
  readonly movies: CatalogSearchIndex<CatalogItem>;
  readonly series: CatalogSearchIndex<CatalogItem>;
};

/**
 * Sprint 0 in-memory merged catalog index (BE-051 / BE-054).
 * Shared proprietary rows are visible to every account; account metadata wins
 * on id clash, while playable stream refs are unioned for source failover.
 * Home and search read title/genre indexes cached until the next write.
 */
export class InMemoryCatalogItemRepository implements CatalogItemRepository {
  private readonly byAccount = new Map<string, Map<string, CatalogItem>>();
  private readonly byProvider = new Map<string, Map<string, CatalogItem>>();
  private readonly accountEpoch = new Map<string, number>();
  private sharedEpoch = 0;
  private readonly snapshots = new Map<string, ItemSnapshot>();

  async replaceAccountItems(
    accountId: string,
    items: readonly CatalogItem[],
  ): Promise<void> {
    this.byAccount.set(accountId, indexByContentId(items));
    this.bumpAccount(accountId);
  }

  async listAccountItems(accountId: string): Promise<readonly CatalogItem[]> {
    return [...(this.byAccount.get(accountId)?.values() ?? [])];
  }

  async ingestAccountSourceItems(input: {
    readonly accountId: string;
    readonly sourceId: string;
    readonly items: readonly CatalogItem[];
  }): Promise<{
    readonly itemCount: number;
    readonly channelContentIds: readonly string[];
    readonly batchCount: number;
  }> {
    const existing =
      this.byAccount.get(input.accountId) ?? new Map<string, CatalogItem>();
    const next = new Map(existing);
    const seen = new Set<string>();
    const batchCount = forEachCatalogIngestBatch(input.items, (batch) => {
      for (const item of batch) {
        seen.add(item.contentId);
        const previous = next.get(item.contentId);
        if (previous === undefined) {
          next.set(item.contentId, item);
          continue;
        }
        const stripped = stripSource(previous, input.sourceId);
        next.set(
          item.contentId,
          stripped === null ? item : mergeCatalogItemStreams(item, stripped),
        );
      }
    });

    for (const [contentId, item] of next) {
      if (seen.has(contentId)) {
        continue;
      }
      if (!item.streams.some((stream) => stream.sourceId === input.sourceId)) {
        continue;
      }
      const stripped = stripSource(item, input.sourceId);
      if (stripped === null) {
        next.delete(contentId);
      } else {
        next.set(contentId, stripped);
      }
    }

    this.byAccount.set(input.accountId, next);
    this.bumpAccount(input.accountId);

    const channelContentIds: string[] = [];
    let itemCount = 0;
    for (const item of next.values()) {
      if (item.type === 'channel') {
        channelContentIds.push(item.contentId);
      }
      if (item.streams.some((stream) => stream.sourceId === input.sourceId)) {
        itemCount += 1;
      }
    }
    return { itemCount, channelContentIds, batchCount };
  }

  async replaceSharedItems(
    providerId: string,
    items: readonly CatalogItem[],
  ): Promise<void> {
    this.byProvider.set(providerId, indexByContentId(items));
    this.sharedEpoch += 1;
    this.snapshots.clear();
  }

  async listVod(input: {
    readonly accountId: string;
    readonly filters: CatalogVodFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogVodItem>> {
    const index = this.snapshot(input.accountId).vod;
    const page = pageSortedValues({
      values: index.values,
      cursor: input.cursor,
      limit: input.limit,
      matches: (item) => matchesCatalogVodFilter(item, input.filters),
      compare: compareCatalogVodItems,
      findById: (contentId) => index.byId.get(contentId),
      invalidCursor: () =>
        new CatalogVodError(
          'cursor does not match a VOD item in this result set',
          'CATALOG_CURSOR_INVALID',
        ),
    });
    return buildCursorPage(page.items, page.nextCursor);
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
    return [
      ...this.iterateSearchVod({ ...input, type: 'vod_movie' }),
      ...this.iterateSearchVod({ ...input, type: 'vod_series' }),
    ];
  }

  iterateSearchVod(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
    readonly type: CatalogVodType;
  }): Iterable<CatalogItem> {
    const snapshot = this.snapshot(input.accountId);
    const index =
      input.type === 'vod_movie' ? snapshot.movies : snapshot.series;
    return iterateIndexedSearch(index, input.foldedQuery);
  }

  private snapshot(accountId: string): ItemSnapshot {
    const epoch = `${this.sharedEpoch}:${this.accountEpoch.get(accountId) ?? 0}`;
    const cached = this.snapshots.get(accountId);
    if (cached !== undefined && cached.epoch === epoch) {
      return cached;
    }
    const merged = mergeItems(
      this.byAccount.get(accountId),
      this.byProvider.values(),
    );
    const movies: CatalogItem[] = [];
    const series: CatalogItem[] = [];
    const vod: CatalogVodItem[] = [];
    for (const item of merged) {
      const row = toVodItem(item);
      if (row === null) {
        continue;
      }
      vod.push(row);
      if (item.type === 'vod_movie') {
        movies.push(item);
      } else {
        series.push(item);
      }
    }
    const snapshot: ItemSnapshot = {
      epoch,
      vod: buildCatalogSearchIndex(vod, compareCatalogVodItems),
      movies: buildCatalogSearchIndex(movies, compareTitleThenId),
      series: buildCatalogSearchIndex(series, compareTitleThenId),
    };
    this.snapshots.set(accountId, snapshot);
    return snapshot;
  }

  private bumpAccount(accountId: string): void {
    this.accountEpoch.set(
      accountId,
      (this.accountEpoch.get(accountId) ?? 0) + 1,
    );
    this.snapshots.delete(accountId);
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
    type: item.type,
    title: item.title,
    artwork: item.artwork,
    genres: item.genres,
    sourceIds,
  };
}

function stripSource(item: CatalogItem, sourceId: string): CatalogItem | null {
  const streams = item.streams.filter((stream) => stream.sourceId !== sourceId);
  if (streams.length === 0) {
    return null;
  }
  return {
    ...item,
    streams: mergeOrderedStreamBindings(streams),
  };
}
