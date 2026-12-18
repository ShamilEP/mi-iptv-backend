import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GetCatalogItem } from '../../src/application/catalog/get-catalog-item.js';
import { ListCatalogChannels } from '../../src/application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from '../../src/application/catalog/list-catalog-vod.js';
import { loadCatalogCacheLimits } from '../../src/application/catalog/catalog-cache-limits.js';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { SearchCatalog } from '../../src/application/catalog/search-catalog.js';
import {
  ARTWORK_CDN_CACHE_CONTROL,
  buildCatalogCacheRedisKey,
  catalogJsonCacheControl,
  hashCatalogCacheQuery,
} from '../../src/domain/catalog/catalog-cache.js';
import {
  resolveCatalogArtworkUrl,
  rewriteCatalogArtwork,
} from '../../src/domain/catalog/catalog-artwork-cdn.js';
import {
  catalogChannelsFromCanonical,
  withChannelFilterOverrides,
} from '../../src/domain/catalog/catalog-channel.js';
import { catalogItemsFromCanonical } from '../../src/domain/catalog/catalog-item.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { RedisCatalogCache } from '../../src/infrastructure/cache/redis-catalog-cache.js';
import { InMemoryCatalogChannelRepository } from '../../src/infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { EnvSecretStore } from '../../src/infrastructure/secrets/env-secret-store.js';
import { loadInjectedSecrets } from '../../src/config/env.js';
import { createCatalogRoutes } from '../../src/presentation/http/routes/catalog-routes.js';
import type { M3uEntry } from '../../src/domain/catalog/m3u-entry.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const CDN_BASE = 'https://d111111abcdef8.cloudfront.net';

