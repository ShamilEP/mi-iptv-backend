import { DomainError } from '../shared/domain-error.js';
import type { SourceKind } from '../sources/user-source.js';

/** Backend §4 content kinds. */
export type CanonicalContentType = 'channel' | 'vod_movie' | 'vod_series';

/** Playback protocols carried on a canonical source binding. */
export type CanonicalStreamProtocol = 'hls' | 'dash' | 'ts';

export type CanonicalArtwork = {
  readonly poster: string | null;
  readonly banner: string | null;
};

/**
 * One playable (or series-level) binding back to an account source.
 * `streamUri` is null for series containers that have no series-level URL.
 * `protocol` is null when the URI is not hls, dash, or ts.
 */
export type CanonicalContentSource = {
  readonly sourceId: string;
  readonly kind: SourceKind;
  readonly streamUri: string | null;
  readonly protocol: CanonicalStreamProtocol | null;
  readonly priority: number;
};

/** Internal canonical content model (Backend §4). */
export type CanonicalContent = {
  readonly contentId: string;
  readonly type: CanonicalContentType;
  readonly title: string;
  readonly artwork: CanonicalArtwork;
  readonly genres: readonly string[];
  readonly sources: readonly CanonicalContentSource[];
  /** Live group/category when known (BE-050 filters). Null for VOD. */
  readonly group: string | null;
  /** Optional BCP-47 / playlist language tag for channel filters. */
  readonly language: string | null;
  /** Optional ISO-style country / region tag for channel filters. */
  readonly country: string | null;
  /** Plot / description for content detail (BE-051 / FR-012). */
  readonly synopsis: string | null;
  /** Runtime in seconds when known; null for live and unknown VOD. */
  readonly durationSec: number | null;
};

export type CanonicalNormalizeResult = {
  readonly items: readonly CanonicalContent[];
  readonly skippedCount: number;
};

export type CanonicalContentErrorCode = 'CANONICAL_INVALID_INPUT';

export class CanonicalContentError extends DomainError {
  constructor(
    message: string,
    override readonly code: CanonicalContentErrorCode,
  ) {
    super(message, code);
    this.name = 'CanonicalContentError';
  }
}

/** Account source row the normalizer attaches to each mapped item. */
export type CatalogSourceRef = {
  readonly sourceId: string;
  readonly kind: SourceKind;
  readonly priority: number;
};

const SOURCE_ID_MAX_LENGTH = 128;
const PRIORITY_MAX = 1_000_000;

export function assertCatalogSourceRef(
  ref: CatalogSourceRef,
): CatalogSourceRef {
  const sourceId = ref.sourceId.trim();
  if (sourceId.length === 0 || sourceId.length > SOURCE_ID_MAX_LENGTH) {
    throw new CanonicalContentError(
      'sourceId is required',
      'CANONICAL_INVALID_INPUT',
    );
  }
  if (
    !Number.isInteger(ref.priority) ||
    ref.priority < 0 ||
    ref.priority > PRIORITY_MAX
  ) {
    throw new CanonicalContentError(
      'priority must be an integer from 0 to 1000000',
      'CANONICAL_INVALID_INPUT',
    );
  }
  return { sourceId, kind: ref.kind, priority: ref.priority };
}
