import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { AggregateQoeMetrics } from '../../src/application/diagnostics/aggregate-qoe-metrics.js';
import { GetNetworkDiagnostics } from '../../src/application/diagnostics/get-network-diagnostics.js';
import { IngestQoeEvents } from '../../src/application/diagnostics/ingest-qoe-events.js';
import { isAllowedPublicApiPath } from '../../src/domain/api/api-versioning.js';
import { DomainError } from '../../src/domain/shared/domain-error.js';
import {
  aggregateQoeRecords,
  qoeHourStartIso,
} from '../../src/domain/telemetry/qoe-aggregate.js';
import { nearestRankPercentile } from '../../src/domain/telemetry/qoe-percentile.js';
import type { QoeEventRecord } from '../../src/domain/telemetry/qoe-event.js';
import { InMemoryQoeEventRepository } from '../../src/infrastructure/persistence/in-memory-qoe-event-repository.js';
import { InMemoryTelemetryConsentRepository } from '../../src/infrastructure/persistence/in-memory-telemetry-consent-repository.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import { resolveRouteAuth } from '../../src/presentation/http/gateway/api-gateway.js';
import { NodeHttpServer } from '../../src/presentation/http/node-http-server.js';
import { formatQoePrometheus } from '../../src/presentation/http/qoe-prometheus-text.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { createDiagnosticsRoutes } from '../../src/presentation/http/routes/diagnostics-routes.js';

const sessionId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const now = new Date('2026-11-28T22:40:00.000Z');

function sample(
  overrides: Partial<QoeEventRecord> & Pick<QoeEventRecord, 'receivedAt'>,
): QoeEventRecord {
  return {
    anonymousSessionId: sessionId,
    sourceProvider: 'acme',
    timeToFirstFrameMs: 1000,
    rebufferEventsCount: 0,
    rebufferDurationMs: 100,
    streamErrorsCount: 0,
    appVersion: '1.2.0',
    deviceModel: 'Shield',
    network: 'wifi',
    ...overrides,
  };
}

