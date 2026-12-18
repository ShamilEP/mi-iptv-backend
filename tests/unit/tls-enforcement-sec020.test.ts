import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import type { Duplex } from 'node:stream';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AssertAccessTokenActive } from '../../src/application/auth/assert-access-token-active.js';
import { AuthenticateRealtimeHandshake } from '../../src/application/realtime/authenticate-realtime-handshake.js';
import { loadJwtTokenTtlConfig } from '../../src/config/jwt-tokens.js';
import { loadRealtimeGatewayConfig } from '../../src/config/realtime.js';
import {
  DEFAULT_HSTS_MAX_AGE_SECONDS,
  loadTlsEnforcementConfig,
} from '../../src/config/tls.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { RedisAccessTokenDenyList } from '../../src/infrastructure/cache/redis-access-token-deny-list.js';
import { NodeRs256AccessTokenService } from '../../src/infrastructure/crypto/node-rs256-access-token-service.js';
import { InMemoryDeviceSocketPresence } from '../../src/infrastructure/realtime/in-memory-device-socket-presence.js';
import { InMemoryRealtimeDeviceBus } from '../../src/infrastructure/realtime/in-memory-realtime-device-bus.js';
import { InMemoryRealtimeSessionStore } from '../../src/infrastructure/realtime/in-memory-realtime-session-store.js';
import { EnvJwtSigningKeyStore } from '../../src/infrastructure/secrets/env-jwt-signing-key-store.js';
import { resolveForwardedProto } from '../../src/presentation/http/forwarded-proto.js';
import { NodeHttpServer } from '../../src/presentation/http/node-http-server.js';
import { NodeRealtimeGateway } from '../../src/presentation/realtime/node-realtime-gateway.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('SEC-020 TLS config', () => {
  it('defaults enforceTls off for dev and on for qa/prod', () => {
    assert.equal(loadTlsEnforcementConfig({}, 'dev').enforceTls, false);
    assert.equal(loadTlsEnforcementConfig({}, 'qa').enforceTls, true);
    assert.equal(loadTlsEnforcementConfig({}, 'prod').enforceTls, true);
  });

  it('honors ENFORCE_TLS and HSTS env overrides', () => {
    const on = loadTlsEnforcementConfig(
      {
        ENFORCE_TLS: 'true',
        HSTS_MAX_AGE_SECONDS: '86400',
        HSTS_INCLUDE_SUBDOMAINS: 'false',
      },
      'dev',
    );
    assert.equal(on.enforceTls, true);
    assert.equal(on.hstsMaxAgeSeconds, 86400);
    assert.equal(on.hstsIncludeSubDomains, false);

    const off = loadTlsEnforcementConfig({ ENFORCE_TLS: 'false' }, 'prod');
    assert.equal(off.enforceTls, false);
    assert.equal(off.hstsMaxAgeSeconds, DEFAULT_HSTS_MAX_AGE_SECONDS);
  });

  it('parses X-Forwarded-Proto (first hop)', () => {
    assert.equal(resolveForwardedProto({ 'x-forwarded-proto': 'https' }), 'https');
    assert.equal(
      resolveForwardedProto({ 'x-forwarded-proto': 'http, https' }),
      'http',
    );
    assert.equal(resolveForwardedProto({}), null);
  });
});

describe('SEC-020 HSTS on HTTP responses', () => {
  it('emits Strict-Transport-Security when enforceTls is on', async () => {
    const server = new NodeHttpServer(undefined, undefined, {
      enforceTls: true,
      hstsMaxAgeSeconds: 31536000,
      hstsIncludeSubDomains: true,
    });
    server.register({
      method: 'GET',
      path: '/health',
      handler: () => ({ statusCode: 200, body: { status: 'ok' } }),
    });
    await server.listen(0);
    const port = server.listeningPort();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get('strict-transport-security'),
        'max-age=31536000; includeSubDomains',
      );
    } finally {
      await server.close();
    }
  });

  it('omits HSTS when enforceTls is off', async () => {
    const server = new NodeHttpServer(undefined, undefined, {
      enforceTls: false,
      hstsMaxAgeSeconds: 31536000,
      hstsIncludeSubDomains: true,
    });
    server.register({
      method: 'GET',
      path: '/health',
      handler: () => ({ statusCode: 200, body: { status: 'ok' } }),
    });
    await server.listen(0);
    const port = server.listeningPort();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('strict-transport-security'), null);
    } finally {
      await server.close();
    }
  });
});

