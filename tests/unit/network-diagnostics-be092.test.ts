import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { AggregateQoeMetrics } from '../../src/application/diagnostics/aggregate-qoe-metrics.js';
import { GetNetworkDiagnostics } from '../../src/application/diagnostics/get-network-diagnostics.js';
import { IngestQoeEvents } from '../../src/application/diagnostics/ingest-qoe-events.js';
import { InMemoryQoeEventRepository } from '../../src/infrastructure/persistence/in-memory-qoe-event-repository.js';
import { InMemoryTelemetryConsentRepository } from '../../src/infrastructure/persistence/in-memory-telemetry-consent-repository.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import { resolveRouteAuth } from '../../src/presentation/http/gateway/api-gateway.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { createDiagnosticsRoutes } from '../../src/presentation/http/routes/diagnostics-routes.js';

const fixedNow = new Date('2026-11-28T22:30:00.000Z');

function routesWithClock(now: () => Date = () => fixedNow) {
  const repository = new InMemoryQoeEventRepository();
  return createDiagnosticsRoutes({
    ingestQoeEvents: new IngestQoeEvents(
      repository,
      new InMemoryTelemetryConsentRepository(),
    ),
    aggregateQoeMetrics: new AggregateQoeMetrics(repository),
    getNetworkDiagnostics: new GetNetworkDiagnostics(now),
  });
}

describe('GetNetworkDiagnostics (BE-092)', () => {
  it('returns the injected server clock as an ISO-8601 timestamp', () => {
    const result = new GetNetworkDiagnostics(() => fixedNow).execute();
    assert.deepEqual(result, { serverTimestamp: '2026-11-28T22:30:00.000Z' });
  });

  it('answers GET /api/v1/diagnostics/network with only the server timestamp', () => {
    const routes = routesWithClock();
    const route = routes.find(
      (entry) =>
        entry.method === 'GET' && entry.path === '/api/v1/diagnostics/network',
    );
    assert.ok(route);
    assert.equal(resolveRouteAuth(route), 'required');

    const response = route.handler({
      method: 'GET',
      url: '/api/v1/diagnostics/network',
      headers: {},
      accountId: randomUUID(),
    });
    assert.ok(!(response instanceof Promise));
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers?.['cache-control'], 'no-store');
    assert.deepEqual(response.body, {
      serverTimestamp: '2026-11-28T22:30:00.000Z',
    });
  });

  it('rejects callers without an account scope', () => {
    const routes = routesWithClock();
    const route = routes.find(
      (entry) => entry.path === '/api/v1/diagnostics/network',
    );
    assert.ok(route);
    const response = route.handler({
      method: 'GET',
      url: '/api/v1/diagnostics/network',
      headers: {},
    });
    assert.ok(!(response instanceof Promise));
    assert.equal(response.statusCode, 401);
    assert.equal(
      (response.body as { code?: string }).code,
      'AUTH_ACCESS_INVALID',
    );
  });

  it('is registered in the route catalog and MVP inventory', () => {
    assert.ok(
      ROUTE_CATALOG.some(
        (entry) =>
          entry.method === 'GET' &&
          entry.path === '/api/v1/diagnostics/network' &&
          entry.operationId === 'networkDiagnostics',
      ),
    );
    const inv = MVP_V1_OPERATIONS.find(
      (entry) => entry.operationId === 'networkDiagnostics',
    );
    assert.equal(inv?.implemented, true);
  });
});
