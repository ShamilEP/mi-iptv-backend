import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { AssertAccessTokenActive } from '../../src/application/auth/assert-access-token-active.js';
import { AuthenticateRealtimeHandshake } from '../../src/application/realtime/authenticate-realtime-handshake.js';
import { RealtimeConnectionRegistry } from '../../src/application/realtime/realtime-connection-registry.js';
import { loadJwtTokenTtlConfig } from '../../src/config/jwt-tokens.js';
import { loadRealtimeGatewayConfig } from '../../src/config/realtime.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { RedisAccessTokenDenyList } from '../../src/infrastructure/cache/redis-access-token-deny-list.js';
import { NodeRs256AccessTokenService } from '../../src/infrastructure/crypto/node-rs256-access-token-service.js';
import {
  ACTIVE_WEBSOCKET_CONNECTIONS_METRIC,
  REALTIME_METRIC_NAMESPACE,
  buildActiveWebsocketConnectionsEmf,
  resolveWebsocketMetricDimensions,
} from '../../src/infrastructure/observability/cloudwatch-emf.js';
import { InMemoryDeviceSocketPresence } from '../../src/infrastructure/realtime/in-memory-device-socket-presence.js';
import { InMemoryRealtimeDeviceBus } from '../../src/infrastructure/realtime/in-memory-realtime-device-bus.js';
import { InMemoryRealtimeSessionStore } from '../../src/infrastructure/realtime/in-memory-realtime-session-store.js';
import { EnvJwtSigningKeyStore } from '../../src/infrastructure/secrets/env-jwt-signing-key-store.js';
import { NodeRealtimeGateway } from '../../src/presentation/realtime/node-realtime-gateway.js';

describe('INF-012 PROD autoscaling + drain', () => {
  it('registry totalCount tracks active connections', () => {
    const registry = new RealtimeConnectionRegistry(2, 10);
    assert.equal(registry.totalCount(), 0);
    registry.register({
      connectionId: 'c1',
      accountId: 'a1',
      deviceId: 'd1',
      sessionId: 's1',
    });
    assert.equal(registry.totalCount(), 1);
    registry.unregister('c1');
    assert.equal(registry.totalCount(), 0);
  });

  it('EMF document matches Terraform metric namespace and dimensions', () => {
    const line = buildActiveWebsocketConnectionsEmf({
      environment: 'prod',
      clusterName: 'mi-iptv-prod-cluster',
      serviceName: 'mi-iptv-prod-api',
      activeConnections: 42,
      timestampMs: 1_700_000_000_000,
    });
    const parsed = JSON.parse(line) as {
      _aws: {
        CloudWatchMetrics: Array<{
          Namespace: string;
          Dimensions: string[][];
          Metrics: Array<{ Name: string; Unit: string }>;
        }>;
      };
      Environment: string;
      ClusterName: string;
      ServiceName: string;
      ActiveWebSocketConnections: number;
    };
    assert.equal(
      parsed._aws.CloudWatchMetrics[0]?.Namespace,
      REALTIME_METRIC_NAMESPACE,
    );
    assert.equal(
      parsed._aws.CloudWatchMetrics[0]?.Metrics[0]?.Name,
      ACTIVE_WEBSOCKET_CONNECTIONS_METRIC,
    );
    assert.deepEqual(parsed._aws.CloudWatchMetrics[0]?.Dimensions, [
      ['Environment', 'ClusterName', 'ServiceName'],
    ]);
    assert.equal(parsed.Environment, 'prod');
    assert.equal(parsed.ClusterName, 'mi-iptv-prod-cluster');
    assert.equal(parsed.ServiceName, 'mi-iptv-prod-api');
    assert.equal(parsed.ActiveWebSocketConnections, 42);
  });

  it('resolveWebsocketMetricDimensions requires ECS env names', () => {
    assert.equal(resolveWebsocketMetricDimensions({}), null);
    assert.deepEqual(
      resolveWebsocketMetricDimensions({
        APP_ENV: 'prod',
        ECS_CLUSTER_NAME: 'mi-iptv-prod-cluster',
        ECS_SERVICE_NAME: 'mi-iptv-prod-api',
      }),
      {
        environment: 'prod',
        clusterName: 'mi-iptv-prod-cluster',
        serviceName: 'mi-iptv-prod-api',
      },
    );
  });

  it('drain rejects new upgrades and closes active sockets', async () => {
    const { access, gateway } = await createStack();
    const accountId = randomUUID();
    const deviceId = randomUUID();
    const issued = access.issue({
      accountId,
      deviceId,
      roles: ['user'],
    });

    const socket = new FakeSocket();
    gateway.handleUpgrade(
      upgradeRequest(deviceId, issued.token),
      socket as unknown as Duplex,
      Buffer.alloc(0),
    );
    await waitFor(() => gateway.activeConnectionCount() === 1);

    await gateway.drain({ timeoutMs: 2_000 });
    assert.equal(gateway.isDraining(), true);
    assert.ok(socket.chunks.some((c) => (c[0]! & 0x0f) === 0x8));

    const rejected = new FakeSocket();
    gateway.handleUpgrade(
      upgradeRequest(deviceId, issued.token),
      rejected as unknown as Duplex,
      Buffer.alloc(0),
    );
    await waitFor(() => rejected.destroyed || rejected.chunks.length > 0);
    const text = Buffer.concat(rejected.chunks).toString('utf8');
    assert.match(text, /503|SERVICE_UNAVAILABLE|draining/i);
  });
});

async function createStack() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const store = new EnvJwtSigningKeyStore({
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
    activeKid: 'inf012-kid',
  });
  const access = new NodeRs256AccessTokenService(
    store,
    loadJwtTokenTtlConfig({}),
  );
  const authenticate = new AuthenticateRealtimeHandshake(
    new AssertAccessTokenActive(
      access,
      new RedisAccessTokenDenyList(new InMemoryRedisClient()),
    ),
  );
  const gateway = new NodeRealtimeGateway({
    authenticate,
    presence: new InMemoryDeviceSocketPresence(),
    bus: new InMemoryRealtimeDeviceBus(),
    sessions: new InMemoryRealtimeSessionStore(),
    config: {
      ...loadRealtimeGatewayConfig({}),
      maxConnectionsPerDevice: 4,
      maxConnectionsPerAccount: 20,
    },
  });
  return { access, gateway };
}

class FakeSocket extends EventEmitter {
  readonly chunks: Buffer[] = [];
  destroyed = false;
  write(chunk: string | Buffer): boolean {
    this.chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    return true;
  }
  end(): this {
    this.emit('close');
    return this;
  }
  destroy(): this {
    this.destroyed = true;
    this.emit('close');
    return this;
  }
}

function upgradeRequest(deviceId: string, token: string): IncomingMessage {
  const search = new URLSearchParams({ deviceId });
  const req = new EventEmitter() as IncomingMessage;
  req.url = `/realtime?${search.toString()}`;
  req.headers = {
    host: 'localhost',
    authorization: `Bearer ${token}`,
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
  };
  return req;
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('waitFor timeout');
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}
