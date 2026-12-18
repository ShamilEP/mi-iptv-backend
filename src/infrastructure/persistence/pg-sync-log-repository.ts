import type { SyncLogRepository } from '../../application/ports/sync-log-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import type { SyncLog } from '../../domain/sync/sync-log.js';
import type {
  SyncEntity,
  SyncOperation,
  SyncResolvedBy,
} from '../../domain/sync/sync-types.js';
import {
  asBool,
  asDate,
  asDateOrNull,
  asIntOrNull,
  asString,
  requireRow,
} from './pg-row.js';

type SyncEventRow = {
  account_id: string;
  client_event_id: string;
  device_id: string | null;
  entity: string;
  entity_id: string;
  operation: string;
  accepted: boolean;
  resolved_by: string;
  result_version: number | null;
  change_seq: string | number | null;
  client_reported_at: Date | null;
  created_at: Date;
};

const COLUMNS = `
  account_id, client_event_id, device_id, entity, entity_id, operation,
  accepted, resolved_by, result_version, change_seq, client_reported_at, created_at
`;

/**
 * `app.sync_events` ledger (SRS SyncLog).
 */
export class PgSyncLogRepository implements SyncLogRepository {
  constructor(private readonly db: RelationalDatabase) {}

  async findByClientEventId(
    accountId: string,
    clientEventId: string,
  ): Promise<SyncLog | null> {
    const result = await this.db.query<SyncEventRow>(
      `SELECT ${COLUMNS}
         FROM app.sync_events
        WHERE account_id = $1::uuid AND client_event_id = $2::uuid`,
      [accountId, clientEventId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapSyncLog(row);
  }

  async append(entry: SyncLog): Promise<SyncLog> {
    return insertSyncEvent(this.db, entry);
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.sync_events WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }
}

export async function insertSyncEvent(
  db: RelationalDatabase,
  entry: SyncLog,
): Promise<SyncLog> {
  const result = await db.query<SyncEventRow>(
    `INSERT INTO app.sync_events (
       account_id, client_event_id, device_id, entity, entity_id, operation,
       accepted, resolved_by, result_version, change_seq, client_reported_at, created_at
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
       $7, $8, $9, $10, $11, $12
     )
     RETURNING ${COLUMNS}`,
    [
      entry.accountId,
      entry.clientEventId,
      entry.deviceId,
      entry.entity,
      entry.entityId,
      entry.operation,
      entry.accepted,
      entry.resolvedBy,
      entry.resultVersion,
      entry.changeSeq,
      entry.clientReportedAt,
      entry.createdAt,
    ],
  );
  return mapSyncLog(requireRow(result.rows, 'sync event insert'));
}

function mapSyncLog(row: SyncEventRow): SyncLog {
  return {
    accountId: asString(row.account_id, 'sync.account_id'),
    clientEventId: asString(row.client_event_id, 'sync.client_event_id'),
    deviceId: row.device_id,
    entity: asEntity(row.entity),
    entityId: asString(row.entity_id, 'sync.entity_id'),
    operation: asOperation(row.operation),
    accepted: asBool(row.accepted, 'sync.accepted'),
    resolvedBy: asResolvedBy(row.resolved_by),
    resultVersion: asIntOrNull(row.result_version, 'sync.result_version'),
    changeSeq: asIntOrNull(row.change_seq, 'sync.change_seq'),
    clientReportedAt: asDateOrNull(
      row.client_reported_at,
      'sync.client_reported_at',
    ),
    createdAt: asDate(row.created_at, 'sync.created_at'),
  };
}

function asEntity(value: string): SyncEntity {
  if (
    value === 'playback_state' ||
    value === 'favorite' ||
    value === 'source' ||
    value === 'setting'
  ) {
    return value;
  }
  throw new Error(`Unexpected sync entity: ${value}`);
}

function asOperation(value: string): SyncOperation {
  if (value === 'upsert' || value === 'delete' || value === 'reset') {
    return value;
  }
  throw new Error(`Unexpected sync operation: ${value}`);
}

function asResolvedBy(value: string): SyncResolvedBy {
  if (
    value === 'accepted' ||
    value === 'lww' ||
    value === 'max_position' ||
    value === 'force_reset'
  ) {
    return value;
  }
  throw new Error(`Unexpected sync resolved_by: ${value}`);
}