describe('QoE aggregation (BE-091)', () => {
  it('computes nearest-rank P50 and P95', () => {
    assert.equal(nearestRankPercentile([], 50), null);
    assert.equal(nearestRankPercentile([1500], 95), 1500);
    assert.equal(nearestRankPercentile([100, 400, 200, 300], 50), 200);
    assert.equal(nearestRankPercentile([100, 400, 200, 300], 95), 400);
  });

  it('rolls up P50/P95 by app version, device, and network', () => {
    const snapshot = aggregateQoeRecords(
      [
        sample({
          receivedAt: new Date('2026-11-28T22:10:00.000Z'),
          timeToFirstFrameMs: 100,
          rebufferDurationMs: 10,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:20:00.000Z'),
          timeToFirstFrameMs: 400,
          rebufferDurationMs: 40,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:15:00.000Z'),
          timeToFirstFrameMs: 200,
          rebufferDurationMs: 20,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:25:00.000Z'),
          timeToFirstFrameMs: 300,
          rebufferDurationMs: 30,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:05:00.000Z'),
          network: 'ethernet',
          deviceModel: 'Pixel',
          appVersion: '2.0.0',
          timeToFirstFrameMs: 800,
          sourceProvider: 'other',
        }),
        sample({
          receivedAt: new Date('2026-11-28T21:15:00.000Z'),
          timeToFirstFrameMs: 9000,
          rebufferDurationMs: null,
        }),
        sample({
          receivedAt: new Date('2026-11-27T10:00:00.000Z'),
          timeToFirstFrameMs: 50,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:30:00.000Z'),
          appVersion: null,
          deviceModel: null,
          network: null,
          timeToFirstFrameMs: 500,
        }),
      ],
      { now, windowHours: 24 },
    );

    const wifi = snapshot.latency.find(
      (slice) => slice.network === 'wifi' && slice.appVersion === '1.2.0',
    );
    assert.ok(wifi);
    assert.equal(wifi.deviceModel, 'Shield');
    assert.equal(wifi.sampleCount, 5);
    assert.equal(wifi.ttffP50Ms, 300);
    assert.equal(wifi.ttffP95Ms, 9000);
    assert.equal(wifi.rebufferDurationP50Ms, 20);
    assert.equal(wifi.rebufferDurationP95Ms, 40);

    const ethernet = snapshot.latency.find(
      (slice) => slice.network === 'ethernet',
    );
    assert.equal(ethernet?.appVersion, '2.0.0');
    assert.equal(ethernet?.deviceModel, 'Pixel');
    assert.equal(ethernet?.ttffP50Ms, 800);
    assert.equal(ethernet?.ttffP95Ms, 800);

    const unknown = snapshot.latency.find(
      (slice) => slice.network === 'unknown',
    );
    assert.equal(unknown?.appVersion, 'unknown');
    assert.equal(unknown?.deviceModel, 'unknown');
    assert.equal(unknown?.ttffP50Ms, 500);

    const hour = qoeHourStartIso(new Date('2026-11-28T22:10:00.000Z'));
    const hourlyWifi = snapshot.hourlyLatency.filter(
      (slice) =>
        slice.hourStart === hour &&
        slice.network === 'wifi' &&
        slice.appVersion === '1.2.0',
    );
    assert.equal(hourlyWifi.length, 1);
    assert.equal(hourlyWifi[0]?.sampleCount, 4);
    assert.equal(hourlyWifi[0]?.ttffP50Ms, 200);
    assert.equal(hourlyWifi[0]?.ttffP95Ms, 400);
    assert.ok(
      snapshot.hourlyLatency.some(
        (slice) => slice.hourStart === '2026-11-28T21:00:00.000Z',
      ),
    );
    assert.equal(
      snapshot.latency.some((slice) => slice.ttffP50Ms === 50),
      false,
    );
  });

  it('computes error rate per source provider and omits session ids', () => {
    const snapshot = aggregateQoeRecords(
      [
        sample({
          receivedAt: new Date('2026-11-28T22:10:00.000Z'),
          streamErrorsCount: 0,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:11:00.000Z'),
          streamErrorsCount: 2,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:12:00.000Z'),
          sourceProvider: 'other',
          streamErrorsCount: 0,
        }),
        sample({
          receivedAt: new Date('2026-11-28T22:13:00.000Z'),
          sourceProvider: 'quoted "prov"',
          deviceModel: 'Shield "TV"',
          streamErrorsCount: 1,
        }),
      ],
      { now, windowHours: 1 },
    );

    const acme = snapshot.providerErrors.find(
      (row) => row.sourceProvider === 'acme',
    );
    assert.equal(acme?.sampleCount, 2);
    assert.equal(acme?.erroredSamples, 1);
    assert.equal(acme?.streamErrorCount, 2);
    assert.equal(acme?.errorRate, 0.5);
    const other = snapshot.providerErrors.find(
      (row) => row.sourceProvider === 'other',
    );
    assert.equal(other?.errorRate, 0);

    const routes = createDiagnosticsRoutes({
      ingestQoeEvents: new IngestQoeEvents(
        new InMemoryQoeEventRepository(),
        new InMemoryTelemetryConsentRepository(),
      ),
      aggregateQoeMetrics: new AggregateQoeMetrics(
        new InMemoryQoeEventRepository(),
      ),
      getNetworkDiagnostics: new GetNetworkDiagnostics(),
    });
    const route = routes.find((entry) => entry.path === '/metrics/qoe');
    assert.ok(route);
    assert.equal(route.auth, 'public');
    assert.equal(resolveRouteAuth(route), 'public');
    assert.equal(isAllowedPublicApiPath('/metrics/qoe'), true);

    const body = formatQoePrometheus(snapshot);
    assert.equal(body.includes(sessionId), false);
    assert.match(
      body,
      /mi_iptv_qoe_ttff_ms\{quantile="0\.5",app_version="1\.2\.0",device="Shield",network="wifi"\} 1000/,
    );
    assert.match(
      body,
      /mi_iptv_qoe_ttff_ms\{quantile="0\.95",app_version="1\.2\.0",device="Shield",network="wifi"\} 1000/,
    );
    assert.match(
      body,
      /mi_iptv_qoe_provider_error_rate\{source_provider="acme"\} 0\.5/,
    );
    assert.match(body, /source_provider="quoted \\"prov\\""/);
    assert.match(body, /device="Shield \\"TV\\""/);
    assert.match(body, /mi_iptv_qoe_ttff_hour_ms\{/);
    assert.match(body, /hour="2026-11-28T22:00:00.000Z"/);
  });

  it('rejects an invalid scrape window and serves plain text on the wire', async () => {
    const repository = new InMemoryQoeEventRepository();
    const ingest = new IngestQoeEvents(
      repository,
      new InMemoryTelemetryConsentRepository(),
    );
    await ingest.execute({
      anonymousSessionId: sessionId,
      appVersion: '1.2.0',
      deviceModel: 'Shield',
      network: 'wifi',
      events: [
        {
          sourceProvider: 'acme',
          timeToFirstFrameMs: 1100,
          streamErrorsCount: 1,
        },
      ],
    });
    const routes = createDiagnosticsRoutes({
      ingestQoeEvents: ingest,
      aggregateQoeMetrics: new AggregateQoeMetrics(repository),
      getNetworkDiagnostics: new GetNetworkDiagnostics(),
    });
    const route = routes.find((entry) => entry.path === '/metrics/qoe');
    assert.ok(route);
    const bad = await route.handler({
      method: 'GET',
      url: '/metrics/qoe',
      headers: {},
      query: { windowHours: 'nope' },
    });
    assert.equal(bad.statusCode, 400);
    assert.equal((bad.body as { code?: string }).code, 'QOE_WINDOW_INVALID');

    await assert.rejects(
      () =>
        new AggregateQoeMetrics(repository).execute({
          windowHours: 0,
        }),
      (error: unknown) =>
        error instanceof DomainError && error.code === 'QOE_WINDOW_INVALID',
    );

    const stored = repository.listAll();
    assert.equal(stored[0]?.network, 'wifi');

    const port = await freePort();
    const server = new NodeHttpServer();
    server.register(route);
    await server.listen(port);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/metrics/qoe`);
      const text = await response.text();
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') ?? '', /^text\/plain/);
      assert.equal(text.startsWith('#'), true);
      assert.equal(text.includes(sessionId), false);
      assert.match(text, /network="wifi"/);
      assert.match(
        text,
        /mi_iptv_qoe_provider_error_rate\{source_provider="acme"\} 1/,
      );
    } finally {
      await server.close();
    }
  });

  it('is registered for Grafana and the dashboard queries the gauges', () => {
    assert.ok(
      ROUTE_CATALOG.some(
        (entry) =>
          entry.method === 'GET' &&
          entry.path === '/metrics/qoe' &&
          entry.operationId === 'scrapeQoeMetrics',
      ),
    );
    const inv = MVP_V1_OPERATIONS.find(
      (entry) => entry.operationId === 'scrapeQoeMetrics',
    );
    assert.equal(inv?.implemented, true);

    const dashboard = JSON.parse(
      readFileSync('infra/grafana/dashboards/qoe-playback.json', 'utf8'),
    ) as {
      title?: string;
      panels?: readonly { targets?: readonly { expr?: string }[] }[];
    };
    const expressions = (dashboard.panels ?? []).flatMap((panel) =>
      (panel.targets ?? []).map((target) => target.expr ?? ''),
    );
    assert.equal(dashboard.title, 'Mi IPTV QoE');
    assert.ok(expressions.some((expr) => expr.includes('mi_iptv_qoe_ttff_ms')));
    assert.ok(expressions.some((expr) => expr.includes('quantile="0.95"')));
    assert.ok(
      expressions.some((expr) =>
        expr.includes('mi_iptv_qoe_provider_error_rate'),
      ),
    );
    assert.ok(
      expressions.some((expr) => expr.includes('mi_iptv_qoe_ttff_hour_ms')),
    );
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}
