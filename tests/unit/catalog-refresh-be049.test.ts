import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TextEncoder } from 'node:util';
import { RefreshDueSourceCatalogs } from '../../src/application/catalog/refresh-due-source-catalogs.js';
import { RefreshSourceCatalog } from '../../src/application/catalog/refresh-source-catalog.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { FetchXtreamCatalog } from '../../src/application/catalog/fetch-xtream-catalog.js';
import { ParseM3uPlaylist } from '../../src/application/catalog/parse-m3u-playlist.js';
import type { M3uPlaylistParser } from '../../src/application/ports/m3u-playlist-parser.js';
import type { SourceHttpClient } from '../../src/application/ports/source-http-client.js';
import type { XtreamCodesClient } from '../../src/application/ports/xtream-codes-client.js';
import { FetchSourceUrlSafely } from '../../src/application/sources/fetch-source-url-safely.js';
import { ListSources } from '../../src/application/sources/list-sources.js';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { deriveCatalogAvailability } from '../../src/domain/sources/catalog-availability.js';
import { hashCatalogPayload } from '../../src/domain/catalog/catalog-content-hash.js';
import type { XtreamCatalogSnapshot } from '../../src/domain/catalog/xtream-catalog.js';
import { InMemoryAccountSyncClock } from '../../src/infrastructure/persistence/in-memory-account-sync-clock.js';
import { InMemoryCatalogChannelRepository } from '../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { IntervalSourceCatalogRefreshScheduler } from '../../src/infrastructure/jobs/interval-source-catalog-refresh-scheduler.js';
import { createSourcesRoutes } from '../../src/presentation/http/routes/sources-routes.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import { buildSourceRegistryApi } from '../helpers/source-use-cases.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PLAYLIST_A = `#EXTM3U
#EXTINF:-1 tvg-id="bbc1.uk" tvg-name="BBC One",BBC One
https://cdn.example/bbc.m3u8
`;
const PLAYLIST_B = `#EXTM3U
#EXTINF:-1 tvg-id="bbc1.uk" tvg-name="BBC One HD",BBC One HD
https://cdn.example/bbc-hd.m3u8
#EXTINF:-1 tvg-id="cnn.us" tvg-name="CNN",CNN
https://cdn.example/cnn.m3u8
`;

