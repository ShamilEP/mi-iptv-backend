/**
 * Rows written per catalog ingest batch (BE-054).
 * A playlist of tens of thousands of entries is merged in these slices so the
 * account index is not rebuilt as one unbounded replace.
 */
export const CATALOG_INGEST_BATCH_SIZE = 1000;

/**
 * Invokes `visit` once per slice. Returns the number of batches (0 when empty).
 */
export function forEachCatalogIngestBatch<T>(
  rows: readonly T[],
  visit: (batch: readonly T[], batchIndex: number) => void,
  batchSize: number = CATALOG_INGEST_BATCH_SIZE,
): number {
  const size = normalizeBatchSize(batchSize);
  if (rows.length === 0) {
    return 0;
  }
  let count = 0;
  for (let offset = 0; offset < rows.length; offset += size) {
    visit(rows.slice(offset, offset + size), count);
    count += 1;
  }
  return count;
}

function normalizeBatchSize(batchSize: number): number {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    return CATALOG_INGEST_BATCH_SIZE;
  }
  return batchSize;
}
