import { DomainError } from '../../../domain/shared/domain-error.js';
import {
  ARTWORK_CDN_CACHE_CONTROL,
  catalogJsonCacheControl,
  DEFAULT_CATALOG_CACHE_TTL_SECONDS,
} from '../../../domain/catalog/catalog-cache.js';
import type { GetCatalogItem } from '../../../application/catalog/get-catalog-item.js';
import type { ListCatalogChannels } from '../../../application/catalog/list-catalog-channels.js';
import type { ListCatalogVod } from '../../../application/catalog/list-catalog-vod.js';
import type { SearchCatalog } from '../../../application/catalog/search-catalog.js';
import type {
  HttpRequest,
  HttpResponse,
  HttpRoute,
} from '../../../application/ports/http-server.js';

export function createCatalogRoutes(deps: {
  readonly listCatalogChannels: ListCatalogChannels;
  readonly listCatalogVod: ListCatalogVod;
  readonly getCatalogItem: GetCatalogItem;
  readonly searchCatalog: SearchCatalog;
  /** Private max-age for authenticated catalog JSON (BE-053). */
  readonly catalogCacheTtlSeconds?: number;
}): readonly HttpRoute[] {
  const jsonHeaders = catalogJsonHeaders(
    deps.catalogCacheTtlSeconds ?? DEFAULT_CATALOG_CACHE_TTL_SECONDS,
  );
  return [
    {
      method: 'GET',
      path: '/api/v1/catalog/channels',
      handler: (request) =>
        handleListChannels(request, deps.listCatalogChannels, jsonHeaders),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/vod',
      handler: (request) =>
        handleListVod(request, deps.listCatalogVod, jsonHeaders),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/search',
      handler: (request) =>
        handleSearch(request, deps.searchCatalog, jsonHeaders),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/items/{id}',
      handler: (request) =>
        handleGetItem(request, deps.getCatalogItem, jsonHeaders),
    },
  ];
}

function catalogJsonHeaders(
  ttlSeconds: number,
): Record<string, string> {
  return {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': catalogJsonCacheControl(ttlSeconds),
    // Surfaces INF-031 CDN object policy for clients that fetch artwork URLs.
    'x-artwork-cache-control': ARTWORK_CDN_CACHE_CONTROL,
  };
}

async function handleListChannels(
  request: HttpRequest,
  listCatalogChannels: ListCatalogChannels,
  headers: Record<string, string>,
): Promise<HttpResponse> {
  const accountId = requireAccountId(request);
  if (typeof accountId !== 'string') {
    return accountId;
  }
  try {
    const page = await listCatalogChannels.execute({
      accountId,
      group: request.query?.group,
      language: request.query?.language,
      country: request.query?.country,
      cursor: request.query?.cursor,
      limit: request.query?.limit,
    });
    return { statusCode: 200, headers, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleListVod(
  request: HttpRequest,
  listCatalogVod: ListCatalogVod,
  headers: Record<string, string>,
): Promise<HttpResponse> {
  const accountId = requireAccountId(request);
  if (typeof accountId !== 'string') {
    return accountId;
  }
  try {
    const page = await listCatalogVod.execute({
      accountId,
      type: request.query?.type,
      genre: request.query?.genre,
      sourceId: request.query?.sourceId,
      cursor: request.query?.cursor,
      limit: request.query?.limit,
    });
    return { statusCode: 200, headers, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleSearch(
  request: HttpRequest,
  searchCatalog: SearchCatalog,
  headers: Record<string, string>,
): Promise<HttpResponse> {
  const accountId = requireAccountId(request);
  if (typeof accountId !== 'string') {
    return accountId;
  }
  try {
    const page = await searchCatalog.execute({
      accountId,
      q: request.query?.q,
      cursor: request.query?.cursor,
      limit: request.query?.limit,
    });
    return { statusCode: 200, headers, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleGetItem(
  request: HttpRequest,
  getCatalogItem: GetCatalogItem,
  headers: Record<string, string>,
): Promise<HttpResponse> {
  const accountId = requireAccountId(request);
  if (typeof accountId !== 'string') {
    return accountId;
  }
  try {
    const item = await getCatalogItem.execute({
      accountId,
      contentId: request.params?.id,
    });
    return { statusCode: 200, headers, body: item };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

function requireAccountId(request: HttpRequest): string | HttpResponse {
  if (request.accountId === undefined || request.accountId === null) {
    return {
      statusCode: 401,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
      body: {
        error: 'Bearer access token required',
        code: 'AUTH_ACCESS_INVALID',
      },
    };
  }
  return request.accountId;
}

function mapDomainError(error: unknown): HttpResponse {
  if (error instanceof DomainError) {
    const statusCode =
      error.code === 'CATALOG_ACCOUNT_REQUIRED' ||
      error.code === 'AUTH_ACCESS_INVALID'
        ? 401
        : error.code === 'CATALOG_ITEM_NOT_FOUND'
          ? 404
          : 400;
    return {
      statusCode,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
      body: { error: error.message, code: error.code },
    };
  }
  throw error;
}
