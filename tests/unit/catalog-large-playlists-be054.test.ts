import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TextEncoder } from 'node:util';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from '../../src/application/catalog/list-catalog-vod.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { ParseM3uPlaylist } from '../../src/application/catalog/parse-m3u-playlist.js';
import { RefreshSourceCatalog } from '../../src/application/catalog/refresh-source-catalog.js';
import { SearchCatalog } from '../../src/application/catalog/search-catalog.js';
import { FetchXtreamCatalog } from '../../src/application/catalog/fetch-xtream-catalog.js';
import type { M3uPlaylistParser } from '../../src/application/ports/m3u-playlist-parser.js';
import type { SourceHttpClient } from '../../src/application/ports/source-http-client.js';
import type { XtreamCodesClient } from '../../src/application/ports/xtream-codes-client.js';
import { FetchSourceUrlSafely } from '../../src/application/sources/fetch-source-url-safely.js';
import { CATALOG_INGEST_BATCH_SIZE } from '../../src/domain/catalog/catalog-ingest-batch.js';
import {
  compareCatalogSearchHits,
  type CatalogSearchHit,
} from '../../src/domain/catalog/catalog-search.js';
import type { CatalogChannel } from '../../src/domain/catalog/catalog-channel.js';
import type { CatalogItem } from '../../src/domain/catalog/catalog-item.js';
import type { XtreamCatalogSnapshot } from '../../src/domain/catalog/xtream-catalog.js';
import { InMemoryAccountSyncClock } from '../../src/infrastructure/persistence/in-memory-account-sync-clock.js';
import { InMemoryCatalogChannelRepository } from '../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { buildSourceRegistryApi } from '../helpers/source-use-cases.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const SOURCE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SOURCE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROVIDER = 'miiptv';
const PLAYLIST_COUNT = 2500;

