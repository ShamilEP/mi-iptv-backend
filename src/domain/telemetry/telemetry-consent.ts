/**
 * Whether a QoE batch may be persisted (BE-093 / NFR-006 / Security §6).
 *
 * `telemetryOptIn: false` never stores. An explicit `true` re-enables the
 * session. An omitted flag keeps a prior opt-out; otherwise the batch is stored
 * (OpenAPI default).
 */
export function shouldStoreTelemetryEvents(input: {
  readonly telemetryOptIn?: boolean;
  readonly sessionOptedOut: boolean;
}): boolean {
  if (input.telemetryOptIn === false) {
    return false;
  }
  if (input.telemetryOptIn === true) {
    return true;
  }
  return !input.sessionOptedOut;
}
