import { deriveCatalogAvailability } from '../../domain/sources/catalog-availability.js';
import type { UserSource } from '../../domain/sources/user-source.js';
import { DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS } from './source-catalog-ingest-limits.js';
import { maskSourceSecretsForApi } from './mask-source-secrets-for-api.js';

export type SourcePublicView = {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly uriRef: string | null;
  readonly priority: number;
  readonly enabled: boolean;
  readonly status: string;
  readonly statusReason: string | null;
  /** Catalog item count from last successful ingest (BE-049 / FR-024). */
  readonly itemCount: number | null;
  /** ISO timestamp of last successful ingest; null until first refresh. */
  readonly lastIngestedAt: string | null;
  /** Derived availability for clients (pending | ready | stale | error). */
  readonly catalogStatus: string;
  readonly syncVersion: number;
  readonly credentialsConfigured: boolean;
  readonly username: null;
  readonly password: null;
  readonly token: null;
};

export function toSourcePublicView(
  source: UserSource,
  options?: {
    readonly now?: Date;
    readonly staleAfterMs?: number;
  },
): SourcePublicView {
  const now = options?.now ?? new Date();
  const staleAfterMs =
    options?.staleAfterMs ?? DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS;
  const masked = maskSourceSecretsForApi({
    credentialsConfigured: source.credentialsEncrypted !== null,
  });
  return {
    id: source.id,
    kind: source.kind,
    name: source.name,
    uriRef: source.uriRef,
    priority: source.priority,
    enabled: source.enabled,
    status: source.status,
    statusReason: source.statusReason,
    itemCount: source.itemCount,
    lastIngestedAt:
      source.lastIngestedAt !== null
        ? source.lastIngestedAt.toISOString()
        : null,
    catalogStatus: deriveCatalogAvailability(source, now, staleAfterMs),
    syncVersion: source.syncVersion,
    ...masked,
  };
}
