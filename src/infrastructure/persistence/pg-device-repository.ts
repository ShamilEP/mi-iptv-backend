import type {
  DeviceRepository,
  NewDevice,
} from '../../application/ports/device-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import type {
  Device,
  DevicePlatform,
  DeviceType,
} from '../../domain/devices/device.js';
import { asDate, asDateOrNull, asString, requireRow } from './pg-row.js';

type DeviceRow = {
  id: string;
  account_id: string;
  device_type: string;
  platform: string;
  name: string | null;
  model: string | null;
  app_version: string | null;
  os_version: string | null;
  push_token: string | null;
  paired_at: Date;
  last_seen_at: Date | null;
  revoked_at: Date | null;
};

const RETURNING = `
  id, account_id, device_type, platform, name, model, app_version, os_version,
  push_token, paired_at, last_seen_at, revoked_at
`;

/**
 * `app.devices` adapter. Push tokens stay in the row and are masked by the API.
 */
export class PgDeviceRepository implements DeviceRepository {
  constructor(private readonly db: RelationalDatabase) {}

  async listByAccount(accountId: string): Promise<readonly Device[]> {
    const result = await this.db.query<DeviceRow>(
      `SELECT ${RETURNING}
         FROM app.devices
        WHERE account_id = $1::uuid AND revoked_at IS NULL
        ORDER BY last_seen_at DESC NULLS LAST, paired_at ASC`,
      [accountId],
    );
    return result.rows.map(mapDevice);
  }

  async listAllByAccount(accountId: string): Promise<readonly Device[]> {
    const result = await this.db.query<DeviceRow>(
      `SELECT ${RETURNING}
         FROM app.devices
        WHERE account_id = $1::uuid
        ORDER BY last_seen_at DESC NULLS LAST, paired_at ASC`,
      [accountId],
    );
    return result.rows.map(mapDevice);
  }

  async findById(accountId: string, deviceId: string): Promise<Device | null> {
    const result = await this.db.query<DeviceRow>(
      `SELECT ${RETURNING}
         FROM app.devices
        WHERE account_id = $1::uuid AND id = $2::uuid`,
      [accountId, deviceId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapDevice(row);
  }

  async insert(device: NewDevice): Promise<Device> {
    const now = new Date();
    const result = await this.db.query<DeviceRow>(
      `INSERT INTO app.devices (
         id, account_id, device_type, platform, name, model, app_version,
         os_version, push_token, paired_at, last_seen_at, revoked_at
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
       )
       RETURNING ${RETURNING}`,
      [
        device.id,
        device.accountId,
        device.deviceType,
        device.platform,
        device.name,
        device.model,
        device.appVersion,
        device.osVersion,
        device.pushToken,
        device.pairedAt ?? now,
        device.lastSeenAt ?? now,
        device.revokedAt ?? null,
      ],
    );
    return mapDevice(requireRow(result.rows, 'device insert'));
  }

  async save(device: Device): Promise<Device> {
    const result = await this.db.query<DeviceRow>(
      `UPDATE app.devices
          SET device_type = $3,
              platform = $4,
              name = $5,
              model = $6,
              app_version = $7,
              os_version = $8,
              push_token = $9,
              paired_at = $10,
              last_seen_at = $11,
              revoked_at = $12
        WHERE account_id = $2::uuid AND id = $1::uuid
        RETURNING ${RETURNING}`,
      [
        device.id,
        device.accountId,
        device.deviceType,
        device.platform,
        device.name,
        device.model,
        device.appVersion,
        device.osVersion,
        device.pushToken,
        device.pairedAt,
        device.lastSeenAt,
        device.revokedAt,
      ],
    );
    return mapDevice(requireRow(result.rows, 'device save'));
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.devices WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }
}

function mapDevice(row: DeviceRow): Device {
  return {
    id: asString(row.id, 'device.id'),
    accountId: asString(row.account_id, 'device.account_id'),
    deviceType: asDeviceType(row.device_type),
    platform: asPlatform(row.platform),
    name: row.name,
    model: row.model,
    appVersion: row.app_version,
    osVersion: row.os_version,
    pushToken: row.push_token,
    pairedAt: asDate(row.paired_at, 'device.paired_at'),
    lastSeenAt: asDateOrNull(row.last_seen_at, 'device.last_seen_at'),
    revokedAt: asDateOrNull(row.revoked_at, 'device.revoked_at'),
  };
}

function asDeviceType(value: string): DeviceType {
  if (value === 'tv' || value === 'companion') {
    return value;
  }
  throw new Error(`Unexpected device_type: ${value}`);
}

function asPlatform(value: string): DevicePlatform {
  if (value === 'android_tv' || value === 'android' || value === 'ios') {
    return value;
  }
  throw new Error(`Unexpected platform: ${value}`);
}