describe('BE-054 large playlist ingest, indexes, and pages', () => {
  it('ingests a source in batches and keeps sibling rows', async () => {
    const items = new InMemoryCatalogItemRepository();
    const channels = new InMemoryCatalogChannelRepository();

    const sibling = channelItem(0, SOURCE_A, 'Sibling One');
    const first = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_A,
      items: [sibling.item],
    });
    await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: [sibling.channel],
      retainedContentIds: first.channelContentIds,
    });

    const bulk = Array.from({ length: PLAYLIST_COUNT }, (_, index) =>
      channelItem(index + 1, SOURCE_B),
    );
    const ingested = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: bulk.map((row) => row.item),
    });
    assert.equal(
      ingested.batchCount,
      Math.ceil(PLAYLIST_COUNT / CATALOG_INGEST_BATCH_SIZE),
    );
    assert.equal(ingested.itemCount, PLAYLIST_COUNT);
    assert.equal(ingested.channelContentIds.length, PLAYLIST_COUNT + 1);

    const channelIngest = await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: bulk.map((row) => row.channel),
      retainedContentIds: ingested.channelContentIds,
    });
    assert.equal(channelIngest.batchCount, ingested.batchCount);

    const listed = await items.listAccountItems(ACCOUNT);
    assert.equal(listed.length, PLAYLIST_COUNT + 1);
    assert.ok(listed.some((row) => row.title === 'Sibling One'));

    const shrunk = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: [bulk[0]!.item],
    });
    assert.equal(shrunk.itemCount, 1);
    assert.equal(shrunk.channelContentIds.length, 2);
    const after = await items.listAccountItems(ACCOUNT);
    assert.equal(after.length, 2);
    assert.ok(
      after.some((row) =>
        row.streams.some((stream) => stream.sourceId === SOURCE_A),
      ),
    );
  });

  it('updates channel group on a later ingest and keeps sibling filters', async () => {
    const items = new InMemoryCatalogItemRepository();
    const channels = new InMemoryCatalogChannelRepository();
    const original = channelItem(1, SOURCE_B);
    const firstChannel: CatalogChannel = {
      ...original.channel,
      group: 'News',
      language: 'en',
      country: 'US',
    };
    const first = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: [original.item],
    });
    await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: [firstChannel],
      retainedContentIds: first.channelContentIds,
    });

    const updated: CatalogChannel = {
      ...firstChannel,
      group: 'Sports',
      language: null,
      country: 'CA',
    };
    const second = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: [original.item],
    });
    await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: [updated],
      retainedContentIds: second.channelContentIds,
    });
    const listed = await new ListCatalogChannels(channels).execute({
      accountId: ACCOUNT,
      group: 'sports',
      limit: 10,
    });
    assert.equal(listed.items.length, 1);
    const stored = await channels.listAccountChannels(ACCOUNT);
    assert.equal(stored[0]?.group, 'Sports');
    assert.equal(stored[0]?.language, 'en');
    assert.equal(stored[0]?.country, 'CA');

    const sibling = channelItem(2, SOURCE_A);
    const siblingChannel: CatalogChannel = {
      ...sibling.channel,
      group: 'Kids',
    };
    const siblingIngest = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_A,
      items: [sibling.item],
    });
    await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: [siblingChannel],
      retainedContentIds: siblingIngest.channelContentIds,
    });
    const kept = await channels.listAccountChannels(ACCOUNT);
    const refreshed = kept.find(
      (row) => row.contentId === original.channel.contentId,
    );
    assert.equal(refreshed?.group, 'Sports');
    assert.ok(kept.some((row) => row.group === 'Kids'));
  });

  it('unions stream bindings when two sources share a content id', async () => {
    const items = new InMemoryCatalogItemRepository();
    const contentId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_A,
      items: [item({ contentId, sourceId: SOURCE_A, title: 'Shared' })],
    });
    await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: [item({ contentId, sourceId: SOURCE_B, title: 'Shared HD' })],
    });
    const rows = await items.listAccountItems(ACCOUNT);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.title, 'Shared HD');
    assert.deepEqual(rows[0]?.streams.map((stream) => stream.sourceId).sort(), [
      SOURCE_A,
      SOURCE_B,
    ]);

    await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_A,
      items: [],
    });
    const left = await items.listAccountItems(ACCOUNT);
    assert.equal(left.length, 1);
    assert.deepEqual(
      left[0]?.streams.map((stream) => stream.sourceId),
      [SOURCE_B],
    );
  });

  it('pages Home channels and VOD from the title index', async () => {
    const items = new InMemoryCatalogItemRepository();
    const channels = new InMemoryCatalogChannelRepository();
    const bulk = Array.from({ length: 400 }, (_, index) =>
      channelItem(index, SOURCE_B),
    );
    const movies = Array.from({ length: 120 }, (_, index) =>
      movieItem(index, SOURCE_B),
    );
    const ingested = await items.ingestAccountSourceItems({
      accountId: ACCOUNT,
      sourceId: SOURCE_B,
      items: [...bulk.map((row) => row.item), ...movies],
    });
    await channels.ingestAccountSourceChannels({
      accountId: ACCOUNT,
      channels: bulk.map((row) => row.channel),
      retainedContentIds: ingested.channelContentIds,
    });

    const listChannels = new ListCatalogChannels(channels);
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await listChannels.execute({
        accountId: ACCOUNT,
        limit: 50,
        cursor,
      });
      assert.ok(page.items.length > 0);
      assert.ok(page.items.length <= 50);
      for (const row of page.items) {
        assert.equal(seen.has(row.id), false);
        seen.add(row.id);
      }
      if (pages === 0) {
        assert.equal(page.items[0]?.title, 'Channel 00000');
        assert.equal(page.nextCursor, page.items[49]?.id);
      }
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null && pages < 20);
    assert.equal(seen.size, 400);
    assert.equal(cursor, null);

    const sports = await listChannels.execute({
      accountId: ACCOUNT,
      group: 'sports',
      limit: 30,
    });
    assert.equal(sports.items.length, 30);
    assert.ok(sports.nextCursor);
    assert.ok(
      sports.items.every((row) => Number(row.title.slice(-5)) % 10 === 0),
    );

    const listVod = new ListCatalogVod(items);
    const vodPage = await listVod.execute({ accountId: ACCOUNT, limit: 40 });
    assert.equal(vodPage.items.length, 40);
    assert.equal(vodPage.items[0]?.title, 'Movie 00000');
    assert.equal(vodPage.items[0]?.type, 'vod_movie');
    assert.ok(vodPage.nextCursor);
    const vodNext = await listVod.execute({
      accountId: ACCOUNT,
      limit: 40,
      cursor: vodPage.nextCursor,
    });
    assert.equal(vodNext.items[0]?.title, 'Movie 00040');
  });

  it('searches from the index in the same order as compareCatalogSearchHits', async () => {
    const channelRepo = new InMemoryCatalogChannelRepository();
    const itemRepo = new InMemoryCatalogItemRepository();
    const search = new SearchCatalog(channelRepo, itemRepo);

    await channelRepo.replaceSharedChannels(PROVIDER, [
      channel({
        contentId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        title: 'Alpha',
        genres: ['News'],
      }),
    ]);
    await channelRepo.replaceAccountChannels(ACCOUNT, [
      channel({
        contentId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        title: 'Alpha HD',
        genres: ['News'],
      }),
      channel({
        contentId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        title: 'Alpha News',
        genres: ['Sports'],
      }),
    ]);
    await itemRepo.replaceAccountItems(ACCOUNT, [
      item({
        contentId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        sourceId: SOURCE_A,
        title: 'Alpha',
        type: 'vod_movie',
        genres: ['Action'],
      }),
      item({
        contentId: '99999999-9999-4999-8999-999999999999',
        sourceId: SOURCE_A,
        title: 'Zebra',
        type: 'vod_series',
        genres: ['Alpha'],
      }),
    ]);

    const page = await search.execute({
      accountId: ACCOUNT,
      q: 'Alpha',
      limit: 10,
    });
    assert.deepEqual(
      page.items.map((row) => row.title),
      ['Alpha HD', 'Alpha News', 'Alpha', 'Zebra'],
    );
    assert.deepEqual(
      page.items.map((row) => row.type),
      ['channel', 'channel', 'vod_movie', 'vod_series'],
    );
    assert.equal(page.items.filter((row) => row.title === 'Alpha').length, 1);

    const hits: CatalogSearchHit[] = page.items.map((row) => ({
      contentId: row.id,
      type: row.type,
      title: row.title,
      artwork: row.artwork,
      genres: row.genres,
    }));
    const sorted = [...hits].sort((left, right) =>
      compareCatalogSearchHits(left, right, 'alpha'),
    );
    assert.deepEqual(
      hits.map((hit) => hit.contentId),
      sorted.map((hit) => hit.contentId),
    );

    const bulk = Array.from({ length: 300 }, (_, index) =>
      channelItem(index, SOURCE_B),
    );
    await channelRepo.replaceAccountChannels(
      ACCOUNT,
      bulk.map((row) => row.channel),
    );
    const first = await search.execute({
      accountId: ACCOUNT,
      q: 'Channel',
      limit: 20,
    });
    assert.equal(first.items.length, 20);
    assert.equal(first.items[0]?.title, 'Channel 00000');
    assert.equal(first.nextCursor, first.items[19]?.id);
    const second = await search.execute({
      accountId: ACCOUNT,
      q: 'Channel',
      limit: 20,
      cursor: first.nextCursor,
    });
    assert.equal(second.items[0]?.title, 'Channel 00020');
    const sports = await search.execute({
      accountId: ACCOUNT,
      q: 'Sports',
      limit: 15,
    });
    assert.equal(sports.items.length, 15);
    assert.ok(
      sports.items.every((row) => Number(row.title.slice(-5)) % 10 === 0),
    );
  });

  it('refreshes a large M3U without dropping the sibling source', async () => {
    const harness = buildRefreshHarness(`#EXTM3U
#EXTINF:-1 tvg-id="sibling.uk" tvg-name="Sibling One",Sibling One
https://cdn.example/sibling.m3u8
`);
    const sibling = await harness.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Sibling',
      uriRef: 'https://cdn.example/sibling.m3u',
      priority: 1,
    });
    await harness.refresh.execute({
      accountId: ACCOUNT,
      sourceId: sibling.id,
      now: new Date('2026-12-17T12:00:00.000Z'),
    });

    harness.setPlaylist(playlist(1200));
    const bulk = await harness.create.execute({
      accountId: ACCOUNT,
      kind: 'm3u',
      name: 'Bulk',
      uriRef: 'https://cdn.example/bulk.m3u',
      priority: 5,
    });
    const refreshed = await harness.refresh.execute({
      accountId: ACCOUNT,
      sourceId: bulk.id,
      now: new Date('2026-12-17T12:05:00.000Z'),
    });
    assert.equal(refreshed.refreshed, true);
    assert.equal(refreshed.itemCount, 1200);

    const titles = new Set<string>();
    let cursor: string | null = null;
    do {
      const page = await harness.listChannels.execute({
        accountId: ACCOUNT,
        limit: 200,
        cursor,
      });
      for (const row of page.items) {
        titles.add(row.title);
      }
      cursor = page.nextCursor;
    } while (cursor !== null);
    assert.equal(titles.size, 1201);
    assert.ok(titles.has('Sibling One'));
    assert.ok(titles.has('Channel 0000'));
  });

  it('adds Home and Search indexes for available catalog rows', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    const sql = readFileSync(
      join(root, 'db/migrations/006_catalog_large_playlist_indexes.sql'),
      'utf8',
    );
    for (const name of [
      'ix_items_home_account_title',
      'ix_items_home_provider_title',
      'ix_items_search_account_title',
      'ix_items_channel_group',
      'ix_streams_source_item',
    ]) {
      assert.match(sql, new RegExp(name));
    }
    assert.match(sql, /available = true/);
    assert.match(sql, /text_pattern_ops/);
  });
});

