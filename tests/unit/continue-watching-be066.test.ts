import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ListContinueWatching } from '../../src/application/sync/list-continue-watching.js';
import { UpsertPlaybackState } from '../../src/application/sync/upsert-playback-state.js';
import {
  DEFAULT_CONTINUE_WATCHING_LIMIT,
  continueWatchingProgressPct,
  isContinueWatchingEligible,
} from '../../src/domain/sync/continue-watching.js';
import type { PlaybackState } from '../../src/domain/sync/playback-state.js';
import { MVP_V1_OPERATIONS } from '../../openapi/mvp-v1-inventory.js';
import { InMemoryCatalogItemRepository } from '../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { InMemoryPlaybackSyncRepository } from '../../src/infrastructure/persistence/in-memory-playback-sync-repository.js';
import { InMemoryProfileRepository } from '../../src/infrastructure/persistence/in-memory-profile-repository.js';
import { InMemorySyncLogRepository } from '../../src/infrastructure/persistence/in-memory-sync-log-repository.js';
import { ROUTE_CATALOG } from '../../src/presentation/http/route-catalog.js';
import { createSyncRoutes } from '../../src/presentation/http/routes/sync-routes.js';
import { seedTestProfile } from './helpers/seed-test-profile.js';
import { ListFavorites } from '../../src/application/sync/list-favorites.js';
import { ListPlaybackHistory } from '../../src/application/sync/list-playback-history.js';
import { SetFavorite } from '../../src/application/sync/set-favorite.js';
import { GetProfileSettings } from '../../src/application/sync/get-profile-settings.js';
import { UpsertProfileSettings } from '../../src/application/sync/upsert-profile-settings.js';
import { AcceptBatchedSyncEvents } from '../../src/application/sync/accept-batched-sync-events.js';
import { InMemoryFavoriteSyncRepository } from '../../src/infrastructure/persistence/in-memory-favorite-sync-repository.js';
import { InMemorySettingsSyncRepository } from '../../src/infrastructure/persistence/in-memory-settings-sync-repository.js';

const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const profileId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const otherProfileId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const deviceA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const deviceB = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const movieInProgress = '11111111-1111-4111-8111-111111111111';
const movieCompleted = '22222222-2222-4222-8222-222222222222';
const movieZeroPos = '33333333-3333-4333-8333-333333333333';
const movieMissingCatalog = '44444444-4444-4444-8444-444444444444';
const movieOlder = '55555555-5555-4555-8555-555555555555';

