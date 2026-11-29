import type {
  CanonicalArtwork,
  CanonicalContent,
  CanonicalContentSource,
  CanonicalContentType,
  CanonicalStreamProtocol,
} from './canonical-content.js';
import {
  canonicalIdentity,
  canonicalYear,
  contentIdFromIdentity,
  foldIdentityText,
  inferStreamProtocol,
  normalizeGenreList,
  sanitizeHttpUrl,
  sanitizeStreamUri,
  sourceEntryKey,
} from './canonical-identity.js';
import {
  normalizeDisplayText,
  normalizeOptionalDisplayText,
  SYNOPSIS_TEXT_MAX_LENGTH,
} from './display-text.js';

const GENRE_LIMIT = 32;

const TYPE_ORDER: Record<CanonicalContentType, number> = {
  channel: 0,
  vod_movie: 1,
  vod_series: 2,
};

/** Mapped row before cross-source de-duplication. */
export type CanonicalDraft = {
  readonly type: CanonicalContentType;
  readonly title: string;
  readonly year: number | null;
  readonly epgId: string | null;
  readonly genres: readonly string[];
  readonly poster: string | null;
  readonly banner: string | null;
  readonly providerItemId: string;
  readonly source: CanonicalContentSource;
  readonly group: string | null;
  readonly language: string | null;
  readonly country: string | null;
  readonly synopsis: string | null;
  readonly durationSec: number | null;
};

export type CanonicalDraftInput = {
  readonly type: CanonicalContentType;
  readonly title: string;
  readonly year?: number | null;
  readonly epgId?: string | null;
  readonly genres?: readonly string[];
  readonly poster?: string | null;
  readonly banner?: string | null;
  readonly providerItemId: string;
  readonly source: CanonicalContentSource;
  readonly protocolHint?: CanonicalStreamProtocol | null;
  readonly group?: string | null;
  readonly language?: string | null;
  readonly country?: string | null;
  readonly synopsis?: string | null;
  readonly durationSec?: number | null;
};

/**
 * Returns null when the row cannot be canonical content (empty title,
 * missing provider id, or a channel/movie with no playable URI).
 */
export function createCanonicalDraft(
  input: CanonicalDraftInput,
): CanonicalDraft | null {
  const title = normalizeDisplayText(input.title);
  if (title.length === 0 || foldIdentityText(title).length === 0) {
    return null;
  }
  const providerItemId = input.providerItemId.trim();
  if (providerItemId.length === 0) {
    return null;
  }
  const streamUri = sanitizeStreamUri(input.source.streamUri);
  if (input.type !== 'vod_series' && streamUri === null) {
    return null;
  }
  const protocol =
    input.protocolHint ??
    (streamUri === null ? null : inferStreamProtocol(streamUri));
  const epgId =
    input.epgId === undefined || input.epgId === null
      ? null
      : normalizeDisplayText(input.epgId) || null;
  return {
    type: input.type,
    title,
    year: canonicalYear(input.year),
    epgId: epgId === '' ? null : epgId,
    genres: normalizeGenreList(input.genres ?? []),
    poster: sanitizeHttpUrl(input.poster),
    banner: sanitizeHttpUrl(input.banner),
    providerItemId,
    source: {
      sourceId: input.source.sourceId,
      kind: input.source.kind,
      streamUri,
      protocol,
      priority: input.source.priority,
    },
    group: normalizeOptionalDisplayText(input.group),
    language: normalizeOptionalDisplayText(input.language),
    country: normalizeOptionalDisplayText(input.country),
    synopsis: normalizeOptionalDisplayText(
      input.synopsis,
      SYNOPSIS_TEXT_MAX_LENGTH,
    ),
    durationSec: normalizeDurationSec(input.durationSec),
  };
}

export function collectDraft(
  drafts: CanonicalDraft[],
  draft: CanonicalDraft | null,
): number {
  if (draft === null) {
    return 1;
  }
  drafts.push(draft);
  return 0;
}

export type CatalogMapResult = {
  readonly drafts: readonly CanonicalDraft[];
  readonly skippedCount: number;
};

type Bucket = {
  readonly identity: string;
  readonly type: CanonicalContentType;
  title: string;
  readonly genres: string[];
  poster: string | null;
  banner: string | null;
  group: string | null;
  language: string | null;
  country: string | null;
  synopsis: string | null;
  durationSec: number | null;
  readonly sources: CanonicalContentSource[];
  readonly sourceKeys: Set<string>;
};

