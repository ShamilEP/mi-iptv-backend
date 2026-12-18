import type { SourceCircuitBreaker } from '../../application/ports/source-circuit-breaker.js';
import {
  createCircuitBreakerSnapshot,
  decideCircuitAttempt,
  recordCircuitFailure,
  recordCircuitSuccess,
  type CircuitBreakerPolicy,
  type CircuitBreakerSnapshot,
} from '../../domain/sources/source-circuit-breaker.js';
import { SourceCircuitOpenError } from '../../domain/sources/source-circuit-open-error.js';

/**
 * Process-local circuit breaker registry keyed by source endpoint (hostname).
 */
export class InMemorySourceCircuitBreaker implements SourceCircuitBreaker {
  private readonly circuits = new Map<string, CircuitBreakerSnapshot>();

  constructor(private readonly policy: CircuitBreakerPolicy) {}

  assertClosed(endpointKey: string, nowMs: number = Date.now()): void {
    const key = normalizeKey(endpointKey);
    const current =
      this.circuits.get(key) ?? createCircuitBreakerSnapshot();
    const decision = decideCircuitAttempt(current, nowMs, this.policy);
    this.circuits.set(key, decision.snapshot);
    if (!decision.allowed) {
      throw new SourceCircuitOpenError(key, decision.retryAfterMs);
    }
  }

  recordSuccess(endpointKey: string): void {
    const key = normalizeKey(endpointKey);
    const current =
      this.circuits.get(key) ?? createCircuitBreakerSnapshot();
    this.circuits.set(key, recordCircuitSuccess(current, this.policy));
  }

  recordFailure(endpointKey: string, nowMs: number = Date.now()): void {
    const key = normalizeKey(endpointKey);
    const current =
      this.circuits.get(key) ?? createCircuitBreakerSnapshot();
    this.circuits.set(
      key,
      recordCircuitFailure(current, nowMs, this.policy),
    );
  }

  /** Test helper — current snapshot or closed default. */
  peek(endpointKey: string): CircuitBreakerSnapshot {
    return (
      this.circuits.get(normalizeKey(endpointKey)) ??
      createCircuitBreakerSnapshot()
    );
  }
}

function normalizeKey(endpointKey: string): string {
  return endpointKey.trim().toLowerCase();
}
