import { AuthTokenError } from '../../domain/auth/auth-token-error.js';
import type {
  JwtSigningKeyPair,
  JwtSigningKeyStore,
} from '../../application/ports/jwt-signing-key-store.js';

export type EnvJwtSigningKeyStoreInput = {
  readonly privateKeyPem: string | undefined;
  readonly publicKeyPem: string | undefined;
  /** Active kid (env `JWT_KEY_ID`). */
  readonly activeKid: string | undefined;
  /**
   * Optional previous public keys for rotation verify:
   * JSON object `{ "kid-old": "-----BEGIN PUBLIC KEY-----..." }`.
   * Env name: `JWT_PREVIOUS_PUBLIC_KEYS`.
   */
  readonly previousPublicKeysJson?: string | undefined;
};

/**
 * Loads RS256 PEM keys injected from the secret manager (INF-013).
 * Never logs PEM material.
 */
export class EnvJwtSigningKeyStore implements JwtSigningKeyStore {
  private readonly active: JwtSigningKeyPair;
  private readonly publicByKid: ReadonlyMap<string, string>;

  constructor(input: EnvJwtSigningKeyStoreInput) {
    const kid = input.activeKid?.trim();
    const privateKeyPem = input.privateKeyPem?.trim();
    const publicKeyPem = input.publicKeyPem?.trim();

    if (
      kid === undefined ||
      kid.length === 0 ||
      privateKeyPem === undefined ||
      privateKeyPem.length === 0 ||
      publicKeyPem === undefined ||
      publicKeyPem.length === 0
    ) {
      throw new AuthTokenError(
        'JWT signing keys are not configured (JWT_PRIVATE_KEY, JWT_PUBLIC_KEY, JWT_KEY_ID)',
        'TOKEN_KEYS_MISSING',
      );
    }

    this.active = { kid, privateKeyPem, publicKeyPem };
    const map = new Map<string, string>([[kid, publicKeyPem]]);

    const previous = parsePreviousPublicKeys(input.previousPublicKeysJson);
    for (const [prevKid, pem] of previous) {
      if (!map.has(prevKid)) {
        map.set(prevKid, pem);
      }
    }
    this.publicByKid = map;
  }

  getActiveSigningKey(): JwtSigningKeyPair {
    return this.active;
  }

  getPublicKeyPem(kid: string): string | null {
    return this.publicByKid.get(kid) ?? null;
  }

  listKids(): readonly string[] {
    const kids = [...this.publicByKid.keys()];
    kids.sort((a, b) => {
      if (a === this.active.kid) {
        return -1;
      }
      if (b === this.active.kid) {
        return 1;
      }
      return a.localeCompare(b);
    });
    return kids;
  }
}

function parsePreviousPublicKeys(
  raw: string | undefined,
): ReadonlyMap<string, string> {
  if (raw === undefined || raw.trim() === '') {
    return new Map();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('JWT_PREVIOUS_PUBLIC_KEYS must be a JSON object');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JWT_PREVIOUS_PUBLIC_KEYS must be a JSON object');
  }
  const map = new Map<string, string>();
  for (const [kid, pem] of Object.entries(parsed)) {
    if (typeof pem !== 'string' || pem.trim() === '') {
      throw new Error(
        `JWT_PREVIOUS_PUBLIC_KEYS entry for kid ${kid} must be a PEM string`,
      );
    }
    map.set(kid, pem.trim());
  }
  return map;
}