describe('BE-049 catalog refresh jobs and source health', () => {
  it('derives catalogStatus from connectivity and freshness', () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    assert.equal(
      deriveCatalogAvailability(
        { status: 'pending', lastIngestedAt: null, enabled: true },
        now,
        60_000,
      ),
      'pending',
    );
    assert.equal(
      deriveCatalogAvailability(
        {
          status: 'ok',
          lastIngestedAt: new Date('2026-11-29T11:59:00.000Z'),
          enabled: true,
        },
        now,
        60_000,
      ),
      'ready',
    );
    assert.equal(
      deriveCatalogAvailability(
        {
          status: 'ok',
          lastIngestedAt: new Date('2026-11-29T10:00:00.000Z'),
          enabled: true,
        },
        now,
        60_000,
      ),
      'stale',
    );
    assert.equal(
      deriveCatalogAvailability(
        {
          status: 'error',
          lastIngestedAt: new Date('2026-11-29T11:59:00.000Z'),
          enabled: true,
        },
        now,
        60_000,
      ),
      'error',
    );
    assert.equal(
      deriveCatalogAvailability(
        {
          status: 'degraded',
          lastIngestedAt: new Date('2026-11-29T11:59:00.000Z'),
          enabled: true,
        },
        now,
        60_000,
      ),
      'ready',
    );
  });

  it('refreshes on demand, detects unchanged payloads, and exposes availability', async () => {
    const api = buildHarness({ playlist: PLAYLIST_A });
    const created = await api.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Home M3U',
      uriRef: 'https://cdn.example/list.m3u',
      priority: 5,
    });
    assert.equal(created.catalogStatus, 'pending');
    assert.equal(created.itemCount, null);

    const first = await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: created.id,
      now: new Date('2026-11-29T12:00:00.000Z'),
    });
    assert.equal(first.refreshed, true);
    assert.equal(first.unchanged, false);
    assert.equal(first.source.status, 'ok');
    assert.equal(first.source.catalogStatus, 'ready');
    assert.equal(first.itemCount, 1);
    assert.equal(first.source.itemCount, 1);
    assert.ok(first.source.lastIngestedAt);

    const channels = await api.listChannels.execute({
      accountId: ACCOUNT,
      group: null,
      language: null,
      country: null,
      cursor: null,
      limit: 50,
    });
    assert.equal(channels.items.length, 1);
    assert.equal(channels.items[0]?.title, 'BBC One');

    const second = await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: created.id,
      now: new Date('2026-11-29T12:05:00.000Z'),
    });
    assert.equal(second.refreshed, false);
    assert.equal(second.unchanged, true);
    assert.equal(second.itemCount, 1);
    assert.equal(
      hashCatalogPayload(new TextEncoder().encode(PLAYLIST_A)),
      (await api.repo.findById(ACCOUNT, created.id))?.contentHash,
    );

    api.setPlaylist(PLAYLIST_B);
    const third = await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: created.id,
      now: new Date(),
    });
    assert.equal(third.refreshed, true);
    assert.equal(third.unchanged, false);
    assert.equal(third.itemCount, 2);

    const listed = await api.list.execute(ACCOUNT);
    assert.equal(listed[0]?.catalogStatus, 'ready');
    assert.equal(listed[0]?.itemCount, 2);
  });

  it('keeps sibling catalog rows when refreshing one of two sources', async () => {
    const api = buildHarness({ playlist: PLAYLIST_A });
    const first = await api.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Source A',
      uriRef: 'https://cdn.example/a.m3u',
      priority: 1,
    });
    await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: first.id,
      now: new Date('2026-11-29T12:00:00.000Z'),
    });

    api.setPlaylist(PLAYLIST_B);
    const second = await api.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Source B',
      uriRef: 'https://cdn.example/b.m3u',
      priority: 5,
    });
    await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: second.id,
      now: new Date('2026-11-29T12:05:00.000Z'),
    });

    const channels = await api.listChannels.execute({
      accountId: ACCOUNT,
      group: null,
      language: null,
      country: null,
      cursor: null,
      limit: 50,
    });
    assert.ok(channels.items.some((row) => row.title.includes('BBC')));
    assert.ok(channels.items.some((row) => row.title === 'CNN'));
    assert.ok(channels.items.length >= 2);

    api.setPlaylist(PLAYLIST_A);
    await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: first.id,
      force: true,
      now: new Date('2026-11-29T12:10:00.000Z'),
    });
    const after = await api.listChannels.execute({
      accountId: ACCOUNT,
      group: null,
      language: null,
      country: null,
      cursor: null,
      limit: 50,
    });
    assert.ok(after.items.some((row) => row.title === 'CNN'));
    assert.ok(after.items.length >= 2);
  });

  it('degrades to last cached catalog without wiping when refresh fails', async () => {
    const api = buildHarness({ playlist: PLAYLIST_A });
    const created = await api.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Flaky',
      uriRef: 'https://cdn.example/list.m3u',
    });
    await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: created.id,
      now: new Date('2026-11-29T12:00:00.000Z'),
    });
    api.failNextFetch();
    const failed = await api.refresh.execute({
      accountId: ACCOUNT,
      sourceId: created.id,
      now: new Date('2026-11-29T12:30:00.000Z'),
    });
    assert.equal(failed.refreshed, false);
    assert.equal(failed.source.status, 'degraded');
    assert.equal(failed.source.catalogStatus, 'ready');
    const channels = await api.listChannels.execute({
      accountId: ACCOUNT,
      group: null,
      language: null,
      country: null,
      cursor: null,
      limit: 50,
    });
    assert.equal(channels.items.length, 1);
  });

  it('runs scheduled due refresh for never-ingested sources', async () => {
    const api = buildHarness({ playlist: PLAYLIST_A });
    const created = await api.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Scheduled',
      uriRef: 'https://cdn.example/list.m3u',
    });
    const due = new RefreshDueSourceCatalogs(api.repo, api.refresh);
    const result = await due.execute({
      now: new Date('2026-11-29T12:00:00.000Z'),
      intervalMs: 60_000,
      limit: 10,
    });
    assert.equal(result.attempted, 1);
    assert.equal(result.refreshed, 1);
    assert.equal(result.failed, 0);
    const row = await api.repo.findById(ACCOUNT, created.id);
    assert.equal(row?.status, 'ok');
    assert.ok(row?.lastIngestedAt);

    const scheduler = new IntervalSourceCatalogRefreshScheduler(
      due,
      0,
      60_000,
      10,
    );
    scheduler.start();
    assert.equal((scheduler as unknown as { timer: unknown }).timer, null);
  });

  it('registers refresh route in catalogs', () => {
    const routes = createSourcesRoutes({
      listSources: {} as never,
      createSource: {} as never,
      updateSource: {} as never,
      deleteSource: {} as never,
      testSource: {} as never,
      refreshSourceCatalog: {} as never,
    });
    assert.ok(
      routes.some(
        (route) =>
          route.method === 'POST' &&
          route.path === '/api/v1/sources/{id}/refresh',
      ),
    );
    assert.ok(
      ROUTE_CATALOG.some(
        (entry) => entry.operationId === 'refreshSourceCatalog',
      ),
    );
    assert.ok(
      MVP_V1_OPERATIONS.some(
        (entry) =>
          entry.operationId === 'refreshSourceCatalog' && entry.implemented,
      ),
    );
  });
});

