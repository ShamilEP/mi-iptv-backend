import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GetCatalogItem } from '../../src/application/catalog/get-catalog-item.js';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from '../../src/application/catalog/list-catalog-vod.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { SearchCatalog } from '../../src/application/catalog/search-catalog.js';
import { catalogItemsFromCanonical } from '../../src/domain/catalog/catalog-item.js';
import { InMemoryCatalogChannelRepository } from '../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { createCatalogRoutes } from '../../src/presentation/http/routes/catalog-routes.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import type { M3uEntry } from '../../src/domain/catalog/m3u-entry.js';
import type { ProprietaryCatalogSnapshot } from '../../src/domain/catalog/proprietary-catalog.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PROVIDER = 'miiptv';
const SRC_M3U = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SRC_PROP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLASH_ID = 'cccccccc-cccc-5ccc-8ccc-cccccccccccc';

describe('BE-051 GET /catalog/vod and /catalog/items/{id}', () => {
  it('lists VOD home rows with type, genre, and source filters plus pagination', async () => {
    const repo = new InMemoryCatalogItemRepository();
    const list = new ListCatalogVod(repo);
    const normalize = new NormalizeCanonicalCatalog();

    const user = normalize.execute([
      {
        kind: 'm3u',
        sourceId: SRC_M3U,
        priority: 2,
        entries: [
          entry({
            title: 'Alpha Movie',
            groupTitle: 'Movies',
            streamUri: 'https://cdn.example/alpha.mp4',
            durationSec: 5400,
          }),
          entry({
            title: 'Beta Series Box',
            groupTitle: 'Series',
            streamUri: 'https://cdn.example/beta/index.m3u8',
            lineNumber: 2,
          }),
          entry({
            title: 'Live News',
            groupTitle: 'News',
            streamUri: 'https://cdn.example/news/live.m3u8',
            lineNumber: 3,
          }),
        ],
      },
    ]);
    const proprietary = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: SRC_PROP,
        priority: 0,
        catalog: proprietarySnapshot({
          movies: [
            {
              id: 'mv-gamma',
              title: 'Gamma Action',
              synopsis: 'Explosive chase.',
              posterUrl: 'https://cdn.example/gamma.jpg',
              bannerUrl: null,
              genres: ['Action'],
              year: 2020,
              durationSeconds: 7200,
              streamUrl: 'https://cdn.example/gamma',
              protocol: 'hls',
            },
          ],
          series: [
            {
              id: 'sr-delta',
              title: 'Delta Mystery',
              synopsis: 'Small town secrets.',
              posterUrl: 'https://cdn.example/delta.jpg',
              bannerUrl: 'https://cdn.example/delta-banner.jpg',
              genres: ['Mystery'],
              year: 2019,
            },
          ],
        }),
      },
    ]);

    await repo.replaceAccountItems(ACCOUNT, [
      ...catalogItemsFromCanonical(user.items),
      {
        contentId: CLASH_ID,
        type: 'vod_movie',
        title: 'Shared Clash',
        synopsis: 'Account wins',
        durationSec: 100,
        artwork: { poster: null, banner: null },
        genres: ['Drama'],
        streams: [
          {
            sourceId: SRC_M3U,
            protocol: 'hls',
            priority: 1,
            streamPriority: 0,
          },
        ],
      },
    ]);
    await repo.replaceSharedItems(PROVIDER, [
      ...catalogItemsFromCanonical(proprietary.items),
      {
        contentId: CLASH_ID,
        type: 'vod_movie',
        title: 'Shared Clash Proprietary',
        synopsis: 'Shared loses',
        durationSec: 200,
        artwork: { poster: null, banner: null },
        genres: ['Drama'],
        streams: [
          {
            sourceId: SRC_PROP,
            protocol: 'dash',
            priority: 0,
            streamPriority: 0,
          },
        ],
      },
    ]);

    const all = await list.execute({ accountId: ACCOUNT, limit: 50 });
    assert.equal(all.items.length, 5);
    assert.equal(all.nextCursor, null);
    assert.ok(
      all.items.every(
        (item) => item.type === 'vod_movie' || item.type === 'vod_series',
      ),
    );
    assert.deepEqual(all.items.map((item) => item.title).sort(), [
      'Alpha Movie',
      'Beta Series Box',
      'Delta Mystery',
      'Gamma Action',
      'Shared Clash',
    ]);
    const clash = all.items.find((item) => item.id === CLASH_ID);
    assert.ok(clash);
    assert.equal(clash.title, 'Shared Clash');

    const movies = await list.execute({
      accountId: ACCOUNT,
      type: 'vod_movie',
      limit: 50,
    });
    assert.deepEqual(movies.items.map((item) => item.title).sort(), [
      'Alpha Movie',
      'Gamma Action',
      'Shared Clash',
    ]);

    const action = await list.execute({
      accountId: ACCOUNT,
      genre: 'action',
      limit: 50,
    });
    assert.deepEqual(
      action.items.map((item) => item.title),
      ['Gamma Action'],
    );

    const fromProp = await list.execute({
      accountId: ACCOUNT,
      sourceId: SRC_PROP,
      limit: 50,
    });
    // Shared Clash keeps account metadata but unions proprietary streams (BE-048).
    assert.deepEqual(fromProp.items.map((item) => item.title).sort(), [
      'Delta Mystery',
      'Gamma Action',
      'Shared Clash',
    ]);

    const page1 = await list.execute({ accountId: ACCOUNT, limit: 2 });
    assert.equal(page1.items.length, 2);
    assert.ok(page1.nextCursor);
    const page2 = await list.execute({
      accountId: ACCOUNT,
      cursor: page1.nextCursor,
      limit: 2,
    });
    assert.equal(page2.items.length, 2);
    const page3 = await list.execute({
      accountId: ACCOUNT,
      cursor: page2.nextCursor,
      limit: 2,
    });
    assert.equal(page3.items.length, 1);
    assert.equal(page3.nextCursor, null);

    await assert.rejects(
      () =>
        list.execute({
          accountId: ACCOUNT,
          type: 'channel',
          limit: 10,
        }),
      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        (error as { code: string }).code === 'CATALOG_FILTER_INVALID',
    );
  });

  it('returns content detail with synopsis, art, duration, and stream metadata only', async () => {
    const repo = new InMemoryCatalogItemRepository();
    const getItem = new GetCatalogItem(repo);
    const normalize = new NormalizeCanonicalCatalog();
    const proprietary = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: SRC_PROP,
        priority: 0,
        catalog: proprietarySnapshot({
          movies: [
            {
              id: 'mv-1',
              title: 'Arrival',
              synopsis: 'Linguists meet aliens.',
              posterUrl: 'https://cdn.example/arrival.jpg',
              bannerUrl: 'https://cdn.example/arrival-banner.jpg',
              genres: ['Sci-Fi'],
              year: 2016,
              durationSeconds: 6960,
              streamUrl: 'https://cdn.example/arrival/secret.m3u8',
              protocol: 'hls',
            },
          ],
        }),
      },
    ]);
    const movie = proprietary.items.find((item) => item.title === 'Arrival');
    assert.ok(movie);
    assert.equal(movie.synopsis, 'Linguists meet aliens.');
    assert.equal(movie.durationSec, 6960);

    await repo.replaceSharedItems(
      PROVIDER,
      catalogItemsFromCanonical(proprietary.items),
    );

    const detail = await getItem.execute({
      accountId: ACCOUNT,
      contentId: movie.contentId,
    });
    assert.equal(detail.id, movie.contentId);
    assert.equal(detail.type, 'vod_movie');
    assert.equal(detail.title, 'Arrival');
    assert.equal(detail.synopsis, 'Linguists meet aliens.');
    assert.equal(detail.durationSec, 6960);
    assert.deepEqual(detail.artwork, {
      poster: 'https://cdn.example/arrival.jpg',
      banner: 'https://cdn.example/arrival-banner.jpg',
    });
    assert.deepEqual(detail.genres, ['Sci-Fi']);
    assert.deepEqual(detail.streams, [
      { sourceId: SRC_PROP, protocol: 'hls', priority: 0 },
    ]);
    assert.equal(JSON.stringify(detail).includes('secret.m3u8'), false);

    await assert.rejects(
      () =>
        getItem.execute({
          accountId: ACCOUNT,
          contentId: '00000000-0000-5000-8000-000000000000',
        }),
      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        (error as { code: string }).code === 'CATALOG_ITEM_NOT_FOUND',
    );
  });

  it('exposes HTTP routes and marks MVP inventory implemented', async () => {
    const channelRepo = new InMemoryCatalogChannelRepository();
    const itemRepo = new InMemoryCatalogItemRepository();
    const routes = createCatalogRoutes({
      listCatalogChannels: new ListCatalogChannels(channelRepo),
      listCatalogVod: new ListCatalogVod(itemRepo),
      getCatalogItem: new GetCatalogItem(itemRepo),
      searchCatalog: new SearchCatalog(channelRepo, itemRepo),
    });

    const vodRoute = routes.find(
      (route) => route.path === '/api/v1/catalog/vod',
    );
    const itemRoute = routes.find(
      (route) => route.path === '/api/v1/catalog/items/{id}',
    );
    assert.ok(vodRoute);
    assert.ok(itemRoute);

    for (const operationId of ['listCatalogVod', 'getCatalogItem'] as const) {
      const catalogEntry = ROUTE_CATALOG.find(
        (entry) => entry.operationId === operationId,
      );
      assert.ok(catalogEntry);
      const inv = MVP_V1_OPERATIONS.find(
        (op) => op.operationId === operationId,
      );
      assert.equal(inv?.implemented, true);
    }

    const unauthorized = await vodRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/vod',
      headers: {},
      query: {},
      accountId: null,
    });
    assert.equal(unauthorized.statusCode, 401);

    await itemRepo.replaceAccountItems(ACCOUNT, [
      {
        contentId: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd',
        type: 'vod_series',
        title: 'Zulu Series',
        synopsis: null,
        durationSec: null,
        artwork: { poster: null, banner: null },
        genres: ['Drama'],
        streams: [],
      },
    ]);

    const listOk = await vodRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/vod',
      headers: {},
      query: { limit: '10' },
      accountId: ACCOUNT,
    });
    assert.equal(listOk.statusCode, 200);
    assert.deepEqual(listOk.body, {
      items: [
        {
          id: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd',
          type: 'vod_series',
          title: 'Zulu Series',
          artwork: { poster: null, banner: null },
          genres: ['Drama'],
        },
      ],
      nextCursor: null,
    });

    const detailOk = await itemRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/items/dddddddd-dddd-5ddd-8ddd-dddddddddddd',
      headers: {},
      params: { id: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd' },
      query: {},
      accountId: ACCOUNT,
    });
    assert.equal(detailOk.statusCode, 200);
    assert.deepEqual(detailOk.body, {
      id: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd',
      type: 'vod_series',
      title: 'Zulu Series',
      synopsis: null,
      durationSec: null,
      artwork: { poster: null, banner: null },
      genres: ['Drama'],
      streams: [],
    });

    const missing = await itemRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/items/00000000-0000-5000-8000-000000000000',
      headers: {},
      params: { id: '00000000-0000-5000-8000-000000000000' },
      query: {},
      accountId: ACCOUNT,
    });
    assert.equal(missing.statusCode, 404);
  });

  it('maps proprietary synopsis and duration onto canonical VOD', () => {
    const normalize = new NormalizeCanonicalCatalog();
    const result = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: SRC_PROP,
        priority: 0,
        catalog: proprietarySnapshot({
          movies: [
            {
              id: 'mv-1',
              title: 'Dune',
              synopsis: 'Desert planet.',
              posterUrl: null,
              bannerUrl: null,
              genres: ['Sci-Fi'],
              year: 2021,
              durationSeconds: 9359,
              streamUrl: 'https://cdn.example/dune',
              protocol: 'dash',
            },
          ],
          series: [
            {
              id: 'sr-1',
              title: 'Foundation',
              synopsis: 'Psychohistory.',
              posterUrl: null,
              bannerUrl: null,
              genres: ['Sci-Fi'],
              year: 2021,
            },
          ],
        }),
      },
      {
        kind: 'm3u',
        sourceId: SRC_M3U,
        priority: 1,
        entries: [
          entry({
            title: 'Local Film',
            groupTitle: 'Movies',
            streamUri: 'https://cdn.example/local.mp4',
            durationSec: 3600,
          }),
        ],
      },
    ]);
    const dune = result.items.find((item) => item.title === 'Dune');
    const foundation = result.items.find((item) => item.title === 'Foundation');
    const local = result.items.find((item) => item.title === 'Local Film');
    assert.equal(dune?.synopsis, 'Desert planet.');
    assert.equal(dune?.durationSec, 9359);
    assert.equal(foundation?.synopsis, 'Psychohistory.');
    assert.equal(foundation?.durationSec, null);
    assert.equal(local?.durationSec, 3600);
    assert.equal(local?.synopsis, null);
  });
});

function entry(
  partial: Partial<M3uEntry> & {
    readonly title: string;
    readonly streamUri: string;
  },
): M3uEntry {
  return {
    title: partial.title,
    tvgId: partial.tvgId ?? null,
    tvgName: partial.tvgName ?? null,
    tvgLogo: partial.tvgLogo ?? null,
    groupTitle: partial.groupTitle ?? null,
    streamUri: partial.streamUri,
    durationSec: partial.durationSec ?? -1,
    lineNumber: partial.lineNumber ?? 1,
  };
}

function proprietarySnapshot(
  partial: Partial<
    Pick<ProprietaryCatalogSnapshot, 'channels' | 'movies' | 'series'>
  > = {},
): ProprietaryCatalogSnapshot {
  return {
    auth: {
      apiVersion: '1',
      subject: 'catalog-service',
      expiresAt: null,
    },
    channels: partial.channels ?? [],
    movies: partial.movies ?? [],
    series: partial.series ?? [],
  };
}
