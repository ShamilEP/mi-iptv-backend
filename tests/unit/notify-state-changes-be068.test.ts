import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RegisterDevice } from '../../src/application/devices/register-device.js';
import { FanOutDeviceCommand } from '../../src/application/realtime/fan-out-device-command.js';
import { CreateSource } from '../../src/application/sources/create-source.js';
import { DeleteSource } from '../../src/application/sources/delete-source.js';
import { UpdateSource } from '../../src/application/sources/update-source.js';
import { AcceptBatchedSyncEvents } from '../../src/application/sync/accept-batched-sync-events.js';
import { GetSyncState } from '../../src/application/sync/get-sync-state.js';
import { NotifySyncStateChanged } from '../../src/application/sync/notify-sync-state-changed.js';
import { SetFavorite } from '../../src/application/sync/set-favorite.js';
import { UpsertPlaybackState } from '../../src/application/sync/upsert-playback-state.js';
import { UpsertProfileSettings } from '../../src/application/sync/upsert-profile-settings.js';
import { deviceChannel } from '../../src/domain/realtime/realtime-protocol.js';
import { InMemoryRedisClient } from '../../src/infrastructure/cache/in-memory-redis-client.js';
import { InMemoryAccountSyncClock } from '../../src/infrastructure/persistence/in-memory-account-sync-clock.js';
import { InMemoryDeviceRepository } from '../../src/infrastructure/persistence/in-memory-device-repository.js';
import { InMemoryFavoriteSyncRepository } from '../../src/infrastructure/persistence/in-memory-favorite-sync-repository.js';
import { InMemoryPlaybackSyncRepository } from '../../src/infrastructure/persistence/in-memory-playback-sync-repository.js';
import { InMemoryProfileRepository } from '../../src/infrastructure/persistence/in-memory-profile-repository.js';
import { InMemorySettingsSyncRepository } from '../../src/infrastructure/persistence/in-memory-settings-sync-repository.js';
import { InMemorySyncLogRepository } from '../../src/infrastructure/persistence/in-memory-sync-log-repository.js';
import { RedisRealtimeDeviceBus } from '../../src/infrastructure/realtime/redis-realtime-device-bus.js';
import { InMemoryDeviceSocketPresence } from '../../src/infrastructure/realtime/in-memory-device-socket-presence.js';
import { buildSourceRegistryApi } from '../helpers/source-use-cases.js';
import { seedTestProfile } from './helpers/seed-test-profile.js';

const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const profileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const contentId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const itemId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const event1 = '11111111-1111-4111-8111-111111111111';
const event2 = '22222222-2222-4222-8222-222222222222';
const event3 = '33333333-3333-4333-8333-333333333333';

type StateChangedBody = {
  readonly type: string;
  readonly channel: string;
  readonly payload: {
    readonly type: string;
    readonly originDeviceId: string;
    readonly profileId: string | null;
    readonly changeSeq: number;
    readonly entities: readonly string[];
    readonly serverTimestamp: string;
  };
};

function parseStateChanged(message: string): StateChangedBody {
  return JSON.parse(message) as StateChangedBody;
}

async function buildRoster() {
  const devices = new InMemoryDeviceRepository();
  const presence = new InMemoryDeviceSocketPresence();
  const register = new RegisterDevice(devices, presence);
  const origin = await register.execute({
    accountId,
    deviceType: 'companion',
    platform: 'android',
    name: 'Phone',
  });
  const peer = await register.execute({
    accountId,
    deviceType: 'tv',
    platform: 'android_tv',
    name: 'Living Room',
  });
  const retired = await register.execute({
    accountId,
    deviceType: 'companion',
    platform: 'ios',
    name: 'Old phone',
  });
  const retiredRow = await devices.findById(accountId, retired.id);
  assert.ok(retiredRow);
  await devices.save({ ...retiredRow, revokedAt: new Date() });

  const redis = new InMemoryRedisClient();
  const peerNode = new RedisRealtimeDeviceBus(redis);
  const writerNode = new RedisRealtimeDeviceBus(redis);
  const notify = new NotifySyncStateChanged(
    devices,
    new FanOutDeviceCommand(writerNode),
  );

  const peerMessages: string[] = [];
  const originMessages: string[] = [];
  const retiredMessages: string[] = [];
  await peerNode.subscribe(peer.id, (message) => {
    peerMessages.push(message);
  });
  await peerNode.subscribe(origin.id, (message) => {
    originMessages.push(message);
  });
  await peerNode.subscribe(retired.id, (message) => {
    retiredMessages.push(message);
  });

  return {
    devices,
    origin,
    peer,
    notify,
    peerMessages,
    originMessages,
    retiredMessages,
  };
}

