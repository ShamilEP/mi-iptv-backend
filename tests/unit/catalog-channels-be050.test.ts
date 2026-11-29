import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GetCatalogItem } from '../../src/application/catalog/get-catalog-item.js';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from '../../src/application/catalog/list-catalog-vod.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { SearchCatalog } from '../../src/application/catalog/search-catalog.js';
import {
  catalogChannelsFromCanonical,
  withChannelFilterOverrides,
} from '../../src/domain/catalog/catalog-channel.js';
import { InMemoryCatalogChannelRepository } from '../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { createCatalogRoutes } from '../../src/presentation/http/routes/catalog-routes.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import type { M3uEntry } from '../../src/domain/catalog/m3u-entry.js';
import type { ProprietaryCatalogSnapshot } from '../../src/domain/catalog/proprietary-catalog.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PROVIDER = 'miiptv';
const CLASH_ID = 'bbbbbbbb-bbbb-5bbb-8bbb-bbbbbbbbbbbb';

describe('BE-050 GET /catalog/channels', () => {
  it('merges user-source and proprietary channels with filters and pagination', async () => {
    const repo = new InMemoryCatalogChannelRepository();
    const list = new ListCatalogChannels(repo);
    const normalize = new NormalizeCanonicalCatalog();

    const user = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 2,
        entries: [
          entry({
            title: 'Alpha News',
            tvgId: 'alpha.news',
            groupTitle: 'News',
            streamUri: 'https://cdn.example/alpha/index.m3u8',
          }),
          entry({
            title: 'Beta Sport',
            tvgId: 'beta.sport',
            groupTitle: 'Sports',
            streamUri: 'https://cdn.example/beta/index.m3u8',
            lineNumber: 2,
          }),
        ],
      },
    ]);
    const proprietary = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: 'src-prop',
        priority: 0,
        catalog: proprietarySnapshot([
          {
            id: 'p-gamma',
            name: 'Gamma Kids',
            number: 1,
            logoUrl: 'https://cdn.example/gamma.png',
            group: 'Kids',
            genres: ['Kids'],
            streamUrl: 'https://cdn.example/gamma/live',
            protocol: 'hls',
          },
        ]),
      },
    ]);

    await repo.replaceAccountChannels(ACCOUNT, [
      ...catalogChannelsFromCanonical(user.items).map((channel) =>
        channel.title === 'Alpha News'
          ? withChannelFilterOverrides(channel, {
              language: 'en',
              country: 'US',
            })
          : withChannelFilterOverrides(channel, {
              language: 'es',
              country: 'ES',
            }),
      ),
      {
        contentId: CLASH_ID,
        title: 'Shared Clash',
        artwork: { poster: null, banner: null },
        genres: ['News'],
        group: 'News',
        language: 'en',
        country: 'GB',
      },
    ]);
    await repo.replaceSharedChannels(PROVIDER, [
      ...catalogChannelsFromCanonical(proprietary.items).map((channel) =>
        withChannelFilterOverrides(channel, {
          language: 'en',
          country: 'US',
        }),
      ),
      {
        contentId: CLASH_ID,
        title: 'Shared Clash Proprietary',
        artwork: { poster: null, banner: null },
        genres: ['News'],
        group: 'News',
        language: 'en',
        country: 'GB',
      },
    ]);

    const all = await list.execute({ accountId: ACCOUNT, limit: 50 });
    assert.equal(all.items.length, 4);
    assert.equal(all.nextCursor, null);
    assert.deepEqual(all.items.map((item) => item.title).sort(), [
      'Alpha News',
      'Beta Sport',
      'Gamma Kids',
      'Shared Clash',
    ]);
    const clash = all.items.find((item) => item.id === CLASH_ID);
    assert.ok(clash);
    assert.equal(clash.title, 'Shared Clash');
    assert.equal(clash.type, 'channel');

    const news = await list.execute({
      accountId: ACCOUNT,
      group: 'news',
      limit: 50,
    });
    assert.deepEqual(news.items.map((item) => item.title).sort(), [
      'Alpha News',
      'Shared Clash',
    ]);

    const enUs = await list.execute({
      accountId: ACCOUNT,
      language: 'EN',
      country: 'us',
      limit: 50,
    });
    assert.deepEqual(enUs.items.map((item) => item.title).sort(), [
      'Alpha News',
      'Gamma Kids',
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
    assert.equal(page2.nextCursor, null);
    const combined = [...page1.items, ...page2.items].map((item) => item.id);
    assert.equal(new Set(combined).size, 4);

    await assert.rejects(
      () =>
        list.execute({
          accountId: ACCOUNT,
          cursor: '00000000-0000-5000-8000-000000000000',
          limit: 10,
        }),
      (error: unknown) =>
        error instanceof Error &&
        'code' in error &&
        (error as { code: string }).code === 'CATALOG_CURSOR_INVALID',
    );
  });

  it('exposes the HTTP route and marks the MVP inventory implemented', async () => {
    const repo = new InMemoryCatalogChannelRepository();
    const list = new ListCatalogChannels(repo);
    const itemRepo = new InMemoryCatalogItemRepository();
    const routes = createCatalogRoutes({
      listCatalogChannels: list,
      listCatalogVod: new ListCatalogVod(itemRepo),
      getCatalogItem: new GetCatalogItem(itemRepo),
      searchCatalog: new SearchCatalog(repo, itemRepo),
    });
    const channelsRoute = routes.find(
      (route) => route.path === '/api/v1/catalog/channels',
    );
    assert.ok(channelsRoute);

    const catalogEntry = ROUTE_CATALOG.find(
      (entry) => entry.operationId === 'listCatalogChannels',
    );
    assert.ok(catalogEntry);
    assert.equal(catalogEntry.method, 'GET');
    assert.equal(catalogEntry.path, '/api/v1/catalog/channels');

    const inv = MVP_V1_OPERATIONS.find(
      (op) => op.operationId === 'listCatalogChannels',
    );
    assert.equal(inv?.implemented, true);

    const unauthorized = await channelsRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/channels',
      headers: {},
      query: {},
      accountId: null,
    });
    assert.equal(unauthorized.statusCode, 401);

    await repo.replaceAccountChannels(ACCOUNT, [
      {
        contentId: 'aaaaaaaa-aaaa-5aaa-8aaa-aaaaaaaaaaaa',
        title: 'Zulu',
        artwork: { poster: null, banner: null },
        genres: [],
        group: null,
        language: null,
        country: null,
      },
    ]);
    const ok = await channelsRoute.handler({
      method: 'GET',
      url: '/api/v1/catalog/channels',
      headers: {},
      query: { limit: '10' },
      accountId: ACCOUNT,
    });
    assert.equal(ok.statusCode, 200);
    assert.deepEqual(ok.body, {
      items: [
        {
          id: 'aaaaaaaa-aaaa-5aaa-8aaa-aaaaaaaaaaaa',
          type: 'channel',
          title: 'Zulu',
          artwork: { poster: null, banner: null },
          genres: [],
        },
      ],
      nextCursor: null,
    });
  });

  it('maps proprietary and M3U group onto canonical channel.group', () => {
    const normalize = new NormalizeCanonicalCatalog();
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 1,
        entries: [
          entry({
            title: 'Local',
            groupTitle: 'Local TV',
            streamUri: 'https://cdn.example/local.ts',
          }),
        ],
      },
      {
        kind: 'proprietary',
        sourceId: 'src-prop',
        priority: 0,
        catalog: proprietarySnapshot([
          {
            id: 'ch-1',
            name: 'Mi News',
            number: null,
            logoUrl: null,
            group: 'News',
            genres: ['News'],
            streamUrl: 'https://cdn.example/news',
            protocol: 'hls',
          },
        ]),
      },
    ]);
    const local = result.items.find((item) => item.title === 'Local');
    const news = result.items.find((item) => item.title === 'Mi News');
    assert.equal(local?.group, 'Local TV');
    assert.equal(news?.group, 'News');
    assert.equal(local?.language, null);
    assert.equal(news?.country, null);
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
  channels: ProprietaryCatalogSnapshot['channels'],
): ProprietaryCatalogSnapshot {
  return {
    auth: {
      apiVersion: '1',
      subject: 'catalog-service',
      expiresAt: null,
    },
    channels,
    movies: [],
    series: [],
  };
}
