/**
 * Pure circuit-breaker state machine for outbound IPTV source endpoints (BE-056).
 * Keyed by caller (typically hostname); no I/O.
 */

export type CircuitBreakerState = 'closed' | 'open' | 'half_open';

export type CircuitBreakerSnapshot = {
  readonly state: CircuitBreakerState;
  readonly failureCount: number;
  readonly successCount: number;
  readonly openedAtMs: number | null;
};

export type CircuitBreakerPolicy = {
  /** Consecutive failures in closed (or failed probes in half-open) before opening. */
  readonly failureThreshold: number;
  /** How long the breaker stays open before a half-open probe is allowed. */
  readonly openDurationMs: number;
  /** Consecutive successes in half-open required to close. */
  readonly halfOpenSuccessThreshold: number;
};

export const DEFAULT_CIRCUIT_BREAKER_POLICY: CircuitBreakerPolicy = {
  failureThreshold: 5,
  openDurationMs: 60_000,
  halfOpenSuccessThreshold: 1,
};

export function createCircuitBreakerSnapshot(): CircuitBreakerSnapshot {
  return {
    state: 'closed',
    failureCount: 0,
    successCount: 0,
    openedAtMs: null,
  };
}

export type CircuitAttemptDecision = {
  readonly allowed: boolean;
  readonly snapshot: CircuitBreakerSnapshot;
  readonly retryAfterMs: number;
};

/**
 * Decide whether a call may proceed; may transition open → half_open when the
 * open window has elapsed.
 */
export function decideCircuitAttempt(
  snapshot: CircuitBreakerSnapshot,
  nowMs: number,
  policy: CircuitBreakerPolicy,
): CircuitAttemptDecision {
  assertPolicy(policy);

  if (snapshot.state === 'closed' || snapshot.state === 'half_open') {
    return { allowed: true, snapshot, retryAfterMs: 0 };
  }

  const openedAtMs = snapshot.openedAtMs ?? nowMs;
  const elapsed = Math.max(0, nowMs - openedAtMs);
  if (elapsed < policy.openDurationMs) {
    return {
      allowed: false,
      snapshot: { ...snapshot, openedAtMs },
      retryAfterMs: policy.openDurationMs - elapsed,
    };
  }

  return {
    allowed: true,
    snapshot: {
      state: 'half_open',
      failureCount: 0,
      successCount: 0,
      openedAtMs: null,
    },
    retryAfterMs: 0,
  };
}

export function recordCircuitSuccess(
  snapshot: CircuitBreakerSnapshot,
  policy: CircuitBreakerPolicy,
): CircuitBreakerSnapshot {
  assertPolicy(policy);

  if (snapshot.state === 'half_open') {
    const successCount = snapshot.successCount + 1;
    if (successCount >= policy.halfOpenSuccessThreshold) {
      return createCircuitBreakerSnapshot();
    }
    return {
      state: 'half_open',
      failureCount: 0,
      successCount,
      openedAtMs: null,
    };
  }

  return createCircuitBreakerSnapshot();
}

export function recordCircuitFailure(
  snapshot: CircuitBreakerSnapshot,
  nowMs: number,
  policy: CircuitBreakerPolicy,
): CircuitBreakerSnapshot {
  assertPolicy(policy);

  if (snapshot.state === 'half_open') {
    return {
      state: 'open',
      failureCount: policy.failureThreshold,
      successCount: 0,
      openedAtMs: nowMs,
    };
  }

  if (snapshot.state === 'open') {
    return {
      ...snapshot,
      openedAtMs: snapshot.openedAtMs ?? nowMs,
    };
  }

  const failureCount = snapshot.failureCount + 1;
  if (failureCount >= policy.failureThreshold) {
    return {
      state: 'open',
      failureCount,
      successCount: 0,
      openedAtMs: nowMs,
    };
  }

  return {
    state: 'closed',
    failureCount,
    successCount: 0,
    openedAtMs: null,
  };
}

function assertPolicy(policy: CircuitBreakerPolicy): void {
  if (
    !Number.isInteger(policy.failureThreshold) ||
    policy.failureThreshold < 1 ||
    !Number.isInteger(policy.openDurationMs) ||
    policy.openDurationMs < 1 ||
    !Number.isInteger(policy.halfOpenSuccessThreshold) ||
    policy.halfOpenSuccessThreshold < 1
  ) {
    throw new Error('Invalid circuit breaker policy');
  }
}
