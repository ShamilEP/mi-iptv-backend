/**
 * Maps node-pg cell values into domain fields.
 * int8 arrives as string; timestamptz arrives as Date.
 */

export function requireRow<T>(rows: readonly T[], label: string): T {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`${label} returned no row`);
  }
  return row;
}

export function asString(value: unknown, label: string): string {
  if (typeof value === 'string') {
    return value;
  }
  throw new Error(`${label} must be text`);
}

export function asBool(value: unknown, label: string): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  throw new Error(`${label} must be boolean`);
}

export function asInt(value: unknown, label: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  throw new Error(`${label} must be an integer`);
}

export function asIntOrNull(value: unknown, label: string): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asInt(value, label);
}

export function asDate(value: unknown, label: string): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }
  throw new Error(`${label} must be a timestamp`);
}

export function asDateOrNull(value: unknown, label: string): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asDate(value, label);
}

export function asBytes(value: unknown, label: string): Uint8Array | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Uint8Array) {
    return Buffer.from(value);
  }
  throw new Error(`${label} must be bytea`);
}

export function asJsonObject(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  }
  return {};
}

export function toBuffer(value: Uint8Array | null): Buffer | null {
  if (value === null) {
    return null;
  }
  return Buffer.from(value);
}
