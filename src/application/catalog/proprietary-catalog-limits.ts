export type ProprietaryCatalogFetchLimits = {
  readonly timeoutMs: number;
  readonly maxResponseBytes: number;
  readonly pageSize: number;
  readonly maxPages: number;
};

export const DEFAULT_PROPRIETARY_CATALOG_FETCH_LIMITS: ProprietaryCatalogFetchLimits =
  {
    timeoutMs: 10_000,
    maxResponseBytes: 2_000_000,
    pageSize: 100,
    maxPages: 50,
  };
