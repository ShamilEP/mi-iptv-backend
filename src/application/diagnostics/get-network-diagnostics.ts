import { serverTimestampNow } from '../../domain/api/server-clock.js';

export type NetworkDiagnosticsResult = {
  readonly serverTimestamp: string;
};

/**
 * GET /api/v1/diagnostics/network — server clock for client RTT (BE-092 / FR-028).
 * No I/O. The diagnostics screen measures latency as the round trip of this response.
 */
export class GetNetworkDiagnostics {
  constructor(private readonly now: () => Date = () => new Date()) {}

  execute(): NetworkDiagnosticsResult {
    return { serverTimestamp: serverTimestampNow(this.now) };
  }
}
