import type { SourceCircuitBreaker } from '../../application/ports/source-circuit-breaker.js';
import type {
  SourceHttpClient,
  SourceHttpRequest,
  SourceHttpResponse,
} from '../../application/ports/source-http-client.js';
import { SourceCircuitOpenError } from '../../domain/sources/source-circuit-open-error.js';

/**
 * Decorates outbound source HTTP with a per-hostname circuit breaker (BE-056).
 * Trips on transport failures and HTTP 5xx; 4xx does not open the circuit.
 */
export class CircuitBreakingSourceHttpClient implements SourceHttpClient {
  constructor(
    private readonly inner: SourceHttpClient,
    private readonly breaker: SourceCircuitBreaker,
  ) {}

  async request(input: SourceHttpRequest): Promise<SourceHttpResponse> {
    const key = input.hostname;
    this.breaker.assertClosed(key);

    try {
      const response = await this.inner.request(input);
      if (response.statusCode >= 500) {
        this.breaker.recordFailure(key);
      } else {
        this.breaker.recordSuccess(key);
      }
      return response;
    } catch (error: unknown) {
      if (error instanceof SourceCircuitOpenError) {
        throw error;
      }
      this.breaker.recordFailure(key);
      throw error;
    }
  }
}
