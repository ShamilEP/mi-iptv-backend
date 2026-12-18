/**
 * Serves QA test M3U playlists and a mock-sources manifest (INF-011).
 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { URL } from 'node:url';
import { isDirectRun } from '../openapi/is-direct-run.js';
import {
  loadQaPlaylist,
  loadQaSourceManifest,
  type QaSourceManifest,
} from './load-qa-fixtures.js';

export const DEFAULT_QA_SOURCES_PORT = 4091;

const PLAYLISTS = {
  '/playlists/small.m3u': 'small.m3u',
  '/playlists/mixed-groups.m3u': 'mixed-groups.m3u',
} as const;

export function createQaIptvSourcesListener(
  manifest: QaSourceManifest = loadQaSourceManifest(),
): (req: IncomingMessage, res: ServerResponse) => void {
  const playlists = new Map<string, string>([
    ['/playlists/small.m3u', loadQaPlaylist('small.m3u')],
    ['/playlists/mixed-groups.m3u', loadQaPlaylist('mixed-groups.m3u')],
  ]);

  return (req, res) => {
    void handle(req, res, manifest, playlists);
  };
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  manifest: QaSourceManifest,
  playlists: ReadonlyMap<string, string>,
): Promise<void> {
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? '/', `http://${host}`);
  const path = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    writeJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    return;
  }

  if (path === '/health' || path === '/healthz') {
    writeJson(res, 200, {
      status: 'ok',
      service: 'qa-mock-iptv-sources',
      playlistCount: playlists.size,
    });
    return;
  }

  if (path === '/sources' || path === '/sources/') {
    writeJson(res, 200, manifest);
    return;
  }

  const playlist = playlists.get(path);
  if (playlist !== undefined) {
    res.writeHead(200, {
      ...corsHeaders(),
      'content-type': 'application/vnd.apple.mpegurl; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(playlist);
    return;
  }

  writeJson(res, 404, { error: { code: 'NOT_FOUND' } });
}

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, accept',
    'access-control-allow-methods': 'GET,OPTIONS',
  };
}

function writeJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
): void {
  res.writeHead(statusCode, {
    ...corsHeaders(),
    'content-type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(body));
}

function main(): void {
  const port = Number(process.env.QA_MOCK_SOURCES_PORT ?? DEFAULT_QA_SOURCES_PORT);
  const server = createServer(createQaIptvSourcesListener());
  server.listen(port, () => {
    console.log(`QA mock IPTV sources: http://localhost:${port}`);
    console.log(`  GET /health`);
    console.log(`  GET /sources`);
    for (const path of Object.keys(PLAYLISTS)) {
      console.log(`  GET ${path}`);
    }
  });
}

if (isDirectRun(import.meta.url)) {
  main();
}
