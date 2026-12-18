import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { DeleteAccount } from './application/account/delete-account.js';
import { ExportAccountData } from './application/account/export-account-data.js';
import { IssueAuthTokenPair } from './application/auth/issue-auth-token-pair.js';
import { LoginAccount } from './application/auth/login-account.js';
import { LoginBruteForceGuard } from './application/auth/login-brute-force-guard.js';
import { LogoutAccount } from './application/auth/logout-account.js';
import { RefreshAuthSession } from './application/auth/refresh-auth-session.js';
import { RegisterAbuseGuard } from './application/auth/register-abuse-guard.js';
import { RegisterAccount } from './application/auth/register-account.js';
import { ClearWatchHistory } from './application/history/clear-watch-history.js';
import { ListWatchHistory } from './application/history/list-watch-history.js';
import { RecordWatchHistory } from './application/history/record-watch-history.js';
import {
  GetWatchHistoryPrivacy,
  UpdateWatchHistoryPrivacy,
} from './application/history/update-watch-history-privacy.js';
import { CreateDefaultProfile } from './application/profiles/create-default-profile.js';
import { CreateProfile } from './application/profiles/create-profile.js';
import { DeleteProfile } from './application/profiles/delete-profile.js';
import { GetProfile } from './application/profiles/get-profile.js';
import { ListProfiles } from './application/profiles/list-profiles.js';
import { ParentalPinThrottle } from './application/profiles/parental-pin-throttle.js';
import { SetParentalPin } from './application/profiles/set-parental-pin.js';
import { UpdateProfile } from './application/profiles/update-profile.js';
import { UpdateProfileRestrictions } from './application/profiles/update-profile-restrictions.js';
import { VerifyParentalPin } from './application/profiles/verify-parental-pin.js';
import { FetchProprietaryCatalog } from './application/catalog/fetch-proprietary-catalog.js';
import { FetchXtreamCatalog } from './application/catalog/fetch-xtream-catalog.js';
import { GetCatalogItem } from './application/catalog/get-catalog-item.js';
import { ListCatalogChannels } from './application/catalog/list-catalog-channels.js';
import { ListCatalogVod } from './application/catalog/list-catalog-vod.js';
import { NormalizeCanonicalCatalog } from './application/catalog/normalize-canonical-catalog.js';
import { SearchCatalog } from './application/catalog/search-catalog.js';
import { DEFAULT_PROPRIETARY_CATALOG_FETCH_LIMITS } from './application/catalog/proprietary-catalog-limits.js';
import { ParseM3uPlaylist } from './application/catalog/parse-m3u-playlist.js';
import { ParseXmltvGuide } from './application/catalog/parse-xmltv-guide.js';
import { RefreshDueSourceCatalogs } from './application/catalog/refresh-due-source-catalogs.js';
import { RefreshSourceCatalog } from './application/catalog/refresh-source-catalog.js';
import { loadSourceCatalogIngestLimits } from './application/sources/source-catalog-ingest-limits.js';
import { DeviceHeartbeat } from './application/devices/device-heartbeat.js';
import { FlushPendingDeviceCommands } from './application/devices/flush-pending-device-commands.js';
import { AnnounceDevicePresence } from './application/devices/announce-device-presence.js';
import { ListDevices } from './application/devices/list-devices.js';
import { NotifyCompanionStatusFallback } from './application/devices/notify-companion-status-fallback.js';
import { RegisterDevice } from './application/devices/register-device.js';
import { SendToTv } from './application/devices/send-to-tv.js';
import { UnlinkDevice } from './application/devices/unlink-device.js';
import { AssertAccessTokenActive } from './application/auth/assert-access-token-active.js';
import { ApiRateLimitGuard } from './application/gateway/api-rate-limit-guard.js';
import { GetHealthStatus } from './application/health/get-health-status.js';
import type { JwtSigningKeyStore } from './application/ports/jwt-signing-key-store.js';
import { AuthenticateRealtimeHandshake } from './application/realtime/authenticate-realtime-handshake.js';
import { FanOutDeviceCommand } from './application/realtime/fan-out-device-command.js';
import { RemoteCommandRateLimitGuard } from './application/realtime/remote-command-rate-limit-guard.js';
import { RemoteCommandReplayGuard } from './application/realtime/remote-command-replay-guard.js';
import { RouteRemoteCommand } from './application/realtime/route-remote-command.js';
import { RouteRemoteCommandAck } from './application/realtime/route-remote-command-ack.js';
import { CreateSource } from './application/sources/create-source.js';
import { DeleteSource } from './application/sources/delete-source.js';
import { FetchSourceUrlSafely } from './application/sources/fetch-source-url-safely.js';
import { ListSources } from './application/sources/list-sources.js';
import { TestSource } from './application/sources/test-source.js';
import { UpdateSource } from './application/sources/update-source.js';
import { ValidateSourceUrl } from './application/sources/validate-source-url.js';
import { AcceptBatchedSyncEvents } from './application/sync/accept-batched-sync-events.js';
import { GetProfileSettings } from './application/sync/get-profile-settings.js';
import { GetSyncState } from './application/sync/get-sync-state.js';
import { ListFavorites } from './application/sync/list-favorites.js';
import { ListContinueWatching } from './application/sync/list-continue-watching.js';
import { ListPlaybackHistory } from './application/sync/list-playback-history.js';
import { NotifySyncStateChanged } from './application/sync/notify-sync-state-changed.js';
import { SetFavorite } from './application/sync/set-favorite.js';
import { UpsertPlaybackState } from './application/sync/upsert-playback-state.js';
import { UpsertProfileSettings } from './application/sync/upsert-profile-settings.js';
import { loadApiGatewayConfig } from './config/api-gateway.js';
import { loadConfig, loadInjectedSecrets } from './config/env.js';
import { loadJwtTokenTtlConfig } from './config/jwt-tokens.js';
import { loadM3uParserLimits } from './config/m3u-parser.js';
import { loadXmltvParserLimits } from './config/xmltv-parser.js';
import { loadPasswordHashParams } from './config/password-hashing.js';
import { loadRealtimeGatewayConfig } from './config/realtime.js';
import { loadTlsEnforcementConfig } from './config/tls.js';
import { loadSourceCircuitBreakerLimits } from './config/source-circuit-breaker.js';
import { loadSourceHttpGuardConfig } from './config/source-http-guard.js';
import { createIoredisRedisClientFromUrl } from './infrastructure/cache/ioredis-redis-client.js';
import { InMemoryRedisClient } from './infrastructure/cache/in-memory-redis-client.js';
import { RedisAccessTokenDenyList } from './infrastructure/cache/redis-access-token-deny-list.js';
import { RedisCatalogCache } from './infrastructure/cache/redis-catalog-cache.js';
import { loadCatalogCacheLimits } from './application/catalog/catalog-cache-limits.js';
import { HttpProprietaryCatalogClient } from './infrastructure/catalog/http-proprietary-catalog-client.js';
import { HttpXtreamCodesClient } from './infrastructure/catalog/http-xtream-codes-client.js';
import { IsolatedM3uPlaylistParser } from './infrastructure/catalog/isolated-m3u-playlist-parser.js';
import { IsolatedXmltvGuideParser } from './infrastructure/catalog/isolated-xmltv-guide-parser.js';
import { Argon2PasswordHasher } from './infrastructure/crypto/argon2-password-hasher.js';
import {
  Aes256GcmSourceCredentialCipher,
  decodeSourceCredentialsDataKey,
} from './infrastructure/crypto/aes256-gcm-source-credential-cipher.js';
import { NodeRs256AccessTokenService } from './infrastructure/crypto/node-rs256-access-token-service.js';
import { OpaqueRefreshTokenService } from './infrastructure/crypto/opaque-refresh-token-service.js';
import { CircuitBreakingSourceHttpClient } from './infrastructure/http/circuit-breaking-source-http-client.js';
import { NodeSourceHttpClient } from './infrastructure/http/node-source-http-client.js';
import { InMemorySourceCircuitBreaker } from './infrastructure/resilience/in-memory-source-circuit-breaker.js';
import { JsonConsoleLogger } from './infrastructure/logging/json-console-logger.js';
import { NodeDnsResolver } from './infrastructure/net/node-dns-resolver.js';
import { InMemoryAccountRepository } from './infrastructure/persistence/in-memory-account-repository.js';
import { InMemoryAccountSyncClock } from './infrastructure/persistence/in-memory-account-sync-clock.js';
import { InMemoryCatalogChannelRepository } from './infrastructure/persistence/in-memory-catalog-channel-repository.js';
import { InMemoryCatalogItemRepository } from './infrastructure/persistence/in-memory-catalog-item-repository.js';
import { InMemoryDeviceCommandRepository } from './infrastructure/persistence/in-memory-device-command-repository.js';
import { InMemoryDeviceRepository } from './infrastructure/persistence/in-memory-device-repository.js';
import { InMemoryFavoriteSyncRepository } from './infrastructure/persistence/in-memory-favorite-sync-repository.js';
import { InMemoryPlaybackSyncRepository } from './infrastructure/persistence/in-memory-playback-sync-repository.js';
import { InMemoryProfileRepository } from './infrastructure/persistence/in-memory-profile-repository.js';
import { InMemorySyncLogRepository } from './infrastructure/persistence/in-memory-sync-log-repository.js';
import { InMemoryRefreshTokenRepository } from './infrastructure/persistence/in-memory-refresh-token-repository.js';
import { InMemorySourceRepository } from './infrastructure/persistence/in-memory-source-repository.js';
import { InMemorySettingsSyncRepository } from './infrastructure/persistence/in-memory-settings-sync-repository.js';
import { InMemoryWatchHistoryRepository } from './infrastructure/persistence/in-memory-watch-history-repository.js';
import { IntervalSourceCatalogRefreshScheduler } from './infrastructure/jobs/interval-source-catalog-refresh-scheduler.js';
import { InMemoryPushNotifier } from './infrastructure/push/in-memory-push-notifier.js';
import { InMemoryDeviceSocketPresence } from './infrastructure/realtime/in-memory-device-socket-presence.js';
import { InMemoryRealtimeSessionStore } from './infrastructure/realtime/in-memory-realtime-session-store.js';
import { RedisDeviceSocketPresence } from './infrastructure/realtime/redis-device-socket-presence.js';
import { RedisRealtimeDeviceBus } from './infrastructure/realtime/redis-realtime-device-bus.js';
import { RedisRemoteCommandPendingStore } from './infrastructure/realtime/redis-remote-command-pending-store.js';
import { EnvJwtSigningKeyStore } from './infrastructure/secrets/env-jwt-signing-key-store.js';
import { EnvSecretStore } from './infrastructure/secrets/env-secret-store.js';
import { StaticCredentialEncryptionKeyCatalog } from './infrastructure/secrets/static-credential-encryption-key-catalog.js';
import { StaticKmsKeyResolver } from './infrastructure/secrets/static-kms-key-resolver.js';
import { createApiGateway } from './presentation/http/gateway/api-gateway.js';
import { NodeHttpServer } from './presentation/http/node-http-server.js';
import {
  buildActiveWebsocketConnectionsEmf,
  resolveWebsocketMetricDimensions,
} from './infrastructure/observability/cloudwatch-emf.js';
import { NodeRealtimeGateway } from './presentation/realtime/node-realtime-gateway.js';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { createAccountRoutes } from './presentation/http/routes/account-routes.js';
import { createAuthRoutes } from './presentation/http/routes/auth-routes.js';
import { createCatalogRoutes } from './presentation/http/routes/catalog-routes.js';
import { AggregateQoeMetrics } from './application/diagnostics/aggregate-qoe-metrics.js';
import { GetNetworkDiagnostics } from './application/diagnostics/get-network-diagnostics.js';
import { IngestQoeEvents } from './application/diagnostics/ingest-qoe-events.js';
import { InMemoryQoeEventRepository } from './infrastructure/persistence/in-memory-qoe-event-repository.js';
import { InMemoryTelemetryConsentRepository } from './infrastructure/persistence/in-memory-telemetry-consent-repository.js';
import { createDevicesRoutes } from './presentation/http/routes/devices-routes.js';
import { createDiagnosticsRoutes } from './presentation/http/routes/diagnostics-routes.js';
import { createHealthRoute } from './presentation/http/routes/health-route.js';
import { createProfilesHistoryRoutes } from './presentation/http/routes/profiles-history-routes.js';
import { createProfilesParentalRoutes } from './presentation/http/routes/profiles-parental-routes.js';
import { createProfilesRoutes } from './presentation/http/routes/profiles-routes.js';
import { createSourcesRoutes } from './presentation/http/routes/sources-routes.js';
import { createSyncRoutes } from './presentation/http/routes/sync-routes.js';