describe('Notify other devices of state changes (BE-068)', () => {
  it('publishes state_changed to the peer socket so it can pull the delta', async () => {
    const roster = await buildRoster();
    const profiles = new InMemoryProfileRepository();
    await seedTestProfile(profiles, accountId, profileId);
    const clock = new InMemoryAccountSyncClock();
    const syncLog = new InMemorySyncLogRepository();
    const playback = new InMemoryPlaybackSyncRepository(syncLog, clock);
    const favorites = new InMemoryFavoriteSyncRepository(syncLog, clock);
    const upsert = new UpsertPlaybackState(playback, profiles, roster.notify);
    const getSync = new GetSyncState(
      clock,
      playback,
      favorites,
      buildSourceRegistryApi().repo,
    );

    const written = await upsert.execute({
      accountId,
      profileId,
      deviceId: roster.origin.id,
      clientEventId: event1,
      contentId,
      position: 40,
      completed: false,
      syncVersion: 0,
    });
    assert.equal(written.deltaPublished, true);
    assert.equal(written.changeSeq, 1);
    assert.equal(roster.peerMessages.length, 1);
    assert.equal(roster.originMessages.length, 0);
    assert.equal(roster.retiredMessages.length, 0);

    const body = parseStateChanged(roster.peerMessages[0] ?? '');
    assert.equal(body.type, 'event');
    assert.equal(body.channel, deviceChannel(roster.peer.id));
    assert.equal(body.payload.type, 'state_changed');
    assert.equal(body.payload.originDeviceId, roster.origin.id);
    assert.equal(body.payload.profileId, profileId);
    assert.equal(body.payload.changeSeq, 1);
    assert.deepEqual(body.payload.entities, ['playback_state']);
    assert.match(body.payload.serverTimestamp, /T/);

    const page = await getSync.execute({ accountId, cursor: 0 });
    assert.equal(page.changes.length, 1);
    assert.equal(page.changes[0]?.entity, 'playback_state');
    assert.equal(page.changes[0]?.seq, body.payload.changeSeq);

    const replay = await upsert.execute({
      accountId,
      profileId,
      deviceId: roster.origin.id,
      clientEventId: event1,
      contentId,
      position: 40,
      completed: false,
      syncVersion: 0,
    });
    assert.equal(replay.deltaPublished, false);
    assert.equal(roster.peerMessages.length, 1);

    const rejected = await upsert.execute({
      accountId,
      profileId,
      deviceId: roster.peer.id,
      clientEventId: event2,
      contentId,
      position: 10,
      completed: false,
      syncVersion: 0,
    });
    assert.equal(rejected.accepted, false);
    assert.equal(rejected.deltaPublished, false);
    assert.equal(roster.peerMessages.length, 1);
  });

  it('coalesces a mixed batch and skips settings-only batches', async () => {
    const roster = await buildRoster();
    const profiles = new InMemoryProfileRepository();
    await seedTestProfile(profiles, accountId, profileId);
    const clock = new InMemoryAccountSyncClock();
    const syncLog = new InMemorySyncLogRepository();
    const playback = new InMemoryPlaybackSyncRepository(syncLog, clock);
    const favorites = new InMemoryFavoriteSyncRepository(syncLog, clock);
    const settings = new InMemorySettingsSyncRepository(syncLog);
    const upsert = new UpsertPlaybackState(playback, profiles, roster.notify);
    const setFavorite = new SetFavorite(favorites, profiles, roster.notify);
    const upsertSettings = new UpsertProfileSettings(settings, profiles);
    const batch = new AcceptBatchedSyncEvents(
      upsert,
      setFavorite,
      upsertSettings,
      roster.notify,
    );

    const mixed = await batch.execute({
      accountId,
      profileId,
      deviceId: roster.origin.id,
      events: [
        {
          entity: 'playback_state',
          clientEventId: event1,
          contentId,
          position: 15,
          completed: false,
          syncVersion: 0,
        },
        {
          entity: 'favorite',
          clientEventId: event2,
          itemId,
          action: 'add',
          syncVersion: 0,
        },
      ],
    });
    assert.equal(mixed.results.length, 2);
    assert.equal(roster.peerMessages.length, 1);
    const body = parseStateChanged(roster.peerMessages[0] ?? '');
    assert.deepEqual(body.payload.entities, ['playback_state', 'favorite']);
    assert.equal(body.payload.changeSeq, mixed.results[1]?.changeSeq);
    assert.equal(body.payload.profileId, profileId);

    await batch.execute({
      accountId,
      profileId,
      deviceId: roster.origin.id,
      events: [
        {
          entity: 'setting',
          clientEventId: event3,
          syncVersion: 0,
          payload: { autoplay: false },
        },
      ],
    });
    assert.equal(roster.peerMessages.length, 1);
  });

  it('publishes source metadata changes without credentials', async () => {
    const roster = await buildRoster();
    const sources = buildSourceRegistryApi();
    const create = new CreateSource(
      sources.repo,
      sources.cipher,
      sources.clock,
      sources.validateSourceUrl,
      roster.notify,
    );
    const update = new UpdateSource(
      sources.repo,
      sources.cipher,
      sources.clock,
      sources.validateSourceUrl,
      roster.notify,
    );
    const remove = new DeleteSource(sources.repo, sources.clock, roster.notify);
    const secret = 'super-secret-pass';

    const created = await create.execute({
      accountId,
      kind: 'm3u',
      name: 'Live',
      uriRef: 'https://example.com/list.m3u',
      credentials: { password: secret },
      deviceId: roster.origin.id,
    });
    assert.equal(roster.peerMessages.length, 1);
    assert.equal(roster.originMessages.length, 0);
    const createdEvent = parseStateChanged(roster.peerMessages[0] ?? '');
    assert.equal(createdEvent.payload.type, 'state_changed');
    assert.equal(createdEvent.payload.profileId, null);
    assert.deepEqual(createdEvent.payload.entities, ['source']);
    assert.equal(createdEvent.payload.originDeviceId, roster.origin.id);
    assert.equal(roster.peerMessages[0]?.includes(secret), false);
    assert.equal(JSON.stringify(created).includes(secret), false);

    const playback = new InMemoryPlaybackSyncRepository();
    const favorites = new InMemoryFavoriteSyncRepository();
    const page = await new GetSyncState(
      sources.clock,
      playback,
      favorites,
      sources.repo,
    ).execute({ accountId, cursor: 0 });
    const sourceDelta = page.changes.find((row) => row.entity === 'source');
    assert.ok(sourceDelta);
    assert.equal(sourceDelta.seq, createdEvent.payload.changeSeq);
    assert.equal(JSON.stringify(sourceDelta.payload).includes(secret), false);

    await update.execute({
      accountId,
      sourceId: created.id,
      name: 'Live renamed',
      deviceId: roster.origin.id,
    });
    assert.equal(roster.peerMessages.length, 2);

    await remove.execute(accountId, created.id, { deviceId: roster.origin.id });
    assert.equal(roster.peerMessages.length, 3);
    const deleted = parseStateChanged(roster.peerMessages[2] ?? '');
    assert.deepEqual(deleted.payload.entities, ['source']);
    assert.ok(deleted.payload.changeSeq > createdEvent.payload.changeSeq);
  });
});
