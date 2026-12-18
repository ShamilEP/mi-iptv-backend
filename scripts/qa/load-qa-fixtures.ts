import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { qaFixturesRoot } from './paths.js';

export type QaProprietaryCatalogFixture = {
  readonly apiVersion: string;
  readonly accessTokenEnv: string;
  readonly defaultAccessToken: string;
  readonly channels: readonly Record<string, unknown>[];
  readonly movies: readonly Record<string, unknown>[];
  readonly series: readonly Record<string, unknown>[];
};

export type QaSourceManifest = {
  readonly environment: string;
  readonly purpose: string;
  readonly description: string;
  readonly sources: readonly {
    readonly id: string;
    readonly type: string;
    readonly name: string;
    readonly path: string;
    readonly notes?: string;
    readonly auth?: {
      readonly scheme: string;
      readonly tokenEnv: string;
      readonly defaultToken: string;
    };
  }[];
};

export function loadQaProprietaryCatalogFixture(
  root: string = qaFixturesRoot(),
): QaProprietaryCatalogFixture {
  const raw = readFileSync(join(root, 'proprietary', 'catalog.json'), 'utf8');
  return JSON.parse(raw) as QaProprietaryCatalogFixture;
}

export function loadQaSourceManifest(
  root: string = qaFixturesRoot(),
): QaSourceManifest {
  const raw = readFileSync(join(root, 'sources', 'manifest.json'), 'utf8');
  return JSON.parse(raw) as QaSourceManifest;
}

export function loadQaPlaylist(
  name: 'small.m3u' | 'mixed-groups.m3u',
  root: string = qaFixturesRoot(),
): string {
  return readFileSync(join(root, 'playlists', name), 'utf8');
}

/** Fixture-only mock token for QA. Not a production secret. */
export function resolveQaMockCatalogToken(
  fixture: QaProprietaryCatalogFixture = loadQaProprietaryCatalogFixture(),
): string {
  const fromEnv = process.env[fixture.accessTokenEnv];
  if (typeof fromEnv === 'string' && fromEnv.length > 0) {
    return fromEnv;
  }
  return fixture.defaultAccessToken;
}
