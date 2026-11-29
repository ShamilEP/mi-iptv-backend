import { DomainError } from '../../../domain/shared/domain-error.js';
import type { GetCatalogItem } from '../../../application/catalog/get-catalog-item.js';
import type { ListCatalogChannels } from '../../../application/catalog/list-catalog-channels.js';
import type { ListCatalogVod } from '../../../application/catalog/list-catalog-vod.js';
import type { SearchCatalog } from '../../../application/catalog/search-catalog.js';
import type {
  HttpRequest,
  HttpResponse,
  HttpRoute,
} from '../../../application/ports/http-server.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
} as const;

export function createCatalogRoutes(deps: {
  readonly listCatalogChannels: ListCatalogChannels;
  readonly listCatalogVod: ListCatalogVod;
  readonly getCatalogItem: GetCatalogItem;
  readonly searchCatalog: SearchCatalog;
}): readonly HttpRoute[] {
  return [
    {
      method: 'GET',
      path: '/api/v1/catalog/channels',
      handler: (request) =>
        handleListChannels(request, deps.listCatalogChannels),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/vod',
      handler: (request) => handleListVod(request, deps.listCatalogVod),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/search',
      handler: (request) => handleSearch(request, deps.searchCatalog),
    },
    {
      method: 'GET',
      path: '/api/v1/catalog/items/{id}',
      handler: (request) => handleGetItem(request, deps.getCatalogItem),
    },
  ];
}

async function handleListChannels(
  request: HttpRequest,
  listCatalogChannels: ListCatalogChannels,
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
    return { statusCode: 200, headers: JSON_HEADERS, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleListVod(
  request: HttpRequest,
  listCatalogVod: ListCatalogVod,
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
    return { statusCode: 200, headers: JSON_HEADERS, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleSearch(
  request: HttpRequest,
  searchCatalog: SearchCatalog,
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
    return { statusCode: 200, headers: JSON_HEADERS, body: page };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

async function handleGetItem(
  request: HttpRequest,
  getCatalogItem: GetCatalogItem,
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
    return { statusCode: 200, headers: JSON_HEADERS, body: item };
  } catch (error: unknown) {
    return mapDomainError(error);
  }
}

function requireAccountId(request: HttpRequest): string | HttpResponse {
  if (request.accountId === undefined || request.accountId === null) {
    return {
      statusCode: 401,
      headers: JSON_HEADERS,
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
      headers: JSON_HEADERS,
      body: { error: error.message, code: error.code },
    };
  }
  throw error;
}
