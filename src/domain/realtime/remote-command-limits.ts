/**
 * Remote-command limits (BE-079 / TV-016 / FR-036).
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

/** How long to remember commandId → sender for ack routing. */
export const REMOTE_COMMAND_PENDING_TTL_SECONDS = 5;
