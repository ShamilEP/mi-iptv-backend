import type { SourceCredentialCipher } from '../../application/ports/source-credential-cipher.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import type {
  NewUserSource,
  SourceRepository,
} from '../../application/ports/source-repository.js';
import { isSourceDueForIngest } from '../../domain/sources/catalog-availability.js';
import type {
  SourceKind,
  SourceStatus,
  SourceTestReason,
  UserSource,
} from '../../domain/sources/user-source.js';
import {
  asBool,
  asDate,
  asDateOrNull,
  asInt,
  asIntOrNull,
  asString,
  requireRow,
  toBuffer,
} from './pg-row.js';

type SourceRow = {
  id: string;
  account_id: string;
  kind: string;
  name: string;
  uri_ref: string | null;
  credentials_encrypted: Uint8Array | null;
  enc_key_id: string | null;
  priority: number;
  enabled: boolean;
  status: string;
  status_reason: string | null;
  content_hash: string | null;
  item_count: number | null;
  last_ingested_at: Date | null;
  sync_version: number;
  change_seq: string | number;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `
  id, account_id, kind, name, uri_ref, credentials_encrypted, enc_key_id,
  priority, enabled, status, status_reason, content_hash, item_count,
  last_ingested_at, sync_version, change_seq, deleted_at, created_at, updated_at
`;

/**
 * `app.user_sources` adapter.
 * `uri_enc` stores AES-256-GCM ciphertext of the playlist URL (schema CHECK).
 * `uri_ref` stays the non-secret UI copy. Credentials stay ciphertext only.
 */
export class PgSourceRepository implements SourceRepository {
  constructor(
    private readonly db: RelationalDatabase,
    private readonly cipher: SourceCredentialCipher,
  ) {}

  async listByAccount(accountId: string): Promise<readonly UserSource[]> {
    const result = await this.db.query<SourceRow>(
      `SELECT ${COLUMNS}
         FROM app.user_sources
        WHERE account_id = $1::uuid AND deleted_at IS NULL
        ORDER BY priority, name`,
      [accountId],
    );
    return result.rows.map(mapSource);
  }

  async listAllByAccount(accountId: string): Promise<readonly UserSource[]> {
    const result = await this.db.query<SourceRow>(
      `SELECT ${COLUMNS}
         FROM app.user_sources
        WHERE account_id = $1::uuid
        ORDER BY priority, name`,
      [accountId],
    );
    return result.rows.map(mapSource);
  }

  async findById(
    accountId: string,
    sourceId: string,
  ): Promise<UserSource | null> {
    const result = await this.db.query<SourceRow>(
      `SELECT ${COLUMNS}
         FROM app.user_sources
        WHERE account_id = $1::uuid AND id = $2::uuid`,
      [accountId, sourceId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapSource(row);
  }

  async listDueForIngest(input: {
    readonly now: Date;
    readonly intervalMs: number;
    readonly limit: number;
  }): Promise<readonly UserSource[]> {
    const result = await this.db.query<SourceRow>(
      `SELECT ${COLUMNS}
         FROM app.user_sources
        WHERE deleted_at IS NULL
          AND enabled
          AND kind IN ('m3u', 'xtream')
        ORDER BY last_ingested_at NULLS FIRST, id`,
    );
    return result.rows
      .map(mapSource)
      .filter((row) => isSourceDueForIngest(row, input.now, input.intervalMs))
      .slice(0, Math.max(0, input.limit));
  }

  async insert(source: NewUserSource): Promise<UserSource> {
    const sealed = this.sealUri(
      source.kind,
      source.uriRef,
      source.deletedAt ?? null,
    );
    const result = await this.db.query<SourceRow>(
      `INSERT INTO app.user_sources (
         id, account_id, kind, name, uri_ref, uri_enc, credentials_encrypted,
         enc_key_id, priority, enabled, status, status_reason, content_hash,
         item_count, last_ingested_at, sync_version, change_seq, deleted_at
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12, $13,
         $14, $15, 1, $16, $17
       )
       RETURNING ${COLUMNS}`,
      [
        source.id,
        source.accountId,
        source.kind,
        source.name,
        source.uriRef,
        sealed?.ciphertext ?? null,
        toBuffer(source.credentialsEncrypted),
        source.encKeyId ?? sealed?.keyId ?? null,
        source.priority,
        source.enabled,
        source.status,
        source.statusReason,
        source.contentHash ?? null,
        source.itemCount ?? null,
        source.lastIngestedAt ?? null,
        source.changeSeq,
        source.deletedAt ?? null,
      ],
    );
    return mapSource(requireRow(result.rows, 'source insert'));
  }

  async save(source: UserSource): Promise<UserSource> {
    const sealed = this.sealUri(source.kind, source.uriRef, source.deletedAt);
    const result = await this.db.query<SourceRow>(
      `UPDATE app.user_sources
          SET name = $3,
              uri_ref = $4,
              uri_enc = $5,
              credentials_encrypted = $6,
              enc_key_id = $7,
              priority = $8,
              enabled = $9,
              status = $10,
              status_reason = $11,
              content_hash = $12,
              item_count = $13,
              last_ingested_at = $14,
              sync_version = $15,
              change_seq = $16,
              deleted_at = $17
        WHERE account_id = $2::uuid AND id = $1::uuid
        RETURNING ${COLUMNS}`,
      [
        source.id,
        source.accountId,
        source.name,
        source.uriRef,
        sealed?.ciphertext ?? null,
        toBuffer(source.credentialsEncrypted),
        source.encKeyId ?? sealed?.keyId ?? null,
        source.priority,
        source.enabled,
        source.status,
        source.statusReason,
        source.contentHash,
        source.itemCount,
        source.lastIngestedAt,
        source.syncVersion,
        source.changeSeq,
        source.deletedAt,
      ],
    );
    return mapSource(requireRow(result.rows, 'source save'));
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.user_sources WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }

  /**
   * M3U/Xtream rows require `uri_enc` unless tombstoned.
   * The ciphertext is `{ token: uri }` under the source credential DEK.
   */
  private sealUri(
    kind: SourceKind,
    uriRef: string | null,
    deletedAt: Date | null,
  ): { readonly ciphertext: Buffer; readonly keyId: string } | null {
    if (deletedAt !== null) {
      return null;
    }
    if (kind === 'proprietary' && (uriRef === null || uriRef === '')) {
      return null;
    }
    const encrypted = this.cipher.encrypt({ token: uriRef ?? '' });
    return {
      ciphertext: Buffer.from(encrypted.ciphertext),
      keyId: encrypted.keyId,
    };
  }
}

function mapSource(row: SourceRow): UserSource {
  const credentials = row.credentials_encrypted;
  return {
    id: asString(row.id, 'source.id'),
    accountId: asString(row.account_id, 'source.account_id'),
    kind: asKind(row.kind),
    name: asString(row.name, 'source.name'),
    uriRef: row.uri_ref,
    credentialsEncrypted:
      credentials === null || credentials === undefined
        ? null
        : Buffer.from(credentials),
    encKeyId: row.enc_key_id,
    priority: asInt(row.priority, 'source.priority'),
    enabled: asBool(row.enabled, 'source.enabled'),
    status: asStatus(row.status),
    statusReason: asReason(row.status_reason),
    contentHash: row.content_hash,
    itemCount: asIntOrNull(row.item_count, 'source.item_count'),
    lastIngestedAt: asDateOrNull(
      row.last_ingested_at,
      'source.last_ingested_at',
    ),
    syncVersion: asInt(row.sync_version, 'source.sync_version'),
    changeSeq: asInt(row.change_seq, 'source.change_seq'),
    deletedAt: asDateOrNull(row.deleted_at, 'source.deleted_at'),
    createdAt: asDate(row.created_at, 'source.created_at'),
    updatedAt: asDate(row.updated_at, 'source.updated_at'),
  };
}

function asKind(value: string): SourceKind {
  if (value === 'm3u' || value === 'xtream' || value === 'proprietary') {
    return value;
  }
  throw new Error(`Unexpected source kind: ${value}`);
}

function asStatus(value: string): SourceStatus {
  if (
    value === 'pending' ||
    value === 'ok' ||
    value === 'degraded' ||
    value === 'error'
  ) {
    return value;
  }
  throw new Error(`Unexpected source status: ${value}`);
}

function asReason(value: string | null): SourceTestReason | null {
  if (value === null) {
    return null;
  }
  if (
    value === 'ok' ||
    value === 'unreachable' ||
    value === 'auth_failed' ||
    value === 'invalid_playlist' ||
    value === 'timeout'
  ) {
    return value;
  }
  return null;
}
