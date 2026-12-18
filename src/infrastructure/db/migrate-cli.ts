import { join } from 'node:path';
import { applyMigrations } from './apply-migrations.js';

/**
 * Production migrate entrypoint for ECS one-off tasks (INF-024).
 * Image ships SQL under `/app/db/migrations`; override with MIGRATIONS_DIR.
 */
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to run migrations');
  }

  const migrationsDir =
    process.env.MIGRATIONS_DIR?.trim() || join(process.cwd(), 'db', 'migrations');

  await applyMigrations({ connectionString, migrationsDir });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
