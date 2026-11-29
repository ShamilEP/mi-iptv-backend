/** Defaults for catalog refresh scheduling and freshness (BE-049). */
export const DEFAULT_SOURCE_CATALOG_INGEST_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS = 12 * 60 * 60 * 1000;
export const DEFAULT_SOURCE_CATALOG_REFRESH_BATCH_LIMIT = 20;

export type SourceCatalogIngestLimits = {
  readonly intervalMs: number;
  readonly staleAfterMs: number;
  readonly batchLimit: number;
  /** When 0, composition root does not start the in-process scheduler. */
  readonly schedulerIntervalMs: number;
};

export function loadSourceCatalogIngestLimits(
  env: NodeJS.ProcessEnv,
): SourceCatalogIngestLimits {
  return {
    intervalMs: readPositiveInt(
      env.SOURCE_CATALOG_INGEST_INTERVAL_MS,
      DEFAULT_SOURCE_CATALOG_INGEST_INTERVAL_MS,
    ),
    staleAfterMs: readPositiveInt(
      env.SOURCE_CATALOG_STALE_AFTER_MS,
      DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS,
    ),
    batchLimit: readPositiveInt(
      env.SOURCE_CATALOG_REFRESH_BATCH_LIMIT,
      DEFAULT_SOURCE_CATALOG_REFRESH_BATCH_LIMIT,
    ),
    schedulerIntervalMs: readNonNegativeInt(
      env.SOURCE_CATALOG_SCHEDULER_INTERVAL_MS,
      DEFAULT_SOURCE_CATALOG_INGEST_INTERVAL_MS,
    ),
  };
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.floor(value);
}

function readNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}
