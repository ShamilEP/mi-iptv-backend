import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync('.github/workflows/pr-validation.yml', 'utf8');
const integrationTest = readFileSync(
  'tests/integration/core-endpoints-be121.test.ts',
  'utf8',
);
const packageJson = readFileSync('package.json', 'utf8');

test('BE-121 CI runs auth, sources, sync, and device coverage on containers', () => {
  const job = workflow.slice(workflow.indexOf('integration:'));
  assert.match(job, /image: postgres:16/);
  assert.match(job, /image: redis:7/);
  assert.match(job, /DATABASE_URL:/);
  assert.match(job, /REDIS_URL:/);
  assert.match(job, /npm run db:migrate/);
  assert.match(job, /npm run test:integration/);
  assert.match(packageJson, /"test:integration":/);

  assert.match(integrationTest, /\/api\/v1\/auth\/register/);
  assert.match(integrationTest, /\/api\/v1\/auth\/login/);
  assert.match(integrationTest, /\/api\/v1\/auth\/refresh/);
  assert.match(integrationTest, /\/api\/v1\/auth\/logout/);
  assert.match(integrationTest, /\/api\/v1\/sources/);
  assert.match(integrationTest, /\/api\/v1\/sync\/playback-state/);
  assert.match(integrationTest, /\/api\/v1\/sync\/playback-history/);
  assert.match(integrationTest, /\/api\/v1\/devices\/register/);
  assert.match(integrationTest, /\/api\/v1\/devices/);
  assert.match(integrationTest, /credentials_encrypted/);
  assert.match(integrationTest, /jwt:deny:/);
});
