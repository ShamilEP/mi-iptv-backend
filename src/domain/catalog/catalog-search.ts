import { DomainError } from '../shared/domain-error.js';
import type {
  CanonicalArtwork,
  CanonicalContentType,
} from './canonical-content.js';
import { foldIdentityText } from './canonical-identity.js';
import { normalizeDisplayText } from './display-text.js';

/**
 * Unified search hit for GET /catalog/search (BE-052 / FR-018).
 * Matches are exact or prefix on folded title / genre; results group by type.
 */
export type CatalogSearchHit = {
  readonly contentId: string;
  readonly type: Extract<
    CanonicalContentType,
    'channel' | 'vod_movie' | 'vod_series'
  >;
  readonly title: string;
  readonly artwork: CanonicalArtwork;
  readonly genres: readonly string[];
};

export type CatalogSearchMatchKind = 'exact' | 'prefix';

export type CatalogSearchErrorCode =
  | 'CATALOG_ACCOUNT_REQUIRED'
  | 'CATALOG_CURSOR_INVALID'
  | 'CATALOG_SEARCH_QUERY_INVALID';

export class CatalogSearchError extends DomainError {
  constructor(
    message: string,
    override readonly code: CatalogSearchErrorCode,
  ) {
    super(message, code);
    this.name = 'CatalogSearchError';
  }
}

const TYPE_ORDER: Readonly<Record<CatalogSearchHit['type'], number>> = {
  channel: 0,
  vod_movie: 1,
  vod_series: 2,
};

const MATCH_ORDER: Readonly<Record<CatalogSearchMatchKind, number>> = {
  exact: 0,
  prefix: 1,
};

/**
 * Parse and fold `q`. Empty / whitespace-only after normalize is invalid.
 */
export function parseCatalogSearchQuery(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    throw new CatalogSearchError(
      'q is required',
      'CATALOG_SEARCH_QUERY_INVALID',
    );
  }
  if (typeof value !== 'string') {
    throw new CatalogSearchError(
      'q must be a string',
      'CATALOG_SEARCH_QUERY_INVALID',
    );
  }
  const normalized = normalizeDisplayText(value);
  if (normalized.length === 0) {
    throw new CatalogSearchError(
      'q is required',
      'CATALOG_SEARCH_QUERY_INVALID',
    );
  }
  const folded = foldIdentityText(normalized);
  if (folded.length === 0) {
    throw new CatalogSearchError(
      'q is required',
      'CATALOG_SEARCH_QUERY_INVALID',
    );
  }
  return folded;
}

/**
 * Exact match beats prefix. Title is checked before genres.
 * Returns null when neither title nor any genre matches.
 */
export function catalogSearchMatchKind(
  title: string,
  genres: readonly string[],
  foldedQuery: string,
): CatalogSearchMatchKind | null {
  const foldedTitle = foldIdentityText(title);
  if (foldedTitle === foldedQuery) {
    return 'exact';
  }
  for (const genre of genres) {
    if (foldIdentityText(genre) === foldedQuery) {
      return 'exact';
    }
  }
  if (foldedTitle.startsWith(foldedQuery)) {
    return 'prefix';
  }
  for (const genre of genres) {
    if (foldIdentityText(genre).startsWith(foldedQuery)) {
      return 'prefix';
    }
  }
  return null;
}

export function matchesCatalogSearch(
  title: string,
  genres: readonly string[],
  foldedQuery: string,
): boolean {
  return catalogSearchMatchKind(title, genres, foldedQuery) !== null;
}

/**
 * Group by type (channel → vod_movie → vod_series), then exact before prefix,
 * then folded title / contentId for stable pages.
 */
export function compareCatalogSearchHits(
  left: CatalogSearchHit,
  right: CatalogSearchHit,
  foldedQuery: string,
): number {
  const typeDelta = TYPE_ORDER[left.type] - TYPE_ORDER[right.type];
  if (typeDelta !== 0) {
    return typeDelta;
  }
  const leftMatch = catalogSearchMatchKind(
    left.title,
    left.genres,
    foldedQuery,
  );
  const rightMatch = catalogSearchMatchKind(
    right.title,
    right.genres,
    foldedQuery,
  );
  if (leftMatch !== null && rightMatch !== null) {
    const matchDelta = MATCH_ORDER[leftMatch] - MATCH_ORDER[rightMatch];
    if (matchDelta !== 0) {
      return matchDelta;
    }
  }
  return (
    foldIdentityText(left.title).localeCompare(foldIdentityText(right.title)) ||
    left.contentId.localeCompare(right.contentId)
  );
}
