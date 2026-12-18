/**
 * HTTP wrapper around MockProprietaryCatalogApi for QA/Staging (INF-011).
 * Speaks the frozen PRD-002 / BE-046 proprietary catalog contract.
 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { URL } from 'node:url';
import { MockProprietaryCatalogApi } from '../../src/infrastructure/catalog/mock-proprietary-catalog-api.js';
import { isDirectRun } from '../openapi/is-direct-run.js';
import {
  loadQaProprietaryCatalogFixture,
  resolveQaMockCatalogToken,
  type QaProprietaryCatalogFixture,
} from './load-qa-fixtures.js';

export const DEFAULT_QA_CATALOG_PORT = 4092;

export function createQaProprietaryCatalogListener(
  fixture: QaProprietaryCatalogFixture = loadQaProprietaryCatalogFixture(),
  accessToken: string = resolveQaMockCatalogToken(fixture),
): (req: IncomingMessage, res: ServerResponse) => void {
  const mock = new MockProprietaryCatalogApi({
    accessToken,
    channels: fixture.channels,
    movies: fixture.movies,
    series: fixture.series,
  });

  return (req, res) => {
    void handle(req, res, mock);
  };
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  mock: MockProprietaryCatalogApi,
): Promise<void> {
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? '/', `http://${host}`);
  const path = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  if (path === '/health' || path === '/healthz') {
    writeJson(res, 200, {
      status: 'ok',
      service: 'qa-mock-proprietary-catalog',
      apiVersion: '1',
    });
    return;
  }

  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    writeJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    return;
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers[key] = value;
    } else if (Array.isArray(value) && value[0] !== undefined) {
      headers[key] = value[0];
    }
  }

  const response = mock.handle({
    path,
    searchParams: url.searchParams,
    headers,
  });
  res.writeHead(response.statusCode, {
    ...corsHeaders(),
    ...response.headers,
  });
  res.end(response.body);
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
  body: Readonly<Record<string, unknown>>,
): void {
  res.writeHead(statusCode, {
    ...corsHeaders(),
    'content-type': 'application/json; charset=utf-8',
  });
  res.end(JSON.stringify(body));
}

function main(): void {
  const port = Number(process.env.QA_MOCK_CATALOG_PORT ?? DEFAULT_QA_CATALOG_PORT);
  const server = createServer(createQaProprietaryCatalogListener());
  server.listen(port, () => {
    console.log(`QA mock proprietary catalog: http://localhost:${port}`);
    console.log(`  GET /health`);
    console.log(`  GET /v1/session|channels|movies|series`);
  });
}

if (isDirectRun(import.meta.url)) {
  main();
}
