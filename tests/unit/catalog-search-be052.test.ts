import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GetCatalogItem } from '../../src/application/catalog/get-catalog-item.js';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from '../../src/application/catalog/list-catalog-vod.js';
import { SearchCatalog } from '../../src/application/catalog/search-catalog.js';
import { catalogChannelsFromCanonical } from '../../src/domain/catalog/catalog-channel.js';
import { catalogItemsFromCanonical } from '../../src/domain/catalog/catalog-item.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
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

describe('BE-052 GET /catalog/search', () => {
  it('matches title and genre with exact + prefix, grouped by type', async () => {
    const channelRepo = new InMemoryCatalogChannelRepository();
    const itemRepo = new InMemoryCatalogItemRepository();
    const search = new SearchCatalog(channelRepo, itemRepo);
    const normalize = new NormalizeCanonicalCatalog();

    const user = normalize.execute([
      {
        kind: 'm3u',
        sourceId: SRC_M3U,
        priority: 2,
        entries: [
          entry({
            title: 'Action News',
            groupTitle: 'News',
            streamUri: 'https://cdn.example/action-news.m3u8',
          }),
          entry({
            title: 'Action Replay Movie',
            groupTitle: 'Movies',
            streamUri: 'https://cdn.example/action-replay.mp4',
            durationSec: 5400,
            lineNumber: 2,
          }),
          entry({
            title: 'Sports Central',
            groupTitle: 'Sports',
            streamUri: 'https://cdn.example/sports.m3u8',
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
          channels: [
            {
              id: 'ch-act',
              name: 'Action Live',
              number: 1,
              logoUrl: null,
              group: 'News',
              genres: ['News'],
              streamUrl: 'https://cdn.example/action-live',
              protocol: 'hls',
            },
          ],
          movies: [
            {
              id: 'mv-act',
              title: 'Action',
              synopsis: null,
              posterUrl: null,
              bannerUrl: null,
              genres: ['Action'],
              year: 2021,
              durationSeconds: 7200,
              streamUrl: 'https://cdn.example/action',
              protocol: 'hls',
            },
          ],
          series: [
            {
              id: 'sr-drama',
              title: 'Quiet Hours',
              synopsis: null,
              posterUrl: null,
              bannerUrl: null,
              genres: ['Drama'],
              year: 2018,
            },
            {
              id: 'sr-act',
              title: 'Night Watch',
              synopsis: null,
              posterUrl: null,
              bannerUrl: null,
              genres: ['Action'],
              year: 2020,
            },
          ],
        }),
      },
    ]);

    await channelRepo.replaceAccountChannels(
      ACCOUNT,
      catalogChannelsFromCanonical(user.items),
    );
    await channelRepo.replaceSharedChannels(
      PROVIDER,
      catalogChannelsFromCanonical(proprietary.items),
    );
    await itemRepo.replaceAccountItems(
      ACCOUNT,
      catalogItemsFromCanonical(user.items),
    );
    await itemRepo.replaceSharedItems(
      PROVIDER,
      catalogItemsFromCanonical(proprietary.items),
    );

    const page = await search.execute({ accountId: ACCOUNT, q: 'Action' });
    assert.equal(page.nextCursor, null);
    const types = page.items.map((item) => item.type);
    assert.deepEqual(
      [...new Set(types)],
      ['channel', 'vod_movie', 'vod_series'],
    );
    assert.ok(
      types.indexOf('channel') < types.indexOf('vod_movie') &&
        types.indexOf('vod_movie') < types.indexOf('vod_series'),
    );

    const titles = page.items.map((item) => item.title);
    assert.ok(titles.includes('Action'));
    assert.ok(titles.includes('Action Live'));
    assert.ok(titles.includes('Action News'));
    assert.ok(titles.includes('Action Replay Movie'));
    assert.ok(titles.includes('Night Watch'));
    assert.ok(!titles.includes('Quiet Hours'));
    assert.ok(!titles.includes('Sports Central'));

    // Exact title "Action" ranks ahead of prefix title matches within vod_movie.
    const movieTitles = page.items
      .filter((item) => item.type === 'vod_movie')
      .map((item) => item.title);
    assert.equal(movieTitles[0], 'Action');

    const genreOnly = await search.execute({
      accountId: ACCOUNT,
      q: 'Drama',
    });
    assert.deepEqual(
      genreOnly.items.map((item) => item.title),
      ['Quiet Hours'],
    );

    const prefix = await search.execute({
      accountId: ACCOUNT,
      q: 'act',
    });
    assert.ok(prefix.items.some((item) => item.title === 'Action'));
    assert.ok(prefix.items.some((item) => item.title === 'Action Live'));
  });

  it('paginates with SEARCH defaults and rejects empty q', async () => {
    const channelRepo = new InMemoryCatalogChannelRepository();
    const itemRepo = new InMemoryCatalogItemRepository();
    const search = new SearchCatalog(channelRepo, itemRepo);

    await channelRepo.replaceAccountChannels(ACCOUNT, [
      {
        contentId: 'cccccccc-cccc-5ccc-8ccc-cccccccccccc',
        title: 'Alpha One',
        artwork: { poster: null, banner: null },
        genres: [],
        group: null,
        language: null,
        country: null,
      },
      {
        contentId: 'dddddddd-dddd-5ddd-8ddd-dddddddddddd',
        title: 'Alpha Two',
        artwork: { poster: null, banner: null },
        genres: [],
        group: null,
        language: null,
        country: null,
      },
      {
        contentId: 'eeeeeeee-eeee-5eee-8eee-eeeeeeeeeeee',
        title: 'Alpha Three',
        artwork: { poster: null, banner: null },
        genres: [],
        group: null,
        language: null,
        country: null,
      },
    ]);

    const first = await search.execute({
      accountId: ACCOUNT,
      q: 'Alpha',
      limit: 2,
    });
    assert.equal(first.items.length, 2);
    assert.equal(first.nextCursor, first.items[1]?.id);

    const second = await search.execute({
      accountId: ACCOUNT,
      q: 'Alpha',
      limit: 2,
      cursor: first.nextCursor,
    });
    assert.equal(second.items.length, 1);
    assert.equal(second.nextCursor, null);

    await assert.rejects(
      () => search.execute({ accountId: ACCOUNT, q: '   ' }),
      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        (error as { code: string }).code === 'CATALOG_SEARCH_QUERY_INVALID',
    );
  });

  it('exposes the HTTP route and marks MVP inventory implemented', async () => {
    const channelRepo = new InMemoryCatalogChannelRepository();
    const itemRepo = new InMemoryCatalogItemRepository();
    const routes = createCatalogRoutes({
      listCatalogChannels: new ListCatalogChannels(channelRepo),
      listCatalogVod: new ListCatalogVod(itemRepo),
      getCatalogItem: new GetCatalogItem(itemRepo),
      searchCatalog: new SearchCatalog(channelRepo, itemRepo),
    });

    const searchRoute = routes.find(
      (route) => route.path === '/api/v1/catalog/search',
    );
    assert.ok(searchRoute);

    const catalogEntry = ROUTE_CATALOG.find(
      (entry) => entry.operationId === 'searchCatalog',
    );
    assert.ok(catalogEntry);
    assert.equal(catalogEntry.method, 'GET');
    assert.equal(catalogEntry.path, '/api/v1/catalog/search');

    const inv = MVP_V1_OPERATIONS.find(
      (op) => op.operationId === 'searchCatalog',
    );
    assert.equal(inv?.implemented, true);

    const unauthorized = await searchRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/search',
      headers: {},
      query: { q: 'news' },
      accountId: null,
    });
    assert.equal(unauthorized.statusCode, 401);

    await channelRepo.replaceAccountChannels(ACCOUNT, [
      {
        contentId: 'ffffffff-ffff-5fff-8fff-ffffffffffff',
        title: 'News 24',
        artwork: { poster: null, banner: null },
        genres: ['News'],
        group: null,
        language: null,
        country: null,
      },
    ]);

    const ok = await searchRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/search',
      headers: {},
      query: { q: 'News' },
      accountId: ACCOUNT,
    });
    assert.equal(ok.statusCode, 200);
    const body = ok.body as {
      items: readonly { id: string; type: string; title: string }[];
      nextCursor: string | null;
    };
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0]?.title, 'News 24');
    assert.equal(body.items[0]?.type, 'channel');
    assert.equal(body.nextCursor, null);

    const badQuery = await searchRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/search',
      headers: {},
      query: {},
      accountId: ACCOUNT,
    });
    assert.equal(badQuery.statusCode, 400);
  });
});

function entry(input: {
  readonly title: string;
  readonly groupTitle: string;
  readonly streamUri: string;
  readonly durationSec?: number;
  readonly lineNumber?: number;
}): M3uEntry {
  return {
    lineNumber: input.lineNumber ?? 1,
    title: input.title,
    tvgId: null,
    tvgName: null,
    tvgLogo: null,
    groupTitle: input.groupTitle,
    durationSec: input.durationSec ?? null,
    streamUri: input.streamUri,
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
