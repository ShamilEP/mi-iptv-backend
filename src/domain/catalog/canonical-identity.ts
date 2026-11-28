import { createHash } from 'node:crypto';
import { normalizeDisplayText } from './display-text.js';
import type {
  CanonicalContentSource,
  CanonicalContentType,
  CanonicalStreamProtocol,
} from './canonical-content.js';

/**
 * Identity prefix baked into contentId hashes.
 * Bump the version token if the key grammar changes — that mints new ids.
 */
export const CANONICAL_ID_PREFIX = 'mi-iptv:canonical:v1:';

const GENRE_LIMIT = 32;
const URL_MAX_LENGTH = 2048;
const STREAM_URI_MAX_LENGTH = 4096;
const YEAR_MIN = 1888;
const YEAR_MAX = 2100;

/** Case- and punctuation-folded label used for title identity. */
export function foldIdentityText(value: string): string {
  return normalizeDisplayText(value)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** EPG / tvg ids stay dotted; only case and surrounding space are folded. */
export function foldEpgId(value: string): string {
  return normalizeDisplayText(value).toLowerCase();
}

export function foldToken(value: string): string {
  return value.trim().toLowerCase();
}

export function canonicalYear(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isInteger(value)) {
    return null;
  }
  if (value < YEAR_MIN || value > YEAR_MAX) {
    return null;
  }
  return value;
}

export function inferStreamProtocol(
  streamUri: string,
): CanonicalStreamProtocol | null {
  const path = streamUri.split(/[?#]/, 1)[0]?.toLowerCase() ?? '';
  if (path.endsWith('.m3u8')) {
    return 'hls';
  }
  if (path.endsWith('.mpd')) {
    return 'dash';
  }
  if (path.endsWith('.ts')) {
    return 'ts';
  }
  return null;
}

export function sanitizeHttpUrl(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > URL_MAX_LENGTH) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function sanitizeStreamUri(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > STREAM_URI_MAX_LENGTH) {
    return null;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('data:')
  ) {
    return null;
  }
  return trimmed;
}

export function normalizeGenreList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const genres: string[] = [];
  for (const value of values) {
    const display = normalizeDisplayText(value);
    const key = foldIdentityText(display);
    if (key.length === 0 || seen.has(key)) {
      continue;
    }
    seen.add(key);
    genres.push(display);
    if (genres.length >= GENRE_LIMIT) {
      break;
    }
  }
  return genres;
}

/**
 * Stable UUID (name-based layout, SHA-256) for a canonical identity key.
 * The same key always yields the same contentId.
 */
export function contentIdFromIdentity(identity: string): string {
  const digest = createHash('sha256')
    .update(`${CANONICAL_ID_PREFIX}${identity}`, 'utf8')
    .digest();
  const bytes = new Uint8Array(digest.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export type CanonicalIdentityInput = {
  readonly type: CanonicalContentType;
  readonly title: string;
  readonly year: number | null;
  readonly epgId: string | null;
  readonly providerItemId: string;
  readonly sourceId: string;
};

/**
 * De-duplication key. Equal keys collapse to one contentId.
 *
 * - Channels with an EPG/tvg id merge across sources on that id.
 * - Other channels stay on `sourceId` + provider item id (no title-only merge).
 * - Movies and series merge on folded title, plus year when the item has one.
 *   A title with no year does not merge into a different year of the same name.
 */
export function canonicalIdentity(input: CanonicalIdentityInput): string {
  if (input.type === 'channel') {
    const epgId = input.epgId === null ? '' : foldEpgId(input.epgId);
    if (epgId.length > 0) {
      return `channel:epg:${epgId}`;
    }
    const providerItemId = foldToken(input.providerItemId);
    return `channel:source:${input.sourceId}:${providerItemId}`;
  }
  const title = foldIdentityText(input.title);
  if (input.year !== null) {
    return `${input.type}:title:${title}:${input.year}`;
  }
  return `${input.type}:title:${title}`;
}

export function sourceEntryKey(source: CanonicalContentSource): string {
  return [source.sourceId, source.streamUri ?? '', source.protocol ?? ''].join(
    '\u0000',
  );
}
