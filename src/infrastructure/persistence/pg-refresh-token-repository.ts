import type {
  NewRefreshTokenRecord,
  RefreshTokenRecord,
  RefreshTokenRepository,
  RefreshTokenRevokeReason,
} from '../../application/ports/refresh-token-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import {
  asBytes,
  asDate,
  asDateOrNull,
  asString,
  requireRow,
  toBuffer,
} from './pg-row.js';

type RefreshRow = {
  id: string;
  account_id: string;
  device_id: string;
  family_id: string;
  token_hash: Uint8Array;
  issued_at: Date;
  expires_at: Date;
  used_at: Date | null;
  replaced_by: string | null;
  revoked_at: Date | null;
  revoked_reason: string | null;
};

const RETURNING = `
  id, account_id, device_id, family_id, token_hash, issued_at, expires_at,
  used_at, replaced_by, revoked_at, revoked_reason
`;

/**
 * Hashed refresh sessions in `app.refresh_tokens`.
 * The schema FK requires a device row; a session placeholder is inserted when
 * register/login issues a token before POST /devices/register.
 */
export class PgRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly db: RelationalDatabase) {}

  async insert(row: NewRefreshTokenRecord): Promise<RefreshTokenRecord> {
    return this.db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO app.devices (id, account_id, device_type, platform, name)
         VALUES ($1::uuid, $2::uuid, 'companion', 'android', 'auth-session')
         ON CONFLICT (id) DO NOTHING`,
        [row.deviceId, row.accountId],
      );
      const result = await tx.query<RefreshRow>(
        `INSERT INTO app.refresh_tokens (
           id, account_id, device_id, family_id, token_hash,
           issued_at, expires_at, used_at, replaced_by, revoked_at, revoked_reason
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5,
           $6, $7, $8, $9, $10, $11
         )
         RETURNING ${RETURNING}`,
        [
          row.id,
          row.accountId,
          row.deviceId,
          row.familyId,
          toBuffer(row.tokenHash),
          row.issuedAt,
          row.expiresAt,
          row.usedAt ?? null,
          row.replacedBy ?? null,
          row.revokedAt ?? null,
          row.revokedReason ?? null,
        ],
      );
      return mapRefresh(requireRow(result.rows, 'refresh insert'));
    });
  }

  async findByTokenHash(
    tokenHash: Uint8Array,
  ): Promise<RefreshTokenRecord | null> {
    const result = await this.db.query<RefreshRow>(
      `SELECT ${RETURNING} FROM app.refresh_tokens WHERE token_hash = $1`,
      [toBuffer(tokenHash)],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapRefresh(row);
  }

  async markRotated(
    id: string,
    usedAt: Date,
    replacedBy: string,
  ): Promise<RefreshTokenRecord> {
    const result = await this.db.query<RefreshRow>(
      `UPDATE app.refresh_tokens
          SET used_at = $2, replaced_by = $3::uuid
        WHERE id = $1::uuid
          AND used_at IS NULL
          AND revoked_at IS NULL
        RETURNING ${RETURNING}`,
      [id, usedAt, replacedBy],
    );
    if (result.rows[0] === undefined) {
      throw new Error(`Refresh token already spent: ${id}`);
    }
    return mapRefresh(result.rows[0]);
  }

  async revokeFamily(
    familyId: string,
    reason: RefreshTokenRevokeReason,
    revokedAt: Date,
  ): Promise<number> {
    const result = await this.db.query(
      `UPDATE app.refresh_tokens
          SET revoked_at = $3, revoked_reason = $2
        WHERE family_id = $1::uuid AND revoked_at IS NULL`,
      [familyId, reason, revokedAt],
    );
    return result.rowCount;
  }

  async revokeByDevice(
    accountId: string,
    deviceId: string,
    reason: RefreshTokenRevokeReason,
    revokedAt: Date,
  ): Promise<number> {
    const result = await this.db.query(
      `UPDATE app.refresh_tokens
          SET revoked_at = $4, revoked_reason = $3
        WHERE account_id = $1::uuid
          AND device_id = $2::uuid
          AND revoked_at IS NULL`,
      [accountId, deviceId, reason, revokedAt],
    );
    return result.rowCount;
  }

  async revokeByAccount(
    accountId: string,
    reason: RefreshTokenRevokeReason,
    revokedAt: Date,
  ): Promise<number> {
    const result = await this.db.query(
      `UPDATE app.refresh_tokens
          SET revoked_at = $3, revoked_reason = $2
        WHERE account_id = $1::uuid AND revoked_at IS NULL`,
      [accountId, reason, revokedAt],
    );
    return result.rowCount;
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.refresh_tokens WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }
}

function mapRefresh(row: RefreshRow): RefreshTokenRecord {
  const hash = asBytes(row.token_hash, 'refresh.token_hash');
  if (hash === null) {
    throw new Error('refresh.token_hash is required');
  }
  return {
    id: asString(row.id, 'refresh.id'),
    accountId: asString(row.account_id, 'refresh.account_id'),
    deviceId: asString(row.device_id, 'refresh.device_id'),
    familyId: asString(row.family_id, 'refresh.family_id'),
    tokenHash: hash,
    issuedAt: asDate(row.issued_at, 'refresh.issued_at'),
    expiresAt: asDate(row.expires_at, 'refresh.expires_at'),
    usedAt: asDateOrNull(row.used_at, 'refresh.used_at'),
    replacedBy: row.replaced_by,
    revokedAt: asDateOrNull(row.revoked_at, 'refresh.revoked_at'),
    revokedReason: asRevokeReason(row.revoked_reason),
  };
}

function asRevokeReason(value: string | null): RefreshTokenRevokeReason | null {
  if (value === null) {
    return null;
  }
  if (
    value === 'logout' ||
    value === 'logout_all' ||
    value === 'reuse_detected' ||
    value === 'password_reset' ||
    value === 'device_unlinked' ||
    value === 'account_deleted'
  ) {
    return value;
  }
  throw new Error(`Unexpected refresh revoked_reason: ${value}`);
}
