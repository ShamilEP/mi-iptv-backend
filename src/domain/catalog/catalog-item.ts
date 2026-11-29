import { DomainError } from '../shared/domain-error.js';
import type {
  CanonicalArtwork,
  CanonicalContent,
  CanonicalContentType,
} from './canonical-content.js';
import {
  mergeOrderedStreamBindings,
  streamBindingsFromCanonicalSources,
  type CatalogStreamBinding,
} from './catalog-stream-mapping.js';

/**
 * Indexed catalog row for GET /catalog/items/{id} (BE-051 / FR-012).
 * Stream URIs are never stored here — only sourceId + protocol metadata.
 * `streams` stay ordered by source priority then stream priority (BE-048).
 */
export type CatalogItemStream = CatalogStreamBinding;

export type CatalogItem = {
  readonly contentId: string;
  readonly type: CanonicalContentType;
  readonly title: string;
  readonly synopsis: string | null;
  readonly durationSec: number | null;
  readonly artwork: CanonicalArtwork;
  readonly genres: readonly string[];
  readonly streams: readonly CatalogItemStream[];
};

export type CatalogItemErrorCode =
  | 'CATALOG_ACCOUNT_REQUIRED'
  | 'CATALOG_ITEM_NOT_FOUND'
  | 'CATALOG_ITEM_ID_INVALID';

export class CatalogItemError extends DomainError {
  constructor(
    message: string,
    override readonly code: CatalogItemErrorCode,
  ) {
    super(message, code);
    this.name = 'CatalogItemError';
  }
}

export function catalogItemFromCanonical(item: CanonicalContent): CatalogItem {
  return {
    contentId: item.contentId,
    type: item.type,
    title: item.title,
    synopsis: item.synopsis,
    durationSec: item.durationSec,
    artwork: item.artwork,
    genres: item.genres,
    streams: streamBindingsFromCanonicalSources(item.sources),
  };
}

export function catalogItemsFromCanonical(
  items: readonly CanonicalContent[],
): CatalogItem[] {
  return items.map(catalogItemFromCanonical);
}

/**
 * Prefer account metadata; union ordered stream bindings across scopes (BE-048).
 */
export function mergeCatalogItemStreams(
  preferred: CatalogItem,
  other: CatalogItem,
): CatalogItem {
  return {
    ...preferred,
    streams: mergeOrderedStreamBindings(preferred.streams, other.streams),
  };
}

export function parseCatalogItemId(value: unknown): string {
  if (typeof value !== 'string') {
    throw new CatalogItemError(
      'content id must be a string',
      'CATALOG_ITEM_ID_INVALID',
    );
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new CatalogItemError(
      'content id is required',
      'CATALOG_ITEM_ID_INVALID',
    );
  }
  return trimmed;
}
