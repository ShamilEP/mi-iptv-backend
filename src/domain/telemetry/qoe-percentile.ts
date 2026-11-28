/**
 * Nearest-rank percentile for QoE dashboards (BE-091).
 * `percentile` is 50 or 95. Empty input returns null.
 */
export function nearestRankPercentile(
  values: readonly number[],
  percentile: 50 | 95,
): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.ceil((percentile / 100) * sorted.length);
  const index = Math.min(sorted.length, Math.max(1, rank)) - 1;
  return sorted[index] ?? null;
}
