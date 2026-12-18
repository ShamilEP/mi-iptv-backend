import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('INF-024 DB migrations in the deploy pipeline', () => {
  const deployEcs = read('.github/workflows/deploy-ecs.yml');
  const deploy = read('.github/workflows/deploy.yml');
  const dockerfile = read('Dockerfile');
  const design = read('docs/infra/024-db-migrations-pipeline.md');
  const rollback = read('docs/infra/runbooks/deploy-rollback.md');
  const pipelines = read('docs/infra/042-deployment-pipelines.md');
  const ciOidc = read('infra/terraform/modules/ci_oidc/main.tf');
  const migrateCli = read('src/infrastructure/db/migrate-cli.ts');
  const apply = read('src/infrastructure/db/apply-migrations.ts');

  it('applies migrations before ECS service update', () => {
    assert.match(deployEcs, /Run DB migrations before deploy/);
    assert.match(deployEcs, /ecs run-task/);
    assert.match(deployEcs, /migrate-cli\.js/);
    assert.match(deployEcs, /Register service task definition and update ECS/);
    const migrateIdx = deployEcs.indexOf('Run DB migrations before deploy');
    const updateIdx = deployEcs.indexOf('Register service task definition and update ECS');
    assert.ok(migrateIdx >= 0 && updateIdx > migrateIdx);
  });

  it('documents backward-compatible expand/contract policy', () => {
    assert.match(design, /expand\s*\/\s*contract|expand → migrate/i);
    assert.match(design, /ADD COLUMN|additive/i);
    assert.match(design, /DROP/);
    assert.match(apply, /Forward-only|checksum/);
  });

  it('documents rollback notes and skip_migrate for app-only rollback', () => {
    assert.match(design, /Rollback notes/i);
    assert.match(rollback, /INF-024/);
    assert.match(rollback, /skip_migrate/);
    assert.match(rollback, /forward-only/i);
    assert.match(deploy, /skip_migrate/);
    assert.match(deployEcs, /skip_migrate/);
    assert.match(pipelines, /024-db-migrations-pipeline/);
  });

  it('ships migrations and migrate CLI in the API image', () => {
    assert.match(dockerfile, /db\/migrations/);
    assert.match(migrateCli, /DATABASE_URL/);
    assert.match(migrateCli, /applyMigrations/);
  });

  it('allows CI OIDC to RunTask and PassRole for migrate', () => {
    assert.match(ciOidc, /ecs:RunTask/);
    assert.match(ciOidc, /iam:PassRole/);
    assert.match(ciOidc, /ecs-execution/);
  });
});
