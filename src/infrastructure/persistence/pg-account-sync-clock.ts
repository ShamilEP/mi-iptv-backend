import type { AccountSyncClock } from '../../application/ports/account-sync-clock.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import { asInt, requireRow } from './pg-row.js';

type SeqRow = { change_seq: string | number };
type FloorRow = { tombstone_floor: string | number };

/**
 * Per-account sync clock via `app.next_change_seq` and `app.accounts.tombstone_floor`.
 */
export class PgAccountSyncClock implements AccountSyncClock {
  constructor(private readonly db: RelationalDatabase) {}

  async nextChangeSeq(accountId: string): Promise<number> {
    const result = await this.db.query<SeqRow>(
      `SELECT app.next_change_seq($1::uuid) AS change_seq`,
      [accountId],
    );
    return asInt(
      requireRow(result.rows, 'next_change_seq').change_seq,
      'change_seq',
    );
  }

  async getTombstoneFloor(accountId: string): Promise<number> {
    const result = await this.db.query<FloorRow>(
      `SELECT tombstone_floor FROM app.accounts WHERE id = $1::uuid`,
      [accountId],
    );
    const row = result.rows[0];
    if (row === undefined) {
      return 0;
    }
    return asInt(row.tombstone_floor, 'tombstone_floor');
  }

  async raiseTombstoneFloor(accountId: string, floor: number): Promise<void> {
    await this.db.query(
      `UPDATE app.accounts
          SET tombstone_floor = GREATEST(tombstone_floor, $2)
        WHERE id = $1::uuid`,
      [accountId, floor],
    );
  }
}
