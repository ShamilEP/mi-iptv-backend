/**
 * Per-endpoint circuit breaker for outbound IPTV source HTTP (BE-056).
 * Implementations must be process-local or shared cache; domain owns transitions.
 */
export interface SourceCircuitBreaker {
  /**
   * Allows the call or throws `SourceCircuitOpenError`.
   * May transition open → half_open when the open window has elapsed.
   */
  assertClosed(endpointKey: string, nowMs?: number): void;

  recordSuccess(endpointKey: string): void;

  recordFailure(endpointKey: string, nowMs?: number): void;
}
