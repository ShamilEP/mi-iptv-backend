/**
 * Choose connectivity status after a failed fetch/refresh (BE-056).
 * When a prior catalog ingest exists, keep serving it under `degraded`.
 */
export function resolveSourceFailureStatus(
  lastIngestedAt: Date | null,
): 'degraded' | 'error' {
  return lastIngestedAt !== null ? 'degraded' : 'error';
}
