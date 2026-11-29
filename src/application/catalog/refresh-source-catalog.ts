import { hashCatalogPayload } from '../../domain/catalog/catalog-content-hash.js';
import {
  catalogChannelsFromCanonical,
  type CatalogChannel,
} from '../../domain/catalog/catalog-channel.js';
import {
  catalogItemsFromCanonical,
  mergeCatalogItemStreams,
  type CatalogItem,
} from '../../domain/catalog/catalog-item.js';
import { mergeOrderedStreamBindings } from '../../domain/catalog/catalog-stream-mapping.js';
import type { M3uEntry } from '../../domain/catalog/m3u-entry.js';
import type { XtreamCatalogSnapshot } from '../../domain/catalog/xtream-catalog.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import type { UserSource } from '../../domain/sources/user-source.js';
import type { AccountSyncClock } from '../ports/account-sync-clock.js';
import type { CatalogChannelRepository } from '../ports/catalog-channel-repository.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import type { SourceCredentialCipher } from '../ports/source-credential-cipher.js';
import type { SourceRepository } from '../ports/source-repository.js';
import { classifySourceTestError } from '../sources/classify-source-test-error.js';
import { FetchSourceUrlSafely } from '../sources/fetch-source-url-safely.js';
import {
  toSourcePublicView,
  type SourcePublicView,
} from '../sources/source-public-view.js';
import { DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS } from '../sources/source-catalog-ingest-limits.js';
import type { NotifySyncStateChanged } from '../sync/notify-sync-state-changed.js';
import { notifySourceStateChange } from '../sync/sync-peer-notify.js';
import type { FetchXtreamCatalog } from './fetch-xtream-catalog.js';
import type {
  CatalogNormalizeInput,
  NormalizeCanonicalCatalog,
} from './normalize-canonical-catalog.js';
import type { ParseM3uPlaylist } from './parse-m3u-playlist.js';

export type RefreshSourceCatalogInput = {
  readonly accountId: string;
  readonly sourceId: string;
  readonly deviceId?: string;
  /** Skip change-detection short-circuit (still hashes after fetch). */
  readonly force?: boolean;
  readonly now?: Date;
};

export type RefreshSourceCatalogResult = {
  readonly refreshed: boolean;
  readonly unchanged: boolean;
  readonly itemCount: number | null;
  readonly source: SourcePublicView;
};

type FetchedPayload =
  | {
      readonly kind: 'm3u';
      readonly source: UserSource;
      readonly entries: readonly M3uEntry[];
      readonly contentHash: string;
    }
  | {
      readonly kind: 'xtream';
      readonly source: UserSource;
      readonly catalog: XtreamCatalogSnapshot;
      readonly contentHash: string;
    };

/**
 * On-demand (and scheduler) catalog ingest for one account source (BE-049).
 * When the payload changes, replaces this source’s bindings and merges into the
 * existing account-private channel/item indexes (sibling sources are kept).
 */
export class RefreshSourceCatalog {
  constructor(
    private readonly sources: SourceRepository,
    private readonly cipher: SourceCredentialCipher,
    private readonly fetchSourceUrlSafely: FetchSourceUrlSafely,
    private readonly parseM3uPlaylist: ParseM3uPlaylist,
    private readonly fetchXtreamCatalog: FetchXtreamCatalog,
    private readonly normalize: NormalizeCanonicalCatalog,
    private readonly channels: CatalogChannelRepository,
    private readonly items: CatalogItemRepository,
    private readonly syncClock: AccountSyncClock,
    private readonly timeoutMs: number,
    private readonly staleAfterMs: number = DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS,
    private readonly notifyStateChanged: NotifySyncStateChanged | null = null,
  ) {}

