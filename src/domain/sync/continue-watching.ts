import type { PlaybackState } from './playback-state.js';

/** Default home carousel size (matches `app.v_continue_watching` usage comment). */
export const DEFAULT_CONTINUE_WATCHING_LIMIT = 20;

/** Hard cap so clients cannot request unbounded enrichment joins. */
export const MAX_CONTINUE_WATCHING_LIMIT = 50;

/**
 * Continue Watching eligibility (US-05 / BE-066 / `ix_playback_continue`).
 * Extra min-progress / completion-% thresholds are deferred to PRD-014.
 */
export function isContinueWatchingEligible(row: PlaybackState): boolean {
  return row.deletedAt === null && !row.completed && row.positionSec > 0;
}

/**
 * Progress percent for the carousel (1 decimal), matching
 * `app.v_continue_watching.progress_pct`.
 */
export function continueWatchingProgressPct(
  positionSec: number,
  durationSec: number | null,
): number | null {
  if (durationSec === null || durationSec <= 0) {
    return null;
  }
  return Math.round((1000 * positionSec) / durationSec) / 10;
}

export function clampContinueWatchingLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return DEFAULT_CONTINUE_WATCHING_LIMIT;
  }
  const truncated = Math.trunc(limit);
  if (truncated < 1) {
    return 1;
  }
  if (truncated > MAX_CONTINUE_WATCHING_LIMIT) {
    return MAX_CONTINUE_WATCHING_LIMIT;
  }
  return truncated;
}