function channelItem(
  index: number,
  sourceId: string,
  title = `Channel ${String(index).padStart(5, '0')}`,
): { item: CatalogItem; channel: CatalogChannel } {
  const contentId = `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  const genres = index % 10 === 0 ? ['Sports'] : ['News'];
  const group = index % 10 === 0 ? 'Sports' : 'News';
  return {
    item: item({ contentId, sourceId, title, genres }),
    channel: channel({ contentId, title, genres, group }),
  };
}

function movieItem(index: number, sourceId: string): CatalogItem {
  return item({
    contentId: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    sourceId,
    title: `Movie ${String(index).padStart(5, '0')}`,
    type: 'vod_movie',
    genres: ['Drama'],
  });
}

function item(input: {
  readonly contentId: string;
  readonly sourceId: string;
  readonly title: string;
  readonly type?: CatalogItem['type'];
  readonly genres?: readonly string[];
}): CatalogItem {
  return {
    contentId: input.contentId,
    type: input.type ?? 'channel',
    title: input.title,
    synopsis: null,
    durationSec: null,
    artwork: { poster: null, banner: null },
    genres: input.genres ?? [],
    streams: [
      {
        sourceId: input.sourceId,
        protocol: 'hls',
        priority: 1,
        streamPriority: 0,
      },
    ],
  };
}

function channel(input: {
  readonly contentId: string;
  readonly title: string;
  readonly genres?: readonly string[];
  readonly group?: string | null;
}): CatalogChannel {
  return {
    contentId: input.contentId,
    title: input.title,
    artwork: { poster: null, banner: null },
    genres: input.genres ?? [],
    group: input.group ?? null,
    language: null,
    country: null,
  };
}

function playlist(count: number): string {
  const lines = ['#EXTM3U'];
  for (let index = 0; index < count; index += 1) {
    const n = String(index).padStart(4, '0');
    lines.push(
      `#EXTINF:-1 tvg-id="ch${n}" tvg-name="Channel ${n}",Channel ${n}`,
    );
    lines.push(`https://cdn.example/ch${n}.m3u8`);
  }
  return lines.join('\n');
}

