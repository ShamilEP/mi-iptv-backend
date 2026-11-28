import type { ProprietaryCatalogFetchLimits } from '../../application/catalog/proprietary-catalog-limits.js';
import type { SourceHttpClient } from '../../application/ports/source-http-client.js';
import type {
  ProprietaryCatalogClient,
  ProprietaryCatalogCredentials,
} from '../../application/ports/proprietary-catalog-client.js';
import { ValidateSourceUrl } from '../../application/sources/validate-source-url.js';
import type {
  ProprietaryAuthSnapshot,
  ProprietaryCatalogSnapshot,
  ProprietaryChannel,
  ProprietaryMovie,
  ProprietarySeries,
} from '../../domain/catalog/proprietary-catalog.js';
import {
  assertProprietaryApiVersion,
  assertProprietaryPageSize,
  buildProprietaryCatalogUrl,
  parseProprietaryRateLimit,
  PROPRIETARY_CATALOG_ACCEPT,
  retryAfterFromRateLimit,
  type ProprietaryCatalogResource,
  type ProprietaryRateLimit,
} from '../../domain/catalog/proprietary-catalog-contract.js';
import { ProprietaryCatalogError } from '../../domain/catalog/proprietary-catalog-error.js';
import { SsrfGuardError } from '../../domain/sources/ssrf-guard-error.js';
import {
  parseProprietaryChannel,
  parseProprietaryListEnvelope,
  parseProprietaryMovie,
  parseProprietarySeries,
  parseProprietarySession,
} from './parse-proprietary-catalog-payload.js';

/**
 * Proprietary catalog client over one-hop SSRF-safe HTTP (BE-046).
 * Bearer tokens stay on the Authorization header and are never logged.
 * Redirects are rejected so the token is not forwarded to another host.
 */
