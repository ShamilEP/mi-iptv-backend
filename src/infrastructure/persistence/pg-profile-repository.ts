import type {
  NewProfile,
  ProfileRepository,
} from '../../application/ports/profile-repository.js';
import type { RelationalDatabase } from '../../application/ports/relational-database.js';
import type { Profile } from '../../domain/profiles/profile.js';
import {
  asBool,
  asDate,
  asJsonObject,
  asString,
  requireRow,
} from './pg-row.js';

type ProfileRow = {
  id: string;
  account_id: string;
  name: string;
  avatar: string | null;
  language: string;
  region: string | null;
  is_default: boolean;
  autoplay: boolean;
  subtitle_prefs: unknown;
  restrictions: unknown;
  pin_hash: string | null;
  history_enabled: boolean;
  created_at: Date;
  updated_at: Date;
};

const RETURNING = `
  id, account_id, name, avatar, language, region, is_default, autoplay,
  subtitle_prefs, restrictions, pin_hash, history_enabled, created_at, updated_at
`;

/**
 * `app.profiles` adapter (includes pin hash and history flag from later migrations).
 */
export class PgProfileRepository implements ProfileRepository {
  constructor(private readonly db: RelationalDatabase) {}

  async listByAccount(accountId: string): Promise<readonly Profile[]> {
    const result = await this.db.query<ProfileRow>(
      `SELECT ${RETURNING}
         FROM app.profiles
        WHERE account_id = $1::uuid
        ORDER BY is_default DESC, name`,
      [accountId],
    );
    return result.rows.map(mapProfile);
  }

  async findById(
    accountId: string,
    profileId: string,
  ): Promise<Profile | null> {
    const result = await this.db.query<ProfileRow>(
      `SELECT ${RETURNING}
         FROM app.profiles
        WHERE account_id = $1::uuid AND id = $2::uuid`,
      [accountId, profileId],
    );
    const row = result.rows[0];
    return row === undefined ? null : mapProfile(row);
  }

  async findDefaultByAccount(accountId: string): Promise<Profile | null> {
    const rows = await this.listByAccount(accountId);
    return rows.find((row) => row.isDefault) ?? rows[0] ?? null;
  }

  async insert(profile: NewProfile): Promise<Profile> {
    const result = await this.db.query<ProfileRow>(
      `INSERT INTO app.profiles (
         id, account_id, name, avatar, language, region, is_default, autoplay,
         subtitle_prefs, restrictions, pin_hash, history_enabled
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8,
         $9::jsonb, $10::jsonb, $11, $12
       )
       RETURNING ${RETURNING}`,
      profileParams(profile),
    );
    return mapProfile(requireRow(result.rows, 'profile insert'));
  }

  async save(profile: Profile): Promise<Profile> {
    const result = await this.db.query<ProfileRow>(
      `UPDATE app.profiles
          SET name = $3,
              avatar = $4,
              language = $5,
              region = $6,
              is_default = $7,
              autoplay = $8,
              subtitle_prefs = $9::jsonb,
              restrictions = $10::jsonb,
              pin_hash = $11,
              history_enabled = $12
        WHERE account_id = $2::uuid AND id = $1::uuid
        RETURNING ${RETURNING}`,
      profileParams(profile),
    );
    return mapProfile(requireRow(result.rows, 'profile save'));
  }

  async deleteById(accountId: string, profileId: string): Promise<boolean> {
    const result = await this.db.query(
      `DELETE FROM app.profiles WHERE account_id = $1::uuid AND id = $2::uuid`,
      [accountId, profileId],
    );
    return result.rowCount > 0;
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const result = await this.db.query(
      `DELETE FROM app.profiles WHERE account_id = $1::uuid`,
      [accountId],
    );
    return result.rowCount;
  }
}

function profileParams(profile: NewProfile): readonly unknown[] {
  return [
    profile.id,
    profile.accountId,
    profile.name,
    profile.avatar,
    profile.language,
    profile.region,
    profile.isDefault,
    profile.autoplay,
    JSON.stringify(profile.subtitlePrefs),
    JSON.stringify(profile.restrictions),
    profile.pinHash,
    profile.historyEnabled,
  ];
}

function mapProfile(row: ProfileRow): Profile {
  return {
    id: asString(row.id, 'profile.id'),
    accountId: asString(row.account_id, 'profile.account_id'),
    name: asString(row.name, 'profile.name'),
    avatar: row.avatar,
    language: asString(row.language, 'profile.language'),
    region: row.region,
    isDefault: asBool(row.is_default, 'profile.is_default'),
    autoplay: asBool(row.autoplay, 'profile.autoplay'),
    subtitlePrefs: asJsonObject(row.subtitle_prefs),
    restrictions: asJsonObject(row.restrictions),
    pinHash: row.pin_hash,
    historyEnabled: asBool(row.history_enabled, 'profile.history_enabled'),
    createdAt: asDate(row.created_at, 'profile.created_at'),
    updatedAt: asDate(row.updated_at, 'profile.updated_at'),
  };
}
