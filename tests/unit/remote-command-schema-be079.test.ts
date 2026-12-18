import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import { FanOutDeviceCommand } from '../../src/application/realtime/fan-out-device-command.js';
import { RemoteCommandRateLimitGuard } from '../../src/application/realtime/remote-command-rate-limit-guard.js';
import { RemoteCommandReplayGuard } from '../../src/application/realtime/remote-command-replay-guard.js';
import { RouteRemoteCommand } from '../../src/application/realtime/route-remote-command.js';
import { RouteRemoteCommandAck } from '../../src/application/realtime/route-remote-command-ack.js';
import {
  REMOTE_COMMAND_SEEK_STEP_SEC,
  REMOTE_COMMAND_TEXT_MAX_LENGTH,
} from '../../src/domain/realtime/remote-command-limits.js';
import {
  buildRemoteCommandWirePayload,
  isRemoteCommandWireName,
  parseRemoteCommandPayload,
  REMOTE_COMMAND_UNSUPPORTED_WIRE_NAMES,
  REMOTE_COMMAND_WIRE_NAMES,
} from '../../src/domain/realtime/remote-command.js';
import { DomainError } from '../../src/domain/shared/domain-error.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { InMemoryDeviceRepository } from '../../src/infrastructure/persistence/in-memory-device-repository.js';
import { InMemoryRealtimeDeviceBus } from '../../src/infrastructure/realtime/in-memory-realtime-device-bus.js';
import { InMemoryRemoteCommandPendingStore } from '../../src/infrastructure/realtime/in-memory-remote-command-pending-store.js';
import { RedisRemoteCommandPendingStore } from '../../src/infrastructure/realtime/redis-remote-command-pending-store.js';
import { deviceChannel } from '../../src/domain/realtime/realtime-protocol.js';

const accountId = randomUUID();
const companionId = randomUUID();
const tvId = randomUUID();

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

async function buildRouter(rateMax = 60) {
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

  const bus = new InMemoryRealtimeDeviceBus();
  const fanOut = new FanOutDeviceCommand(bus);
  const pending = new InMemoryRemoteCommandPendingStore();
  const redis = new InMemoryRedisClient();
  const rateLimit = new RemoteCommandRateLimitGuard(redis, rateMax, 10);
  const replay = new RemoteCommandReplayGuard(redis);
  const route = new RouteRemoteCommand(
    devices,
    fanOut,
    rateLimit,
    pending,
    replay,
  );
  const routeAck = new RouteRemoteCommandAck(pending, fanOut);
  return { devices, bus, fanOut, pending, route, routeAck, redis };
}

