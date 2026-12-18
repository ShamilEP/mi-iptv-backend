import type {
  ApplyPlaybackWriteInput,
  ApplyPlaybackWriteResult,
  PlaybackSyncRepository,
} from '../../application/ports/playback-sync-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import type { PlaybackState } from '../../domain/sync/playback-state.js';
import type { SyncLog } from '../../domain/sync/sync-log.js';
import {
  asBool,
  asDate,
  asDateOrNull,
  asInt,
  asIntOrNull,
  asString,
  requireRow,
} from './pg-row.js';
import {
  insertSyncEvent,
  PgSyncLogRepository,
} from './pg-sync-log-repository.js';

type PlaybackRow = {
  profile_id: string;
  account_id: string;
  content_id: string;
  source_id: string | null;
  position_sec: number;
  duration_sec: number | null;
  completed: boolean;
  last_device_id: string | null;
  sync_version: number;
  change_seq: string | number;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS = `
  profile_id, account_id, content_id, source_id, position_sec, duration_sec,
  completed, last_device_id, sync_version, change_seq, deleted_at, created_at, updated_at
`;

/**
 * `app.playback_states` plus the SyncLog row for the same write.
 * `content_id` must already exist in `app.catalog_items` (schema FK).
 */
export class PgPlaybackSyncRepository implements PlaybackSyncRepository {
  private readonly syncLog: PgSyncLogRepository;

  constructor(private readonly db: RelationalDatabase) {
    this.syncLog = new PgSyncLogRepository(db);
  }

  async findSyncEvent(
    accountId: string,
    clientEventId: string,
  ): Promise<SyncLog | null> {
    return this.syncLog.findByClientEventId(accountId, clientEventId);
  }

  async findPlaybackState(
    accountId: string,
    profileId: string,
    contentId: string,
  ): Promise<PlaybackState | null> {
    const result = await this.db.query<PlaybackRow>(
      `SELECT ${COLUMNS}
         FROM app.playback_states
        WHERE account_id = $1::uuid
          AND profile_id = $2::uuid
          AND content_id = $3::uuid`,
      [accountId, profileId, contentId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapPlayback(row);
  }

  async listPlaybackByAccount(
    accountId: string,
  ): Promise<readonly PlaybackState[]> {
    const result = await this.db.query<PlaybackRow>(
      `SELECT ${COLUMNS}
         FROM app.playback_states
        WHERE account_id = $1::uuid
        ORDER BY profile_id, updated_at DESC`,
      [accountId],
    );
    return result.rows.map(mapPlayback);
  }

  async listPlaybackByProfile(
    accountId: string,
    profileId: string,
  ): Promise<readonly PlaybackState[]> {
    const result = await this.db.query<PlaybackRow>(
      `SELECT ${COLUMNS}
         FROM app.playback_states
        WHERE account_id = $1::uuid AND profile_id = $2::uuid
        ORDER BY updated_at DESC`,
      [accountId, profileId],
    );
    return result.rows.map(mapPlayback);
  }

  async applyPlaybackWrite(
    input: ApplyPlaybackWriteInput,
  ): Promise<ApplyPlaybackWriteResult> {
    return this.db.withTransaction(async (tx) => {
      let playback: PlaybackState | null = null;
      let changeSeq: number | null = null;

      if (input.accepted) {
        const seq = await tx.query<{ change_seq: string | number }>(
          `SELECT app.next_change_seq($1::uuid) AS change_seq`,
          [input.accountId],
        );
        changeSeq = asInt(
          requireRow(seq.rows, 'playback change_seq').change_seq,
          'change_seq',
        );
        const saved = await tx.query<PlaybackRow>(
          `INSERT INTO app.playback_states (
             profile_id, account_id, content_id, source_id, position_sec,
             duration_sec, completed, last_device_id, sync_version, change_seq
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5,
             $6, $7, $8::uuid, $9, $10
           )
           ON CONFLICT (profile_id, content_id) DO UPDATE SET
             source_id = EXCLUDED.source_id,
             position_sec = EXCLUDED.position_sec,
             duration_sec = EXCLUDED.duration_sec,
             completed = EXCLUDED.completed,
             last_device_id = EXCLUDED.last_device_id,
             sync_version = EXCLUDED.sync_version,
             change_seq = EXCLUDED.change_seq,
             deleted_at = NULL
           RETURNING ${COLUMNS}`,
          [
            input.profileId,
            input.accountId,
            input.contentId,
            input.sourceId,
            input.positionSec,
            input.durationSec,
            input.completed,
            input.deviceId,
            input.resultVersion,
            changeSeq,
          ],
        );
        playback = mapPlayback(requireRow(saved.rows, 'playback upsert'));
      }

      const syncLog = await insertSyncEvent(tx, {
        accountId: input.accountId,
        clientEventId: input.clientEventId,
        deviceId: input.deviceId,
        entity: 'playback_state',
        entityId: `${input.profileId}:${input.contentId}`,
        operation: input.operation,
        accepted: input.accepted,
        resolvedBy: input.resolvedBy,
        resultVersion: input.resultVersion,
        changeSeq,
        clientReportedAt: input.clientReportedAt,
        createdAt: input.serverNow,
      });

      return { playback, changeSeq, syncLog };
    });
  }

  async deleteByProfile(accountId: string, profileId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.playback_states
        WHERE account_id = $1::uuid AND profile_id = $2::uuid`,
      [accountId, profileId],
    );
    return result.rowCount;
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.playback_states WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }
}

function mapPlayback(row: PlaybackRow): PlaybackState {
  return {
    profileId: asString(row.profile_id, 'playback.profile_id'),
    accountId: asString(row.account_id, 'playback.account_id'),
    contentId: asString(row.content_id, 'playback.content_id'),
    sourceId: row.source_id,
    positionSec: asInt(row.position_sec, 'playback.position_sec'),
    durationSec: asIntOrNull(row.duration_sec, 'playback.duration_sec'),
    completed: asBool(row.completed, 'playback.completed'),
    lastDeviceId: row.last_device_id,
    syncVersion: asInt(row.sync_version, 'playback.sync_version'),
    changeSeq: asInt(row.change_seq, 'playback.change_seq'),
    deletedAt: asDateOrNull(row.deleted_at, 'playback.deleted_at'),
    createdAt: asDate(row.created_at, 'playback.created_at'),
    updatedAt: asDate(row.updated_at, 'playback.updated_at'),
  };
}
