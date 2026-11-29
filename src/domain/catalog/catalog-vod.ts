import { DomainError } from '../shared/domain-error.js';
import { foldIdentityText } from './canonical-identity.js';
import type {
  CanonicalArtwork,
  CanonicalContent,
  CanonicalContentType,
} from './canonical-content.js';
import { normalizeDisplayText } from './display-text.js';

export type CatalogVodType = Extract<
  CanonicalContentType,
  'vod_movie' | 'vod_series'
>;

/**
 * Account-visible VOD row for GET /catalog/vod (BE-051).
 * `sourceIds` is filter metadata; the HTTP summary omits it.
 */
export type CatalogVodItem = {
  readonly contentId: string;
  readonly type: CatalogVodType;
  readonly title: string;
  readonly artwork: CanonicalArtwork;
  readonly genres: readonly string[];
  readonly sourceIds: readonly string[];
};

export type CatalogVodFilters = {
  readonly type: CatalogVodType | null;
  readonly genre: string | null;
  readonly sourceId: string | null;
};

export type CatalogVodErrorCode =
  | 'CATALOG_ACCOUNT_REQUIRED'
  | 'CATALOG_CURSOR_INVALID'
  | 'CATALOG_FILTER_INVALID';

export class CatalogVodError extends DomainError {
  constructor(
    message: string,
    override readonly code: CatalogVodErrorCode,
  ) {
    super(message, code);
    this.name = 'CatalogVodError';
  }
}

export function catalogVodFromCanonical(
  item: CanonicalContent,
): CatalogVodItem | null {
  if (item.type !== 'vod_movie' && item.type !== 'vod_series') {
    return null;
  }
  return {
    contentId: item.contentId,
    type: item.type,
    title: item.title,
    artwork: item.artwork,
    genres: item.genres,
    sourceIds: uniqueSourceIds(item.sources.map((source) => source.sourceId)),
  };
}

export function catalogVodFromCanonicalList(
  items: readonly CanonicalContent[],
): CatalogVodItem[] {
  const vod: CatalogVodItem[] = [];
  for (const item of items) {
    const row = catalogVodFromCanonical(item);
    if (row !== null) {
      vod.push(row);
    }
  }
  return vod;
}

export function matchesCatalogVodFilter(
  item: CatalogVodItem,
  filters: CatalogVodFilters,
): boolean {
  if (filters.type !== null && item.type !== filters.type) {
    return false;
  }
  if (filters.genre !== null && !hasGenre(item.genres, filters.genre)) {
    return false;
  }
  if (
    filters.sourceId !== null &&
    !item.sourceIds.some((id) => id === filters.sourceId)
  ) {
    return false;
  }
  return true;
}

export function parseCatalogVodFilters(raw: {
  readonly type?: unknown;
  readonly genre?: unknown;
  readonly sourceId?: unknown;
}): CatalogVodFilters {
  return {
    type: parseVodTypeFilter(raw.type),
    genre: parseOptionalFilter(raw.genre, 'genre'),
    sourceId: parseSourceIdFilter(raw.sourceId),
  };
}

export function compareCatalogVodItems(
  left: CatalogVodItem,
  right: CatalogVodItem,
): number {
  return (
    foldIdentityText(left.title).localeCompare(foldIdentityText(right.title)) ||
    left.contentId.localeCompare(right.contentId)
  );
}

function parseVodTypeFilter(value: unknown): CatalogVodType | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new CatalogVodError(
      'type must be a string',
      'CATALOG_FILTER_INVALID',
    );
  }
  const trimmed = value.trim();
  if (trimmed === 'vod_movie' || trimmed === 'vod_series') {
    return trimmed;
  }
  throw new CatalogVodError(
    'type must be vod_movie or vod_series',
    'CATALOG_FILTER_INVALID',
  );
}

function parseOptionalFilter(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new CatalogVodError(
      `${field} must be a string`,
      'CATALOG_FILTER_INVALID',
    );
  }
  const normalized = normalizeDisplayText(value);
  return normalized.length === 0 ? null : normalized;
}

function parseSourceIdFilter(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new CatalogVodError(
      'sourceId must be a string',
      'CATALOG_FILTER_INVALID',
    );
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed;
}

function hasGenre(genres: readonly string[], expected: string): boolean {
  const folded = foldIdentityText(expected);
  return genres.some((genre) => foldIdentityText(genre) === folded);
}

function uniqueSourceIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push(id);
  }
  return out;
}