function buildHarness(options: { playlist: string }) {
  const registry = buildSourceRegistryApi();
  let playlist = options.playlist;
  let failNext = false;

  const httpClient: SourceHttpClient = {
    async request() {
      if (failNext) {
        failNext = false;
        throw new Error('upstream down');
      }
      return {
        statusCode: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
        body: new TextEncoder().encode(playlist),
      };
    },
  };

  const parser: M3uPlaylistParser = {
    async parse(bytes) {
      const text = new TextDecoder().decode(bytes);
      const lines = text.split(/\r?\n/);
      const entries = [];
      let pending: { title: string; tvgId: string | null } | null = null;
      let lineNumber = 0;
      for (const line of lines) {
        lineNumber += 1;
        if (line.startsWith('#EXTINF:')) {
          const title = line.split(',').slice(1).join(',').trim() || 'Channel';
          const tvgMatch = /tvg-id="([^"]*)"/.exec(line);
          pending = { title, tvgId: tvgMatch?.[1] ?? null };
          continue;
        }
        if (pending && line && !line.startsWith('#')) {
          entries.push({
            lineNumber,
            durationSec: -1,
            title: pending.title,
            tvgId: pending.tvgId,
            tvgName: pending.title,
            tvgLogo: null,
            groupTitle: null,
            streamUri: line.trim(),
          });
          pending = null;
        }
      }
      return {
        entries,
        stats: {
          entryCount: entries.length,
          skippedLineCount: 0,
          bytesRead: bytes.byteLength,
          encoding: 'utf-8',
        },
      };
    },
  };

  const xtream: XtreamCodesClient = {
    authenticate: async () => ({
      status: 'active',
      username: null,
      expDate: null,
      maxConnections: null,
      allowedOutputFormats: [],
    }),
    fetchLiveCategories: async () => [],
    fetchLiveStreams: async () => [],
    fetchVodCategories: async () => [],
    fetchVodStreams: async () => [],
    fetchSeriesCategories: async () => [],
    fetchSeries: async () => [],
    fetchCatalog: async () => emptyXtream(),
  };

  const fetchSourceUrlSafely = new FetchSourceUrlSafely(
    registry.validateSourceUrl,
    httpClient,
    {
      timeoutMs: 5_000,
      maxRedirects: 3,
      maxResponseBytes: 1_000_000,
    },
  );
  const parseM3uPlaylist = new ParseM3uPlaylist(parser, {
    maxEntries: 10_000,
    maxBytes: 1_000_000,
    maxLineLength: 16_384,
    timeoutMs: 5_000,
    maxOldGenerationSizeMb: 64,
  });
  const channels = new InMemoryCatalogChannelRepository();
  const items = new InMemoryCatalogItemRepository();
  const clock = new InMemoryAccountSyncClock();
  const refresh = new RefreshSourceCatalog(
    registry.repo,
    registry.cipher,
    fetchSourceUrlSafely,
    parseM3uPlaylist,
    new FetchXtreamCatalog(xtream),
    new NormalizeCanonicalCatalog(),
    channels,
    items,
    clock,
    5_000,
    60 * 60 * 1000,
  );

  return {
    repo: registry.repo,
    create: registry.create,
    list: new ListSources(registry.repo, 60 * 60 * 1000),
    listChannels: new ListCatalogChannels(channels),
    refresh,
    setPlaylist(next: string) {
      playlist = next;
    },
    failNextFetch() {
      failNext = true;
    },
  };
}

function emptyXtream(): XtreamCatalogSnapshot {
  return {
    auth: {
      status: 'active',
      username: null,
      expDate: null,
      maxConnections: null,
      allowedOutputFormats: [],
    },
    liveCategories: [],
    liveStreams: [],
    vodCategories: [],
    vodStreams: [],
    seriesCategories: [],
    series: [],
  };
}
