import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsQaDir = dirname(fileURLToPath(import.meta.url));

export function repoRoot(): string {
  return join(scriptsQaDir, '..', '..');
}

export function qaFixturesRoot(): string {
  return join(repoRoot(), 'fixtures', 'qa');
}