/**
 * Collapse drafts that share a canonical identity.
 * Lower `priority` wins title and artwork; later rows only fill gaps.
 * Source rows are unique per source id + stream URI + protocol.
 */
export function assembleCanonicalContent(
  drafts: readonly CanonicalDraft[],
): CanonicalContent[] {
  const buckets = new Map<string, Bucket>();
  for (const draft of [...drafts].sort(compareDrafts)) {
    const identity = canonicalIdentity({
      type: draft.type,
      title: draft.title,
      year: draft.year,
      epgId: draft.epgId,
      providerItemId: draft.providerItemId,
      sourceId: draft.source.sourceId,
    });
    let bucket = buckets.get(identity);
    if (bucket === undefined) {
      bucket = {
        identity,
        type: draft.type,
        title: draft.title,
        genres: [],
        poster: draft.poster,
        banner: draft.banner,
        group: draft.group,
        language: draft.language,
        country: draft.country,
        synopsis: draft.synopsis,
        durationSec: draft.durationSec,
        sources: [],
        sourceKeys: new Set<string>(),
      };
      buckets.set(identity, bucket);
    }
    appendGenres(bucket.genres, draft.genres);
    if (bucket.poster === null && draft.poster !== null) {
      bucket.poster = draft.poster;
    }
    if (bucket.banner === null && draft.banner !== null) {
      bucket.banner = draft.banner;
    }
    if (bucket.group === null && draft.group !== null) {
      bucket.group = draft.group;
    }
    if (bucket.language === null && draft.language !== null) {
      bucket.language = draft.language;
    }
    if (bucket.country === null && draft.country !== null) {
      bucket.country = draft.country;
    }
    if (bucket.synopsis === null && draft.synopsis !== null) {
      bucket.synopsis = draft.synopsis;
    }
    if (bucket.durationSec === null && draft.durationSec !== null) {
      bucket.durationSec = draft.durationSec;
    }
    const key = sourceEntryKey(draft.source);
    if (!bucket.sourceKeys.has(key)) {
      bucket.sourceKeys.add(key);
      bucket.sources.push(draft.source);
    }
  }
  return [...buckets.values()]
    .map((bucket) => toContent(bucket))
    .sort(compareContent);
}

function toContent(bucket: Bucket): CanonicalContent {
  const artwork: CanonicalArtwork = {
    poster: bucket.poster,
    banner: bucket.banner,
  };
  return {
    contentId: contentIdFromIdentity(bucket.identity),
    type: bucket.type,
    title: bucket.title,
    artwork,
    genres: bucket.genres,
    sources: [...bucket.sources].sort(compareSources),
    group: bucket.type === 'channel' ? bucket.group : null,
    language: bucket.type === 'channel' ? bucket.language : null,
    country: bucket.type === 'channel' ? bucket.country : null,
    synopsis: bucket.synopsis,
    durationSec: bucket.durationSec,
  };
}

function normalizeDurationSec(value: number | null | undefined): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}

function appendGenres(target: string[], incoming: readonly string[]): void {
  const seen = new Set(target.map((genre) => foldIdentityText(genre)));
  for (const genre of incoming) {
    const key = foldIdentityText(genre);
    if (key.length === 0 || seen.has(key)) {
      continue;
    }
    seen.add(key);
    target.push(genre);
    if (target.length >= GENRE_LIMIT) {
      return;
    }
  }
}

function compareDrafts(left: CanonicalDraft, right: CanonicalDraft): number {
  return (
    left.source.priority - right.source.priority ||
    left.source.sourceId.localeCompare(right.source.sourceId) ||
    left.providerItemId.localeCompare(right.providerItemId) ||
    (left.source.streamUri ?? '').localeCompare(right.source.streamUri ?? '')
  );
}

function compareSources(
  left: CanonicalContentSource,
  right: CanonicalContentSource,
): number {
  return (
    left.priority - right.priority ||
    left.sourceId.localeCompare(right.sourceId) ||
    (left.streamUri ?? '').localeCompare(right.streamUri ?? '') ||
    (left.protocol ?? '').localeCompare(right.protocol ?? '')
  );
}

function compareContent(
  left: CanonicalContent,
  right: CanonicalContent,
): number {
  return (
    TYPE_ORDER[left.type] - TYPE_ORDER[right.type] ||
    foldIdentityText(left.title).localeCompare(foldIdentityText(right.title)) ||
    left.contentId.localeCompare(right.contentId)
  );
}
