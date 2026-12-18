import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { AssertAccessTokenActive } from '../../../src/application/auth/assert-access-token-active.js';
import { IssueAuthTokenPair } from '../../../src/application/auth/issue-auth-token-pair.js';
import { LoginAccount } from '../../../src/application/auth/login-account.js';
import { LoginBruteForceGuard } from '../../../src/application/auth/login-brute-force-guard.js';
import { LogoutAccount } from '../../../src/application/auth/logout-account.js';
import { RefreshAuthSession } from '../../../src/application/auth/refresh-auth-session.js';
import { RegisterAbuseGuard } from '../../../src/application/auth/register-abuse-guard.js';
import { RegisterAccount } from '../../../src/application/auth/register-account.js';
import { DeviceHeartbeat } from '../../../src/application/devices/device-heartbeat.js';
import { ListDevices } from '../../../src/application/devices/list-devices.js';
import { NotifyCompanionStatusFallback } from '../../../src/application/devices/notify-companion-status-fallback.js';
import { RegisterDevice } from '../../../src/application/devices/register-device.js';
import { SendToTv } from '../../../src/application/devices/send-to-tv.js';
import { UnlinkDevice } from '../../../src/application/devices/unlink-device.js';
import { ApiRateLimitGuard } from '../../../src/application/gateway/api-rate-limit-guard.js';
import { CreateDefaultProfile } from '../../../src/application/profiles/create-default-profile.js';
import { FanOutDeviceCommand } from '../../../src/application/realtime/fan-out-device-command.js';
import { AcceptBatchedSyncEvents } from '../../../src/application/sync/accept-batched-sync-events.js';
import { GetProfileSettings } from '../../../src/application/sync/get-profile-settings.js';
import { ListContinueWatching } from '../../../src/application/sync/list-continue-watching.js';
import { ListFavorites } from '../../../src/application/sync/list-favorites.js';
import { ListPlaybackHistory } from '../../../src/application/sync/list-playback-history.js';
import { NotifySyncStateChanged } from '../../../src/application/sync/notify-sync-state-changed.js';
import { SetFavorite } from '../../../src/application/sync/set-favorite.js';
import { UpsertPlaybackState } from '../../../src/application/sync/upsert-playback-state.js';
import { UpsertProfileSettings } from '../../../src/application/sync/upsert-profile-settings.js';
import { loadJwtTokenTtlConfig } from '../../../src/config/jwt-tokens.js';
import { loadPasswordHashParams } from '../../../src/config/password-hashing.js';
import { RedisAccessTokenDenyList } from '../../../src/infrastructure/cache/redis-access-token-deny-list.js';
import {
  createIoredisRedisClientFromUrl,
  type IoredisRedisClient,
} from '../../../src/infrastructure/cache/ioredis-redis-client.js';
import { Argon2PasswordHasher } from '../../../src/infrastructure/crypto/argon2-password-hasher.js';
import { Aes256GcmSourceCredentialCipher } from '../../../src/infrastructure/crypto/aes256-gcm-source-credential-cipher.js';
import { NodeRs256AccessTokenService } from '../../../src/infrastructure/crypto/node-rs256-access-token-service.js';
import { OpaqueRefreshTokenService } from '../../../src/infrastructure/crypto/opaque-refresh-token-service.js';
import { InMemoryCatalogItemRepository } from '../../../src/infrastructure/persistence/in-memory-catalog-item-repository.js';
import { InMemoryDeviceCommandRepository } from '../../../src/infrastructure/persistence/in-memory-device-command-repository.js';
import { InMemoryFavoriteSyncRepository } from '../../../src/infrastructure/persistence/in-memory-favorite-sync-repository.js';
import { InMemorySettingsSyncRepository } from '../../../src/infrastructure/persistence/in-memory-settings-sync-repository.js';
import { InMemorySyncLogRepository } from '../../../src/infrastructure/persistence/in-memory-sync-log-repository.js';
import { PgAccountRepository } from '../../../src/infrastructure/persistence/pg-account-repository.js';
import { PgAccountSyncClock } from '../../../src/infrastructure/persistence/pg-account-sync-clock.js';
import { PgDeviceRepository } from '../../../src/infrastructure/persistence/pg-device-repository.js';
import { PgPlaybackSyncRepository } from '../../../src/infrastructure/persistence/pg-playback-sync-repository.js';
import { PgPoolRelationalDatabase } from '../../../src/infrastructure/persistence/pg-pool-relational-database.js';
import { PgProfileRepository } from '../../../src/infrastructure/persistence/pg-profile-repository.js';
import { PgRefreshTokenRepository } from '../../../src/infrastructure/persistence/pg-refresh-token-repository.js';
import { PgSourceRepository } from '../../../src/infrastructure/persistence/pg-source-repository.js';
import { InMemoryPushNotifier } from '../../../src/infrastructure/push/in-memory-push-notifier.js';
import { RedisDeviceSocketPresence } from '../../../src/infrastructure/realtime/redis-device-socket-presence.js';
import { RedisRealtimeDeviceBus } from '../../../src/infrastructure/realtime/redis-realtime-device-bus.js';
import { EnvJwtSigningKeyStore } from '../../../src/infrastructure/secrets/env-jwt-signing-key-store.js';
import { StaticCredentialEncryptionKeyCatalog } from '../../../src/infrastructure/secrets/static-credential-encryption-key-catalog.js';
import { createApiGateway } from '../../../src/presentation/http/gateway/api-gateway.js';
import { NodeHttpServer } from '../../../src/presentation/http/node-http-server.js';
import { createAuthRoutes } from '../../../src/presentation/http/routes/auth-routes.js';
import { createDevicesRoutes } from '../../../src/presentation/http/routes/devices-routes.js';
import { createSyncRoutes } from '../../../src/presentation/http/routes/sync-routes.js';
import { wireSourceRoutes } from './wire-source-routes.js';

