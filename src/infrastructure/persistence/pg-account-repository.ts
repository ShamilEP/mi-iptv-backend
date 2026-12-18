import type { AccountRepository } from '../../application/ports/account-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import {
  normalizeAccountEmail,
  type Account,
  type AccountRole,
  type AccountStatus,
} from '../../domain/auth/account.js';
import { asDate, asDateOrNull, asString, requireRow } from './pg-row.js';

type AccountRow = {
  id: string;
  email: string;
  password_hash: string;
  role: string;
  status: string;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const RETURNING = `
  id, email::text AS email, password_hash, role, status,
  last_login_at, created_at, updated_at
`;

/**
 * `app.accounts` adapter. Password hashes stay opaque PHC strings.
 */
export class PgAccountRepository implements AccountRepository {
  constructor(private readonly db: RelationalDatabase) {}

  async findByEmail(email: string): Promise<Account | null> {
    const result = await this.db.query<AccountRow>(
      `SELECT ${RETURNING} FROM app.accounts WHERE email = $1`,
      [normalizeAccountEmail(email)],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapAccount(row);
  }

  async findById(accountId: string): Promise<Account | null> {
    const result = await this.db.query<AccountRow>(
      `SELECT ${RETURNING} FROM app.accounts WHERE id = $1::uuid`,
      [accountId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapAccount(row);
  }

  async insert(account: Account): Promise<Account> {
    const result = await this.db.query<AccountRow>(
      `INSERT INTO app.accounts (
         id, email, password_hash, role, status, last_login_at
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6)
       RETURNING ${RETURNING}`,
      [
        account.id,
        normalizeAccountEmail(account.email),
        account.passwordHash,
        account.role,
        account.status,
        account.lastLoginAt,
      ],
    );
    return mapAccount(requireRow(result.rows, 'account insert'));
  }

  async save(account: Account): Promise<Account> {
    const result = await this.db.query<AccountRow>(
      `UPDATE app.accounts
          SET email = $2,
              password_hash = $3,
              role = $4,
              status = $5,
              last_login_at = $6
        WHERE id = $1::uuid
        RETURNING ${RETURNING}`,
      [
        account.id,
        normalizeAccountEmail(account.email),
        account.passwordHash,
        account.role,
        account.status,
        account.lastLoginAt,
      ],
    );
    return mapAccount(requireRow(result.rows, 'account save'));
  }

  async delete(accountId: string): Promise<boolean> {
    const result = await this.db.query(
      `DELETE FROM app.accounts WHERE id = $1::uuid`,
      [accountId],
    );
    return result.rowCount > 0;
  }
}

function mapAccount(row: AccountRow): Account {
  return {
    id: asString(row.id, 'account.id'),
    email: normalizeAccountEmail(asString(row.email, 'account.email')),
    passwordHash: asString(row.password_hash, 'account.password_hash'),
    role: asRole(row.role),
    status: asStatus(row.status),
    lastLoginAt: asDateOrNull(row.last_login_at, 'account.last_login_at'),
    createdAt: asDate(row.created_at, 'account.created_at'),
    updatedAt: asDate(row.updated_at, 'account.updated_at'),
  };
}

function asRole(value: string): AccountRole {
  if (value === 'user' || value === 'support' || value === 'admin') {
    return value;
  }
  throw new Error(`Unexpected account role: ${value}`);
}

function asStatus(value: string): AccountStatus {
  if (
    value === 'active' ||
    value === 'suspended' ||
    value === 'pending_deletion'
  ) {
    return value;
  }
  throw new Error(`Unexpected account status: ${value}`);
}
