import { DEFAULT_CATALOG_CACHE_TTL_SECONDS } from '../../domain/catalog/catalog-cache.js';
import {
  DEFAULT_ARTWORK_CDN_EXTENSION,
  type CatalogArtworkCdnConfig,
} from '../../domain/catalog/catalog-artwork-cdn.js';

export type CatalogCacheLimits = {
  readonly ttlSeconds: number;
  readonly artworkCdn: CatalogArtworkCdnConfig;
};

/**
 * Non-secret catalog cache / artwork CDN config from process env.
 * Secret URL for the cache Redis instance is `REDIS_CACHE_URL` via SecretStore.
 */
export function loadCatalogCacheLimits(
  env: NodeJS.ProcessEnv = process.env,
): CatalogCacheLimits {
  return {
    ttlSeconds: readPositiveInt(
      env['CATALOG_CACHE_TTL_SECONDS'],
      DEFAULT_CATALOG_CACHE_TTL_SECONDS,
    ),
    artworkCdn: {
      baseUrl: readOptionalUrl(env['ARTWORK_CDN_BASE_URL']),
      extension: readArtworkExtension(env['ARTWORK_CDN_EXTENSION']),
    },
  };
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.floor(parsed);
}

function readOptionalUrl(raw: string | undefined): string | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  return raw.trim().replace(/\/+$/, '');
}

function readArtworkExtension(
  raw: string | undefined,
): CatalogArtworkCdnConfig['extension'] {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'jpg' || normalized === 'jpeg') {
    return 'jpg';
  }
  return DEFAULT_ARTWORK_CDN_EXTENSION;
}