function buildRefreshHarness(initialPlaylist: string) {
  const registry = buildSourceRegistryApi();
  let playlistBody = initialPlaylist;
  const httpClient: SourceHttpClient = {
    async request() {
      return {
        statusCode: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
        body: new TextEncoder().encode(playlistBody),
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
          encoding: 'utf-8' as const,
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
  const channels = new InMemoryCatalogChannelRepository();
  const catalogItems = new InMemoryCatalogItemRepository();
  const refresh = new RefreshSourceCatalog(
    registry.repo,
    registry.cipher,
    new FetchSourceUrlSafely(registry.validateSourceUrl, httpClient, {
      timeoutMs: 5_000,
      maxRedirects: 3,
      maxResponseBytes: 2_000_000,
    }),
    new ParseM3uPlaylist(parser, {
      maxEntries: 10_000,
      maxBytes: 2_000_000,
      maxLineLength: 16_384,
      timeoutMs: 5_000,
      maxOldGenerationSizeMb: 64,
    }),
    new FetchXtreamCatalog(xtream),
    new NormalizeCanonicalCatalog(),
    channels,
    catalogItems,
    new InMemoryAccountSyncClock(),
    5_000,
    60 * 60 * 1000,
  );
  return {
    create: registry.create,
    refresh,
    listChannels: new ListCatalogChannels(channels),
    setPlaylist(next: string) {
      playlistBody = next;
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
