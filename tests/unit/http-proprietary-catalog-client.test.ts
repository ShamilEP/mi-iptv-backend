import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FetchProprietaryCatalog } from '../../src/application/catalog/fetch-proprietary-catalog.js';
import type { ProprietaryCatalogFetchLimits } from '../../src/application/catalog/proprietary-catalog-limits.js';
import type {
  SourceHttpClient,
  SourceHttpRequest,
  SourceHttpResponse,
} from '../../src/application/ports/source-http-client.js';
import type { ValidateSourceUrl } from '../../src/application/sources/validate-source-url.js';
import { PROPRIETARY_CATALOG_ACCEPT } from '../../src/domain/catalog/proprietary-catalog-contract.js';
import { ProprietaryCatalogError } from '../../src/domain/catalog/proprietary-catalog-error.js';
import { SsrfGuardError } from '../../src/domain/sources/ssrf-guard-error.js';
import { HttpProprietaryCatalogClient } from '../../src/infrastructure/catalog/http-proprietary-catalog-client.js';
import {
  MockProprietaryCatalogApi,
  type MockProprietaryCatalogOptions,
} from '../../src/infrastructure/catalog/mock-proprietary-catalog-api.js';

const TOKEN = 'catalog-access-token';
const BASE_URL = 'https://catalog.example.com';

const credentials = {
  baseUrl: BASE_URL,
  accessToken: TOKEN,
};

const channels = [
  {
    id: 'ch-1',
    name: 'News',
    number: 101,
    logoUrl: 'https://cdn.example/news.png',
    group: 'News',
    genres: ['News'],
    streamUrl: 'https://cdn.example/live/news.m3u8',
    protocol: 'hls',
  },
  {
    id: 'ch-2',
    name: 'Sports',
    number: 102,
    logoUrl: null,
    group: 'Sports',
    genres: ['Sports'],
    streamUrl: 'https://cdn.example/live/sports.m3u8',
    protocol: 'ts',
  },
  {
    id: 'ch-3',
    name: 'Movies',
    number: null,
    logoUrl: null,
    group: null,
    genres: [],
    streamUrl: 'https://cdn.example/live/movies.mpd',
    protocol: 'dash',
  },
];

const movies = [
  {
    id: 'mov-1',
    title: 'Demo Film',
    synopsis: 'A demo',
    posterUrl: 'https://cdn.example/poster.png',
    bannerUrl: 'https://cdn.example/banner.png',
    genres: ['Action'],
    year: 2024,
    durationSeconds: 5400,
    streamUrl: 'https://cdn.example/vod/demo.m3u8',
    protocol: 'hls',
  },
];

const series = [
  {
    id: 'ser-1',
    title: 'Demo Show',
    synopsis: null,
    posterUrl: 'https://cdn.example/show.png',
    bannerUrl: null,
    genres: ['Drama'],
    year: 2023,
  },
];

function limits(
  overrides: Partial<ProprietaryCatalogFetchLimits> = {},
): ProprietaryCatalogFetchLimits {
  return {
    timeoutMs: 1_000,
    maxResponseBytes: 100_000,
    pageSize: 2,
    maxPages: 5,
    ...overrides,
  };
}

function bind(
  options: MockProprietaryCatalogOptions,
  fetchLimits = limits(),
): {
  client: HttpProprietaryCatalogClient;
  calls: SourceHttpRequest[];
} {
  const mock = new MockProprietaryCatalogApi(options);
  const calls: SourceHttpRequest[] = [];
  const http: SourceHttpClient = {
    async request(input: SourceHttpRequest): Promise<SourceHttpResponse> {
      calls.push(input);
      const url = new URL(input.url);
      return mock.handle({
        path: url.pathname,
        searchParams: url.searchParams,
        headers: input.headers ?? {},
      });
    },
  };
  const validate = {
    async execute(rawUrl: string) {
      const url = new URL(rawUrl);
      return {
        url: {
          href: rawUrl,
          protocol: 'https:' as const,
          hostname: url.hostname,
          port: '',
          pathname: url.pathname,
          search: url.search,
          hash: '',
        },
        resolvedAddresses: ['203.0.113.10'],
        connectAddress: '203.0.113.10',
      };
    },
  } as unknown as ValidateSourceUrl;
  return {
    client: new HttpProprietaryCatalogClient(validate, http, fetchLimits),
    calls,
  };
}

