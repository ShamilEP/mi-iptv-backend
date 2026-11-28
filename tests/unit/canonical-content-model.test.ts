import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NormalizeCanonicalCatalog } from '../../src/application/catalog/normalize-canonical-catalog.js';
import { CanonicalContentError } from '../../src/domain/catalog/canonical-content.js';
import { contentIdFromIdentity } from '../../src/domain/catalog/canonical-identity.js';
import type { M3uEntry } from '../../src/domain/catalog/m3u-entry.js';
import type { ProprietaryCatalogSnapshot } from '../../src/domain/catalog/proprietary-catalog.js';
import type { XtreamCatalogSnapshot } from '../../src/domain/catalog/xtream-catalog.js';
import type { CanonicalContent } from '../../src/domain/catalog/canonical-content.js';

const normalize = new NormalizeCanonicalCatalog();

const UUID_V5 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('canonical content model', () => {
  it('maps an M3U channel and keeps the content id stable', () => {
    const input = {
      kind: 'm3u' as const,
      sourceId: 'src-m3u',
      priority: 2,
      entries: [
        entry({
          title: 'Fallback',
          tvgId: 'BBC1.uk',
          tvgName: 'BBC One',
          tvgLogo: 'https://cdn.example/bbc.png',
          groupTitle: 'News',
          streamUri: 'https://cdn.example/bbc/index.m3u8',
        }),
      ],
    };
    const first = normalize.execute([input]);
    const second = normalize.execute([input]);
    assert.deepEqual(first, second);
    assert.equal(first.skippedCount, 0);
    assert.equal(first.items.length, 1);
    const item = first.items[0];
    assert.ok(item);
    assert.match(item.contentId, UUID_V5);
    assert.equal(item.contentId, contentIdFromIdentity('channel:epg:bbc1.uk'));
    assert.equal(item.type, 'channel');
    assert.equal(item.title, 'BBC One');
    assert.deepEqual(item.artwork, {
      poster: 'https://cdn.example/bbc.png',
      banner: null,
    });
    assert.deepEqual(item.genres, ['News']);
    assert.deepEqual(item.sources, [
      {
        sourceId: 'src-m3u',
        kind: 'm3u',
        streamUri: 'https://cdn.example/bbc/index.m3u8',
        protocol: 'hls',
        priority: 2,
      },
    ]);
  });

  it('classifies M3U movies, series, and positive-duration rows', () => {
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 1,
        entries: [
          entry({
            title: 'Movie Night',
            groupTitle: 'Películas',
            streamUri: 'https://cdn.example/movie.mp4',
            durationSec: -1,
          }),
          entry({
            title: 'Show',
            groupTitle: 'TV Series',
            streamUri: 'https://cdn.example/show.ts',
            lineNumber: 2,
          }),
          entry({
            title: 'Clip',
            streamUri: 'https://cdn.example/clip.mp4',
            durationSec: 90,
            lineNumber: 3,
          }),
        ],
      },
    ]);
    assert.deepEqual(
      result.items.map((item) => [
        item.title,
        item.type,
        item.sources[0]?.protocol,
      ]),
      [
        ['Clip', 'vod_movie', null],
        ['Movie Night', 'vod_movie', null],
        ['Show', 'vod_series', 'ts'],
      ],
    );
  });

  it('maps Xtream live, movies, and series', () => {
    const result = normalize.execute([
      {
        kind: 'xtream',
        sourceId: 'src-xtream',
        priority: 1,
        catalog: xtream({
          liveCategories: [{ categoryId: '10', categoryName: 'Sports' }],
          liveStreams: [
            {
              streamId: '7',
              name: 'ESPN',
              categoryId: '10',
              streamIcon: 'https://cdn.example/espn.png',
              epgChannelId: 'espn.us',
              streamUrl: 'https://panel.example/live/u/p/7.ts',
            },
          ],
          vodCategories: [{ categoryId: '3', categoryName: 'Action' }],
          vodStreams: [
            {
              streamId: '9',
              name: 'Inception',
              categoryId: '3',
              streamIcon: 'not-a-url',
              containerExtension: 'mp4',
              streamUrl: 'https://panel.example/movie/u/p/9.mp4',
            },
          ],
          seriesCategories: [{ categoryId: '4', categoryName: 'Drama' }],
          series: [
            {
              seriesId: '2',
              name: 'The Wire',
              categoryId: '4',
              cover: 'https://cdn.example/wire.jpg',
            },
          ],
        }),
      },
    ]);
    assert.equal(result.skippedCount, 0);
    const channel = result.items.find((item) => item.type === 'channel');
    const movie = result.items.find((item) => item.type === 'vod_movie');
    const series = result.items.find((item) => item.type === 'vod_series');
    assert.equal(channel?.title, 'ESPN');
    assert.deepEqual(channel?.genres, ['Sports']);
    assert.equal(channel?.sources[0]?.protocol, 'ts');
    assert.equal(movie?.artwork.poster, null);
    assert.deepEqual(movie?.genres, ['Action']);
    assert.equal(movie?.sources[0]?.protocol, null);
    assert.equal(series?.artwork.poster, 'https://cdn.example/wire.jpg');
    assert.equal(series?.sources[0]?.streamUri, null);
    assert.equal(series?.sources[0]?.protocol, null);
  });

  it('maps proprietary channels, movies, and series', () => {
    const result = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: 'src-prop',
        priority: 0,
        catalog: proprietary({
          channels: [
            {
              id: 'ch-1',
              name: 'Mi News',
              number: 4,
              logoUrl: 'https://cdn.example/news.png',
              group: 'News',
              genres: ['News', 'news'],
              streamUrl: 'https://cdn.example/news/live',
              protocol: 'hls',
            },
          ],
          movies: [
            {
              id: 'mv-1',
              title: 'Arrival',
              synopsis: 'hidden',
              posterUrl: 'https://cdn.example/arrival.jpg',
              bannerUrl: 'https://cdn.example/arrival-banner.jpg',
              genres: ['Sci-Fi', 'Drama'],
              year: 2016,
              durationSeconds: 6000,
              streamUrl: 'https://cdn.example/arrival',
              protocol: 'dash',
            },
          ],
          series: [
            {
              id: 'sr-1',
              title: 'Dark',
              synopsis: null,
              posterUrl: 'https://cdn.example/dark.jpg',
              bannerUrl: 'https://cdn.example/dark-banner.jpg',
              genres: ['Mystery'],
              year: 2017,
            },
          ],
        }),
      },
    ]);
    const channel = findTitle(result.items, 'Mi News');
    assert.deepEqual(channel.genres, ['News']);
    assert.equal(channel.sources[0]?.protocol, 'hls');
    const movie = findTitle(result.items, 'Arrival');
    assert.equal(movie.type, 'vod_movie');
    assert.deepEqual(movie.artwork, {
      poster: 'https://cdn.example/arrival.jpg',
      banner: 'https://cdn.example/arrival-banner.jpg',
    });
    assert.equal(movie.sources[0]?.protocol, 'dash');
    const series = findTitle(result.items, 'Dark');
    assert.equal(series.sources[0]?.streamUri, null);
    assert.equal(series.artwork.banner, 'https://cdn.example/dark-banner.jpg');
  });

  it('de-duplicates the same channel across sources and keeps both streams', () => {
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 5,
        entries: [
          entry({
            title: 'BBC',
            tvgId: 'BBC1.uk',
            tvgName: 'BBC One',
            tvgLogo: 'https://cdn.example/bbc-m3u.png',
            groupTitle: 'UK',
            streamUri: 'https://cdn.example/bbc.m3u8',
          }),
          entry({
            title: 'BBC duplicate',
            tvgId: 'bbc1.uk',
            tvgName: 'BBC One duplicate',
            streamUri: 'https://cdn.example/bbc.m3u8',
            lineNumber: 2,
          }),
        ],
      },
      {
        kind: 'xtream',
        sourceId: 'src-xtream',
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
    const item = result.items[0];
    assert.ok(item);
    assert.equal(item.title, 'BBC One HD');
    assert.equal(item.artwork.poster, 'https://cdn.example/bbc-m3u.png');
    assert.deepEqual(item.genres, ['UK']);
    assert.deepEqual(
      item.sources.map((source) => [source.sourceId, source.priority]),
      [
        ['src-xtream', 1],
        ['src-m3u', 5],
      ],
    );
  });

  it('does not merge channels that have no shared EPG id', () => {
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-a',
        priority: 1,
        entries: [
          entry({
            title: 'News',
            streamUri: 'https://a.example/news.ts',
          }),
        ],
      },
      {
        kind: 'proprietary',
        sourceId: 'src-b',
        priority: 1,
        catalog: proprietary({
          channels: [
            {
              id: 'n1',
              name: 'News',
              number: null,
              logoUrl: null,
              group: null,
              genres: [],
              streamUrl: 'https://b.example/news',
              protocol: 'ts',
            },
          ],
        }),
      },
    ]);
    assert.equal(result.items.length, 2);
    assert.notEqual(result.items[0]?.contentId, result.items[1]?.contentId);
  });

  it('merges movies on folded title and splits different years', () => {
    const merged = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 2,
        entries: [
          entry({
            title: 'Amelie',
            groupTitle: 'Movies',
            streamUri: 'https://cdn.example/amelie.mp4',
          }),
        ],
      },
      {
        kind: 'xtream',
        sourceId: 'src-xtream',
        priority: 1,
        catalog: xtream({
          vodStreams: [
            {
              streamId: '4',
              name: 'Amélie',
              categoryId: null,
              streamIcon: 'https://cdn.example/amelie.jpg',
              containerExtension: 'mp4',
              streamUrl: 'https://panel.example/movie/u/p/4.mp4',
            },
          ],
        }),
      },
    ]);
    assert.equal(merged.items.length, 1);
    assert.equal(merged.items[0]?.title, 'Amélie');
    assert.equal(merged.items[0]?.sources.length, 2);

    const years = normalize.execute([
      {
        kind: 'proprietary',
        sourceId: 'src-prop',
        priority: 1,
        catalog: proprietary({
          movies: [
            movie('The Batman', 2022, 'bat-2022'),
            movie('The Batman', 1966, 'bat-1966'),
            movie('The Batman', null, 'bat-unknown'),
          ],
        }),
      },
    ]);
    assert.equal(years.items.length, 3);
    assert.equal(years.skippedCount, 0);
  });

  it('skips rows that cannot be canonical content', () => {
    const result = normalize.execute([
      {
        kind: 'm3u',
        sourceId: 'src-m3u',
        priority: 1,
        entries: [
          entry({ title: '!!!', streamUri: 'https://cdn.example/x.ts' }),
          entry({
            title: 'Local',
            streamUri: 'file:///tmp/a.ts',
            lineNumber: 2,
          }),
          entry({
            title: 'Ok',
            streamUri: 'https://cdn.example/ok.ts',
            lineNumber: 3,
          }),
        ],
      },
    ]);
    assert.equal(result.skippedCount, 2);
    assert.deepEqual(
      result.items.map((item) => item.title),
      ['Ok'],
    );
  });

  it('rejects an invalid source binding', () => {
    assert.throws(
      () =>
        normalize.execute([
          {
            kind: 'm3u',
            sourceId: '  ',
            priority: 1,
            entries: [],
          },
        ]),
      (error: unknown) =>
        error instanceof CanonicalContentError &&
        error.code === 'CANONICAL_INVALID_INPUT',
    );
    assert.throws(
      () =>
        normalize.execute([
          {
            kind: 'm3u',
            sourceId: 'src',
            priority: 1.5,
            entries: [],
          },
        ]),
      (error: unknown) => error instanceof CanonicalContentError,
    );
  });

  it('is independent of input order', () => {
    const m3u = {
      kind: 'm3u' as const,
      sourceId: 'src-m3u',
      priority: 3,
      entries: [
        entry({
          title: 'Inception',
          groupTitle: 'VOD',
          streamUri: 'https://cdn.example/inception.mp4',
        }),
      ],
    };
    const panel = {
      kind: 'xtream' as const,
      sourceId: 'src-xtream',
      priority: 1,
      catalog: xtream({
        vodCategories: [{ categoryId: '1', categoryName: 'sci fi' }],
        vodStreams: [
          {
            streamId: '8',
            name: 'Inception',
            categoryId: '1',
            streamIcon: null,
            containerExtension: 'mkv',
            streamUrl: 'https://panel.example/movie/u/p/8.mkv',
          },
        ],
      }),
    };
    const forward = normalize.execute([m3u, panel]);
    const backward = normalize.execute([panel, m3u]);
    assert.deepEqual(forward, backward);
    assert.deepEqual(forward.items[0]?.genres, ['sci fi', 'VOD']);
  });

  it('pins the v1 identity hash', () => {
    const id = contentIdFromIdentity('channel:epg:bbc1.uk');
    assert.equal(id, 'f39ca410-9293-52ee-8861-845244282aea');
    assert.match(id, UUID_V5);
    assert.notEqual(id, contentIdFromIdentity('channel:epg:bbc2.uk'));
  });
});

function findTitle(
  items: readonly CanonicalContent[],
  title: string,
): CanonicalContent {
  const item = items.find((candidate) => candidate.title === title);
  assert.ok(item);
  return item;
}

function entry(
  overrides: Partial<M3uEntry> & Pick<M3uEntry, 'streamUri' | 'title'>,
): M3uEntry {
  return {
    tvgId: null,
    tvgName: null,
    tvgLogo: null,
    groupTitle: null,
    durationSec: null,
    lineNumber: 1,
    ...overrides,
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

function proprietary(
  overrides: Partial<
    Pick<ProprietaryCatalogSnapshot, 'channels' | 'movies' | 'series'>
  > = {},
): ProprietaryCatalogSnapshot {
  return {
    auth: { apiVersion: '1', subject: 'acct', expiresAt: null },
    channels: [],
    movies: [],
    series: [],
    ...overrides,
  };
}

function movie(
  title: string,
  year: number | null,
  id: string,
): ProprietaryCatalogSnapshot['movies'][number] {
  return {
    id,
    title,
    synopsis: null,
    posterUrl: null,
    bannerUrl: null,
    genres: [],
    year,
    durationSeconds: null,
    streamUrl: `https://cdn.example/${id}`,
    protocol: 'hls',
  };
}
