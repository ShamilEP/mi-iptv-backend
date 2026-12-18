import pg from 'pg';
import {
  assertUniqueVersions,
  listMigrationFiles,
} from './migration-files.js';

const { Client } = pg;

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version     text PRIMARY KEY,
  file_name   text NOT NULL,
  checksum    text NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
`;

export type ApplyMigrationsOptions = {
  readonly connectionString: string;
  readonly migrationsDir: string;
  readonly log?: (message: string) => void;
};

export type ApplyMigrationsResult = {
  readonly applied: number;
  readonly skipped: number;
  readonly total: number;
};

/**
 * Forward-only migrations with checksum ledger (BE-007 / INF-024).
 * Uses approved `pg` so the same runner works in CI and ECS one-off tasks.
 */
export async function applyMigrations(
  options: ApplyMigrationsOptions,
): Promise<ApplyMigrationsResult> {
  const log = options.log ?? console.log;
  const files = listMigrationFiles(options.migrationsDir);
  assertUniqueVersions(files);

  const client = new Client({ connectionString: options.connectionString });
  await client.connect();

  try {
    await client.query(BOOTSTRAP_SQL);
    const appliedRows = await client.query<{
      version: string;
      checksum: string;
    }>('SELECT version, checksum FROM public.schema_migrations ORDER BY version');
    const applied = new Map(
      appliedRows.rows.map((row) => [row.version, row.checksum] as const),
    );

    let appliedCount = 0;
    for (const file of files) {
      const existing = applied.get(file.version);
      if (existing) {
        if (existing !== file.checksum) {
          throw new Error(
            `Migration ${file.fileName} checksum mismatch (DB=${existing}, file=${file.checksum})`,
          );
        }
        log(`skip  ${file.fileName}`);
        continue;
      }

      log(`apply ${file.fileName}`);
      // One transaction per file: DDL + ledger row succeed or roll back together.
      try {
        await client.query('BEGIN');
        await client.query(file.sql);
        await client.query(
          `INSERT INTO public.schema_migrations (version, file_name, checksum)
           VALUES ($1, $2, $3)`,
          [file.version, file.fileName, file.checksum],
        );
        await client.query('COMMIT');
      } catch (error: unknown) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback errors; surface the original failure.
        }
        throw error;
      }
      appliedCount += 1;
    }

    const skipped = files.length - appliedCount;
    log(
      `Migrations complete (${appliedCount} applied, ${skipped} already present).`,
    );
    return { applied: appliedCount, skipped, total: files.length };
  } finally {
    await client.end();
  }
}
