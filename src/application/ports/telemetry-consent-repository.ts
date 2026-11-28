/**
 * Remembers a client's telemetry opt-out (BE-093).
 * Keyed only by anonymous session id — never account id, email, or event payloads.
 */
export interface TelemetryConsentRepository {
  isOptedOut(anonymousSessionId: string): Promise<boolean>;
  setOptedOut(anonymousSessionId: string, optedOut: boolean): Promise<void>;
}
