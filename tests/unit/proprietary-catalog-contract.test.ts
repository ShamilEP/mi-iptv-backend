import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertProprietaryApiVersion,
  buildProprietaryCatalogUrl,
  parseProprietaryRateLimit,
  PROPRIETARY_CATALOG_ACCEPT,
  retryAfterFromRateLimit,
} from '../../src/domain/catalog/proprietary-catalog-contract.js';
import { ProprietaryCatalogError } from '../../src/domain/catalog/proprietary-catalog-error.js';

const TOKEN = 'catalog-access-token';

describe('proprietary catalog contract', () => {
  it('builds a versioned URL without embedding the access token', () => {
    const url = buildProprietaryCatalogUrl({
      baseUrl: 'https://catalog.example.com/provider/',
      resource: 'channels',
      page: 2,
      pageSize: 50,
    });
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/provider/v1/channels');
    assert.equal(parsed.searchParams.get('page'), '2');
    assert.equal(parsed.searchParams.get('pageSize'), '50');
    assert.equal(parsed.username, '');
    assert.equal(url.includes(TOKEN), false);
    assert.equal(
      PROPRIETARY_CATALOG_ACCEPT,
      'application/vnd.mi-iptv.catalog.v1+json',
    );
  });

  it('rejects credentialed and non-http base URLs', () => {
    assert.throws(
      () =>
        buildProprietaryCatalogUrl({
          baseUrl: `https://user:${TOKEN}@catalog.example.com`,
          resource: 'session',
        }),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_INVALID_INPUT' &&
        !error.message.includes(TOKEN),
    );
    assert.throws(
      () =>
        buildProprietaryCatalogUrl({
          baseUrl: 'ftp://catalog.example.com',
          resource: 'session',
        }),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_INVALID_INPUT',
    );
  });

  it('parses rate-limit headers and rejects other api versions', () => {
    const rateLimit = parseProprietaryRateLimit({
      'X-RateLimit-Limit': '10',
      'X-RateLimit-Remaining': '0',
      'Retry-After': '15',
    });
    assert.deepEqual(rateLimit, {
      limit: 10,
      remaining: 0,
      resetEpochSeconds: null,
      retryAfterSeconds: 15,
    });
    assert.equal(
      retryAfterFromRateLimit(
        {
          limit: 1,
          remaining: 0,
          resetEpochSeconds: 1_800,
          retryAfterSeconds: null,
        },
        1_700,
      ),
      100,
    );
    assert.throws(
      () => assertProprietaryApiVersion('2'),
      (error: unknown) =>
        error instanceof ProprietaryCatalogError &&
        error.code === 'PROPRIETARY_VERSION_UNSUPPORTED',
    );
  });
});
