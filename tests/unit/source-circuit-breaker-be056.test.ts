import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadSourceCircuitBreakerLimits } from '../../src/application/sources/source-circuit-breaker-limits.js';
import { classifySourceTestError } from '../../src/application/sources/classify-source-test-error.js';
import type { SourceHttpClient } from '../../src/application/ports/source-http-client.js';
import {
  createCircuitBreakerSnapshot,
  decideCircuitAttempt,
  recordCircuitFailure,
  recordCircuitSuccess,
  type CircuitBreakerPolicy,
} from '../../src/domain/sources/source-circuit-breaker.js';
import { SourceCircuitOpenError } from '../../src/domain/sources/source-circuit-open-error.js';
import { resolveSourceFailureStatus } from '../../src/domain/sources/source-failure-status.js';
import { CircuitBreakingSourceHttpClient } from '../../src/infrastructure/http/circuit-breaking-source-http-client.js';
import { InMemorySourceCircuitBreaker } from '../../src/infrastructure/resilience/in-memory-source-circuit-breaker.js';
import { SsrfGuardError } from '../../src/domain/sources/ssrf-guard-error.js';

const POLICY: CircuitBreakerPolicy = {
  failureThreshold: 3,
  openDurationMs: 10_000,
  halfOpenSuccessThreshold: 1,
};

describe('BE-056 source circuit breaker and degrade', () => {
  it('opens after consecutive failures and blocks until the open window elapses', () => {
    let snap = createCircuitBreakerSnapshot();
    const t0 = 1_000_000;

    snap = recordCircuitFailure(snap, t0, POLICY);
    snap = recordCircuitFailure(snap, t0 + 1, POLICY);
    assert.equal(snap.state, 'closed');
    snap = recordCircuitFailure(snap, t0 + 2, POLICY);
    assert.equal(snap.state, 'open');

    const blocked = decideCircuitAttempt(snap, t0 + 2 + 5_000, POLICY);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterMs > 0);

    const probe = decideCircuitAttempt(snap, t0 + 2 + 10_000, POLICY);
    assert.equal(probe.allowed, true);
    assert.equal(probe.snapshot.state, 'half_open');

    const closed = recordCircuitSuccess(probe.snapshot, POLICY);
    assert.equal(closed.state, 'closed');
    assert.equal(closed.failureCount, 0);
  });

  it('re-opens from half-open on a failed probe', () => {
    const halfOpen = {
      state: 'half_open' as const,
      failureCount: 0,
      successCount: 0,
      openedAtMs: null,
    };
    const opened = recordCircuitFailure(halfOpen, 50_000, POLICY);
    assert.equal(opened.state, 'open');
    assert.equal(opened.openedAtMs, 50_000);
  });

  it('resolves degraded when a cached catalog exists, otherwise error', () => {
    assert.equal(
      resolveSourceFailureStatus(new Date('2026-12-01T00:00:00.000Z')),
      'degraded',
    );
    assert.equal(resolveSourceFailureStatus(null), 'error');
  });

  it('classifies circuit-open as unreachable', () => {
    const classified = classifySourceTestError(
      new SourceCircuitOpenError('cdn.example', 5_000),
    );
    assert.equal(classified.reason, 'unreachable');
  });

  it('loads bounded circuit breaker env caps', () => {
    const limits = loadSourceCircuitBreakerLimits({
      SOURCE_CIRCUIT_FAILURE_THRESHOLD: '2',
      SOURCE_CIRCUIT_OPEN_MS: '5000',
      SOURCE_CIRCUIT_HALF_OPEN_SUCCESS_THRESHOLD: '2',
    });
    assert.deepEqual(limits, {
      failureThreshold: 2,
      openDurationMs: 5_000,
      halfOpenSuccessThreshold: 2,
    });
    assert.throws(() =>
      loadSourceCircuitBreakerLimits({ SOURCE_CIRCUIT_FAILURE_THRESHOLD: '0' }),
    );
  });

  it('wraps SourceHttpClient and trips the breaker on transport failures', async () => {
    let calls = 0;
    const inner: SourceHttpClient = {
      async request() {
        calls += 1;
        throw new SsrfGuardError('timed out', 'SOURCE_HTTP_TIMEOUT');
      },
    };
    const breaker = new InMemorySourceCircuitBreaker({
      failureThreshold: 2,
      openDurationMs: 60_000,
      halfOpenSuccessThreshold: 1,
    });
    const client = new CircuitBreakingSourceHttpClient(inner, breaker);
    const request = {
      url: 'https://cdn.example/list.m3u',
      hostname: 'cdn.example',
      resolvedAddress: '203.0.113.10',
      timeoutMs: 1_000,
      maxResponseBytes: 1024,
    };

    await assert.rejects(() => client.request(request), SsrfGuardError);
    await assert.rejects(() => client.request(request), SsrfGuardError);
    assert.equal(breaker.peek('cdn.example').state, 'open');
    await assert.rejects(
      () => client.request(request),
      (error: unknown) =>
        error instanceof SourceCircuitOpenError &&
        error.code === 'SOURCE_CIRCUIT_OPEN',
    );
    assert.equal(calls, 2);
  });

  it('does not trip the breaker on HTTP 4xx', async () => {
    const inner: SourceHttpClient = {
      async request() {
        return {
          statusCode: 404,
          headers: {},
          body: new Uint8Array(),
        };
      },
    };
    const breaker = new InMemorySourceCircuitBreaker({
      failureThreshold: 1,
      openDurationMs: 60_000,
      halfOpenSuccessThreshold: 1,
    });
    const client = new CircuitBreakingSourceHttpClient(inner, breaker);
    for (let i = 0; i < 3; i += 1) {
      const response = await client.request({
        url: 'https://provider.example/v1/channels',
        hostname: 'provider.example',
        resolvedAddress: '198.51.100.20',
        timeoutMs: 1_000,
        maxResponseBytes: 1024,
      });
      assert.equal(response.statusCode, 404);
    }
    assert.equal(breaker.peek('provider.example').state, 'closed');
  });

  it('trips the breaker on HTTP 5xx for proprietary-style calls', async () => {
    const inner: SourceHttpClient = {
      async request() {
        return {
          statusCode: 503,
          headers: {},
          body: new Uint8Array(),
        };
      },
    };
    const breaker = new InMemorySourceCircuitBreaker({
      failureThreshold: 1,
      openDurationMs: 60_000,
      halfOpenSuccessThreshold: 1,
    });
    const client = new CircuitBreakingSourceHttpClient(inner, breaker);
    const response = await client.request({
      url: 'https://provider.example/v1/session',
      hostname: 'provider.example',
      resolvedAddress: '198.51.100.20',
      timeoutMs: 1_000,
      maxResponseBytes: 1024,
    });
    assert.equal(response.statusCode, 503);
    assert.equal(breaker.peek('provider.example').state, 'open');
  });
});
