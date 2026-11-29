import type { HttpMethod } from '../../application/ports/http-server.js';

/**
 * Presentation routes that must stay aligned with `openapi/openapi.json`.
 * When adding an HTTP route, update this catalog and the OpenAPI document together.
 */
export type RouteCatalogEntry = {
  readonly method: HttpMethod;
  readonly path: string;
  readonly operationId: string;
};

export const ROUTE_CATALOG: readonly RouteCatalogEntry[] = [
  {
    method: 'GET',
    path: '/health',
    operationId: 'getHealth',
  },
  {
    method: 'GET',
    path: '/metrics/qoe',
    operationId: 'scrapeQoeMetrics',
  },
  {
    method: 'POST',
    path: '/api/v1/auth/register',
    operationId: 'register',
  },
  {
    method: 'POST',
    path: '/api/v1/auth/login',
    operationId: 'login',
  },
  {
    method: 'POST',
    path: '/api/v1/auth/refresh',
    operationId: 'refresh',
  },
  {
    method: 'POST',
    path: '/api/v1/auth/logout',
    operationId: 'logout',
  },
  {
    method: 'GET',
    path: '/api/v1/account/export',
    operationId: 'exportAccountData',
  },
  {
    method: 'DELETE',
    path: '/api/v1/account',
    operationId: 'deleteAccount',
  },
  {
    method: 'GET',
    path: '/api/v1/profiles',
    operationId: 'listProfiles',
  },
  {
    method: 'POST',
    path: '/api/v1/profiles',
    operationId: 'createProfile',
  },
  {
    method: 'GET',
    path: '/api/v1/profiles/{id}',
    operationId: 'getProfile',
  },
  {
    method: 'PATCH',
    path: '/api/v1/profiles/{id}',
    operationId: 'updateProfile',
  },
  {
    method: 'DELETE',
    path: '/api/v1/profiles/{id}',
    operationId: 'deleteProfile',
  },
  {
    method: 'PUT',
    path: '/api/v1/profiles/{id}/pin',
    operationId: 'setParentalPin',
  },
  {
    method: 'POST',
    path: '/api/v1/profiles/{id}/verify-pin',
    operationId: 'verifyParentalPin',
  },
  {
    method: 'PATCH',
    path: '/api/v1/profiles/{id}/restrictions',
    operationId: 'updateProfileRestrictions',
  },
  {
    method: 'GET',
    path: '/api/v1/profiles/{id}/history',
    operationId: 'listWatchHistory',
  },
  {
    method: 'POST',
    path: '/api/v1/profiles/{id}/history',
    operationId: 'recordWatchHistory',
  },
  {
    method: 'DELETE',
    path: '/api/v1/profiles/{id}/history',
    operationId: 'clearWatchHistory',
  },
  {
    method: 'GET',
    path: '/api/v1/profiles/{id}/privacy',
    operationId: 'getWatchHistoryPrivacy',
  },
  {
    method: 'PATCH',
    path: '/api/v1/profiles/{id}/privacy',
    operationId: 'updateWatchHistoryPrivacy',
  },
  {
    method: 'GET',
    path: '/api/v1/sources',
    operationId: 'listSources',
  },
  {
    method: 'POST',
    path: '/api/v1/sources',
    operationId: 'createSource',
  },
  {
    method: 'PATCH',
    path: '/api/v1/sources/{id}',
    operationId: 'updateSource',
  },
  {
    method: 'DELETE',
    path: '/api/v1/sources/{id}',
    operationId: 'deleteSource',
  },
  {
    method: 'POST',
    path: '/api/v1/sources/{id}/test',
    operationId: 'testSource',
  },
  {
    method: 'POST',
    path: '/api/v1/sources/{id}/refresh',
    operationId: 'refreshSourceCatalog',
  },
  {
    method: 'GET',
    path: '/api/v1/catalog/channels',
    operationId: 'listCatalogChannels',
  },
  {
    method: 'GET',
    path: '/api/v1/catalog/vod',
    operationId: 'listCatalogVod',
  },
  {
    method: 'GET',
    path: '/api/v1/catalog/search',
    operationId: 'searchCatalog',
  },
  {
    method: 'GET',
    path: '/api/v1/catalog/items/{id}',
    operationId: 'getCatalogItem',
  },
  {
    method: 'GET',
    path: '/api/v1/devices',
    operationId: 'listDevices',
  },
  {
    method: 'POST',
    path: '/api/v1/devices/register',
    operationId: 'registerDevice',
  },
  {
    method: 'POST',
    path: '/api/v1/devices/companion-status',
    operationId: 'notifyCompanionStatus',
  },
  {
    method: 'DELETE',
    path: '/api/v1/devices/{id}',
    operationId: 'unlinkDevice',
  },
  {
    method: 'POST',
    path: '/api/v1/devices/{id}/heartbeat',
    operationId: 'deviceHeartbeat',
  },
  {
    method: 'POST',
    path: '/api/v1/devices/{id}/send-to-tv',
    operationId: 'sendToTv',
  },
  {
    method: 'GET',
    path: '/api/v1/sync/state',
    operationId: 'getSyncState',
  },
  {
    method: 'POST',
    path: '/api/v1/sync/playback-state',
    operationId: 'upsertPlaybackState',
  },
  {
    method: 'GET',
    path: '/api/v1/sync/playback-history',
    operationId: 'listPlaybackHistory',
  },
  {
    method: 'GET',
    path: '/api/v1/sync/continue-watching',
    operationId: 'listContinueWatching',
  },
  {
    method: 'GET',
    path: '/api/v1/sync/favorites',
    operationId: 'listFavorites',
  },
  {
    method: 'POST',
    path: '/api/v1/sync/favorites',
    operationId: 'setFavorite',
  },
  {
    method: 'GET',
    path: '/api/v1/sync/settings',
    operationId: 'getProfileSettings',
  },
  {
    method: 'POST',
    path: '/api/v1/sync/settings',
    operationId: 'upsertProfileSettings',
  },
  {
    method: 'POST',
    path: '/api/v1/sync/events',
    operationId: 'acceptBatchedSyncEvents',
  },
  {
    method: 'GET',
    path: '/api/v1/diagnostics/network',
    operationId: 'networkDiagnostics',
  },
  {
    method: 'POST',
    path: '/api/v1/diagnostics/qoe',
    operationId: 'ingestQoeEvents',
  },
  {
    method: 'GET',
    path: '/realtime',
    operationId: 'realtimeHandshake',
  },
] as const;
