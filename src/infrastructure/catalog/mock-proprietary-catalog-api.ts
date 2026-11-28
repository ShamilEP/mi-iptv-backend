import {
  PROPRIETARY_CATALOG_ACCEPT,
  readHttpHeader,
} from '../../domain/catalog/proprietary-catalog-contract.js';

export type MockProprietaryCatalogItem = Readonly<Record<string, unknown>>;

export type MockProprietaryCatalogOptions = {
  readonly accessToken: string;
  readonly channels?: readonly MockProprietaryCatalogItem[];
  readonly movies?: readonly MockProprietaryCatalogItem[];
  readonly series?: readonly MockProprietaryCatalogItem[];
  /** Authenticated requests allowed before the next call returns 429. */
  readonly rateLimit?: number;
  readonly retryAfterSeconds?: number;
  /** Overrides `apiVersion` on otherwise successful JSON bodies. */
  readonly apiVersion?: string;
  readonly nowEpochSeconds?: () => number;
};

export type MockProprietaryHttpRequest = {
  readonly path: string;
  readonly searchParams: URLSearchParams;
  readonly headers: Readonly<Record<string, string>>;
};

export type MockProprietaryHttpResponse = {
  readonly statusCode: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array;
};

/**
 * In-memory provider that speaks the frozen proprietary catalog contract (BE-046).
 * Unauthenticated and unsupported-version calls do not consume the rate limit.
 */
export class MockProprietaryCatalogApi {
  private remaining: number;
  private readonly limit: number;
  private readonly retryAfterSeconds: number;
  private readonly apiVersion: string;

  constructor(private readonly options: MockProprietaryCatalogOptions) {
    this.limit = options.rateLimit ?? 100;
    this.remaining = this.limit;
    this.retryAfterSeconds = options.retryAfterSeconds ?? 30;
    this.apiVersion = options.apiVersion ?? '1';
  }

  handle(request: MockProprietaryHttpRequest): MockProprietaryHttpResponse {
    const authorization = readHttpHeader(request.headers, 'authorization');
    if (authorization !== `Bearer ${this.options.accessToken}`) {
      return this.json(401, { error: { code: 'UNAUTHORIZED' } });
    }
    const accept = readHttpHeader(request.headers, 'accept');
    if (accept !== PROPRIETARY_CATALOG_ACCEPT) {
      return this.json(406, { error: { code: 'UNSUPPORTED_VERSION' } });
    }

    const resource = resourceName(request.path);
    if (resource === null) {
      return this.json(404, { error: { code: 'NOT_FOUND' } });
    }

    if (this.remaining <= 0) {
      return this.json(
        429,
        { error: { code: 'RATE_LIMITED' } },
        this.retryAfterSeconds,
      );
    }
    this.remaining -= 1;

    if (resource === 'session') {
      return this.json(200, {
        authenticated: true,
        subject: 'catalog-service',
        expiresAt: '2026-12-01T00:00:00Z',
      });
    }

    const page = parseQueryInt(request.searchParams.get('page'), 1);
    const pageSize = parseQueryInt(request.searchParams.get('pageSize'), 100);
    if (page === null || page < 1 || pageSize === null || pageSize < 1) {
      return this.json(400, { error: { code: 'PAGE_INVALID' } });
    }
    if (pageSize > 200) {
      return this.json(400, { error: { code: 'PAGE_SIZE_INVALID' } });
    }

    const all = this.itemsFor(resource);
    const start = (page - 1) * pageSize;
    const slice = all.slice(start, start + pageSize);
    return this.json(200, {
      page,
      pageSize,
      total: all.length,
      hasMore: start + pageSize < all.length,
      items: slice,
    });
  }

  private itemsFor(
    resource: 'channels' | 'movies' | 'series',
  ): readonly MockProprietaryCatalogItem[] {
    if (resource === 'channels') {
      return this.options.channels ?? [];
    }
    if (resource === 'movies') {
      return this.options.movies ?? [];
    }
    return this.options.series ?? [];
  }

  private json(
    statusCode: number,
    body: Readonly<Record<string, unknown>>,
    retryAfter?: number,
  ): MockProprietaryHttpResponse {
    const now = this.options.nowEpochSeconds?.() ?? 1_700_000_000;
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'x-ratelimit-limit': String(this.limit),
      'x-ratelimit-remaining': String(this.remaining),
      'x-ratelimit-reset': String(now + this.retryAfterSeconds),
    };
    if (retryAfter !== undefined) {
      headers['retry-after'] = String(retryAfter);
    }
    const payload = { apiVersion: this.apiVersion, ...body };
    return {
      statusCode,
      headers,
      body: new TextEncoder().encode(JSON.stringify(payload)),
    };
  }
}

function resourceName(
  path: string,
): 'session' | 'channels' | 'movies' | 'series' | null {
  const match = /\/v1\/([^/]+)\/?$/.exec(path);
  const name = match?.[1];
  if (
    name === 'session' ||
    name === 'channels' ||
    name === 'movies' ||
    name === 'series'
  ) {
    return name;
  }
  return null;
}

function parseQueryInt(raw: string | null, fallback: number): number | null {
  if (raw === null || raw.length === 0) {
    return fallback;
  }
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  return Number(raw);
}
