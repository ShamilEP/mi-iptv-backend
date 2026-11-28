import { DomainError } from '../shared/domain-error.js';
import { foldIdentityText } from './canonical-identity.js';
import type {
  CanonicalArtwork,
  CanonicalContent,
} from './canonical-content.js';
import {
  normalizeDisplayText,
  normalizeOptionalDisplayText,
} from './display-text.js';

/**
 * Account-visible live channel row for GET /catalog/channels (BE-050).
 * Filter fields are stored for query; the HTTP summary omits them.
 */
export type CatalogChannel = {
  readonly contentId: string;
  readonly title: string;
  readonly artwork: CanonicalArtwork;
  readonly genres: readonly string[];
  readonly group: string | null;
  readonly language: string | null;
  readonly country: string | null;
};

export type CatalogChannelFilters = {
  readonly group: string | null;
  readonly language: string | null;
  readonly country: string | null;
};

export type CatalogChannelErrorCode =
  | 'CATALOG_ACCOUNT_REQUIRED'
  | 'CATALOG_CURSOR_INVALID'
  | 'CATALOG_FILTER_INVALID';

export class CatalogChannelError extends DomainError {
  constructor(
    message: string,
    override readonly code: CatalogChannelErrorCode,
  ) {
    super(message, code);
    this.name = 'CatalogChannelError';
  }
}

export function catalogChannelFromCanonical(
  item: CanonicalContent,
): CatalogChannel | null {
  if (item.type !== 'channel') {
    return null;
  }
  return {
    contentId: item.contentId,
    title: item.title,
    artwork: item.artwork,
    genres: item.genres,
    group: item.group,
    language: item.language,
    country: item.country,
  };
}

export function catalogChannelsFromCanonical(
  items: readonly CanonicalContent[],
): CatalogChannel[] {
  const channels: CatalogChannel[] = [];
  for (const item of items) {
    const channel = catalogChannelFromCanonical(item);
    if (channel !== null) {
      channels.push(channel);
    }
  }
  return channels;
}

/** Case-insensitive exact match on folded display text. */
export function matchesCatalogChannelFilter(
  channel: CatalogChannel,
  filters: CatalogChannelFilters,
): boolean {
  if (filters.group !== null && !foldEquals(channel.group, filters.group)) {
    return false;
  }
  if (
    filters.language !== null &&
    !foldEquals(channel.language, filters.language)
  ) {
    return false;
  }
  if (
    filters.country !== null &&
    !foldEquals(channel.country, filters.country)
  ) {
    return false;
  }
  return true;
}

export function parseCatalogChannelFilters(raw: {
  readonly group?: unknown;
  readonly language?: unknown;
  readonly country?: unknown;
}): CatalogChannelFilters {
  return {
    group: parseOptionalFilter(raw.group, 'group'),
    language: parseOptionalFilter(raw.language, 'language'),
    country: parseOptionalFilter(raw.country, 'country'),
  };
}

export function compareCatalogChannels(
  left: CatalogChannel,
  right: CatalogChannel,
): number {
  return (
    foldIdentityText(left.title).localeCompare(foldIdentityText(right.title)) ||
    left.contentId.localeCompare(right.contentId)
  );
}

function parseOptionalFilter(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new CatalogChannelError(
      `${field} must be a string`,
      'CATALOG_FILTER_INVALID',
    );
  }
  const normalized = normalizeDisplayText(value);
  if (normalized.length === 0) {
    return null;
  }
  return normalized;
}

function foldEquals(actual: string | null, expected: string): boolean {
  if (actual === null) {
    return false;
  }
  return foldIdentityText(actual) === foldIdentityText(expected);
}

export function withChannelFilterOverrides(
  channel: CatalogChannel,
  overrides: {
    readonly group?: string | null;
    readonly language?: string | null;
    readonly country?: string | null;
  },
): CatalogChannel {
  return {
    ...channel,
    group:
      overrides.group === undefined
        ? channel.group
        : normalizeOptionalDisplayText(overrides.group),
    language:
      overrides.language === undefined
        ? channel.language
        : normalizeOptionalDisplayText(overrides.language),
    country:
      overrides.country === undefined
        ? channel.country
        : normalizeOptionalDisplayText(overrides.country),
  };
}
