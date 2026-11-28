import type { TelemetryConsentRepository } from '../../application/ports/telemetry-consent-repository.js';

/**
 * Sprint 0 opt-out memory (BE-093).
 * Stores anonymous session ids only. Replace with a Postgres consent row that
 * still excludes QoE payloads and account identifiers.
 */
export class InMemoryTelemetryConsentRepository implements TelemetryConsentRepository {
  private readonly optedOutSessionIds = new Set<string>();

  async isOptedOut(anonymousSessionId: string): Promise<boolean> {
    return this.optedOutSessionIds.has(anonymousSessionId);
  }

  async setOptedOut(
    anonymousSessionId: string,
    optedOut: boolean,
  ): Promise<void> {
    if (optedOut) {
      this.optedOutSessionIds.add(anonymousSessionId);
      return;
    }
    this.optedOutSessionIds.delete(anonymousSessionId);
  }

  /** Test helper — never expose via HTTP. */
  optedOutSessionIdsSnapshot(): readonly string[] {
    return [...this.optedOutSessionIds];
  }
}
