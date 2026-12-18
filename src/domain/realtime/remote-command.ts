import { DomainError } from '../shared/domain-error.js';
import {
  REMOTE_COMMAND_CLIENT_SENT_MAX_SKEW_SECONDS,
  REMOTE_COMMAND_SEEK_STEP_SEC,
  REMOTE_COMMAND_TEXT_MAX_LENGTH,
} from './remote-command-limits.js';

/**
 * Companion → TV remote-control schema (BE-079).
 * Wire names locked by TV-016 (`TvRemoteCommandCatalog.remoteSchemaWireNames`).
 * Fire-and-forget on WSS — not persisted (unlike send-to-TV `play`).
 */

export const REMOTE_COMMAND_SCHEMA_VERSION = 1;

export const REMOTE_COMMAND_KIND = 'command' as const;
export const REMOTE_COMMAND_ACK_KIND = 'ack' as const;
export const REMOTE_COMMAND_NACK_KIND = 'nack' as const;

/** CMP-030 buttons + transport + text (excludes send-to-TV `session.open`). */
export const REMOTE_COMMAND_WIRE_NAMES = [
  'dpad.up',
  'dpad.down',
  'dpad.left',
  'dpad.right',
  'ok',
  'back',
  'home',
  'volume.up',
  'volume.down',
  'volume.mute',
  'transport.play',
  'transport.pause',
  'transport.seek',
  'text',
] as const;

export type RemoteCommandWireName = (typeof REMOTE_COMMAND_WIRE_NAMES)[number];

/** Explicitly refused by TV-016 for a normal TV app. */
export const REMOTE_COMMAND_UNSUPPORTED_WIRE_NAMES = [
  'session.wake',
  'system.injectKey',
  'system.power',
  'system.hdmiCec',
] as const;

export type RemoteSeekDirection = 'forward' | 'back';

const WIRE_NAME_SET = new Set<string>(REMOTE_COMMAND_WIRE_NAMES);
const UNSUPPORTED_SET = new Set<string>(REMOTE_COMMAND_UNSUPPORTED_WIRE_NAMES);

const COMMAND_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RemoteCommandPayload = {
  readonly v: typeof REMOTE_COMMAND_SCHEMA_VERSION;
  readonly kind: typeof REMOTE_COMMAND_KIND;
  readonly commandId: string;
  readonly name: RemoteCommandWireName;
  readonly targetDeviceId: string;
  readonly clientSentAt: string;
  readonly direction?: RemoteSeekDirection;
  readonly text?: string;
};

export type RemoteCommandAckPayload = {
  readonly v: typeof REMOTE_COMMAND_SCHEMA_VERSION;
  readonly kind: typeof REMOTE_COMMAND_ACK_KIND;
  readonly commandId: string;
  readonly ackedAt: string;
  readonly clientSentAt?: string;
};

export type RemoteCommandNackPayload = {
  readonly v: typeof REMOTE_COMMAND_SCHEMA_VERSION;
  readonly kind: typeof REMOTE_COMMAND_NACK_KIND;
  readonly commandId: string;
  readonly code: string;
  readonly error: string;
};

export function isRemoteCommandWireName(
  value: string,
): value is RemoteCommandWireName {
  return WIRE_NAME_SET.has(value);
}

export function isUnsupportedRemoteCommandWireName(value: string): boolean {
  return UNSUPPORTED_SET.has(value);
}

export function parseRemoteCommandPayload(
  raw: unknown,
): RemoteCommandPayload {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw remoteCommandError(
      'Remote command payload must be an object',
      'REMOTE_COMMAND_INVALID',
    );
  }
  const body = raw as Record<string, unknown>;

  const v = body['v'];
  if (v !== REMOTE_COMMAND_SCHEMA_VERSION) {
    throw remoteCommandError(
      `Remote command schema version must be ${REMOTE_COMMAND_SCHEMA_VERSION}`,
      'REMOTE_COMMAND_VERSION_UNSUPPORTED',
    );
  }
  if (body['kind'] !== REMOTE_COMMAND_KIND) {
    throw remoteCommandError(
      'Remote command kind must be command',
      'REMOTE_COMMAND_INVALID',
    );
  }

  const commandId = requireUuid(body['commandId'], 'commandId');
  const targetDeviceId = requireNonEmptyString(
    body['targetDeviceId'],
    'targetDeviceId',
  );
  const clientSentAt = parseClientSentAt(body['clientSentAt']);
  const nameRaw = requireNonEmptyString(body['name'], 'name');

  if (isUnsupportedRemoteCommandWireName(nameRaw)) {
    throw remoteCommandError(
      `Command '${nameRaw}' is not supported on Android TV`,
      'REMOTE_COMMAND_UNSUPPORTED',
    );
  }
  if (!isRemoteCommandWireName(nameRaw)) {
    throw remoteCommandError(
      `Unknown remote command '${nameRaw}'`,
      'REMOTE_COMMAND_UNKNOWN',
    );
  }

  const base: RemoteCommandPayload = {
    v: REMOTE_COMMAND_SCHEMA_VERSION,
    kind: REMOTE_COMMAND_KIND,
    commandId,
    name: nameRaw,
    targetDeviceId,
    clientSentAt,
  };

  if (nameRaw === 'transport.seek') {
    return { ...base, direction: parseSeekDirection(body['direction']) };
  }
  if (nameRaw === 'text') {
    return { ...base, text: parseTextValue(body['text']) };
  }
  return base;
}