  async execute(
    input: RefreshSourceCatalogInput,
  ): Promise<RefreshSourceCatalogResult> {
    const now = input.now ?? new Date();
    const existing = await this.sources.findById(
      input.accountId,
      input.sourceId,
    );
    if (existing === null || existing.deletedAt !== null) {
      throw new DomainError('Source not found', 'SOURCE_NOT_FOUND');
    }
    if (existing.kind === 'proprietary') {
      throw new DomainError(
        'Proprietary catalog sources refresh via the shared provider job',
        'SOURCE_NOT_REFRESHABLE',
      );
    }
    if (!existing.enabled) {
      throw new DomainError(
        'Disabled sources cannot be refreshed',
        'SOURCE_NOT_REFRESHABLE',
      );
    }
    if (existing.uriRef === null || existing.uriRef.trim() === '') {
      throw new DomainError(
        'Source uriRef is required for catalog refresh',
        'SOURCE_INPUT_INVALID',
      );
    }

    try {
      const primary = await withTimeout(
        this.fetchPayload(existing),
        this.timeoutMs,
      );
      const unchanged =
        input.force !== true &&
        existing.contentHash !== null &&
        existing.contentHash === primary.contentHash;

      if (unchanged) {
        const changeSeq = await this.syncClock.nextChangeSeq(input.accountId);
        const saved = await this.sources.save({
          ...existing,
          status: 'ok',
          statusReason: null,
          lastIngestedAt: now,
          syncVersion: existing.syncVersion + 1,
          changeSeq,
          updatedAt: now,
        });
        await notifySourceStateChange(this.notifyStateChanged, {
          accountId: input.accountId,
          deviceId: input.deviceId,
          changeSeq,
        });
        return {
          refreshed: false,
          unchanged: true,
          itemCount: saved.itemCount,
          source: toSourcePublicView(saved, {
            now,
            staleAfterMs: this.staleAfterMs,
          }),
        };
      }

      // Merge only this source into the account index so sibling catalogs survive.
      const normalized = this.normalize.execute([toNormalizeInput(primary)]);
      const incomingItems = catalogItemsFromCanonical(normalized.items);
      const existingItems = await this.items.listAccountItems(input.accountId);
      const retained = stripSourceFromItems(existingItems, primary.source.id);
      const itemRows = mergeAccountItems(incomingItems, retained);
      const incomingChannels = catalogChannelsFromCanonical(normalized.items);
      const existingChannels = await this.channels.listAccountChannels(
        input.accountId,
      );
      const channelIds = new Set(
        itemRows
          .filter((item) => item.type === 'channel')
          .map((item) => item.contentId),
      );
      const keptExistingChannels = existingChannels.filter((channel) =>
        channelIds.has(channel.contentId),
      );
      const channelRows = mergeAccountChannels(
        incomingChannels,
        keptExistingChannels,
      );
      await this.items.replaceAccountItems(input.accountId, itemRows);
      await this.channels.replaceAccountChannels(input.accountId, channelRows);

      const changeSeq = await this.syncClock.nextChangeSeq(input.accountId);
      const primarySaved = await this.sources.save({
        ...primary.source,
        status: 'ok',
        statusReason: null,
        contentHash: primary.contentHash,
        itemCount: countItemsForSource(itemRows, primary.source.id),
        lastIngestedAt: now,
        syncVersion: primary.source.syncVersion + 1,
        changeSeq,
        updatedAt: now,
      });
      await notifySourceStateChange(this.notifyStateChanged, {
        accountId: input.accountId,
        deviceId: input.deviceId,
        changeSeq,
      });

      return {
        refreshed: true,
        unchanged: false,
        itemCount: primarySaved.itemCount,
        source: toSourcePublicView(primarySaved, {
          now,
          staleAfterMs: this.staleAfterMs,
        }),
      };
    } catch (error: unknown) {
      if (error instanceof DomainError && error.code === 'SOURCE_NOT_FOUND') {
        throw error;
      }
      if (
        error instanceof DomainError &&
        (error.code === 'SOURCE_NOT_REFRESHABLE' ||
          error.code === 'SOURCE_INPUT_INVALID')
      ) {
        throw error;
      }
      const classified = classifySourceTestError(error);
      const changeSeq = await this.syncClock.nextChangeSeq(input.accountId);
      const saved = await this.sources.save({
        ...existing,
        status: 'error',
        statusReason: classified.reason,
        syncVersion: existing.syncVersion + 1,
        changeSeq,
        updatedAt: now,
      });
      await notifySourceStateChange(this.notifyStateChanged, {
        accountId: input.accountId,
        deviceId: input.deviceId,
        changeSeq,
      });
      return {
        refreshed: false,
        unchanged: false,
        itemCount: saved.itemCount,
        source: toSourcePublicView(saved, {
          now,
          staleAfterMs: this.staleAfterMs,
        }),
      };
    }
  }