async function bootstrap(): Promise<void> {
  const logger = new JsonConsoleLogger();
  const kmsKeyResolver = new StaticKmsKeyResolver();
  const secretStore = new EnvSecretStore();
  const credentialKeyCatalog = new StaticCredentialEncryptionKeyCatalog();
  const config = loadConfig(process.env, kmsKeyResolver);
  const passwordHashParams = loadPasswordHashParams(process.env);
  // Wired for auth use cases (BE-020+); plaintext passwords never logged.
  const passwordHasher = new Argon2PasswordHasher(passwordHashParams);
  const credentialKmsKey = credentialKeyCatalog.get(config.appEnv);
  const jwtTtl = loadJwtTokenTtlConfig(process.env);

  // Secrets from secret manager port (INF-013). Values are never logged.
  const secrets = await loadInjectedSecrets(config.appEnv, secretStore);
  const secretsLoaded = {
    databaseUrl: Boolean(secrets.databaseUrl),
    redisUrl: Boolean(secrets.redisUrl),
    redisCacheUrl: Boolean(secrets.redisCacheUrl),
    jwtPrivateKey: Boolean(secrets.jwtPrivateKey),
    jwtPublicKey: Boolean(secrets.jwtPublicKey),
    sourceCredentialsDataKey: Boolean(secrets.sourceCredentialsDataKey),
  };

  // BE-023: RS256 access JWT + opaque device-bound refresh (ADR-004).
  const jwtSigningKeys = resolveJwtSigningKeyStore(
    config.appEnv,
    secrets.jwtPrivateKey,
    secrets.jwtPublicKey,
    process.env,
  );
  const accessTokenService = new NodeRs256AccessTokenService(
    jwtSigningKeys,
    jwtTtl,
  );
  const refreshTokenService = new OpaqueRefreshTokenService(jwtTtl);
  const issueAuthTokenPair = new IssueAuthTokenPair(
    accessTokenService,
    refreshTokenService,
  );

  // Session Redis: deny-list + login rate limits (in-memory when REDIS_URL unset).
  const sessionRedis =
    createIoredisRedisClientFromUrl(secrets.redisUrl) ??
    new InMemoryRedisClient();

  // BE-053 / INF-022: catalog cache Redis (separate URL; in-memory when unset).
  const catalogCacheLimits = loadCatalogCacheLimits(process.env);
  const cacheRedis =
    createIoredisRedisClientFromUrl(secrets.redisCacheUrl) ??
    new InMemoryRedisClient();
  const catalogCache = new RedisCatalogCache(cacheRedis);

  // BE-020/BE-022/BE-028: register + login with device-bound session.
  const accountRepository = new InMemoryAccountRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const profileRepository = new InMemoryProfileRepository();
  const createDefaultProfile = new CreateDefaultProfile(profileRepository);
  const loginBruteForceGuard = new LoginBruteForceGuard(sessionRedis, logger);
  const registerAbuseGuard = new RegisterAbuseGuard(sessionRedis, logger);
  const registerAccount = new RegisterAccount(
    accountRepository,
    passwordHasher,
    issueAuthTokenPair,
    refreshTokenRepository,
    createDefaultProfile,
    registerAbuseGuard,
  );
  const loginAccount = new LoginAccount(
    accountRepository,
    passwordHasher,
    issueAuthTokenPair,
    refreshTokenRepository,
    loginBruteForceGuard,
  );
  const refreshAuthSession = new RefreshAuthSession(
    accountRepository,
    refreshTokenService,
    refreshTokenRepository,
    issueAuthTokenPair,
  );

  // BE-025: logout + Redis access-token deny-list.
  const accessTokenDenyList = new RedisAccessTokenDenyList(sessionRedis);
  const assertAccessTokenActive = new AssertAccessTokenActive(
    accessTokenService,
    accessTokenDenyList,
  );
  const logoutAccount = new LogoutAccount(
    accessTokenService,
    accessTokenDenyList,
    refreshTokenRepository,
    jwtTtl.accessTokenTtlSeconds,
  );

  // BE-006 / BE-008: API Gateway hooks (JWT, validation, global rate limit).
  const apiGatewayConfig = loadApiGatewayConfig(process.env);
  const apiRateLimitGuard = new ApiRateLimitGuard(
    sessionRedis,
    apiGatewayConfig.rateLimitMaxRequests,
    apiGatewayConfig.rateLimitAnonymousMaxRequests,
    apiGatewayConfig.rateLimitWindowSeconds,
  );
  const apiGateway = createApiGateway({
    assertAccessTokenActive,
    apiRateLimitGuard,
    maxJsonBodyBytes: apiGatewayConfig.maxJsonBodyBytes,
  });

  // BE-042/SEC-030: AES-256-GCM with KMS-managed DEK. Fail closed outside dev.
  const sourceCredentialCipher = new Aes256GcmSourceCredentialCipher(
    resolveSourceCredentialsDataKey(
      config.appEnv,
      secrets.sourceCredentialsDataKey,
    ),
    credentialKmsKey.keyId,
  );

  // BE-062: shared per-account change_seq / tombstone_floor for delta pull.
  const accountSyncClock = new InMemoryAccountSyncClock();

  const sourceRepository = new InMemorySourceRepository();
  const catalogIngestLimits = loadSourceCatalogIngestLimits(process.env);
  const listSources = new ListSources(
    sourceRepository,
    catalogIngestLimits.staleAfterMs,
  );
  // BE-050: merged channel index (ingest/refresh writes land here in BE-049).
  const catalogChannelRepository = new InMemoryCatalogChannelRepository();
  // BE-051: VOD home rows + content detail index.
  const catalogItemRepository = new InMemoryCatalogItemRepository();
  // BE-053: Redis TTL cache + optional artwork CDN rewrite on catalog reads.
  const listCatalogChannels = new ListCatalogChannels(
    catalogChannelRepository,
    catalogCache,
    catalogCacheLimits.ttlSeconds,
    catalogCacheLimits.artworkCdn,
  );
  const listCatalogVod = new ListCatalogVod(
    catalogItemRepository,
    catalogCache,
    catalogCacheLimits.ttlSeconds,
    catalogCacheLimits.artworkCdn,
  );
  const getCatalogItem = new GetCatalogItem(
    catalogItemRepository,
    catalogCache,
    catalogCacheLimits.ttlSeconds,
    catalogCacheLimits.artworkCdn,
  );
  // BE-052: catalog search across channels + VOD (exact + prefix).
  const searchCatalog = new SearchCatalog(
    catalogChannelRepository,
    catalogItemRepository,
    catalogCache,
    catalogCacheLimits.ttlSeconds,
    catalogCacheLimits.artworkCdn,
  );
  const normalizeCanonicalCatalog = new NormalizeCanonicalCatalog();
  // BE-041 / SEC-033: SSRF-safe source URL validation on create/update + fetch.
  const sourceHttpGuard = loadSourceHttpGuardConfig(process.env);
  // BE-056: per-hostname circuit breaker + existing hop timeouts for M3U/Xtream/proprietary.
  const sourceCircuitLimits = loadSourceCircuitBreakerLimits(process.env);
  const sourceCircuitBreaker = new InMemorySourceCircuitBreaker(
    sourceCircuitLimits,
  );
  const validateSourceUrl = new ValidateSourceUrl(new NodeDnsResolver());
  const sourceHttpClient = new CircuitBreakingSourceHttpClient(
    new NodeSourceHttpClient(),
    sourceCircuitBreaker,
  );
  const fetchSourceUrlSafely = new FetchSourceUrlSafely(
    validateSourceUrl,
    sourceHttpClient,
    sourceHttpGuard,
  );

  // BE-044: isolated streaming M3U parser (ingest / source test).
  const m3uParserLimits = loadM3uParserLimits(process.env);
  const parseM3uPlaylist = new ParseM3uPlaylist(
    new IsolatedM3uPlaylistParser(m3uParserLimits),
    m3uParserLimits,
  );

  // SEC-032: isolated streaming XMLTV parser (EPG sandbox + resource caps).
  const xmltvParserLimits = loadXmltvParserLimits(process.env);
  const parseXmltvGuide = new ParseXmltvGuide(
    new IsolatedXmltvGuideParser(xmltvParserLimits),
    xmltvParserLimits,
  );

  // BE-045: Xtream Codes player_api adapter (SSRF-safe fetch).
  const xtreamClient = new HttpXtreamCodesClient(fetchSourceUrlSafely);
  const fetchXtreamCatalog = new FetchXtreamCatalog(xtreamClient);

  // BE-046: proprietary catalog provider client (frozen mock contract, PRD-002).
  const proprietaryCatalogClient = new HttpProprietaryCatalogClient(
    validateSourceUrl,
    sourceHttpClient,
    {
      timeoutMs: sourceHttpGuard.timeoutMs,
      maxResponseBytes: sourceHttpGuard.maxResponseBytes,
      pageSize: DEFAULT_PROPRIETARY_CATALOG_FETCH_LIMITS.pageSize,
      maxPages: DEFAULT_PROPRIETARY_CATALOG_FETCH_LIMITS.maxPages,
    },
  );
  const fetchProprietaryCatalog = new FetchProprietaryCatalog(
    proprietaryCatalogClient,
  );

  // BE-043: source connectivity test with classified reasons.
  const testSource = new TestSource(
    sourceRepository,
    sourceCredentialCipher,
    fetchSourceUrlSafely,
    parseM3uPlaylist,
    xtreamClient,
    sourceHttpGuard.timeoutMs,
  );

  // BE-075 / BE-076 / BE-081: devices + live presence + push fallback.
  const deviceRepository = new InMemoryDeviceRepository();
  const deviceCommandRepository = new InMemoryDeviceCommandRepository();
  // BE-077: Redis presence when REDIS_URL set; otherwise in-memory.
  const deviceSocketPresence = secrets.redisUrl
    ? new RedisDeviceSocketPresence(sessionRedis)
    : new InMemoryDeviceSocketPresence();
  const listDevices = new ListDevices(deviceRepository, deviceSocketPresence);
  const registerDevice = new RegisterDevice(
    deviceRepository,
    deviceSocketPresence,
  );
  const unlinkDevice = new UnlinkDevice(deviceRepository);
  const deviceHeartbeat = new DeviceHeartbeat(
    deviceRepository,
    deviceSocketPresence,
  );
  const pushNotifier = new InMemoryPushNotifier();
  const notifyCompanionStatusFallback = new NotifyCompanionStatusFallback(
    deviceRepository,
    deviceSocketPresence,
    pushNotifier,
  );

  // BE-077 / BE-078: authenticated WSS + Redis Pub/Sub fan-out on session Redis
  // (`dev:{deviceId}`). InMemoryRedisClient when REDIS_URL unset.
  // SEC-020: HSTS + WSS-only when ENFORCE_TLS (default on for qa/prod).
  const tlsConfig = loadTlsEnforcementConfig(process.env, config.appEnv);
  const realtimeConfig = loadRealtimeGatewayConfig(process.env);
  const authenticateRealtimeHandshake = new AuthenticateRealtimeHandshake(
    assertAccessTokenActive,
  );
  const realtimeDeviceBus = new RedisRealtimeDeviceBus(sessionRedis);
  const fanOutDeviceCommand = new FanOutDeviceCommand(realtimeDeviceBus);
  const flushPendingDeviceCommands = new FlushPendingDeviceCommands(
    deviceCommandRepository,
    fanOutDeviceCommand,
  );
  // BE-076: announce online/offline to peers (+ companion push when TV changes).
  const announceDevicePresence = new AnnounceDevicePresence(
    deviceRepository,
    fanOutDeviceCommand,
    notifyCompanionStatusFallback,
  );
  // BE-080: send-to-TV (queue + live fan-out + push wake).
  const sendToTv = new SendToTv(
    deviceRepository,
    deviceCommandRepository,
    deviceSocketPresence,
    fanOutDeviceCommand,
    pushNotifier,
  );
  // BE-079 / SEC-035: validate + freshness/replay + rate-limit + AuthZ + ack routing.
  // Pending / seen / rate keys on session Redis so controls work across BFF nodes.
  const remoteCommandPendingStore = new RedisRemoteCommandPendingStore(
    sessionRedis,
  );
  const remoteCommandRateLimitGuard = new RemoteCommandRateLimitGuard(
    sessionRedis,
  );
  const remoteCommandReplayGuard = new RemoteCommandReplayGuard(sessionRedis);
  const routeRemoteCommand = new RouteRemoteCommand(
    deviceRepository,
    fanOutDeviceCommand,
    remoteCommandRateLimitGuard,
    remoteCommandPendingStore,
    remoteCommandReplayGuard,
  );
  const routeRemoteCommandAck = new RouteRemoteCommandAck(
    remoteCommandPendingStore,
    fanOutDeviceCommand,
  );
  const realtimeSessionStore = new InMemoryRealtimeSessionStore();
  const realtimeGateway = new NodeRealtimeGateway({
    authenticate: authenticateRealtimeHandshake,
    presence: deviceSocketPresence,
    bus: realtimeDeviceBus,
    sessions: realtimeSessionStore,
    config: realtimeConfig,
    tls: tlsConfig,
    flushPendingCommands: flushPendingDeviceCommands,
    announcePresence: announceDevicePresence,
    routeRemoteCommand,
    routeRemoteCommandAck,
    logger,
  });

  // BE-068: wake peer sockets so they pull GET /sync/state after a delta.
  const notifySyncStateChanged = new NotifySyncStateChanged(
    deviceRepository,
    fanOutDeviceCommand,
  );
  const createSource = new CreateSource(
    sourceRepository,
    sourceCredentialCipher,
    accountSyncClock,
    validateSourceUrl,
    notifySyncStateChanged,
  );
  const updateSource = new UpdateSource(
    sourceRepository,
    sourceCredentialCipher,
    accountSyncClock,
    validateSourceUrl,
    notifySyncStateChanged,
  );
  const deleteSource = new DeleteSource(
    sourceRepository,
    accountSyncClock,
    notifySyncStateChanged,
  );

  // BE-049: on-demand + scheduled catalog refresh with change detection.
  const refreshSourceCatalog = new RefreshSourceCatalog(
    sourceRepository,
    sourceCredentialCipher,
    fetchSourceUrlSafely,
    parseM3uPlaylist,
    fetchXtreamCatalog,
    normalizeCanonicalCatalog,
    catalogChannelRepository,
    catalogItemRepository,
    accountSyncClock,
    sourceHttpGuard.timeoutMs,
    catalogIngestLimits.staleAfterMs,
    notifySyncStateChanged,
    catalogCache,
  );
  const refreshDueSourceCatalogs = new RefreshDueSourceCatalogs(
    sourceRepository,
    refreshSourceCatalog,
  );
  const catalogRefreshScheduler = new IntervalSourceCatalogRefreshScheduler(
    refreshDueSourceCatalogs,
    catalogIngestLimits.schedulerIntervalMs,
    catalogIngestLimits.intervalMs,
    catalogIngestLimits.batchLimit,
  );
  catalogRefreshScheduler.start();

  // BE-061/BE-063/BE-065: sync writes + shared SyncLog (in-memory until Postgres).
  const syncLogRepository = new InMemorySyncLogRepository();
  const playbackSyncRepository = new InMemoryPlaybackSyncRepository(
    syncLogRepository,
    accountSyncClock,
  );
  const upsertPlaybackState = new UpsertPlaybackState(
    playbackSyncRepository,
    profileRepository,
    notifySyncStateChanged,
  );
  const favoriteSyncRepository = new InMemoryFavoriteSyncRepository(
    syncLogRepository,
    accountSyncClock,
  );
  const listFavorites = new ListFavorites(
    favoriteSyncRepository,
    profileRepository,
  );
  const setFavorite = new SetFavorite(
    favoriteSyncRepository,
    profileRepository,
    notifySyncStateChanged,
  );
  const listPlaybackHistory = new ListPlaybackHistory(
    playbackSyncRepository,
    profileRepository,
  );
  // BE-066: Home Continue Watching (filtered progress + catalog metadata).
  const listContinueWatching = new ListContinueWatching(
    playbackSyncRepository,
    catalogItemRepository,
    profileRepository,
  );

  // BE-106: syncable profile settings (same LWW rules as favorites).
  const settingsSyncRepository = new InMemorySettingsSyncRepository(
    syncLogRepository,
  );
  const getProfileSettings = new GetProfileSettings(
    settingsSyncRepository,
    profileRepository,
  );
  const upsertProfileSettings = new UpsertProfileSettings(
    settingsSyncRepository,
    profileRepository,
  );
  const acceptBatchedSyncEvents = new AcceptBatchedSyncEvents(
    upsertPlaybackState,
    setFavorite,
    upsertProfileSettings,
    notifySyncStateChanged,
  );
  const getSyncState = new GetSyncState(
    accountSyncClock,
    playbackSyncRepository,
    favoriteSyncRepository,
    sourceRepository,
  );

  // BE-105: per-profile watch history (separate from Continue Watching).
  const watchHistoryRepository = new InMemoryWatchHistoryRepository();
  const listWatchHistory = new ListWatchHistory(
    accessTokenService,
    profileRepository,
    watchHistoryRepository,
  );
  const recordWatchHistory = new RecordWatchHistory(
    accessTokenService,
    profileRepository,
    watchHistoryRepository,
  );
  const clearWatchHistory = new ClearWatchHistory(
    accessTokenService,
    profileRepository,
    watchHistoryRepository,
  );
  const getWatchHistoryPrivacy = new GetWatchHistoryPrivacy(
    accessTokenService,
    profileRepository,
  );
  const updateWatchHistoryPrivacy = new UpdateWatchHistoryPrivacy(
    accessTokenService,
    profileRepository,
  );

  // BE-013: account export + cascade delete (reuses profiles from register wiring).
  const exportAccountData = new ExportAccountData(
    accessTokenService,
    accountRepository,
    profileRepository,
    deviceRepository,
    sourceRepository,
    favoriteSyncRepository,
    playbackSyncRepository,
    watchHistoryRepository,
  );
  const deleteAccount = new DeleteAccount(
    accessTokenService,
    accessTokenDenyList,
    refreshTokenRepository,
    accountRepository,
    profileRepository,
    sourceRepository,
    deviceRepository,
    favoriteSyncRepository,
    playbackSyncRepository,
    syncLogRepository,
    watchHistoryRepository,
    settingsSyncRepository,
    jwtTtl.accessTokenTtlSeconds,
  );

  // BE-035 / BE-036: multi-profile CRUD with household limit.
  const listProfiles = new ListProfiles(accessTokenService, profileRepository);
  const getProfile = new GetProfile(accessTokenService, profileRepository);
  const createProfile = new CreateProfile(
    accessTokenService,
    profileRepository,
  );
  const updateProfile = new UpdateProfile(
    accessTokenService,
    profileRepository,
  );
  const deleteProfile = new DeleteProfile(
    accessTokenService,
    profileRepository,
    favoriteSyncRepository,
    playbackSyncRepository,
    watchHistoryRepository,
    settingsSyncRepository,
  );
  const parentalPinThrottle = new ParentalPinThrottle(sessionRedis, logger);
  const setParentalPin = new SetParentalPin(
    accessTokenService,
    profileRepository,
    passwordHasher,
  );
  const verifyParentalPin = new VerifyParentalPin(
    accessTokenService,
    profileRepository,
    passwordHasher,
    parentalPinThrottle,
  );
  const updateProfileRestrictions = new UpdateProfileRestrictions(
    accessTokenService,
    profileRepository,
  );

  const getHealthStatus = new GetHealthStatus();
  const httpServer = new NodeHttpServer(logger, apiGateway, tlsConfig);
  httpServer.setUpgradeHandler((request, socket, head) => {
    realtimeGateway.handleUpgrade(
      request as IncomingMessage,
      socket as Duplex,
      head as Buffer,
    );
  });

  httpServer.register(createHealthRoute(getHealthStatus));
  for (const route of createAuthRoutes({
    registerAccount,
    loginAccount,
    refreshAuthSession,
    logoutAccount,
  })) {
    httpServer.register(route);
  }
  for (const route of createAccountRoutes({
    exportAccountData,
    deleteAccount,
  })) {
    httpServer.register(route);
  }
  for (const route of createProfilesRoutes({
    listProfiles,
    getProfile,
    createProfile,
    updateProfile,
    deleteProfile,
  })) {
    httpServer.register(route);
  }
  for (const route of createProfilesParentalRoutes({
    setParentalPin,
    verifyParentalPin,
    updateProfileRestrictions,
  })) {
    httpServer.register(route);
  }
  for (const route of createProfilesHistoryRoutes({
    listWatchHistory,
    recordWatchHistory,
    clearWatchHistory,
    getWatchHistoryPrivacy,
    updateWatchHistoryPrivacy,
  })) {
    httpServer.register(route);
  }
  for (const route of createSourcesRoutes({
    listSources,
    createSource,
    updateSource,
    deleteSource,
    testSource,
    refreshSourceCatalog,
  })) {
    httpServer.register(route);
  }
  for (const route of createCatalogRoutes({
    listCatalogChannels,
    listCatalogVod,
    getCatalogItem,
    searchCatalog,
    catalogCacheTtlSeconds: catalogCacheLimits.ttlSeconds,
  })) {
    httpServer.register(route);
  }
  for (const route of createDevicesRoutes({
    listDevices,
    registerDevice,
    unlinkDevice,
    deviceHeartbeat,
    notifyCompanionStatusFallback,
    sendToTv,
  })) {
    httpServer.register(route);
  }
  for (const route of createSyncRoutes({
    upsertPlaybackState,
    listPlaybackHistory,
    listContinueWatching,
    listFavorites,
    setFavorite,
    getProfileSettings,
    upsertProfileSettings,
    acceptBatchedSyncEvents,
    getSyncState,
    syncClock: accountSyncClock,
  })) {
    httpServer.register(route);
  }

  // BE-090/091: anonymous QoE ingest + dashboard aggregates (in-memory).
  // BE-092: latency probe for the client diagnostics screen (no persistence).
  const qoeEventRepository = new InMemoryQoeEventRepository();
  const telemetryConsent = new InMemoryTelemetryConsentRepository();
  const ingestQoeEvents = new IngestQoeEvents(
    qoeEventRepository,
    telemetryConsent,
  );
  const aggregateQoeMetrics = new AggregateQoeMetrics(qoeEventRepository);
  const getNetworkDiagnostics = new GetNetworkDiagnostics();
  for (const route of createDiagnosticsRoutes({
    ingestQoeEvents,
    aggregateQoeMetrics,
    getNetworkDiagnostics,
  })) {
    httpServer.register(route);
  }

  await httpServer.listen(config.port);

  // INF-012: emit ActiveWebSocketConnections EMF when running under ECS (autoscaling).
  const websocketMetricDims = resolveWebsocketMetricDimensions(process.env);
  let websocketMetricTimer: ReturnType<typeof setInterval> | undefined;
  if (websocketMetricDims !== null) {
    const publishWebsocketMetric = (): void => {
      process.stdout.write(
        `${buildActiveWebsocketConnectionsEmf({
          environment: websocketMetricDims.environment,
          clusterName: websocketMetricDims.clusterName,
          serviceName: websocketMetricDims.serviceName,
          activeConnections: realtimeGateway.activeConnectionCount(),
        })}\n`,
      );
    };
    publishWebsocketMetric();
    websocketMetricTimer = setInterval(publishWebsocketMetric, 60_000);
    websocketMetricTimer.unref();
  }

  // INF-012: graceful WebSocket drain on deploy / scale-in (ECS stopTimeout ≥ drain).
  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    if (websocketMetricTimer !== undefined) {
      clearInterval(websocketMetricTimer);
    }
    logger.info('Graceful shutdown started', {
      trace_id: null,
      account_id: null,
      signal,
      activeWebSockets: realtimeGateway.activeConnectionCount(),
    });
    try {
      await realtimeGateway.drain({ timeoutMs: 90_000 });
      await httpServer.close();
      logger.info('Graceful shutdown complete', {
        trace_id: null,
        account_id: null,
        signal,
      });
      process.exit(0);
    } catch (error: unknown) {
      logger.error('Graceful shutdown failed', {
        trace_id: null,
        account_id: null,
        signal,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });

  logger.info('Mi IPTV backend listening', {
    trace_id: null,
    account_id: null,
    port: config.port,
    appEnv: config.appEnv,
    logLevel: config.logLevel,
    kmsKeyId: config.kmsKeyId,
    sourceCredentialsKmsKeyId: credentialKmsKey.keyId,
    sourceCredentialsKeyRotationDays: credentialKmsKey.rotationIntervalDays,
    passwordHashAlgorithm: passwordHashParams.algorithm,
    passwordHashMemoryKiB: passwordHashParams.memoryKiB,
    passwordHashTimeCost: passwordHashParams.timeCost,
    passwordHashParallelism: passwordHashParams.parallelism,
    passwordHasherReady: Boolean(passwordHasher),
    jwtAccessTtlSeconds: jwtTtl.accessTokenTtlSeconds,
    jwtRefreshTtlSeconds: jwtTtl.refreshTokenTtlSeconds,
    jwtIssuer: jwtTtl.issuer,
    jwtActiveKid: jwtSigningKeys.getActiveSigningKey().kid,
    jwtSigningReady: Boolean(issueAuthTokenPair),
    authRegisterReady: Boolean(registerAccount),
    authLoginReady: Boolean(loginAccount),
    authRefreshReady: Boolean(refreshAuthSession),
    authLogoutReady: Boolean(logoutAccount),
    accountExportReady: Boolean(exportAccountData),
    accountDeleteReady: Boolean(deleteAccount),
    createDefaultProfileReady: Boolean(createDefaultProfile),
    profileEndpointsReady: Boolean(getProfile) && Boolean(updateProfile),
    loginBruteForceReady: Boolean(loginBruteForceGuard),
    registerAbuseGuardReady: Boolean(registerAbuseGuard),
    accessTokenDenyListReady: Boolean(accessTokenDenyList),
    apiGatewayReady: Boolean(apiGateway),
    apiRateLimitMaxRequests: apiGatewayConfig.rateLimitMaxRequests,
    apiRateLimitAnonymousMaxRequests:
      apiGatewayConfig.rateLimitAnonymousMaxRequests,
    apiRateLimitWindowSeconds: apiGatewayConfig.rateLimitWindowSeconds,
    apiMaxJsonBodyBytes: apiGatewayConfig.maxJsonBodyBytes,
    sessionRedisMode: secrets.redisUrl ? 'ioredis' : 'in-memory',
    catalogCacheRedisMode: secrets.redisCacheUrl ? 'ioredis' : 'in-memory',
    catalogCacheTtlSeconds: catalogCacheLimits.ttlSeconds,
    artworkCdnConfigured: Boolean(catalogCacheLimits.artworkCdn.baseUrl),
    accountPersistence: 'in-memory',
    profilePersistence: 'in-memory',
    refreshTokenPersistence: 'in-memory',
    sourceCredentialCipherReady: true,
    sourceCredentialsDataKeyInjected: secretsLoaded.sourceCredentialsDataKey,
    sourceRegistryPersistence: 'in-memory',
    catalogChannelsReady: Boolean(listCatalogChannels),
    catalogChannelPersistence: 'in-memory',
    catalogVodReady: Boolean(listCatalogVod),
    catalogItemDetailReady: Boolean(getCatalogItem),
    catalogSearchReady: Boolean(searchCatalog),
    catalogCacheReady: Boolean(catalogCache),
    catalogItemPersistence: 'in-memory',
    deviceRegistryPersistence: 'in-memory',
    companionPushFallbackReady: Boolean(notifyCompanionStatusFallback),
    playbackSyncPersistence: 'in-memory',
    playbackSyncReady: Boolean(upsertPlaybackState),
    favoriteSyncPersistence: 'in-memory',
    favoriteSyncReady: Boolean(setFavorite),
    syncBatchReady: Boolean(acceptBatchedSyncEvents),
    syncStateReady: Boolean(getSyncState),
    qoeIngestReady: Boolean(ingestQoeEvents),
    qoeIngestPersistence: 'in-memory',
    qoeAggregateReady: Boolean(aggregateQoeMetrics),
    networkDiagnosticsReady: Boolean(getNetworkDiagnostics),
    realtimeGatewayReady: Boolean(realtimeGateway),
    realtimePubSubFanOutReady: Boolean(fanOutDeviceCommand),
    sendToTvReady: Boolean(sendToTv),
    enforceTls: tlsConfig.enforceTls,
    hstsMaxAgeSeconds: tlsConfig.hstsMaxAgeSeconds,
    realtimeNodeId: realtimeConfig.nodeId,
    realtimeMaxConnectionsPerDevice: realtimeConfig.maxConnectionsPerDevice,
    realtimeMaxConnectionsPerAccount: realtimeConfig.maxConnectionsPerAccount,
    sourceCredentialsAutomaticCmkRotation:
      credentialKmsKey.automaticCmkRotation,
    sourceHttpMaxRedirects: sourceHttpGuard.maxRedirects,
    sourceHttpMaxResponseBytes: sourceHttpGuard.maxResponseBytes,
    sourceHttpTimeoutMs: sourceHttpGuard.timeoutMs,
    sourceCircuitFailureThreshold: sourceCircuitLimits.failureThreshold,
    sourceCircuitOpenMs: sourceCircuitLimits.openDurationMs,
    sourceCircuitBreakerReady: Boolean(sourceCircuitBreaker),
    sourceUrlGuardReady: Boolean(fetchSourceUrlSafely),
    m3uParserMaxBytes: m3uParserLimits.maxBytes,
    m3uParserMaxEntries: m3uParserLimits.maxEntries,
    m3uParserTimeoutMs: m3uParserLimits.timeoutMs,
    m3uParserReady: Boolean(parseM3uPlaylist),
    xmltvParserMaxBytes: xmltvParserLimits.maxBytes,
    xmltvParserTimeoutMs: xmltvParserLimits.timeoutMs,
    xmltvParserMaxOldGenMb: xmltvParserLimits.maxOldGenerationSizeMb,
    xmltvParserReady: Boolean(parseXmltvGuide),
    xtreamAdapterReady: Boolean(fetchXtreamCatalog),
    proprietaryCatalogAdapterReady: Boolean(fetchProprietaryCatalog),
    secretsLoaded,
  });
}

function resolveSourceCredentialsDataKey(
  appEnv: string,
  injected: string | undefined,
): Uint8Array {
  if (injected !== undefined && injected.trim() !== '') {
    return decodeSourceCredentialsDataKey(injected);
  }
  if (appEnv === 'dev') {
    // Sprint 0 local/in-memory only — never for qa/prod.
    return randomBytes(32);
  }
  throw new Error(
    'SOURCE_CREDENTIALS_DATA_KEY is required outside APP_ENV=dev (SEC-030)',
  );
}

function resolveJwtSigningKeyStore(
  appEnv: string,
  privateKeyPem: string | undefined,
  publicKeyPem: string | undefined,
  env: NodeJS.ProcessEnv,
): JwtSigningKeyStore {
  const activeKid = env['JWT_KEY_ID']?.trim();
  if (
    privateKeyPem !== undefined &&
    privateKeyPem.trim() !== '' &&
    publicKeyPem !== undefined &&
    publicKeyPem.trim() !== '' &&
    activeKid !== undefined &&
    activeKid.length > 0
  ) {
    return new EnvJwtSigningKeyStore({
      privateKeyPem,
      publicKeyPem,
      activeKid,
      previousPublicKeysJson: env['JWT_PREVIOUS_PUBLIC_KEYS'],
    });
  }
  if (appEnv === 'dev') {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    return new EnvJwtSigningKeyStore({
      privateKeyPem: privateKey,
      publicKeyPem: publicKey,
      activeKid:
        activeKid !== undefined && activeKid.length > 0
          ? activeKid
          : 'dev-ephemeral',
    });
  }
  throw new Error(
    'JWT_PRIVATE_KEY, JWT_PUBLIC_KEY, and JWT_KEY_ID are required outside APP_ENV=dev (BE-023)',
  );
}

bootstrap().catch((error: unknown) => {
  const logger = new JsonConsoleLogger();
  logger.error('Startup failed', {
    trace_id: null,
    account_id: null,
    errorMessage:
      error instanceof Error ? error.message : 'Unknown startup error',
  });
  process.exitCode = 1;
});
