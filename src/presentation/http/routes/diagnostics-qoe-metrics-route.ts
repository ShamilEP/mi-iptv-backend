import type { AggregateQoeMetrics } from '../../../application/diagnostics/aggregate-qoe-metrics.js';
import type {
  HttpRequest,
  HttpResponse,
} from '../../../application/ports/http-server.js';
import { DomainError } from '../../../domain/shared/domain-error.js';
import {
  QOE_PROMETHEUS_CONTENT_TYPE,
  formatQoePrometheus,
} from '../qoe-prometheus-text.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
} as const;

/**
 * GET /metrics/qoe (BE-091).
 * Public scrape for Grafana/Prometheus. Body is aggregate gauges only.
 */
export async function handleScrapeQoeMetrics(
  request: HttpRequest,
  aggregateQoeMetrics: AggregateQoeMetrics,
): Promise<HttpResponse> {
  const windowHours = parseWindowHours(request.query?.windowHours);
  if (typeof windowHours !== 'number' && windowHours !== undefined) {
    return windowHours;
  }

  try {
    const snapshot = await aggregateQoeMetrics.execute(
      windowHours === undefined ? {} : { windowHours },
    );
    return {
      statusCode: 200,
      headers: { 'content-type': QOE_PROMETHEUS_CONTENT_TYPE },
      body: formatQoePrometheus(snapshot),
    };
  } catch (error: unknown) {
    if (error instanceof DomainError) {
      return {
        statusCode: 400,
        headers: JSON_HEADERS,
        body: { error: error.message, code: error.code },
      };
    }
    throw error;
  }
}

function parseWindowHours(
  raw: string | undefined,
): number | undefined | HttpResponse {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  if (!/^\d+$/.test(raw.trim())) {
    return {
      statusCode: 400,
      headers: JSON_HEADERS,
      body: {
        error: 'windowHours must be an integer from 1 to 168',
        code: 'QOE_WINDOW_INVALID',
      },
    };
  }
  return Number(raw);
}