describe('HttpProprietaryCatalogClient', () => {
  it('authenticates and walks paginated channels, movies, and series', async () => {
    const { client, calls } = bind({
      accessToken: TOKEN,
      channels,
      movies,
      series,
      rateLimit: 20,
    });
    const catalog = await new FetchProprietaryCatalog(client).execute(
      credentials,
    );

    assert.equal(catalog.auth.subject, 'catalog-service');
    assert.deepEqual(
      catalog.channels.map((channel) => channel.id),
      ['ch-1', 'ch-2', 'ch-3'],
    );
    assert.equal(catalog.channels[0]?.protocol, 'hls');
    assert.equal(catalog.movies[0]?.title, 'Demo Film');
    assert.equal(catalog.series[0]?.title, 'Demo Show');

    const channelCalls = calls.filter((call) =>
      call.url.includes('/v1/channels'),
    );
    assert.equal(channelCalls.length, 2);
    assert.equal(channelCalls[1]?.url.includes('page=2'), true);
    for (const call of calls) {
      assert.equal(call.headers?.['Authorization'], `Bearer ${TOKEN}`);
      assert.equal(call.headers?.['Accept'], PROPRIETARY_CATALOG_ACCEPT);
      assert.equal(call.url.includes(TOKEN), false);
    }
  });

  it('stops when a successful page exhausts the remaining quota', async () => {
    const { client, calls } = bind({
      accessToken: TOKEN,
      channels,
      rateLimit: 1,
      retryAfterSeconds: 15,
      nowEpochSeconds: () => Math.floor(Date.now() / 1000),
    });
    await assert.rejects(
      () => client.fetchChannels(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_RATE_LIMITED' &&
        error.retryAfterSeconds !== null &&
        error.retryAfterSeconds >= 14 &&
        error.retryAfterSeconds <= 15 &&
        !error.message.includes(TOKEN),
    );
    assert.equal(
      calls.filter((call) => call.url.includes('/v1/channels')).length,
      1,
    );
  });

  it('maps 401, 429, and unsupported apiVersion from the mock', async () => {
    const denied = bind({ accessToken: 'other-token' });
    await assert.rejects(
      () => denied.client.authenticate(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_AUTH_FAILED' &&
        !error.message.includes(TOKEN),
    );

    const limited = bind({
      accessToken: TOKEN,
      rateLimit: 1,
      retryAfterSeconds: 9,
    });
    await limited.client.authenticate(credentials);
    await assert.rejects(
      () => limited.client.fetchChannels(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_RATE_LIMITED' &&
        error.retryAfterSeconds === 9,
    );

    const versioned = bind({ accessToken: TOKEN, apiVersion: '2' });
    await assert.rejects(
      () => versioned.client.authenticate(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_VERSION_UNSUPPORTED',
    );
  });

  it('does not follow redirects or call the network without a token', async () => {
    const calls: string[] = [];
    const http: SourceHttpClient = {
      async request(input): Promise<SourceHttpResponse> {
        calls.push(input.url);
        return {
          statusCode: 302,
          headers: { location: 'https://evil.example/steal' },
          body: new Uint8Array(),
        };
      },
    };
    const validate = {
      async execute(rawUrl: string) {
        return {
          url: {
            href: rawUrl,
            protocol: 'https:' as const,
            hostname: 'catalog.example.com',
            port: '',
            pathname: '/v1/session',
            search: '',
            hash: '',
          },
          resolvedAddresses: ['203.0.113.10'],
          connectAddress: '203.0.113.10',
        };
      },
    } as unknown as ValidateSourceUrl;
    const client = new HttpProprietaryCatalogClient(validate, http, limits());
    await assert.rejects(
      () => client.authenticate(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_HTTP_FAILED',
    );
    assert.deepEqual(calls, [`${BASE_URL}/v1/session`]);

    await assert.rejects(
      () =>
        client.authenticate({
          baseUrl: BASE_URL,
          accessToken: '   ',
        }),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_AUTH_FAILED',
    );
    assert.equal(calls.length, 1);
  });

  it('propagates SSRF failures and stops at the page cap', async () => {
    const validate = {
      async execute() {
        throw new SsrfGuardError(
          'Source URL resolves to a blocked address',
          'SOURCE_URL_ADDRESS_BLOCKED',
        );
      },
    } as unknown as ValidateSourceUrl;
    const http: SourceHttpClient = {
      async request(): Promise<SourceHttpResponse> {
        throw new Error('should not be called');
      },
    };
    const blocked = new HttpProprietaryCatalogClient(validate, http, limits());
    await assert.rejects(
      () => blocked.authenticate(credentials),
      (error: unknown) =>
        error instanceof SsrfGuardError &&
        error.code === 'SOURCE_URL_ADDRESS_BLOCKED',
    );

    const { client } = bind(
      { accessToken: TOKEN, channels, rateLimit: 20 },
      limits({ pageSize: 1, maxPages: 1 }),
    );
    await assert.rejects(
      () => client.fetchChannels(credentials),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_PAGINATION_LIMIT',
    );
  });
});
