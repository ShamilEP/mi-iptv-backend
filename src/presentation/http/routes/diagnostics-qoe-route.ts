import type { IngestQoeEvents } from '../../../application/diagnostics/ingest-qoe-events.js';
import type {
  HttpRequest,
  HttpResponse,
} from '../../../application/ports/http-server.js';
import { DomainError } from '../../../domain/shared/domain-error.js';
import { QOE_BATCH_MAX_EVENTS } from '../../../domain/telemetry/qoe-batch.js';
import {
  asObject,
  optionalNumber,
  optionalString,
  requiredString,
} from './sync-route-helpers.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
} as const;

const REQUEST_KEYS = new Set([
  'anonymousSessionId',
  'telemetryOptIn',
  'appVersion',
  'deviceModel',
  'network',
  'events',
]);

const EVENT_KEYS = new Set([
  'sourceProvider',
  'timeToFirstFrameMs',
  'rebufferEventsCount',
  'rebufferDurationMs',
  'streamErrorsCount',
]);

/**
 * POST /api/v1/diagnostics/qoe (BE-090 / BE-093).
 * Auth via gateway JWT; account id is never forwarded to persistence.
 * `telemetryOptIn: false` discards the batch before event parsing.
 */
export async function handleIngestQoeEvents(
  request: HttpRequest,
  ingestQoeEvents: IngestQoeEvents,
): Promise<HttpResponse> {
  if (
    request.accountId === undefined ||
    request.accountId === null ||
    request.accountId.trim() === ''
  ) {
    return {
      statusCode: 401,
      headers: JSON_HEADERS,
      body: {
        error: 'Bearer access token required',
        code: 'AUTH_ACCESS_INVALID',
      },
    };
  }

  const body = asObject(request.body);
  if (!body) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: { error: 'JSON object body required', code: 'QOE_BODY_INVALID' },
    };
  }

  for (const key of Object.keys(body)) {
    if (!REQUEST_KEYS.has(key)) {
      return {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: {
          error: `Unknown field: ${key}`,
          code: 'QOE_BODY_INVALID',
        },
      };
    }
  }

  const telemetryOptIn = readTelemetryOptIn(body);
  if (telemetryOptIn === 'invalid') {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: {
        error: 'telemetryOptIn must be a boolean',
        code: 'QOE_CONSENT_INVALID',
      },
    };
  }

  if (telemetryOptIn === false) {
    return acknowledgeOptOut(body, ingestQoeEvents);
  }

  const anonymousSessionId = requiredString(body.anonymousSessionId);
  if (anonymousSessionId === null) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: {
        error: 'anonymousSessionId is required',
        code: 'QOE_SESSION_INVALID',
      },
    };
  }

  if (!Array.isArray(body.events)) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: {
        error: 'events must be a non-empty array',
        code: 'QOE_BATCH_INVALID',
      },
    };
  }

  if (body.events.length > QOE_BATCH_MAX_EVENTS) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: {
        error: `events must contain at most ${QOE_BATCH_MAX_EVENTS} items`,
        code: 'QOE_BATCH_TOO_LARGE',
      },
    };
  }

  const events = [];
  for (let index = 0; index < body.events.length; index += 1) {
    const parsed = parseQoeEvent(body.events[index], index);
    if ('error' in parsed) {
      return parsed.error;
    }
    events.push(parsed.value);
  }

  try {
    const appVersion = optionalString(body.appVersion);
    const deviceModel = optionalString(body.deviceModel);
    const network = optionalString(body.network);
    const result = await ingestQoeEvents.execute({
      anonymousSessionId,
      events,
      ...(telemetryOptIn === true ? { telemetryOptIn: true } : {}),
      ...(appVersion !== undefined ? { appVersion } : {}),
      ...(deviceModel !== undefined ? { deviceModel } : {}),
      ...(network !== undefined ? { network } : {}),
    });

    return {
      statusCode: 202,
      headers: JSON_HEADERS,
      body: {
        accepted: result.accepted,
        ...(result.skippedOptOut === true ? { skippedOptOut: true } : {}),
      },
    };
  } catch (error: unknown) {
    return mapQoeDomainError(error);
  }
}

function readTelemetryOptIn(
  body: Record<string, unknown>,
): boolean | 'invalid' | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, 'telemetryOptIn')) {
    return undefined;
  }
  return typeof body.telemetryOptIn === 'boolean'
    ? body.telemetryOptIn
    : 'invalid';
}

async function acknowledgeOptOut(
  body: Record<string, unknown>,
  ingestQoeEvents: IngestQoeEvents,
): Promise<HttpResponse> {
  try {
    const anonymousSessionId =
      typeof body.anonymousSessionId === 'string'
        ? body.anonymousSessionId
        : '';
    const result = await ingestQoeEvents.execute({
      anonymousSessionId,
      telemetryOptIn: false,
      events: [],
    });
    return {
      statusCode: 202,
      headers: JSON_HEADERS,
      body: {
        accepted: result.accepted,
        skippedOptOut: true,
      },
    };
  } catch (error: unknown) {
    return mapQoeDomainError(error);
  }
}

function parseQoeEvent(
  raw: unknown,
  index: number,
):
  | {
      value: {
        sourceProvider: string;
        timeToFirstFrameMs?: number;
        rebufferEventsCount?: number;
        rebufferDurationMs?: number;
        streamErrorsCount?: number;
      };
    }
  | { error: HttpResponse } {
  const body = asObject(raw);
  if (!body) {
    return {
      error: {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: {
          error: `events[${index}] must be an object`,
          code: 'QOE_EVENT_INVALID',
        },
      },
    };
  }

  for (const key of Object.keys(body)) {
    if (!EVENT_KEYS.has(key)) {
      return {
        error: {
          statusCode: 400,
          headers: JSON_HEADERS,
          body: {
            error: `events[${index}] unknown field: ${key}`,
            code: 'QOE_EVENT_INVALID',
          },
        },
      };
    }
  }

  const sourceProvider = requiredString(body.sourceProvider);
  if (sourceProvider === null) {
    return {
      error: {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: {
          error: `events[${index}].sourceProvider is required`,
          code: 'QOE_PROVIDER_INVALID',
        },
      },
    };
  }

  const timeToFirstFrameMs = optionalNumber(body.timeToFirstFrameMs);
  const rebufferEventsCount = optionalNumber(body.rebufferEventsCount);
  const rebufferDurationMs = optionalNumber(body.rebufferDurationMs);
  const streamErrorsCount = optionalNumber(body.streamErrorsCount);

  return {
    value: {
      sourceProvider,
      ...(timeToFirstFrameMs !== undefined ? { timeToFirstFrameMs } : {}),
      ...(rebufferEventsCount !== undefined ? { rebufferEventsCount } : {}),
      ...(rebufferDurationMs !== undefined ? { rebufferDurationMs } : {}),
      ...(streamErrorsCount !== undefined ? { streamErrorsCount } : {}),
    },
  };
}

function mapQoeDomainError(error: unknown): HttpResponse {
  if (error instanceof DomainError) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: { error: error.message, code: error.code },
    };
  }
  throw error;
}
