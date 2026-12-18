import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { FanOutDeviceCommand } from '../../src/application/realtime/fan-out-device-command.js';
import { RemoteCommandRateLimitGuard } from '../../src/application/realtime/remote-command-rate-limit-guard.js';
import { RemoteCommandReplayGuard } from '../../src/application/realtime/remote-command-replay-guard.js';
import { RouteRemoteCommand } from '../../src/application/realtime/route-remote-command.js';
import {
  REMOTE_COMMAND_TEXT_RATE_LIMIT_MAX,
} from '../../src/domain/realtime/remote-command-limits.js';
import {
  assertRemoteCommandClientSentAtFresh,
  parseRemoteCommandPayload,
} from '../../src/domain/realtime/remote-command.js';
import { DomainError } from '../../src/domain/shared/domain-error.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { InMemoryDeviceRepository } from '../../src/infrastructure/persistence/in-memory-device-repository.js';
import { InMemoryRealtimeDeviceBus } from '../../src/infrastructure/realtime/in-memory-realtime-device-bus.js';
import { InMemoryRemoteCommandPendingStore } from '../../src/infrastructure/realtime/in-memory-remote-command-pending-store.js';

const accountId = randomUUID();
const otherAccountId = randomUUID();
const companionId = randomUUID();
const tvId = randomUUID();
const foreignTvId = randomUUID();

function baseCommand(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    v: 1,
    kind: 'command',
    commandId: randomUUID(),
    name: 'dpad.up',
    targetDeviceId: tvId,
    clientSentAt: new Date().toISOString(),
    ...overrides,
  };
}

async function buildRouter(options?: {
  readonly rateMax?: number;
  readonly textMax?: number;
}) {
  const devices = new InMemoryDeviceRepository();
  await devices.insert({
    id: companionId,
    accountId,
    deviceType: 'companion',
    platform: 'android',
    name: 'Phone',
    model: null,
    appVersion: null,
    osVersion: null,
    pushToken: null,
  });
  await devices.insert({
    id: tvId,
    accountId,
    deviceType: 'tv',
    platform: 'android_tv',
    name: 'Living Room',
    model: null,
    appVersion: null,
    osVersion: null,
    pushToken: null,
  });
  await devices.insert({
    id: foreignTvId,
    accountId: otherAccountId,
    deviceType: 'tv',
    platform: 'android_tv',
    name: 'Foreign TV',
    model: null,
    appVersion: null,
    osVersion: null,
    pushToken: null,
  });

  const bus = new InMemoryRealtimeDeviceBus();
  const fanOut = new FanOutDeviceCommand(bus);
  const pending = new InMemoryRemoteCommandPendingStore();
  const redis = new InMemoryRedisClient();
  const rateLimit = new RemoteCommandRateLimitGuard(
    redis,
    options?.rateMax ?? 60,
    10,
    options?.textMax ?? REMOTE_COMMAND_TEXT_RATE_LIMIT_MAX,
    10,
  );
  const replay = new RemoteCommandReplayGuard(redis);
  const route = new RouteRemoteCommand(
    devices,
    fanOut,
    rateLimit,
    pending,
    replay,
  );
  return { devices, bus, route, redis };
}

describe('SEC-035 remote-control channel security', () => {
  it('authorizes companion→same-account TV and rejects cross-account / non-companion', async () => {
    const api = await buildRouter();
    await api.bus.subscribe(tvId, () => undefined);

    const ok = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'ok' }),
    });
    assert.equal(ok.outcome, 'delivered');

    const crossAccount = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ targetDeviceId: foreignTvId }),
    });
    assert.equal(crossAccount.outcome, 'rejected');
    assert.equal(crossAccount.code, 'DEVICE_NOT_FOUND');

    const selfTarget = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ targetDeviceId: companionId }),
    });
    assert.equal(selfTarget.outcome, 'rejected');
    assert.equal(selfTarget.code, 'REMOTE_COMMAND_TARGET_INVALID');

    // TV trying to send remote commands.
    const tvSender = await api.route.execute({
      accountId,
      senderDeviceId: tvId,
      rawPayload: baseCommand({ name: 'home' }),
    });
    assert.equal(tvSender.outcome, 'rejected');
    assert.equal(tvSender.code, 'REMOTE_COMMAND_SENDER_NOT_COMPANION');
  });

  it('validates payloads and rejects stale clientSentAt', () => {
    assert.throws(
      () =>
        parseRemoteCommandPayload(
          baseCommand({ clientSentAt: 'not-a-timestamp' }),
        ),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_CLIENT_SENT_INVALID',
    );

    const stale = new Date(Date.now() - 120_000).toISOString();
    assert.throws(
      () => assertRemoteCommandClientSentAtFresh(stale, new Date()),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_CLIENT_SENT_STALE',
    );

    const fresh = new Date().toISOString();
    assert.doesNotThrow(() =>
      assertRemoteCommandClientSentAtFresh(fresh, new Date()),
    );
  });

  it('prevents commandId replay within the dedup window', async () => {
    const api = await buildRouter();
    await api.bus.subscribe(tvId, () => undefined);
    const commandId = randomUUID();

    const first = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ commandId, name: 'back' }),
    });
    assert.equal(first.outcome, 'delivered');

    const replayed = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ commandId, name: 'back' }),
    });
    assert.equal(replayed.outcome, 'rejected');
    assert.equal(replayed.code, 'REMOTE_COMMAND_REPLAY');
  });

  it('rate-limits text input stricter than general remote commands', async () => {
    const textMax = 2;
    const api = await buildRouter({ rateMax: 60, textMax });
    await api.bus.subscribe(tvId, () => undefined);

    for (let i = 0; i < textMax; i += 1) {
      const delivered = await api.route.execute({
        accountId,
        senderDeviceId: companionId,
        rawPayload: baseCommand({
          name: 'text',
          text: `hello-${i}`,
        }),
      });
      assert.equal(delivered.outcome, 'delivered');
    }

    const limited = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({
        name: 'text',
        text: 'overflow',
      }),
    });
    assert.equal(limited.outcome, 'rejected');
    assert.equal(limited.code, 'REMOTE_COMMAND_TEXT_RATE_LIMITED');

    // Non-text commands still allowed under the general budget.
    const dpad = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'dpad.left' }),
    });
    assert.equal(dpad.outcome, 'delivered');
  });
});
