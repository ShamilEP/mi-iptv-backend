import type { IncomingHttpHeaders } from 'node:http';

export type ForwardedProto = 'https' | 'http';

/**
 * First value of `X-Forwarded-Proto` (ALB sets this after TLS termination).
 * Returns null when the header is absent (direct / local connections).
 */
export function resolveForwardedProto(
  headers: IncomingHttpHeaders,
): ForwardedProto | null {
  const raw = headers['x-forwarded-proto'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  const first = value.split(',')[0]?.trim().toLowerCase();
  if (first === 'https' || first === 'http') {
    return first;
  }
  return null;
}
