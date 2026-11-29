import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GetCatalogItem } from '../../src/application/catalog/get-catalog-item.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import {
  catalogItemFromCanonical,
  mergeCatalogItemStreams,
} from '../../src/domain/catalog/catalog-item.js';
import {
  mergeOrderedStreamBindings,
  playableOrderedStreamRefs,
  streamBindingsFromCanonicalSources,
} from '../../src/domain/catalog/catalog-stream-mapping.js';
import type { M3uEntry } from '../../src/domain/catalog/m3u-entry.js';
import type { XtreamCatalogSnapshot } from '../../src/domain/catalog/xtream-catalog.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PROVIDER = 'miiptv';
const SRC_M3U = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SRC_XTREAM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SRC_PROP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('BE-048 multi-source mapping per channel', () => {
  it('orders playable stream refs by source priority then stream priority', () => {
    const bindings = streamBindingsFromCanonicalSources([
      {
        sourceId: SRC_M3U,
        kind: 'm3u',
        streamUri: 'https://cdn.example/bbc-b.m3u8',
        protocol: 'hls',
        priority: 5,
      },
      {
        sourceId: SRC_XTREAM,
        kind: 'xtream',
        streamUri: 'https://panel.example/live/u/p/1.ts',
        protocol: 'ts',
        priority: 1,
      },
      {
        sourceId: SRC_M3U,
        kind: 'm3u',
        streamUri: 'https://cdn.example/bbc-a.m3u8',
        protocol: 'hls',
        priority: 5,
      },
      {
        sourceId: SRC_PROP,
        kind: 'proprietary',
        streamUri: 'https://cdn.example/bbc',
        protocol: null,
        priority: 0,
      },
    ]);

    assert.deepEqual(bindings[0], {
      sourceId: SRC_PROP,
      protocol: null,
      priority: 0,
      streamPriority: 0,
    });
    assert.deepEqual(playableOrderedStreamRefs(bindings), [
      {
        sourceId: SRC_XTREAM,
        protocol: 'ts',
        priority: 1,
        streamPriority: 0,
      },
      {
        sourceId: SRC_M3U,
        protocol: 'hls',
        priority: 5,
        streamPriority: 0,
      },
    ]);
  });

  it('merges stream refs across scopes and keeps failover order', () => {
    const merged = mergeOrderedStreamBindings(
      [
        {
          sourceId: SRC_M3U,
          protocol: 'hls',
          priority: 3,
          streamPriority: 0,
        },
      ],
      [
        {
          sourceId: SRC_PROP,
          protocol: 'hls',
          priority: 0,
          streamPriority: 0,
        },
        {
          sourceId: SRC_M3U,
          protocol: 'hls',
          priority: 9,
          streamPriority: 1,
        },
      ],
    );
    assert.deepEqual(merged, [
      {
        sourceId: SRC_PROP,
        protocol: 'hls',
        priority: 0,
        streamPriority: 0,
      },
      {
        sourceId: SRC_M3U,
        protocol: 'hls',
        priority: 3,
        streamPriority: 0,
      },
    ]);
  });

  it('keeps ordered streams when a channel is de-duplicated across sources', () => {
    const normalize = new NormalizeCanonicalCatalog();
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: SRC_M3U,
        priority: 5,
        entries: [
          entry({
            title: 'BBC',
            tvgId: 'BBC1.uk',
            tvgName: 'BBC One',
            streamUri: 'https://cdn.example/bbc.m3u8',
          }),
        ],
      },
      {
        kind: 'xtream',
        sourceId: SRC_XTREAM,
        priority: 1,
        catalog: xtream({
          liveStreams: [
            {
              streamId: '1',
              name: 'BBC One HD',
              categoryId: null,
              streamIcon: null,
              epgChannelId: 'BBC1.uk',
              streamUrl: 'https://panel.example/live/u/p/1.ts',
            },
          ],
        }),
      },
    ]);
    assert.equal(result.items.length, 1);
    const item = catalogItemFromCanonical(result.items[0]!);
    assert.equal(item.type, 'channel');
    assert.deepEqual(item.streams, [
      {
        sourceId: SRC_XTREAM,
        protocol: 'ts',
        priority: 1,
        streamPriority: 0,
      },
      {
        sourceId: SRC_M3U,
        protocol: 'hls',
        priority: 5,
        streamPriority: 0,
      },
    ]);
  });

  it('unions account and shared streams on content detail for failover', async () => {
    const repo = new InMemoryCatalogItemRepository();
    const getItem = new GetCatalogItem(repo);
    const contentId = 'eeeeeeee-eeee-5eee-8eee-eeeeeeeeeeee';

    await repo.replaceAccountItems(ACCOUNT, [
      {
        contentId,
        type: 'channel',
        title: 'News Account',
        synopsis: null,
        durationSec: null,
        artwork: { poster: null, banner: null },
        genres: ['News'],
        streams: [
          {
            sourceId: SRC_M3U,
            protocol: 'hls',
            priority: 4,
            streamPriority: 0,
          },
          {
            sourceId: SRC_XTREAM,
            protocol: 'ts',
            priority: 2,
            streamPriority: 0,
          },
        ],
      },
    ]);
    await repo.replaceSharedItems(PROVIDER, [
      {
        contentId,
        type: 'channel',
        title: 'News Shared',
        synopsis: null,
        durationSec: null,
        artwork: { poster: null, banner: null },
        genres: ['World'],
        streams: [
          {
            sourceId: SRC_PROP,
            protocol: 'hls',
            priority: 0,
            streamPriority: 0,
          },
        ],
      },
    ]);

    const detail = await getItem.execute({
      accountId: ACCOUNT,
      contentId,
    });
    assert.equal(detail.title, 'News Account');
    assert.deepEqual(detail.genres, ['News']);
    assert.deepEqual(detail.streams, [
      { sourceId: SRC_PROP, protocol: 'hls', priority: 0 },
      { sourceId: SRC_XTREAM, protocol: 'ts', priority: 2 },
      { sourceId: SRC_M3U, protocol: 'hls', priority: 4 },
    ]);
  });

  it('prefers account metadata while merging stream lists', () => {
    const account = {
      contentId: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd',
      type: 'channel' as const,
      title: 'Account Title',
      synopsis: null,
      durationSec: null,
      artwork: { poster: 'https://cdn.example/a.png', banner: null },
      genres: ['News'],
      streams: [
        {
          sourceId: SRC_M3U,
          protocol: 'hls' as const,
          priority: 2,
          streamPriority: 0,
        },
      ],
    };
    const shared = {
      contentId: account.contentId,
      type: 'channel' as const,
      title: 'Shared Title',
      synopsis: null,
      durationSec: null,
      artwork: { poster: null, banner: null },
      genres: ['World'],
      streams: [
        {
          sourceId: SRC_PROP,
          protocol: 'dash' as const,
          priority: 0,
          streamPriority: 0,
        },
      ],
    };
    const merged = mergeCatalogItemStreams(account, shared);
    assert.equal(merged.title, 'Account Title');
    assert.deepEqual(merged.artwork, {
      poster: 'https://cdn.example/a.png',
      banner: null,
    });
    assert.deepEqual(merged.streams, [
      {
        sourceId: SRC_PROP,
        protocol: 'dash',
        priority: 0,
        streamPriority: 0,
      },
      {
        sourceId: SRC_M3U,
        protocol: 'hls',
        priority: 2,
        streamPriority: 0,
      },
    ]);
  });
});

function entry(
  overrides: Partial<M3uEntry> &
    Pick<M3uEntry, 'title' | 'streamUri'> & { lineNumber?: number },
): M3uEntry {
  return {
    lineNumber: overrides.lineNumber ?? 1,
    durationSec: overrides.durationSec ?? -1,
    title: overrides.title,
    tvgId: overrides.tvgId ?? null,
    tvgName: overrides.tvgName ?? null,
    tvgLogo: overrides.tvgLogo ?? null,
    groupTitle: overrides.groupTitle ?? null,
    streamUri: overrides.streamUri,
  };
}

function xtream(
  overrides: Partial<XtreamCatalogSnapshot> = {},
): XtreamCatalogSnapshot {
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
    ...overrides,
  };
}