export function parseRemoteCommandAckPayload(
  raw: unknown,
): RemoteCommandAckPayload {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw remoteCommandError(
      'Remote command ack must be an object',
      'REMOTE_COMMAND_ACK_INVALID',
    );
  }
  const body = raw as Record<string, unknown>;
  if (body['kind'] !== REMOTE_COMMAND_ACK_KIND) {
    throw remoteCommandError(
      'Remote command ack kind must be ack',
      'REMOTE_COMMAND_ACK_INVALID',
    );
  }
  const commandId = requireUuid(body['commandId'], 'commandId');
  const ackedAt = requireNonEmptyString(body['ackedAt'], 'ackedAt');
  const clientSentAtRaw = body['clientSentAt'];
  const clientSentAt =
    clientSentAtRaw === undefined || clientSentAtRaw === null
      ? undefined
      : requireNonEmptyString(clientSentAtRaw, 'clientSentAt');

  return {
    v: REMOTE_COMMAND_SCHEMA_VERSION,
    kind: REMOTE_COMMAND_ACK_KIND,
    commandId,
    ackedAt,
    ...(clientSentAt !== undefined ? { clientSentAt } : {}),
  };
}

export function buildRemoteCommandWirePayload(
  command: RemoteCommandPayload,
): Readonly<Record<string, unknown>> {
  const payload: Record<string, unknown> = {
    v: command.v,
    kind: command.kind,
    commandId: command.commandId,
    name: command.name,
    targetDeviceId: command.targetDeviceId,
    clientSentAt: command.clientSentAt,
  };
  if (command.direction !== undefined) {
    payload['direction'] = command.direction;
    payload['deltaSec'] =
      command.direction === 'forward'
        ? REMOTE_COMMAND_SEEK_STEP_SEC
        : -REMOTE_COMMAND_SEEK_STEP_SEC;
  }
  if (command.text !== undefined) {
    payload['text'] = command.text;
  }
  return payload;
}

export function buildRemoteCommandAckWirePayload(
  ack: RemoteCommandAckPayload,
): Readonly<Record<string, unknown>> {
  return {
    v: REMOTE_COMMAND_SCHEMA_VERSION,
    kind: REMOTE_COMMAND_ACK_KIND,
    commandId: ack.commandId,
    ackedAt: ack.ackedAt,
    ...(ack.clientSentAt !== undefined
      ? { clientSentAt: ack.clientSentAt }
      : {}),
  };
}

export function buildRemoteCommandNackWirePayload(
  commandId: string,
  code: string,
  error: string,
): RemoteCommandNackPayload {
  return {
    v: REMOTE_COMMAND_SCHEMA_VERSION,
    kind: REMOTE_COMMAND_NACK_KIND,
    commandId,
    code,
    error,
  };
}

/**
 * Reject envelopes whose clientSentAt is outside the allowed skew window (SEC-035).
 * Call after parse with the authoritative server clock.
 */
export function assertRemoteCommandClientSentAtFresh(
  clientSentAt: string,
  now: Date = new Date(),
  maxSkewSeconds: number = REMOTE_COMMAND_CLIENT_SENT_MAX_SKEW_SECONDS,
): void {
  const sentMs = Date.parse(clientSentAt);
  if (Number.isNaN(sentMs)) {
    throw remoteCommandError(
      'clientSentAt must be an ISO-8601 timestamp',
      'REMOTE_COMMAND_CLIENT_SENT_INVALID',
    );
  }
  const skewMs = Math.abs(now.getTime() - sentMs);
  if (skewMs > maxSkewSeconds * 1000) {
    throw remoteCommandError(
      `clientSentAt skew exceeds ${maxSkewSeconds}s`,
      'REMOTE_COMMAND_CLIENT_SENT_STALE',
    );
  }
}

function parseClientSentAt(value: unknown): string {
  const raw = requireNonEmptyString(value, 'clientSentAt');
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) {
    throw remoteCommandError(
      'clientSentAt must be an ISO-8601 timestamp',
      'REMOTE_COMMAND_CLIENT_SENT_INVALID',
    );
  }
  return new Date(ms).toISOString();
}

function parseSeekDirection(value: unknown): RemoteSeekDirection {
  if (value === 'forward' || value === 'back') {
    return value;
  }
  throw remoteCommandError(
    "transport.seek requires direction 'forward' or 'back'",
    'REMOTE_COMMAND_SEEK_INVALID',
  );
}

function parseTextValue(value: unknown): string {
  if (typeof value !== 'string') {
    throw remoteCommandError(
      'text command requires a string text field',
      'REMOTE_COMMAND_TEXT_INVALID',
    );
  }
  const sanitized = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (sanitized.length === 0) {
    throw remoteCommandError(
      'text command must be non-empty after sanitize',
      'REMOTE_COMMAND_TEXT_INVALID',
    );
  }
  if (sanitized.length > REMOTE_COMMAND_TEXT_MAX_LENGTH) {
    throw remoteCommandError(
      `text exceeds ${REMOTE_COMMAND_TEXT_MAX_LENGTH} characters`,
      'REMOTE_COMMAND_TEXT_TOO_LONG',
    );
  }
  return sanitized;
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw remoteCommandError(
      `${field} is required`,
      'REMOTE_COMMAND_INVALID',
    );
  }
  return value.trim();
}

function requireUuid(value: unknown, field: string): string {
  const trimmed = requireNonEmptyString(value, field);
  if (!COMMAND_ID_PATTERN.test(trimmed)) {
    throw remoteCommandError(
      `${field} must be a UUID`,
      'REMOTE_COMMAND_INVALID',
    );
  }
  return trimmed.toLowerCase();
}

function remoteCommandError(message: string, code: string): DomainError {
  return new DomainError(message, code);
}