describe('SEC-020 WSS-only realtime gate', () => {
  async function createGateway(enforceTls: boolean): Promise<{
    gateway: NodeRealtimeGateway;
    tokenFor: (deviceId: string) => string;
  }> {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const store = new EnvJwtSigningKeyStore({
      privateKeyPem: privateKey,
      publicKeyPem: publicKey,
      activeKid: 'sec020-kid',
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
      config: loadRealtimeGatewayConfig({}),
      tls: {
        enforceTls,
        hstsMaxAgeSeconds: DEFAULT_HSTS_MAX_AGE_SECONDS,
        hstsIncludeSubDomains: true,
      },
    });
    return {
      gateway,
      tokenFor: (deviceId: string) =>
        access.issue({
          accountId: randomUUID(),
          deviceId,
          roles: ['user'],
        }).token,
    };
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

  function upgradeRequest(
    deviceId: string,
    token: string,
    forwardedProto?: string,
  ): IncomingMessage {
    const req = new EventEmitter() as IncomingMessage;
    req.url = `/realtime?deviceId=${encodeURIComponent(deviceId)}`;
    req.headers = {
      host: 'realtime.test',
      authorization: `Bearer ${token}`,
      'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
      ...(forwardedProto !== undefined
        ? { 'x-forwarded-proto': forwardedProto }
        : {}),
    };
    return req;
  }

  async function waitForChunks(socket: FakeSocket): Promise<void> {
    for (let i = 0; i < 50; i += 1) {
      if (socket.chunks.length > 0) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('gateway wrote no response chunks');
  }

  it('rejects upgrades without https forwarded proto when enforceTls', async () => {
    const { gateway, tokenFor } = await createGateway(true);
    const deviceId = randomUUID();
    const socket = new FakeSocket();
    gateway.handleUpgrade(
      upgradeRequest(deviceId, tokenFor(deviceId), 'http'),
      socket as unknown as Duplex,
      Buffer.alloc(0),
    );
    await waitForChunks(socket);
    const text = Buffer.concat(socket.chunks).toString('utf8');
    assert.match(text, /^HTTP\/1\.1 403 /);
    assert.match(text, /TLS_REQUIRED/);
  });

  it('rejects upgrades with missing forwarded proto when enforceTls', async () => {
    const { gateway, tokenFor } = await createGateway(true);
    const deviceId = randomUUID();
    const socket = new FakeSocket();
    gateway.handleUpgrade(
      upgradeRequest(deviceId, tokenFor(deviceId)),
      socket as unknown as Duplex,
      Buffer.alloc(0),
    );
    await waitForChunks(socket);
    const text = Buffer.concat(socket.chunks).toString('utf8');
    assert.match(text, /^HTTP\/1\.1 403 /);
    assert.match(text, /TLS_REQUIRED/);
  });

  it('allows upgrades with X-Forwarded-Proto https when enforceTls', async () => {
    const { gateway, tokenFor } = await createGateway(true);
    const deviceId = randomUUID();
    const socket = new FakeSocket();
    gateway.handleUpgrade(
      upgradeRequest(deviceId, tokenFor(deviceId), 'https'),
      socket as unknown as Duplex,
      Buffer.alloc(0),
    );
    await waitForChunks(socket);
    const text = Buffer.concat(socket.chunks).toString('utf8');
    assert.match(text, /^HTTP\/1\.1 101 /);
  });
});

describe('SEC-020 edge + ACM contract', () => {
  const albMain = read('infra/terraform/modules/alb_edge/main.tf');
  const albVars = read('infra/terraform/modules/alb_edge/variables.tf');
  const albOut = read('infra/terraform/modules/alb_edge/outputs.tf');
  const acmMain = read('infra/terraform/modules/dns_acm/main.tf');
  const design = read('docs/security/020-tls-enforcement.md');

  it('locks ALB to TLS 1.3 / 1.2-min policy with validation', () => {
    assert.match(albVars, /ELBSecurityPolicy-TLS13-1-2-2021-06/);
    assert.match(albVars, /validation\s*\{/);
    assert.match(albVars, /TLS13|TLS-1-2/);
    assert.match(albMain, /ssl_policy\s*=\s*var\.ssl_policy/);
    assert.match(design, /TLS 1\.3/);
  });

  it('keeps HTTP→HTTPS redirect on the edge', () => {
    assert.match(albMain, /aws_lb_listener" "http"/);
    assert.match(albMain, /type\s*=\s*"redirect"/);
    assert.match(albMain, /protocol\s*=\s*"HTTPS"/);
    assert.match(albMain, /status_code\s*=\s*"HTTP_301"/);
    assert.match(design, /HTTP→HTTPS|HTTP → HTTPS/);
  });

  it('documents WSS-only realtime and app HSTS', () => {
    assert.match(albOut, /client_scheme\s*=\s*"wss"/);
    assert.match(albOut, /tls_enforcement/);
    assert.match(albOut, /hsts_app_layer\s*=\s*true/);
    assert.match(design, /Strict-Transport-Security|HSTS/);
    assert.match(design, /wss:\/\//);
  });

  it('verifies ACM automatic renewal path (DNS validation + AutoRenew tag)', () => {
    assert.match(acmMain, /validation_method\s*=\s*"DNS"/);
    assert.match(acmMain, /aws_acm_certificate_validation" "edge"/);
    assert.match(acmMain, /AutoRenew\s*=\s*"acm-managed"/);
    assert.match(design, /auto-renew|Automatic certificate renewal/i);
  });
});
