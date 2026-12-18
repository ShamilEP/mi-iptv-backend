import type { SourceStatus } from './user-source.js';

/**
 * Per-source catalog availability for GET /sources (BE-049 / FR-024).
 * Derived — not persisted separately.
 */
export type CatalogAvailabilityStatus = 'pending' | 'ready' | 'stale' | 'error';

export type CatalogAvailabilityInput = {
  readonly status: SourceStatus;
  readonly lastIngestedAt: Date | null;
  readonly enabled: boolean;
};

/**
 * Map connectivity + ingest freshness onto a client-facing catalog status.
 */
export function deriveCatalogAvailability(
  source: CatalogAvailabilityInput,
  now: Date,
  staleAfterMs: number,
): CatalogAvailabilityStatus {
  if (!source.enabled) {
    return source.lastIngestedAt === null ? 'pending' : 'stale';
  }
  // Hard error only when there is no usable cached catalog path for clients.
  // `degraded` keeps last ingest and is treated as freshness (ready/stale).
  if (source.status === 'error') {
    return 'error';
  }
  if (source.lastIngestedAt === null) {
    return 'pending';
  }
  const ageMs = now.getTime() - source.lastIngestedAt.getTime();
  if (ageMs > staleAfterMs) {
    return 'stale';
  }
  return 'ready';
}

/** True when an enabled source should be picked up by the ingest scheduler. */
export function isSourceDueForIngest(
  source: {
    readonly enabled: boolean;
    readonly deletedAt: Date | null;
    readonly kind: string;
    readonly lastIngestedAt: Date | null;
  },
  now: Date,
  intervalMs: number,
): boolean {
  if (source.deletedAt !== null || !source.enabled) {
    return false;
  }
  if (source.kind !== 'm3u' && source.kind !== 'xtream') {
    return false;
  }
  if (source.lastIngestedAt === null) {
    return true;
  }
  return now.getTime() - source.lastIngestedAt.getTime() >= intervalMs;
}
