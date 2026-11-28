import { normalizeDisplayText } from '../../domain/catalog/display-text.js';
import type {
  ProprietaryAuthSnapshot,
  ProprietaryChannel,
  ProprietaryMovie,
  ProprietarySeries,
  ProprietaryStreamProtocol,
} from '../../domain/catalog/proprietary-catalog.js';
import {
  assertProprietaryApiVersion,
  PROPRIETARY_CATALOG_MAX_PAGE_SIZE,
} from '../../domain/catalog/proprietary-catalog-contract.js';
import { ProprietaryCatalogError } from '../../domain/catalog/proprietary-catalog-error.js';

export type ProprietaryListEnvelope = {
  readonly apiVersion: unknown;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasMore: boolean;
  readonly items: readonly unknown[];
};

export function parseProprietaryListEnvelope(
  payload: unknown,
): ProprietaryListEnvelope {
  if (!isRecord(payload)) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog page was not an object',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  const page = payload['page'];
  const pageSize = payload['pageSize'];
  const total = payload['total'];
  const hasMore = payload['hasMore'];
  const items = payload['items'];
  if (
    !isPositiveInt(page) ||
    !isPositiveInt(pageSize) ||
    pageSize > PROPRIETARY_CATALOG_MAX_PAGE_SIZE ||
    !isNonNegativeInt(total) ||
    typeof hasMore !== 'boolean' ||
    !Array.isArray(items)
  ) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog page envelope was invalid',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  if (total < items.length) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog page total is smaller than items',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  return {
    apiVersion: payload['apiVersion'],
    page,
    pageSize,
    total,
    hasMore,
    items,
  };
}

export function parseProprietarySession(
  payload: unknown,
): ProprietaryAuthSnapshot {
  if (!isRecord(payload)) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog session was not an object',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  assertProprietaryApiVersion(payload['apiVersion']);
  if (payload['authenticated'] !== true) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog session was not authenticated',
      'PROPRIETARY_AUTH_FAILED',
    );
  }
  const subject = asDisplayText(payload['subject']);
  if (subject === null) {
    throw new ProprietaryCatalogError(
      'Proprietary catalog session missing subject',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  const expiresAt = payload['expiresAt'];
  if (expiresAt !== null && typeof expiresAt !== 'string') {
    throw new ProprietaryCatalogError(
      'Proprietary catalog session expiresAt was invalid',
      'PROPRIETARY_INVALID_RESPONSE',
    );
  }
  return {
    apiVersion: '1',
    subject,
    expiresAt,
  };
}

export function parseProprietaryChannel(
  value: unknown,
): ProprietaryChannel | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = asDisplayText(value['id']);
  const name = asDisplayText(value['name']);
  const streamUrl = asHttpUrl(value['streamUrl']);
  const protocol = asProtocol(value['protocol']);
  if (id === null || name === null || streamUrl === null || protocol === null) {
    return null;
  }
  return {
    id,
    name,
    number: asNullableInt(value['number']),
    logoUrl: asHttpUrl(value['logoUrl']),
    group: asDisplayText(value['group']),
    genres: parseGenres(value['genres']),
    streamUrl,
    protocol,
  };
}

export function parseProprietaryMovie(value: unknown): ProprietaryMovie | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = asDisplayText(value['id']);
  const title = asDisplayText(value['title']);
  const streamUrl = asHttpUrl(value['streamUrl']);
  const protocol = asProtocol(value['protocol']);
  if (
    id === null ||
    title === null ||
    streamUrl === null ||
    protocol === null
  ) {
    return null;
  }
  return {
    id,
    title,
    synopsis: asDisplayText(value['synopsis']),
    posterUrl: asHttpUrl(value['posterUrl']),
    bannerUrl: asHttpUrl(value['bannerUrl']),
    genres: parseGenres(value['genres']),
    year: asNullableInt(value['year']),
    durationSeconds: asNullableInt(value['durationSeconds']),
    streamUrl,
    protocol,
  };
}

export function parseProprietarySeries(
  value: unknown,
): ProprietarySeries | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = asDisplayText(value['id']);
  const title = asDisplayText(value['title']);
  if (id === null || title === null) {
    return null;
  }
  return {
    id,
    title,
    synopsis: asDisplayText(value['synopsis']),
    posterUrl: asHttpUrl(value['posterUrl']),
    bannerUrl: asHttpUrl(value['bannerUrl']),
    genres: parseGenres(value['genres']),
    year: asNullableInt(value['year']),
  };
}

function parseGenres(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const genres: string[] = [];
  for (const item of value) {
    const name = asDisplayText(item);
    if (name !== null) {
      genres.push(name);
    }
  }
  return genres;
}

function asDisplayText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = normalizeDisplayText(value);
  return normalized.length > 0 ? normalized : null;
}

function asHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function asProtocol(value: unknown): ProprietaryStreamProtocol | null {
  if (value === 'hls' || value === 'dash' || value === 'ts') {
    return value;
  }
  return null;
}

function asNullableInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return null;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
