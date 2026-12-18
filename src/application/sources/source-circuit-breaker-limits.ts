import {
  DEFAULT_CIRCUIT_BREAKER_POLICY,
  type CircuitBreakerPolicy,
} from '../../domain/sources/source-circuit-breaker.js';

export type SourceCircuitBreakerLimits = CircuitBreakerPolicy;

export const DEFAULT_SOURCE_CIRCUIT_BREAKER_LIMITS: SourceCircuitBreakerLimits =
  DEFAULT_CIRCUIT_BREAKER_POLICY;

/**
 * Loads circuit-breaker caps from env (names only — no secrets).
 */
export function loadSourceCircuitBreakerLimits(
  env: NodeJS.ProcessEnv = process.env,
): SourceCircuitBreakerLimits {
  return {
    failureThreshold: parseBoundedInt(
      env.SOURCE_CIRCUIT_FAILURE_THRESHOLD,
      DEFAULT_SOURCE_CIRCUIT_BREAKER_LIMITS.failureThreshold,
      'SOURCE_CIRCUIT_FAILURE_THRESHOLD',
      1,
      100,
    ),
    openDurationMs: parseBoundedInt(
      env.SOURCE_CIRCUIT_OPEN_MS,
      DEFAULT_SOURCE_CIRCUIT_BREAKER_LIMITS.openDurationMs,
      'SOURCE_CIRCUIT_OPEN_MS',
      1_000,
      3_600_000,
    ),
    halfOpenSuccessThreshold: parseBoundedInt(
      env.SOURCE_CIRCUIT_HALF_OPEN_SUCCESS_THRESHOLD,
      DEFAULT_SOURCE_CIRCUIT_BREAKER_LIMITS.halfOpenSuccessThreshold,
      'SOURCE_CIRCUIT_HALF_OPEN_SUCCESS_THRESHOLD',
      1,
      20,
    ),
  };
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  name: string,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Invalid ${name}: expected integer ${min}..${max}`);
  }
  return value;
}
