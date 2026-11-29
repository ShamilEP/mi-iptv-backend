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
import { matchesCatalogSearch } from '../../domain/catalog/catalog-search.js';

/**
 * Sprint 0 in-memory merged channel index (BE-050).
 * Shared proprietary rows are visible to every account; account rows win on id clash.
 */
export class InMemoryCatalogChannelRepository implements CatalogChannelRepository {
  private readonly byAccount = new Map<string, Map<string, CatalogChannel>>();
  private readonly byProvider = new Map<string, Map<string, CatalogChannel>>();

  async replaceAccountChannels(
    accountId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void> {
    this.byAccount.set(accountId, indexByContentId(channels));
  }

  async listAccountChannels(
    accountId: string,
  ): Promise<readonly CatalogChannel[]> {
    return [...(this.byAccount.get(accountId)?.values() ?? [])];
  }

  async replaceSharedChannels(
    providerId: string,
    channels: readonly CatalogChannel[],
  ): Promise<void> {
    this.byProvider.set(providerId, indexByContentId(channels));
  }

  async listChannels(input: {
    readonly accountId: string;
    readonly filters: CatalogChannelFilters;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<CursorPage<CatalogChannel>> {
    const merged = mergeChannels(
      this.byAccount.get(input.accountId),
      this.byProvider.values() as Iterable<Map<string, CatalogChannel>>,
    );
    const filtered = merged
      .filter((channel) => matchesCatalogChannelFilter(channel, input.filters))
      .sort(compareCatalogChannels);

    const start = resolveStartIndex(filtered, input.cursor);
    const slice = filtered.slice(start, start + input.limit);
    const nextCursor =
      start + input.limit < filtered.length
        ? (slice[slice.length - 1]?.contentId ?? null)
        : null;
    return buildCursorPage(slice, nextCursor);
  }

  async searchChannels(input: {
    readonly accountId: string;
    readonly foldedQuery: string;
  }): Promise<readonly CatalogChannel[]> {
    const merged = mergeChannels(
      this.byAccount.get(input.accountId),
      this.byProvider.values() as Iterable<Map<string, CatalogChannel>>,
    );
    return merged.filter((channel) =>
      matchesCatalogSearch(channel.title, channel.genres, input.foldedQuery),
    );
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

function resolveStartIndex(
  channels: readonly CatalogChannel[],
  cursor: string | null,
): number {
  if (cursor === null) {
    return 0;
  }
  const index = channels.findIndex((channel) => channel.contentId === cursor);
  if (index < 0) {
    throw new CatalogChannelError(
      'cursor does not match a channel in this result set',
      'CATALOG_CURSOR_INVALID',
    );
  }
  return index + 1;
}
