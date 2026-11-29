import { createHash } from 'node:crypto';

/**
 * Stable SHA-256 hex digest for catalog change detection (BE-049).
 * Hash raw bytes when available; otherwise a UTF-8 snapshot string.
 */
export function hashCatalogPayload(payload: Uint8Array | string): string {
  const hash = createHash('sha256');
  if (typeof payload === 'string') {
    hash.update(payload, 'utf8');
  } else {
    hash.update(payload);
  }
  return hash.digest('hex');
}
