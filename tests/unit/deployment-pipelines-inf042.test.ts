import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('INF-042 deployment pipelines', () => {
  const orchestrator = read('.github/workflows/deploy.yml');
  const deployEcs = read('.github/workflows/deploy-ecs.yml');
  const container = read('.github/workflows/container-image.yml');
  const design = read('docs/infra/042-deployment-pipelines.md');
  const rollback = read('docs/infra/runbooks/deploy-rollback.md');

  it('maps develop → DEV automatic deploy', () => {
    assert.match(orchestrator, /branches:[\s\S]*develop/);
    assert.match(orchestrator, /target_env=dev|TARGET=dev|target_env: dev/);
    assert.match(orchestrator, /Deploy DEV \(automatic\)/);
    assert.match(design, /develop/i);
    assert.match(design, /DEV/i);
    assert.match(design, /Automatic/i);
  });

  it('maps release/mvp → QA automatic deploy', () => {
    assert.match(orchestrator, /release\/mvp/);
    assert.match(orchestrator, /Deploy QA \(automatic\)/);
    assert.match(orchestrator, /target_env: qa/);
    assert.match(design, /release\/mvp/);
    assert.match(design, /QA/);
  });

  it('maps v2.0.x-mvp → PROD with manual approval environment', () => {
    assert.match(orchestrator, /v2\.0\.\*-mvp/);
    assert.match(orchestrator, /Deploy PROD \(manual approval\)/);
    assert.match(orchestrator, /target_env: prod/);
    assert.match(deployEcs, /environment:\s*\$\{\{\s*inputs\.target_env\s*\}\}/);
    assert.match(design, /Manual approval/i);
    assert.match(design, /Required reviewers/i);
  });

  it('documents rollback and ties runbook to INF-042', () => {
    assert.match(design, /deploy-rollback\.md/);
    assert.match(rollback, /INF-042/);
    assert.match(rollback, /workflow_dispatch/i);
    assert.match(rollback, /sha-/);
  });

  it('builds image before deploy with matching env ECR repo and no image-job PROD gate', () => {
    assert.match(orchestrator, /container-image\.yml/);
    assert.match(orchestrator, /deploy-ecs\.yml/);
    assert.match(orchestrator, /deploy_environment:\s*\$\{\{\s*needs\.resolve-target\.outputs\.target_env\s*\}\}/);
    assert.match(container, /deploy_environment:/);
    assert.match(container, /mi-iptv-\$\{ENV_TAG\}-api/);
    assert.match(container, /AWS_ROLE_ARN_PROD/);
    assert.doesNotMatch(container, /^\s*environment:\s*/m);
    assert.match(deployEcs, /environment:\s*\$\{\{\s*inputs\.target_env\s*\}\}/);
    assert.match(container, /release\/\*\*/);
  });

  it('runs migrate-before-deploy inside ECS deploy (INF-024)', () => {
    assert.match(deployEcs, /Run DB migrations before deploy/);
    assert.match(design, /024-db-migrations-pipeline/);
  });
});