export type IntegrationApi = {
  readonly baseUrl: string;
  readonly db: PgPoolRelationalDatabase;
  readonly redis: IoredisRedisClient;
  close(): Promise<void>;
};

const HASH_ENV: NodeJS.ProcessEnv = {
  PASSWORD_ARGON2_MEMORY_KIB: '19456',
  PASSWORD_ARGON2_TIME_COST: '2',
  PASSWORD_ARGON2_PARALLELISM: '1',
};

/**
 * HTTP API for BE-121: auth, sources, playback sync, and devices on real
 * Postgres + Redis. Favorite/settings routes stay in-memory; the covered
 * sync endpoint is playback.
 */
export async function bootCoreApi(input: {
  readonly databaseUrl: string;
  readonly redisUrl: string;
}): Promise<IntegrationApi> {
  const db = new PgPoolRelationalDatabase({
    connectionString: input.databaseUrl,
  });
  const redis = createIoredisRedisClientFromUrl(input.redisUrl);
  if (redis === null) {
    throw new Error('REDIS_URL is required');
  }

  const ttl = loadJwtTokenTtlConfig({});
  const keys = ephemeralSigningKeys();
  const accessTokens = new NodeRs256AccessTokenService(keys, ttl);
  const refreshTokens = new OpaqueRefreshTokenService(ttl);
  const issueAuthTokenPair = new IssueAuthTokenPair(
    accessTokens,
    refreshTokens,
  );
  const hasher = new Argon2PasswordHasher(loadPasswordHashParams(HASH_ENV));
  const accounts = new PgAccountRepository(db);
  const profiles = new PgProfileRepository(db);
  const refreshRepo = new PgRefreshTokenRepository(db);
  const devices = new PgDeviceRepository(db);
  const denyList = new RedisAccessTokenDenyList(redis);

  const registerAccount = new RegisterAccount(
    accounts,
    hasher,
    issueAuthTokenPair,
    refreshRepo,
    new CreateDefaultProfile(profiles),
    new RegisterAbuseGuard(redis),
  );
  const loginAccount = new LoginAccount(
    accounts,
    hasher,
    issueAuthTokenPair,
    refreshRepo,
    new LoginBruteForceGuard(redis),
  );
  const refreshAuthSession = new RefreshAuthSession(
    accounts,
    refreshTokens,
    refreshRepo,
    issueAuthTokenPair,
  );
  const logoutAccount = new LogoutAccount(
    accessTokens,
    denyList,
    refreshRepo,
    ttl.accessTokenTtlSeconds,
  );
  const gateway = createApiGateway({
    assertAccessTokenActive: new AssertAccessTokenActive(
      accessTokens,
      denyList,
    ),
    apiRateLimitGuard: new ApiRateLimitGuard(redis, 1000, 200, 60),
    maxJsonBodyBytes: 1_048_576,
  });

  const presence = new RedisDeviceSocketPresence(redis);
  const fanOut = new FanOutDeviceCommand(new RedisRealtimeDeviceBus(redis));
  const push = new InMemoryPushNotifier();
  const notify = new NotifySyncStateChanged(devices, fanOut);
  const cipher = new Aes256GcmSourceCredentialCipher(
    randomBytes(32),
    new StaticCredentialEncryptionKeyCatalog().get('dev').keyId,
  );
  const sources = new PgSourceRepository(db, cipher);
  const clock = new PgAccountSyncClock(db);
  const playback = new PgPlaybackSyncRepository(db);
  const memoryLog = new InMemorySyncLogRepository();
  const favorites = new InMemoryFavoriteSyncRepository(memoryLog, null);
  const settings = new InMemorySettingsSyncRepository(memoryLog);
  const upsertPlaybackState = new UpsertPlaybackState(
    playback,
    profiles,
    notify,
  );
  const setFavorite = new SetFavorite(favorites, profiles, notify);
  const upsertProfileSettings = new UpsertProfileSettings(settings, profiles);

  const http = new NodeHttpServer(undefined, gateway);
  for (const route of createAuthRoutes({
    registerAccount,
    loginAccount,
    refreshAuthSession,
    logoutAccount,
  })) {
    http.register(route);
  }
  for (const route of wireSourceRoutes({
    sources,
    cipher,
    syncClock: clock,
    notifyStateChanged: notify,
  })) {
    http.register(route);
  }
  for (const route of createDevicesRoutes({
    listDevices: new ListDevices(devices, presence),
    registerDevice: new RegisterDevice(devices, presence),
    unlinkDevice: new UnlinkDevice(devices),
    deviceHeartbeat: new DeviceHeartbeat(devices, presence),
    notifyCompanionStatusFallback: new NotifyCompanionStatusFallback(
      devices,
      presence,
      push,
    ),
    sendToTv: new SendToTv(
      devices,
      new InMemoryDeviceCommandRepository(),
      presence,
      fanOut,
      push,
    ),
  })) {
    http.register(route);
  }
  const catalogItems = new InMemoryCatalogItemRepository();
  for (const route of createSyncRoutes({
    upsertPlaybackState,
    listPlaybackHistory: new ListPlaybackHistory(playback, profiles),
    listContinueWatching: new ListContinueWatching(
      playback,
      catalogItems,
      profiles,
    ),
    listFavorites: new ListFavorites(favorites, profiles),
    setFavorite,
    getProfileSettings: new GetProfileSettings(settings, profiles),
    upsertProfileSettings,
    acceptBatchedSyncEvents: new AcceptBatchedSyncEvents(
      upsertPlaybackState,
      setFavorite,
      upsertProfileSettings,
      notify,
    ),
  })) {
    http.register(route);
  }

  await http.listen(0);
  return {
    baseUrl: `http://127.0.0.1:${http.listeningPort()}`,
    db,
    redis,
    async close() {
      await http.close();
      await redis.close();
      await db.close();
    },
  };
}

function ephemeralSigningKeys(): EnvJwtSigningKeyStore {
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return new EnvJwtSigningKeyStore({
    privateKeyPem: pair.privateKey,
    publicKeyPem: pair.publicKey,
    activeKid: 'be121-ephemeral',
  });
}
