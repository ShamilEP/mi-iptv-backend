/**
 * Remote-command limits (BE-079 / SEC-035 / TV-016 / FR-036).
 * Seek step matches companion DSN-051 / CMP-031 (±10s).
 */

/** Fixed remote seek step in seconds (TV-016). */
export const REMOTE_COMMAND_SEEK_STEP_SEC = 10;

/** Max UTF-16 code units for `text` payload. */
export const REMOTE_COMMAND_TEXT_MAX_LENGTH = 256;

/** Max commands per sender device inside the rate-limit window. */
export const REMOTE_COMMAND_RATE_LIMIT_MAX = 60;

/** Sliding window for remote-command rate limiting (seconds). */
export const REMOTE_COMMAND_RATE_LIMIT_WINDOW_SECONDS = 10;

/**
 * Stricter budget for `text` commands only (SEC-035 keyboard flood).
 * Counted in addition to the general remote-command budget.
 */
export const REMOTE_COMMAND_TEXT_RATE_LIMIT_MAX = 10;

/** Sliding window for text-input rate limiting (seconds). */
export const REMOTE_COMMAND_TEXT_RATE_LIMIT_WINDOW_SECONDS = 10;

/** How long to remember commandId → sender for ack routing. */
export const REMOTE_COMMAND_PENDING_TTL_SECONDS = 5;

/**
 * Dedup window for `commandId` replay rejection (SEC-035).
 * Longer than pending-ack TTL so late duplicates still nack.
 */
export const REMOTE_COMMAND_REPLAY_TTL_SECONDS = 60;

/**
 * Max |serverNow − clientSentAt| allowed (seconds). Rejects stale/skewed envelopes.
 */
export const REMOTE_COMMAND_CLIENT_SENT_MAX_SKEW_SECONDS = 30;