  private async fetchPayload(source: UserSource): Promise<FetchedPayload> {
    if (source.kind !== 'm3u' && source.kind !== 'xtream') {
      throw new DomainError(
        'Only m3u and xtream sources support catalog refresh',
        'SOURCE_NOT_REFRESHABLE',
      );
    }
    if (source.uriRef === null || source.uriRef.trim() === '') {
      throw new DomainError(
        'Source uriRef is required for catalog refresh',
        'SOURCE_INPUT_INVALID',
      );
    }

    if (source.kind === 'm3u') {
      const fetched = await this.fetchSourceUrlSafely.execute(source.uriRef);
      if (fetched.statusCode < 200 || fetched.statusCode >= 300) {
        throw new DomainError(
          `Playlist HTTP status ${fetched.statusCode}`,
          'SOURCE_UNREACHABLE',
        );
      }
      const parsed = await this.parseM3uPlaylist.execute(fetched.body);
      if (parsed.entries.length === 0) {
        throw new DomainError(
          'Playlist contained no playable entries',
          'SOURCE_INVALID_PLAYLIST',
        );
      }
      return {
        kind: 'm3u',
        source,
        entries: parsed.entries,
        contentHash: hashCatalogPayload(fetched.body),
      };
    }

    if (source.credentialsEncrypted === null) {
      throw new DomainError(
        'xtream sources require credentials',
        'SOURCE_CREDENTIALS_REQUIRED',
      );
    }
    const secrets = this.cipher.decrypt(source.credentialsEncrypted);
    if (
      secrets.username === undefined ||
      secrets.username.length === 0 ||
      secrets.password === undefined ||
      secrets.password.length === 0
    ) {
      throw new DomainError(
        'xtream sources require username and password',
        'SOURCE_CREDENTIALS_REQUIRED',
      );
    }
    const catalog = await this.fetchXtreamCatalog.execute({
      baseUrl: source.uriRef,
      username: secrets.username,
      password: secrets.password,
    });
    return {
      kind: 'xtream',
      source,
      catalog,
      contentHash: hashCatalogPayload(stableXtreamSnapshot(catalog)),
    };
  }
}

function toNormalizeInput(payload: FetchedPayload): CatalogNormalizeInput {
  if (payload.kind === 'm3u') {
    return {
      kind: 'm3u',
      sourceId: payload.source.id,
      priority: payload.source.priority,
      entries: payload.entries,
    };
  }
  return {
    kind: 'xtream',
    sourceId: payload.source.id,
    priority: payload.source.priority,
    catalog: payload.catalog,
  };
}

function stripSourceFromItems(
  items: readonly CatalogItem[],
  sourceId: string,
): CatalogItem[] {
  const retained: CatalogItem[] = [];
  for (const item of items) {
    const streams = item.streams.filter(
      (stream) => stream.sourceId !== sourceId,
    );
    if (streams.length === 0) {
      continue;
    }
    retained.push({
      ...item,
      streams: mergeOrderedStreamBindings(streams),
    });
  }
  return retained;
}

function mergeAccountItems(
  preferred: readonly CatalogItem[],
  other: readonly CatalogItem[],
): CatalogItem[] {
  const merged = new Map<string, CatalogItem>();
  for (const item of other) {
    merged.set(item.contentId, item);
  }
  for (const item of preferred) {
    const existing = merged.get(item.contentId);
    merged.set(
      item.contentId,
      existing === undefined ? item : mergeCatalogItemStreams(item, existing),
    );
  }
  return [...merged.values()];
}

function mergeAccountChannels(
  preferred: readonly CatalogChannel[],
  other: readonly CatalogChannel[],
): CatalogChannel[] {
  const merged = new Map<string, CatalogChannel>();
  for (const channel of other) {
    merged.set(channel.contentId, channel);
  }
  for (const channel of preferred) {
    const existing = merged.get(channel.contentId);
    if (existing === undefined) {
      merged.set(channel.contentId, channel);
      continue;
    }
    // Prefer existing filter metadata when the incoming row lacks it.
    merged.set(channel.contentId, {
      ...channel,
      language: existing.language ?? channel.language,
      country: existing.country ?? channel.country,
      group: existing.group ?? channel.group,
    });
  }
  return [...merged.values()];
}

function countItemsForSource(
  items: readonly CatalogItem[],
  sourceId: string,
): number {
  let count = 0;
  for (const item of items) {
    if (item.streams.some((stream) => stream.sourceId === sourceId)) {
      count += 1;
    }
  }
  return count;
}

function stableXtreamSnapshot(catalog: XtreamCatalogSnapshot): string {
  return JSON.stringify({
    liveStreams: catalog.liveStreams.map((row) => ({
      streamId: row.streamId,
      name: row.name,
      categoryId: row.categoryId,
      streamIcon: row.streamIcon,
      epgChannelId: row.epgChannelId,
      streamUrl: row.streamUrl,
    })),
    vodStreams: catalog.vodStreams.map((row) => ({
      streamId: row.streamId,
      name: row.name,
      categoryId: row.categoryId,
      streamIcon: row.streamIcon,
      streamUrl: row.streamUrl,
    })),
    series: catalog.series.map((row) => ({
      seriesId: row.seriesId,
      name: row.name,
      categoryId: row.categoryId,
      cover: row.cover,
    })),
  });
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Catalog refresh timed out'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
