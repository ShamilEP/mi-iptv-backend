import {
  assertNonNegativeInt,
  assertQoeBatchSize,
  assertSourceProvider,
  parseAnonymousSessionId,
  tryParseAnonymousSessionId,
} from '../../domain/telemetry/qoe-batch.js';
import { shouldStoreTelemetryEvents } from '../../domain/telemetry/telemetry-consent.js';
import type { QoeEventRecord } from '../../domain/telemetry/qoe-event.js';
import type { QoeEventRepository } from '../ports/qoe-event-repository.js';
import type { TelemetryConsentRepository } from '../ports/telemetry-consent-repository.js';

export type IngestQoeEventInput = {
  readonly sourceProvider: string;
  readonly timeToFirstFrameMs?: number;
  readonly rebufferEventsCount?: number;
  readonly rebufferDurationMs?: number;
  readonly streamErrorsCount?: number;
};

export type IngestQoeEventsInput = {
  readonly anonymousSessionId: string;
  readonly telemetryOptIn?: boolean;
  readonly appVersion?: string | null;
  readonly deviceModel?: string | null;
  readonly network?: string | null;
  readonly events: readonly IngestQoeEventInput[];
};

export type IngestQoeEventsResult = {
  readonly accepted: number;
  readonly skippedOptOut?: true;
};

/**
 * POST /api/v1/diagnostics/qoe — anonymous QoE batch ingest (BE-090 / FR-029).
 * Disabled consent never persists events (BE-093). Account ids are never stored.
 */
export class IngestQoeEvents {
  constructor(
    private readonly repository: QoeEventRepository,
    private readonly consent: TelemetryConsentRepository,
  ) {}

  async execute(input: IngestQoeEventsInput): Promise<IngestQoeEventsResult> {
    const sessionId = tryParseAnonymousSessionId(input.anonymousSessionId);
    const sessionOptedOut =
      sessionId !== null && (await this.consent.isOptedOut(sessionId));
    const consentInput =
      input.telemetryOptIn === undefined
        ? { sessionOptedOut }
        : { telemetryOptIn: input.telemetryOptIn, sessionOptedOut };

    if (!shouldStoreTelemetryEvents(consentInput)) {
      if (input.telemetryOptIn === false && sessionId !== null) {
        await this.consent.setOptedOut(sessionId, true);
      }
      return { accepted: 0, skippedOptOut: true };
    }

    assertQoeBatchSize(input.events.length);
    const anonymousSessionId = parseAnonymousSessionId(
      input.anonymousSessionId,
    );
    const appVersion = normalizeOptionalText(input.appVersion);
    const deviceModel = normalizeOptionalText(input.deviceModel);
    const network = normalizeOptionalText(input.network);
    const receivedAt = new Date();

    const records: QoeEventRecord[] = input.events.map((event) => ({
      anonymousSessionId,
      sourceProvider: assertSourceProvider(event.sourceProvider),
      timeToFirstFrameMs:
        assertNonNegativeInt(event.timeToFirstFrameMs, 'timeToFirstFrameMs') ??
        null,
      rebufferEventsCount:
        assertNonNegativeInt(
          event.rebufferEventsCount,
          'rebufferEventsCount',
        ) ?? null,
      rebufferDurationMs:
        assertNonNegativeInt(event.rebufferDurationMs, 'rebufferDurationMs') ??
        null,
      streamErrorsCount:
        assertNonNegativeInt(event.streamErrorsCount, 'streamErrorsCount') ??
        null,
      appVersion,
      deviceModel,
      network,
      receivedAt,
    }));

    const accepted = await this.repository.insertMany(records);
    if (input.telemetryOptIn === true) {
      await this.consent.setOptedOut(anonymousSessionId, false);
    }
    return { accepted };
  }
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 128) : null;
}
