import type { GetNetworkDiagnostics } from '../../../application/diagnostics/get-network-diagnostics.js';
import type {
  HttpRequest,
  HttpResponse,
} from '../../../application/ports/http-server.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
} as const;

/**
 * GET /api/v1/diagnostics/network (BE-092).
 * JWT via the gateway. Body is only the server clock so the client can time the round trip.
 */
export function handleNetworkDiagnostics(
  request: HttpRequest,
  getNetworkDiagnostics: GetNetworkDiagnostics,
): HttpResponse {
  if (
    request.accountId === undefined ||
    request.accountId === null ||
    request.accountId.trim() === ''
  ) {
    return {
      statusCode: 401,
      headers: JSON_HEADERS,
      body: {
        error: 'Bearer access token required',
        code: 'AUTH_ACCESS_INVALID',
      },
    };
  }

  return {
    statusCode: 200,
    headers: JSON_HEADERS,
    body: getNetworkDiagnostics.execute(),
  };
}
