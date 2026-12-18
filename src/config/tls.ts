import type { AppEnvironment } from '../application/ports/kms-key-resolver.js';

/**
 * SEC-020 — transport TLS enforcement (Security §3.1 / NFR-005).
 * Edge terminates TLS (INF-030); the app emits HSTS and rejects cleartext WSS.
 */
export type TlsEnforcementConfig = {
  /** When true: emit HSTS; require `X-Forwarded-Proto: https` for `/realtime`. */
  readonly enforceTls: boolean;
  /** HSTS max-age (seconds). */
  readonly hstsMaxAgeSeconds: number;
  readonly hstsIncludeSubDomains: boolean;
};

export const DEFAULT_HSTS_MAX_AGE_SECONDS = 31_536_000; // 365 days

export function loadTlsEnforcementConfig(
  env: NodeJS.ProcessEnv = process.env,
  appEnv: AppEnvironment = 'dev',
): TlsEnforcementConfig {
  const enforceTls = parseBool(env.ENFORCE_TLS, appEnv !== 'dev');
  const hstsMaxAgeSeconds = readPositiveInt(
    env.HSTS_MAX_AGE_SECONDS,
    DEFAULT_HSTS_MAX_AGE_SECONDS,
  );
  const hstsIncludeSubDomains = parseBool(
    env.HSTS_INCLUDE_SUBDOMAINS,
    true,
  );

  return {
    enforceTls,
    hstsMaxAgeSeconds,
    hstsIncludeSubDomains,
  };
}

export function buildHstsHeaderValue(config: TlsEnforcementConfig): string {
  const base = `max-age=${config.hstsMaxAgeSeconds}`;
  return config.hstsIncludeSubDomains ? `${base}; includeSubDomains` : base;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') {
    return true;
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'no') {
    return false;
  }
  return fallback;
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.floor(parsed);
}
