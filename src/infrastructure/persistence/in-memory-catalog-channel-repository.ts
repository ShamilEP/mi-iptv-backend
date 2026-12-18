import type { CatalogChannelRepository } from '../../application/ports/catalog-channel-repository.js';
import {
  buildCursorPage,
  type CursorPage,
} from '../../domain/api/pagination.js';
import {
  CatalogChannelError,
  compareCatalogChannels,
  matchesCatalogChannelFilter,
  type CatalogChannel,
  type CatalogChannelFilters,
} from '../../domain/catalog/catalog-channel.js';
import { forEachCatalogIngestBatch } from '../../domain/catalog/catalog-ingest-batch.js';
import {
  buildCatalogSearchIndex,
  iterateIndexedSearch,
  pageSortedValues,
  type CatalogSearchIndex,
} from '../../domain/catalog/catalog-search-index.js';

type ChannelSnapshot = {
  readonly epoch: string;
  readonly index: CatalogSearchIndex<CatalogChannel>;
};

/**
 * Sprint 0 in-memory merged channel index (BE-050 / BE-054).
 * Shared proprietary rows are visible to every account; account rows win on id clash.
 * List and search read a title/genre index cached until the next write.
 */
export class InMemoryCatalogChannelRepository implements CatalogChannelRepository {
  private readonly byAccount = new Map<string, Map<string, CatalogChannel>>();
  private readonly byProvider = new Map<string, Map<string, CatalogChannel>>();
  private readonly accountEpoch = new Map<string, number>();
  private sharedEpoch = 0;
  private readonly snapshots = new Map<string, ChannelSnapshot>();

  async replaceAccountChannels(
    accountId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void> {
    this.byAccount.set(accountId, indexByContentId(channels));
    this.bumpAccount(accountId);
  }

  async listAccountChannels(
    accountId: string,
  ): Promise<readonly CatalogChannel[]> {
    return [...(this.byAccount.get(accountId)?.values() ?? [])];
  }

  async ingestAccountSourceChannels(input: {
    readonly accountId: string;
    readonly channels: readonly CatalogChannel[];
    readonly retainedContentIds: readonly string[];
  }): Promise<{ readonly batchCount: number }> {
    const existing = this.byAccount.get(input.accountId) ?? new Map();
    const incoming = new Map<string, CatalogChannel>();
    const batchCount = forEachCatalogIngestBatch(input.channels, (batch) => {
      for (const channel of batch) {
        incoming.set(channel.contentId, channel);
      }
    });
    const retained = new Set(input.retainedContentIds);
    const next = new Map<string, CatalogChannel>();
    for (const contentId of retained) {
      const inc = incoming.get(contentId);
      const prev = existing.get(contentId);
      if (inc !== undefined && prev !== undefined) {
        next.set(contentId, {
          ...inc,
          language: inc.language ?? prev.language,
          country: inc.country ?? prev.country,
          group: inc.group ?? prev.group,
        });
      } else if (inc !== undefined) {
        next.set(contentId, inc);
      } else if (prev !== undefined) {
        next.set(contentId, prev);
      }
    }
    this.byAccount.set(input.accountId, next);
    this.bumpAccount(input.accountId);
    return { batchCount };
  }

  async replaceSharedChannels(
    providerId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void> {
    this.byProvider.set(providerId, indexByContentId(channels));
    this.sharedEpoch += 1;
    this.snapshots.clear();
  }

  async listChannels(input: {
    readonly accountId: string;
    readonly filters: CatalogChannelFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogChannel>> {
    const index = this.snapshot(input.accountId);
    const page = pageSortedValues({
      values: index.values,
      cursor: input.cursor,
      limit: input.limit,
      matches: (channel) => matchesCatalogChannelFilter(channel, input.filters),
      compare: compareCatalogChannels,
      findById: (contentId) => index.byId.get(contentId),
      invalidCursor: () =>
        new CatalogChannelError(
          'cursor does not match a channel in this result set',
          'CATALOG_CURSOR_INVALID',
        ),
    });
    return buildCursorPage(page.items, page.nextCursor);
  }

  async searchChannels(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Promise<readonly CatalogChannel[]> {
    return [...this.iterateSearchChannels(input)];
  }

  iterateSearchChannels(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Iterable<CatalogChannel> {
    return iterateIndexedSearch(
      this.snapshot(input.accountId),
      input.foldedQuery,
    );
  }

  private snapshot(accountId: string): CatalogSearchIndex<CatalogChannel> {
    const epoch = `${this.sharedEpoch}:${this.accountEpoch.get(accountId) ?? 0}`;
    const cached = this.snapshots.get(accountId);
    if (cached !== undefined && cached.epoch === epoch) {
      return cached.index;
    }
    const merged = mergeChannels(
      this.byAccount.get(accountId),
      this.byProvider.values(),
    );
    const index = buildCatalogSearchIndex(merged, compareCatalogChannels);
    this.snapshots.set(accountId, { epoch, index });
    return index;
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
  channels: readonly CatalogChannel[],
): Map<string, CatalogChannel> {
  const map = new Map<string, CatalogChannel>();
  for (const channel of channels) {
    map.set(channel.contentId, channel);
  }
  return map;
}

function mergeChannels(
  account: Map<string, CatalogChannel> | undefined,
  providers: Iterable<Map<string, CatalogChannel>>,
): CatalogChannel[] {
  const merged = new Map<string, CatalogChannel>();
  for (const provider of providers) {
    for (const [id, channel] of provider) {
      merged.set(id, channel);
    }
  }
  if (account !== undefined) {
    for (const [id, channel] of account) {
      merged.set(id, channel);
    }
  }
  return [...merged.values()];
}