export class HttpProprietaryCatalogClient implements ProprietaryCatalogClient {
  constructor(
    private readonly validateSourceUrl: ValidateSourceUrl,
    private readonly http: SourceHttpClient,
    private readonly limits: ProprietaryCatalogFetchLimits,
  ) {
    assertProprietaryPageSize(limits.pageSize);
    if (
      !Number.isInteger(limits.maxPages) ||
      limits.maxPages < 1 ||
      !Number.isInteger(limits.timeoutMs) ||
      limits.timeoutMs < 1 ||
      !Number.isInteger(limits.maxResponseBytes) ||
      limits.maxResponseBytes < 1
    ) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog fetch limits are invalid',
        'PROPRIETARY_INVALID_INPUT',
      );
    }
  }

  async authenticate(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<ProprietaryAuthSnapshot> {
    const { payload } = await this.getJson(credentials, 'session');
    return parseProprietarySession(payload);
  }

  fetchChannels(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietaryChannel[]> {
    return this.fetchAll(credentials, 'channels', parseProprietaryChannel);
  }

  fetchMovies(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietaryMovie[]> {
    return this.fetchAll(credentials, 'movies', parseProprietaryMovie);
  }

  fetchSeries(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<readonly ProprietarySeries[]> {
    return this.fetchAll(credentials, 'series', parseProprietarySeries);
  }

  async fetchCatalog(
    credentials: ProprietaryCatalogCredentials,
  ): Promise<ProprietaryCatalogSnapshot> {
    const auth = await this.authenticate(credentials);
    const channels = await this.fetchChannels(credentials);
    const movies = await this.fetchMovies(credentials);
    const series = await this.fetchSeries(credentials);
    return { auth, channels, movies, series };
  }

  private async fetchAll<T>(
    credentials: ProprietaryCatalogCredentials,
    resource: Exclude<ProprietaryCatalogResource, 'session'>,
    parseItem: (value: unknown) => T | null,
  ): Promise<readonly T[]> {
    const collected: T[] = [];
    for (let page = 1; page <= this.limits.maxPages; page += 1) {
      const { payload, rateLimit } = await this.getJson(
        credentials,
        resource,
        page,
      );
      const envelope = parseProprietaryListEnvelope(payload);
      assertProprietaryApiVersion(envelope.apiVersion);
      if (envelope.page !== page) {
        throw new ProprietaryCatalogError(
          'Proprietary catalog page index did not match the request',
          'PROPRIETARY_INVALID_RESPONSE',
        );
      }
      for (const item of envelope.items) {
        const parsed = parseItem(item);
        if (parsed !== null) {
          collected.push(parsed);
        }
      }
      if (!envelope.hasMore) {
        return collected;
      }
      if (envelope.items.length === 0) {
        throw new ProprietaryCatalogError(
          'Proprietary catalog reported more pages but returned none',
          'PROPRIETARY_INVALID_RESPONSE',
        );
      }
      if (rateLimit.remaining === 0) {
        throw new ProprietaryCatalogError(
          'Proprietary catalog rate limit exhausted before the next page',
          'PROPRIETARY_RATE_LIMITED',
          retryAfterFromRateLimit(rateLimit, nowEpochSeconds()),
        );
      }
    }
    throw new ProprietaryCatalogError(
      `Proprietary catalog exceeded ${this.limits.maxPages} pages`,
      'PROPRIETARY_PAGINATION_LIMIT',
    );
  }

  private async getJson(
    credentials: ProprietaryCatalogCredentials,
    resource: ProprietaryCatalogResource,
    page?: number,
  ): Promise<{ payload: unknown; rateLimit: ProprietaryRateLimit }> {
    this.assertToken(credentials);
    const url = buildProprietaryCatalogUrl({
      baseUrl: credentials.baseUrl,
      resource,
      ...(page !== undefined ? { page, pageSize: this.limits.pageSize } : {}),
    });

    let response;
    try {
      const target = await this.validateSourceUrl.execute(url);
      response = await this.http.request({
        url: target.url.href,
        hostname: target.url.hostname,
        resolvedAddress: target.connectAddress,
        method: 'GET',
        timeoutMs: this.limits.timeoutMs,
        maxResponseBytes: this.limits.maxResponseBytes,
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          Accept: PROPRIETARY_CATALOG_ACCEPT,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof SsrfGuardError ||
        error instanceof ProprietaryCatalogError
      ) {
        throw error;
      }
      throw new ProprietaryCatalogError(
        safeFailureMessage(error, credentials.accessToken),
        'PROPRIETARY_HTTP_FAILED',
      );
    }

    const rateLimit = parseProprietaryRateLimit(response.headers);
    if (isRedirect(response.statusCode)) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog redirects are not followed',
        'PROPRIETARY_HTTP_FAILED',
      );
    }
    if (response.statusCode === 401 || response.statusCode === 403) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog authentication failed',
        'PROPRIETARY_AUTH_FAILED',
      );
    }
    if (response.statusCode === 429) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog rate limit exceeded',
        'PROPRIETARY_RATE_LIMITED',
        retryAfterFromRateLimit(rateLimit, nowEpochSeconds()),
      );
    }
    if (response.statusCode === 406) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog version is not supported',
        'PROPRIETARY_VERSION_UNSUPPORTED',
      );
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new ProprietaryCatalogError(
        `Proprietary catalog HTTP status ${response.statusCode}`,
        'PROPRIETARY_HTTP_FAILED',
      );
    }

    try {
      const text = new TextDecoder('utf-8').decode(response.body);
      return { payload: JSON.parse(text) as unknown, rateLimit };
    } catch {
      throw new ProprietaryCatalogError(
        'Proprietary catalog response was not valid JSON',
        'PROPRIETARY_INVALID_RESPONSE',
      );
    }
  }

  private assertToken(credentials: ProprietaryCatalogCredentials): void {
    if (credentials.accessToken.trim().length === 0) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog access token is required',
        'PROPRIETARY_AUTH_FAILED',
      );
    }
  }
}

function isRedirect(statusCode: number): boolean {
  return (
    statusCode === 301 ||
    statusCode === 302 ||
    statusCode === 303 ||
    statusCode === 307 ||
    statusCode === 308
  );
}

function nowEpochSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function safeFailureMessage(error: unknown, accessToken: string): string {
  const raw =
    error instanceof Error
      ? `Proprietary catalog HTTP request failed: ${error.message}`
      : 'Proprietary catalog HTTP request failed';
  if (accessToken.length >= 4 && raw.includes(accessToken)) {
    return 'Proprietary catalog HTTP request failed';
  }
  return raw;
}
