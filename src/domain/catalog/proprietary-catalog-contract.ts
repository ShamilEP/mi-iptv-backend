import { ProprietaryCatalogError } from './proprietary-catalog-error.js';

/** Frozen mock contract (PRD-002): provider API major version. */
export const PROPRIETARY_CATALOG_API_VERSION = '1';

/** Request Accept value required by the frozen v1 contract. */
export const PROPRIETARY_CATALOG_ACCEPT =
  'application/vnd.mi-iptv.catalog.v1+json';

export const PROPRIETARY_CATALOG_MAX_PAGE_SIZE = 200;

export type ProprietaryCatalogResource =
  'session' | 'channels' | 'movies' | 'series';

export type ProprietaryRateLimit = {
  readonly limit: number | null;
  readonly remaining: number | null;
  readonly resetEpochSeconds: number | null;
  readonly retryAfterSeconds: number | null;
};

export function readHttpHeader(
  headers: Readonly<Record<string, string>>,
  name: string,
): string | undefined {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

export function assertProprietaryPageSize(pageSize: number): void {
  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > PROPRIETARY_CATALOG_MAX_PAGE_SIZE
  ) {
    throw new ProprietaryCatalogError(
      `Proprietary catalog pageSize must be an integer 1..${PROPRIETARY_CATALOG_MAX_PAGE_SIZE}`,
      'PROPRIETARY_INVALID_INPUT',
    );
  }
}

export function assertProprietaryApiVersion(apiVersion: unknown): void {
  if (typeof apiVersion !== 'string' || apiVersion.trim().length === 0) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog response missing apiVersion',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  if (apiVersion !== PROPRIETARY_CATALOG_API_VERSION) {
    throw new ProprietaryCatalogError(
      `Proprietary catalog apiVersion ${apiVersion} is not supported`,
      'PROPRIETARY_VERSION_UNSUPPORTED',
    );
  }
}

/**
 * Build a versioned provider URL. The access token is never placed in the URL.
 */
export function buildProprietaryCatalogUrl(input: {
  readonly baseUrl: string;
  readonly resource: ProprietaryCatalogResource;
  readonly page?: number;
  readonly pageSize?: number;
}): string {
  let base: URL;
  try {
    base = new URL(input.baseUrl);
  } catch {
    throw new ProprietaryCatalogError(
      'Proprietary catalog base URL is invalid',
      'PROPRIETARY_INVALID_INPUT',
    );
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') {
    throw new ProprietaryCatalogError(
      'Proprietary catalog base URL scheme must be http or https',
      'PROPRIETARY_INVALID_INPUT',
    );
  }
  if (base.username.length > 0 || base.password.length > 0) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog base URL must not embed credentials',
      'PROPRIETARY_INVALID_INPUT',
    );
  }
  if (input.page !== undefined) {
    if (!Number.isInteger(input.page) || input.page < 1) {
      throw new ProprietaryCatalogError(
        'Proprietary catalog page must be an integer >= 1',
        'PROPRIETARY_INVALID_INPUT',
      );
    }
    assertProprietaryPageSize(input.pageSize ?? 1);
  }

  const url = new URL(base.href);
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  const prefix = url.pathname.replace(/\/+$/, '');
  url.pathname = `${prefix}/v1/${input.resource}`.replace(/\/{2,}/g, '/');
  if (input.page !== undefined && input.pageSize !== undefined) {
    url.searchParams.set('page', String(input.page));
    url.searchParams.set('pageSize', String(input.pageSize));
  }
  return url.href;
}

export function parseProprietaryRateLimit(
  headers: Readonly<Record<string, string>>,
): ProprietaryRateLimit {
  const retryRaw = readHttpHeader(headers, 'retry-after');
  let retryAfterSeconds: number | null = null;
  if (retryRaw !== undefined && /^\d+$/.test(retryRaw.trim())) {
    retryAfterSeconds = Number(retryRaw.trim());
  }
  return {
    limit: parseOptionalNonNegativeInt(
      readHttpHeader(headers, 'x-ratelimit-limit'),
    ),
    remaining: parseOptionalNonNegativeInt(
      readHttpHeader(headers, 'x-ratelimit-remaining'),
    ),
    resetEpochSeconds: parseOptionalNonNegativeInt(
      readHttpHeader(headers, 'x-ratelimit-reset'),
    ),
    retryAfterSeconds,
  };
}

export function retryAfterFromRateLimit(
  rateLimit: ProprietaryRateLimit,
  nowEpochSeconds: number,
): number | null {
  if (rateLimit.retryAfterSeconds !== null) {
    return rateLimit.retryAfterSeconds;
  }
  if (rateLimit.resetEpochSeconds === null) {
    return null;
  }
  return Math.max(0, rateLimit.resetEpochSeconds - nowEpochSeconds);
}

function parseOptionalNonNegativeInt(raw: string | undefined): number | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    return null;
  }
  return value;
}