describe('BE-079 remote command schema', () => {
  it('locks the TV-016 remoteSchemaWireNames set', () => {
    assert.deepEqual([...REMOTE_COMMAND_WIRE_NAMES], [
      'dpad.up',
      'dpad.down',
      'dpad.left',
      'dpad.right',
      'ok',
      'back',
      'home',
      'volume.up',
      'volume.down',
      'volume.mute',
      'transport.play',
      'transport.pause',
      'transport.seek',
      'text',
    ]);
    for (const name of REMOTE_COMMAND_WIRE_NAMES) {
      assert.equal(isRemoteCommandWireName(name), true);
    }
    for (const name of REMOTE_COMMAND_UNSUPPORTED_WIRE_NAMES) {
      assert.equal(isRemoteCommandWireName(name), false);
    }
  });

  it('parses key commands and seek/text payloads', () => {
    const dpad = parseRemoteCommandPayload(baseCommand({ name: 'ok' }));
    assert.equal(dpad.name, 'ok');

    const seek = parseRemoteCommandPayload(
      baseCommand({ name: 'transport.seek', direction: 'forward' }),
    );
    assert.equal(seek.direction, 'forward');
    const wire = buildRemoteCommandWirePayload(seek);
    assert.equal(wire['deltaSec'], REMOTE_COMMAND_SEEK_STEP_SEC);

    const text = parseRemoteCommandPayload(
      baseCommand({ name: 'text', text: '  hello\u0000world  ' }),
    );
    assert.equal(text.text, 'helloworld');
  });

  it('rejects unsupported, unknown, and invalid payloads', () => {
    assert.throws(
      () =>
        parseRemoteCommandPayload(baseCommand({ name: 'session.wake' })),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_UNSUPPORTED',
    );
    assert.throws(
      () =>
        parseRemoteCommandPayload(baseCommand({ name: 'system.power' })),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_UNSUPPORTED',
    );
    assert.throws(
      () => parseRemoteCommandPayload(baseCommand({ name: 'nope' })),
      (error: unknown) =>
        error instanceof DomainError && error.code === 'REMOTE_COMMAND_UNKNOWN',
    );
    assert.throws(
      () =>
        parseRemoteCommandPayload(
          baseCommand({ name: 'transport.seek', direction: 'sideways' }),
        ),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_SEEK_INVALID',
    );
    assert.throws(
      () =>
        parseRemoteCommandPayload(
          baseCommand({
            name: 'text',
            text: 'x'.repeat(REMOTE_COMMAND_TEXT_MAX_LENGTH + 1),
          }),
        ),
      (error: unknown) =>
        error instanceof DomainError &&
        error.code === 'REMOTE_COMMAND_TEXT_TOO_LONG',
    );
  });

  it('fans out to the TV channel, rate-limits, and routes acks', async () => {
    const api = await buildRouter(2);
    let tvMessage = '';
    const unsubTv = await api.bus.subscribe(tvId, (message) => {
      tvMessage = message;
    });

    const delivered = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'volume.mute' }),
    });
    assert.equal(delivered.outcome, 'delivered');
    assert.match(tvMessage, /volume\.mute/);
    assert.match(tvMessage, new RegExp(deviceChannel(tvId)));

    const second = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'back' }),
    });
    assert.equal(second.outcome, 'delivered');

    const limited = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'home' }),
    });
    assert.equal(limited.outcome, 'rejected');
    assert.equal(limited.code, 'REMOTE_COMMAND_RATE_LIMITED');

    unsubTv();

    const offline = await (await buildRouter()).route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ name: 'ok' }),
    });
    assert.equal(offline.outcome, 'rejected');
    assert.equal(offline.code, 'REMOTE_COMMAND_TV_OFFLINE');
  });

  it('rejects non-TV targets and routes TV acks to the companion', async () => {
    const api = await buildRouter();
    const otherCompanion = randomUUID();
    await api.devices.insert({
      id: otherCompanion,
      accountId,
      deviceType: 'companion',
      platform: 'ios',
      name: 'Tablet',
      model: null,
      appVersion: null,
      osVersion: null,
      pushToken: null,
    });

    const badTarget = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({ targetDeviceId: otherCompanion }),
    });
    assert.equal(badTarget.outcome, 'rejected');
    assert.equal(badTarget.code, 'REMOTE_COMMAND_TARGET_NOT_TV');

    let companionMessage = '';
    const unsubCompanion = await api.bus.subscribe(companionId, (message) => {
      companionMessage = message;
    });
    const unsubTv = await api.bus.subscribe(tvId, () => undefined);

    const commandId = randomUUID();
    const delivered = await api.route.execute({
      accountId,
      senderDeviceId: companionId,
      rawPayload: baseCommand({
        commandId,
        name: 'text',
        text: 'search',
      }),
    });
    assert.equal(delivered.outcome, 'delivered');

    const ack = await api.routeAck.execute({
      accountId,
      deviceId: tvId,
      rawPayload: {
        v: 1,
        kind: 'ack',
        commandId,
        ackedAt: new Date().toISOString(),
      },
    });
    assert.equal(ack.outcome, 'routed');
    assert.equal(ack.senderDeviceId, companionId);
    assert.match(companionMessage, /"kind":"ack"/);
    assert.match(companionMessage, new RegExp(commandId));

    const ignored = await api.routeAck.execute({
      accountId,
      deviceId: tvId,
      rawPayload: {
        v: 1,
        kind: 'ack',
        commandId,
        ackedAt: new Date().toISOString(),
      },
    });
    assert.equal(ignored.outcome, 'ignored');

    unsubCompanion();
    unsubTv();
  });

  it('stores pending commands in Redis so acks can cross nodes', async () => {
    const redis = new InMemoryRedisClient();
    const pending = new RedisRemoteCommandPendingStore(redis);
    const commandId = randomUUID();
    await pending.put(
      {
        accountId,
        senderDeviceId: companionId,
        targetDeviceId: tvId,
        clientSentAt: new Date().toISOString(),
        commandId,
      },
      5,
    );
    const taken = await pending.take(commandId);
    assert.equal(taken?.senderDeviceId, companionId);
    assert.equal(await pending.take(commandId), null);
  });
});
