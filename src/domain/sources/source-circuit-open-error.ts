import { DomainError } from '../shared/domain-error.js';

/**
 * Raised when an outbound source call is blocked because the circuit is open.
 */
export class SourceCircuitOpenError extends DomainError {
  readonly retryAfterMs: number;
  readonly endpointKey: string;

  constructor(endpointKey: string, retryAfterMs: number) {
    super(
      `Source circuit open for ${endpointKey}; retry after ${retryAfterMs}ms`,
      'SOURCE_CIRCUIT_OPEN',
    );
    this.name = 'SourceCircuitOpenError';
    this.endpointKey = endpointKey;
    this.retryAfterMs = Math.max(0, retryAfterMs);
  }
}
