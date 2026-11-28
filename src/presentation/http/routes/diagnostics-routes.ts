import type { AggregateQoeMetrics } from '../../../application/diagnostics/aggregate-qoe-metrics.js';
import type { IngestQoeEvents } from '../../../application/diagnostics/ingest-qoe-events.js';
import type { HttpRoute } from '../../../application/ports/http-server.js';
import { handleScrapeQoeMetrics } from './diagnostics-qoe-metrics-route.js';
import { handleIngestQoeEvents } from './diagnostics-qoe-route.js';

export function createDiagnosticsRoutes(deps: {
  readonly ingestQoeEvents: IngestQoeEvents;
  readonly aggregateQoeMetrics: AggregateQoeMetrics;
}): readonly HttpRoute[] {
  return [
    {
      method: 'POST',
      path: '/api/v1/diagnostics/qoe',
      handler: (request) =>
        handleIngestQoeEvents(request, deps.ingestQoeEvents),
    },
    {
      method: 'GET',
      path: '/metrics/qoe',
      auth: 'public',
      handler: (request) =>
        handleScrapeQoeMetrics(request, deps.aggregateQoeMetrics),
    },
  ];
}