function basePlayback(
  overrides: Partial<PlaybackState> &
    Pick<PlaybackState, 'contentId' | 'positionSec' | 'completed'>,
): PlaybackState {
  const now = new Date('2026-01-15T12:00:00.000Z');
  return {
    profileId,
    accountId,
    sourceId: null,
    durationSec: 1000,
    lastDeviceId: deviceA,
    syncVersion: 1,
    changeSeq: 1,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function buildStack() {
  const profiles = new InMemoryProfileRepository();
  await seedTestProfile(profiles, accountId, profileId);
  await seedTestProfile(profiles, accountId, otherProfileId, {
    name: 'Other',
    isDefault: false,
  });
  const syncLog = new InMemorySyncLogRepository();
  const playback = new InMemoryPlaybackSyncRepository(syncLog);
  const catalog = new InMemoryCatalogItemRepository();
  await catalog.replaceAccountItems(accountId, [
    {
      contentId: movieInProgress,
      type: 'vod_movie',
      title: 'In Progress Movie',
      synopsis: 'Halfway there',
      durationSec: 1000,
      artwork: {
        poster: 'https://cdn.example/poster-a.jpg',
        banner: null,
      },
      genres: ['Drama'],
      streams: [
        {
          sourceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          protocol: 'hls',
          priority: 0,
          streamPriority: 0,
        },
      ],
    },
    {
      contentId: movieCompleted,
      type: 'vod_movie',
      title: 'Finished Movie',
      synopsis: null,
      durationSec: 900,
      artwork: { poster: null, banner: null },
      genres: [],
      streams: [],
    },
    {
      contentId: movieZeroPos,
      type: 'vod_movie',
      title: 'Not Started',
      synopsis: null,
      durationSec: 800,
      artwork: { poster: null, banner: null },
      genres: [],
      streams: [],
    },
    {
      contentId: movieOlder,
      type: 'vod_series',
      title: 'Older Series',
      synopsis: null,
      durationSec: 2000,
      artwork: {
        poster: 'https://cdn.example/poster-b.jpg',
        banner: 'https://cdn.example/banner-b.jpg',
      },
      genres: ['Sci-Fi'],
      streams: [],
    },
  ]);

  const upsert = new UpsertPlaybackState(playback, profiles);
  const listContinueWatching = new ListContinueWatching(
    playback,
    catalog,
    profiles,
  );
  const favorites = new InMemoryFavoriteSyncRepository(syncLog);
  const settings = new InMemorySettingsSyncRepository(syncLog);
  const setFavorite = new SetFavorite(favorites, profiles);
  const upsertSettings = new UpsertProfileSettings(settings, profiles);

  return {
    profiles,
    playback,
    catalog,
    upsert,
    listContinueWatching,
    routes: createSyncRoutes({
      upsertPlaybackState: upsert,
      listPlaybackHistory: new ListPlaybackHistory(playback, profiles),
      listContinueWatching,
      listFavorites: new ListFavorites(favorites, profiles),
      setFavorite,
      getProfileSettings: new GetProfileSettings(settings, profiles),
      upsertProfileSettings: upsertSettings,
      acceptBatchedSyncEvents: new AcceptBatchedSyncEvents(
        upsert,
        setFavorite,
        upsertSettings,
      ),
    }),
  };
}

describe('Continue Watching domain helpers (BE-066)', () => {
  it('matches v_continue_watching eligibility and progress percent', () => {
    assert.equal(
      isContinueWatchingEligible(
        basePlayback({
          contentId: movieInProgress,
          positionSec: 10,
          completed: false,
        }),
      ),
      true,
    );
    assert.equal(
      isContinueWatchingEligible(
        basePlayback({
          contentId: movieCompleted,
          positionSec: 10,
          completed: true,
        }),
      ),
      false,
    );
    assert.equal(
      isContinueWatchingEligible(
        basePlayback({
          contentId: movieZeroPos,
          positionSec: 0,
          completed: false,
        }),
      ),
      false,
    );
    assert.equal(
      isContinueWatchingEligible(
        basePlayback({
          contentId: movieInProgress,
          positionSec: 10,
          completed: false,
          deletedAt: new Date(),
        }),
      ),
      false,
    );
    assert.equal(continueWatchingProgressPct(123, 1000), 12.3);
    assert.equal(continueWatchingProgressPct(50, null), null);
    assert.equal(continueWatchingProgressPct(50, 0), null);
    assert.equal(DEFAULT_CONTINUE_WATCHING_LIMIT, 20);
  });
});

describe('ListContinueWatching (BE-066)', () => {
  it('returns only in-progress items ordered by last played with catalog metadata', async () => {
    const api = await buildStack();

    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111101',
      contentId: movieOlder,
      position: 200,
      duration: 2000,
      completed: false,
      syncVersion: 0,
    });
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111102',
      contentId: movieInProgress,
      position: 450,
      duration: 1000,
      completed: false,
      syncVersion: 0,
      sourceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111103',
      contentId: movieCompleted,
      position: 900,
      duration: 900,
      completed: true,
      syncVersion: 0,
    });
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111104',
      contentId: movieZeroPos,
      position: 0,
      duration: 800,
      completed: false,
      syncVersion: 0,
    });
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111105',
      contentId: movieMissingCatalog,
      position: 30,
      duration: 600,
      completed: false,
      syncVersion: 0,
    });

    const result = await api.listContinueWatching.execute(accountId, profileId);
    assert.equal(result.items.length, 2);
    assert.equal(result.items[0]?.contentId, movieInProgress);
    assert.equal(result.items[0]?.title, 'In Progress Movie');
    assert.equal(result.items[0]?.type, 'vod_movie');
    assert.equal(
      result.items[0]?.artwork.poster,
      'https://cdn.example/poster-a.jpg',
    );
    assert.equal(result.items[0]?.progressPct, 45);
    assert.equal(
      result.items[0]?.sourceId,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    assert.equal(result.items[1]?.contentId, movieOlder);
    assert.equal(result.items[1]?.title, 'Older Series');
    assert.equal(result.items[1]?.type, 'vod_series');
    assert.equal(result.items[1]?.progressPct, 10);
  });

  it('is consistent across devices for the same profile', async () => {
    const api = await buildStack();

    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111201',
      contentId: movieInProgress,
      position: 100,
      duration: 1000,
      completed: false,
      syncVersion: 0,
    });
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceB,
      clientEventId: '11111111-1111-4111-8111-111111111202',
      contentId: movieInProgress,
      position: 250,
      duration: 1000,
      completed: false,
      syncVersion: 1,
    });

    const fromAnyDevice = await api.listContinueWatching.execute(
      accountId,
      profileId,
    );
    assert.equal(fromAnyDevice.items.length, 1);
    assert.equal(fromAnyDevice.items[0]?.positionSec, 250);
    assert.equal(fromAnyDevice.items[0]?.progressPct, 25);

    const otherProfile = await api.listContinueWatching.execute(
      accountId,
      otherProfileId,
    );
    assert.equal(otherProfile.items.length, 0);
  });

  it('respects limit and registers the OpenAPI route', async () => {
    const api = await buildStack();
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111301',
      contentId: movieOlder,
      position: 10,
      duration: 2000,
      completed: false,
      syncVersion: 0,
    });
    // Ensure lastPlayedAt ordering is deterministic across fast upserts.
    await new Promise((resolve) => setTimeout(resolve, 15));
    await api.upsert.execute({
      accountId,
      profileId,
      deviceId: deviceA,
      clientEventId: '11111111-1111-4111-8111-111111111302',
      contentId: movieInProgress,
      position: 20,
      duration: 1000,
      completed: false,
      syncVersion: 0,
    });

    const limited = await api.listContinueWatching.execute(
      accountId,
      profileId,
      1,
    );
    assert.equal(limited.items.length, 1);
    assert.equal(limited.items[0]?.contentId, movieInProgress);

    const ops = new Set(
      ROUTE_CATALOG.map((entry) => `${entry.method} ${entry.path}`),
    );
    assert.ok(ops.has('GET /api/v1/sync/continue-watching'));
    const inventory = MVP_V1_OPERATIONS.find(
      (op) =>
        op.method === 'GET' && op.path === '/api/v1/sync/continue-watching',
    );
    assert.ok(inventory?.implemented);

    const route = api.routes.find(
      (entry) =>
        entry.method === 'GET' &&
        entry.path === '/api/v1/sync/continue-watching',
    );
    assert.ok(route);
    const response = await route.handler({
      method: 'GET',
      url: '/api/v1/sync/continue-watching?limit=1',
      headers: {
        'x-account-id': accountId,
        'x-profile-id': profileId,
      },
      query: { limit: '1' },
      accountId,
    });
    assert.equal(response.statusCode, 200);
    const body = response.body as { items: unknown[] };
    assert.equal(body.items.length, 1);
  });
});