describe('BE-053 catalog Redis cache + artwork CDN', () => {
  it('builds INF-022 cache:catalog keys and stable query hashes', () => {
    const hash = hashCatalogCacheQuery({
      accountId: ACCOUNT,
      group: 'News',
      cursor: null,
      limit: 50,
      gen: 0,
    });
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(
      buildCatalogCacheRedisKey('channels', hash),
      `cache:catalog:channels:${hash}`,
    );
    assert.equal(
      hashCatalogCacheQuery({ b: 1, a: 2 }),
      hashCatalogCacheQuery({ a: 2, b: 1 }),
    );
  });

  it('rewrites artwork to CDN variant paths when ARTWORK_CDN_BASE_URL is set', () => {
    const cdn = { baseUrl: CDN_BASE, extension: 'webp' as const };
    assert.equal(
      resolveCatalogArtworkUrl({
        contentId: 'cid-1',
        variant: 'poster',
        sourceUrl: 'https://cdn.example/full.jpg',
        cdn,
      }),
      `${CDN_BASE}/artwork/cid-1/poster.webp`,
    );
    assert.deepEqual(
      rewriteCatalogArtwork({
        contentId: 'cid-1',
        artwork: {
          poster: 'https://cdn.example/p.jpg',
          banner: 'https://cdn.example/b.jpg',
        },
        cdn,
      }),
      {
        poster: `${CDN_BASE}/artwork/cid-1/poster.webp`,
        banner: `${CDN_BASE}/artwork/cid-1/banner.webp`,
      },
    );
    assert.equal(
      resolveCatalogArtworkUrl({
        contentId: 'cid-1',
        variant: 'poster',
        sourceUrl: 'https://cdn.example/full.jpg',
        cdn: { baseUrl: null, extension: 'webp' },
      }),
      'https://cdn.example/full.jpg',
    );
    assert.equal(ARTWORK_CDN_CACHE_CONTROL, 'public, max-age=86400, s-maxage=604800');
    assert.equal(catalogJsonCacheControl(120), 'private, max-age=120');
  });

  it('loads REDIS_CACHE_URL via SecretStore and catalog cache limits from env', async () => {
    const secrets = await loadInjectedSecrets(
      'dev',
      new EnvSecretStore({
        REDIS_CACHE_URL: 'redis://cache-local:6379',
      }),
    );
    assert.equal(secrets.redisCacheUrl, 'redis://cache-local:6379');

    const limits = loadCatalogCacheLimits({
      CATALOG_CACHE_TTL_SECONDS: '90',
      ARTWORK_CDN_BASE_URL: `${CDN_BASE}/`,
      ARTWORK_CDN_EXTENSION: 'jpg',
    });
    assert.equal(limits.ttlSeconds, 90);
    assert.equal(limits.artworkCdn.baseUrl, CDN_BASE);
    assert.equal(limits.artworkCdn.extension, 'jpg');
  });

  it('caches channel list pages and invalidates on account generation bump', async () => {
    const cache = new RedisCatalogCache(new InMemoryRedisClient());
    const channels = new InMemoryCatalogChannelRepository();
    const items = new InMemoryCatalogItemRepository();
    await seedCatalog(channels, items);

    const list = new ListCatalogChannels(channels, cache, 60, {
      baseUrl: CDN_BASE,
      extension: 'webp',
    });

    const first = await list.execute({ accountId: ACCOUNT, limit: 10 });
    assert.equal(first.items[0]?.artwork.poster?.startsWith(CDN_BASE), true);
    const firstTitles = first.items.map((item) => item.title);

    // Mutate index without invalidation — cache must still serve the prior page.
    await channels.replaceAccountChannels(ACCOUNT, []);
    const second = await list.execute({ accountId: ACCOUNT, limit: 10 });
    assert.deepEqual(
      second.items.map((item) => item.title),
      firstTitles,
    );

    await cache.invalidateAccount(ACCOUNT);
    const third = await list.execute({ accountId: ACCOUNT, limit: 10 });
    assert.equal(third.items.length, 0);
  });

  it('caches VOD home rows, search, and item detail aggregations', async () => {
    const cache = new RedisCatalogCache(new InMemoryRedisClient());
    const channels = new InMemoryCatalogChannelRepository();
    const items = new InMemoryCatalogItemRepository();
    await seedCatalog(channels, items);

    const listVod = new ListCatalogVod(items, cache, 60, null);
    const search = new SearchCatalog(channels, items, cache, 60, null);
    const getItem = new GetCatalogItem(items, cache, 60, null);

    const vodA = await listVod.execute({ accountId: ACCOUNT, limit: 5 });
    const vodB = await listVod.execute({ accountId: ACCOUNT, limit: 5 });
    assert.deepEqual(vodA, vodB);

    const searchA = await search.execute({
      accountId: ACCOUNT,
      q: 'Alpha',
      limit: 5,
    });
    const searchB = await search.execute({
      accountId: ACCOUNT,
      q: 'Alpha',
      limit: 5,
    });
    assert.deepEqual(searchA, searchB);
    assert.ok(searchA.items.length >= 1);

    const detailId = vodA.items[0]?.id;
    assert.ok(detailId);
    const detailA = await getItem.execute({
      accountId: ACCOUNT,
      contentId: detailId,
    });
    const detailB = await getItem.execute({
      accountId: ACCOUNT,
      contentId: detailId,
    });
    assert.deepEqual(detailA, detailB);
  });

  it('sets private Cache-Control and artwork CDN header on catalog routes', async () => {
    const channels = new InMemoryCatalogChannelRepository();
    const items = new InMemoryCatalogItemRepository();
    await seedCatalog(channels, items);
    const routes = createCatalogRoutes({
      listCatalogChannels: new ListCatalogChannels(channels),
      listCatalogVod: new ListCatalogVod(items),
      getCatalogItem: new GetCatalogItem(items),
      searchCatalog: new SearchCatalog(channels, items),
      catalogCacheTtlSeconds: 180,
    });
    const route = routes.find((r) => r.path === '/api/v1/catalog/channels');
    assert.ok(route);
    const response = await route.handler({
      method: 'GET',
      url: '/api/v1/catalog/channels',
      headers: {},
      accountId: ACCOUNT,
      query: {},
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers?.['cache-control'], 'private, max-age=180');
    assert.equal(
      response.headers?.['x-artwork-cache-control'],
      ARTWORK_CDN_CACHE_CONTROL,
    );
  });
});

async function seedCatalog(
  channels: InMemoryCatalogChannelRepository,
  items: InMemoryCatalogItemRepository,
): Promise<void> {
  const normalize = new NormalizeCanonicalCatalog();
  const canonical = normalize.execute([
    {
      kind: 'm3u',
      sourceId: 'src-m3u',
      priority: 1,
      entries: [
        entry({
          title: 'Alpha News',
          tvgId: 'alpha.news',
          groupTitle: 'News',
          streamUri: 'https://cdn.example/alpha/index.m3u8',
          tvgLogo: 'https://cdn.example/alpha.png',
        }),
        entry({
          title: 'Alpha Movie',
          tvgId: 'alpha.movie',
          groupTitle: 'Movies',
          streamUri: 'https://cdn.example/alpha.mp4',
          tvgLogo: 'https://cdn.example/movie.png',
          lineNumber: 2,
        }),
      ],
    },
  ]);
  await channels.replaceAccountChannels(
    ACCOUNT,
    catalogChannelsFromCanonical(canonical.items).map((channel) =>
      withChannelFilterOverrides(channel, {
        language: 'en',
        country: 'US',
      }),
    ),
  );
  await items.replaceAccountItems(
    ACCOUNT,
    catalogItemsFromCanonical(canonical.items),
  );
}

function entry(partial: {
  title: string;
  tvgId: string;
  groupTitle: string;
  streamUri: string;
  tvgLogo?: string;
  lineNumber?: number;
}): M3uEntry {
  return {
    lineNumber: partial.lineNumber ?? 1,
    title: partial.title,
    durationSec: null,
    tvgId: partial.tvgId,
    tvgName: partial.title,
    tvgLogo: partial.tvgLogo ?? null,
    groupTitle: partial.groupTitle,
    streamUri: partial.streamUri,
  };
}
