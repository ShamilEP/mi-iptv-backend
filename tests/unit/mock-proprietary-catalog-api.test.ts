import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PROPRIETARY_CATALOG_ACCEPT } from '../../src/domain/catalog/proprietary-catalog-contract.js';
import { MockProprietaryCatalogApi } from '../../src/infrastructure/catalog/mock-proprietary-catalog-api.js';

const TOKEN = 'catalog-access-token';

function handle(
  mock: MockProprietaryCatalogApi,
  path: string,
  headers: Record<string, string>,
  search = '',
) {
  return mock.handle({
    path,
    searchParams: new URLSearchParams(search),
    headers,
  });
}

describe('MockProprietaryCatalogApi', () => {
  const channels = [
    { id: 'ch-1', name: 'One' },
    { id: 'ch-2', name: 'Two' },
    { id: 'ch-3', name: 'Three' },
  ];

  it('requires the bearer token and the v1 Accept header', () => {
    const mock = new MockProprietaryCatalogApi({ accessToken: TOKEN });
    const missing = handle(mock, '/v1/session', {});
    assert.equal(missing.statusCode, 401);

    const wrongVersion = handle(mock, '/v1/session', {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/json',
    });
    assert.equal(wrongVersion.statusCode, 406);

    const ok = handle(mock, '/v1/session', {
      Authorization: `Bearer ${TOKEN}`,
      Accept: PROPRIETARY_CATALOG_ACCEPT,
    });
    assert.equal(ok.statusCode, 200);
    const body = JSON.parse(new TextDecoder().decode(ok.body)) as {
      apiVersion: string;
      authenticated: boolean;
    };
    assert.equal(body.apiVersion, '1');
    assert.equal(body.authenticated, true);
  });

  it('pages collections and returns 429 with Retry-After when exhausted', () => {
    const mock = new MockProprietaryCatalogApi({
      accessToken: TOKEN,
      channels,
      rateLimit: 1,
      retryAfterSeconds: 15,
    });
    const headers = {
      Authorization: `Bearer ${TOKEN}`,
      Accept: PROPRIETARY_CATALOG_ACCEPT,
    };
    const page = handle(mock, '/v1/channels', headers, 'page=1&pageSize=2');
    assert.equal(page.statusCode, 200);
    const body = JSON.parse(new TextDecoder().decode(page.body)) as {
      page: number;
      hasMore: boolean;
      items: { id: string }[];
    };
    assert.equal(body.page, 1);
    assert.equal(body.hasMore, true);
    assert.deepEqual(
      body.items.map((item) => item.id),
      ['ch-1', 'ch-2'],
    );

    const limited = handle(mock, '/v1/channels', headers, 'page=2&pageSize=2');
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.headers['retry-after'], '15');
    assert.equal(limited.headers['x-ratelimit-remaining'], '0');
  });
});
