/**
 * Combined QA mock stack for Staging (INF-011):
 *   - IPTV mock sources + test M3U lists
 *   - Proprietary provider catalog (PRD-002 / BE-046 contract)
 *
 *   npm run mock:qa
 *   → http://localhost:4090/health
 *   → http://localhost:4090/sources/...
 *   → http://localhost:4090/v1/...
 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { URL } from 'node:url';
import { isDirectRun } from './openapi/is-direct-run.js';
import { createQaIptvSourcesListener } from './qa/mock-iptv-sources-server.js';
import { createQaProprietaryCatalogListener } from './qa/mock-proprietary-catalog-server.js';

export const DEFAULT_QA_MOCKS_PORT = 4090;

export function createQaMocksListener(): (
  req: IncomingMessage,
  res: ServerResponse,
) => void {
  const sources = createQaIptvSourcesListener();
  const catalog = createQaProprietaryCatalogListener();

  return (req, res) => {
    const host = req.headers.host ?? 'localhost';
    const url = new URL(req.url ?? '/', `http://${host}`);
    const path = url.pathname;

    if (path === '/health' || path === '/healthz') {
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
      });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'qa-mocks',
          components: ['iptv-sources', 'proprietary-catalog'],
        }),
      );
      return;
    }

    if (
      path === '/sources' ||
      path.startsWith('/sources/') ||
      path.startsWith('/playlists/')
    ) {
      sources(req, res);
      return;
    }

    if (path === '/v1' || path.startsWith('/v1/')) {
      catalog(req, res);
      return;
    }

    // Catalog health under combined stack still available at /v1-health via rewrite:
    // Prefer top-level /health for the combined service.
    res.writeHead(404, {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND' } }));
  };
}

function main(): void {
  const port = Number(process.env.QA_MOCKS_PORT ?? DEFAULT_QA_MOCKS_PORT);
  const server = createServer(createQaMocksListener());
  server.listen(port, () => {
    console.log(`QA mocks stack: http://localhost:${port}`);
    console.log(`  GET /health`);
    console.log(`  GET /sources`);
    console.log(`  GET /playlists/small.m3u`);
    console.log(`  GET /playlists/mixed-groups.m3u`);
    console.log(`  GET /v1/session|channels|movies|series`);
  });
}

if (isDirectRun(import.meta.url)) {
  main();
}
