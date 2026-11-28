import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { AggregateQoeMetrics } from '../../src/application/diagnostics/aggregate-qoe-metrics.js';
import { GetNetworkDiagnostics } from '../../src/application/diagnostics/get-network-diagnostics.js';
import { IngestQoeEvents } from '../../src/application/diagnostics/ingest-qoe-events.js';
import type { QoeEventRepository } from '../../src/application/ports/qoe-event-repository.js';
import { shouldStoreTelemetryEvents } from '../../src/domain/telemetry/telemetry-consent.js';
import type { QoeEventRecord } from '../../src/domain/telemetry/qoe-event.js';
import { InMemoryQoeEventRepository } from '../../src/infrastructure/persistence/in-memory-qoe-event-repository.js';
import { InMemoryTelemetryConsentRepository } from '../../src/infrastructure/persistence/in-memory-telemetry-consent-repository.js';
import { createDiagnosticsRoutes } from '../../src/presentation/http/routes/diagnostics-routes.js';

const sessionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const otherSessionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

class CountingQoeEventRepository implements QoeEventRepository {
  insertCalls = 0;

  async insertMany(records: readonly QoeEventRecord[]): Promise<number> {
    this.insertCalls += 1;
    return records.length;
  }

  async listSince(): Promise<readonly QoeEventRecord[]> {
    return [];
  }
}

function buildApi() {
  const repository = new InMemoryQoeEventRepository();
  const consent = new InMemoryTelemetryConsentRepository();
  const ingest = new IngestQoeEvents(repository, consent);
  const routes = createDiagnosticsRoutes({
    ingestQoeEvents: ingest,
    aggregateQoeMetrics: new AggregateQoeMetrics(repository),
    getNetworkDiagnostics: new GetNetworkDiagnostics(),
  });
  const route = routes.find(
    (entry) =>
      entry.method === 'POST' && entry.path === '/api/v1/diagnostics/qoe',
  );
  assert.ok(route);
  return { repository, consent, ingest, route };
}

describe('telemetry opt-out (BE-093)', () => {
  it('stores only when consent allows it', () => {
    assert.equal(
      shouldStoreTelemetryEvents({
        telemetryOptIn: false,
        sessionOptedOut: false,
      }),
      false,
    );
    assert.equal(
      shouldStoreTelemetryEvents({
        telemetryOptIn: false,
        sessionOptedOut: true,
      }),
      false,
    );
    assert.equal(shouldStoreTelemetryEvents({ sessionOptedOut: true }), false);
    assert.equal(
      shouldStoreTelemetryEvents({
        telemetryOptIn: true,
        sessionOptedOut: true,
      }),
      true,
    );
    assert.equal(shouldStoreTelemetryEvents({ sessionOptedOut: false }), true);
  });

  it('never inserts when the client disables telemetry', async () => {
    const repository = new CountingQoeEventRepository();
    const consent = new InMemoryTelemetryConsentRepository();
    const ingest = new IngestQoeEvents(repository, consent);
    const accountId = randomUUID();

    const result = await ingest.execute({
      anonymousSessionId: sessionId,
      telemetryOptIn: false,
      events: [
        {
          sourceProvider: 'acme',
          timeToFirstFrameMs: 10,
          rebufferEventsCount: 3,
          rebufferDurationMs: 400,
          streamErrorsCount: 1,
        },
      ],
    });

    assert.deepEqual(result, { accepted: 0, skippedOptOut: true });
    assert.equal(repository.insertCalls, 0);
    assert.deepEqual(consent.optedOutSessionIdsSnapshot(), [sessionId]);
    assert.equal(
      consent.optedOutSessionIdsSnapshot().includes(accountId),
      false,
    );
  });

  it('keeps the session opted out when a later batch omits the flag', async () => {
    const api = buildApi();
    const accountId = randomUUID();

    const disabled = await api.route.handler({
      method: 'POST',
      url: '/api/v1/diagnostics/qoe',
      headers: {},
      accountId,
      body: {
        anonymousSessionId: sessionId,
        telemetryOptIn: false,
      },
    });
    assert.equal(disabled.statusCode, 202);
    assert.deepEqual(disabled.body, { accepted: 0, skippedOptOut: true });

    const followUp = await api.route.handler({
      method: 'POST',
      url: '/api/v1/diagnostics/qoe',
      headers: {},
      accountId,
      body: {
        anonymousSessionId: sessionId.toUpperCase(),
        events: [
          {
            sourceProvider: 'acme',
            timeToFirstFrameMs: 50,
            streamErrorsCount: 2,
          },
        ],
      },
    });
    assert.equal(followUp.statusCode, 202);
    assert.deepEqual(followUp.body, { accepted: 0, skippedOptOut: true });
    assert.equal(api.repository.listAll().length, 0);

    const metrics = await new AggregateQoeMetrics(api.repository).execute({
      now: new Date(),
    });
    assert.equal(metrics.latency.length, 0);
    assert.equal(metrics.providerErrors.length, 0);

    const other = await api.route.handler({
      method: 'POST',
      url: '/api/v1/diagnostics/qoe',
      headers: {},
      accountId,
      body: {
        anonymousSessionId: otherSessionId,
        events: [{ sourceProvider: 'other', timeToFirstFrameMs: 80 }],
      },
    });
    assert.equal(other.statusCode, 202);
    assert.deepEqual(other.body, { accepted: 1 });
    assert.equal(api.repository.listAll().length, 1);
    assert.equal(
      api.repository.listAll()[0]?.anonymousSessionId,
      otherSessionId,
    );
    assert.equal('accountId' in (api.repository.listAll()[0] ?? {}), false);
  });

  it('stores again only after an explicit opt-in', async () => {
    const api = buildApi();
    await api.ingest.execute({
      anonymousSessionId: sessionId,
      telemetryOptIn: false,
      events: [{ sourceProvider: 'acme', timeToFirstFrameMs: 1 }],
    });

    const enabled = await api.ingest.execute({
      anonymousSessionId: sessionId,
      telemetryOptIn: true,
      events: [{ sourceProvider: 'acme', timeToFirstFrameMs: 20 }],
    });
    assert.deepEqual(enabled, { accepted: 1 });
    assert.deepEqual(api.consent.optedOutSessionIdsSnapshot(), []);
    assert.equal(api.repository.listAll().length, 1);

    const again = await api.ingest.execute({
      anonymousSessionId: sessionId,
      events: [{ sourceProvider: 'acme', streamErrorsCount: 1 }],
    });
    assert.equal(again.accepted, 1);
    assert.equal(api.repository.listAll().length, 2);
  });

  it('rejects a non-boolean consent flag and does not store the batch', async () => {
    const api = buildApi();
    const response = await api.route.handler({
      method: 'POST',
      url: '/api/v1/diagnostics/qoe',
      headers: {},
      accountId: randomUUID(),
      body: {
        anonymousSessionId: sessionId,
        telemetryOptIn: 'false',
        events: [{ sourceProvider: 'acme', timeToFirstFrameMs: 15 }],
      },
    });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, {
      error: 'telemetryOptIn must be a boolean',
      code: 'QOE_CONSENT_INVALID',
    });
    assert.equal(api.repository.listAll().length, 0);
    assert.deepEqual(api.consent.optedOutSessionIdsSnapshot(), []);
  });

  it('discards an invalid batch when consent is disabled', async () => {
    const api = buildApi();
    const response = await api.route.handler({
      method: 'POST',
      url: '/api/v1/diagnostics/qoe',
      headers: {},
      accountId: randomUUID(),
      body: {
        anonymousSessionId: sessionId,
        telemetryOptIn: false,
        events: [{ sourceProvider: 'acme', timeToFirstFrameMs: -5 }],
      },
    });
    assert.equal(response.statusCode, 202);
    assert.deepEqual(response.body, { accepted: 0, skippedOptOut: true });
    assert.equal(api.repository.listAll().length, 0);
  });
});
