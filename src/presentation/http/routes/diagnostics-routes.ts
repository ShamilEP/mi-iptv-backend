import type { AggregateQoeMetrics } from '../../../application/diagnostics/aggregate-qoe-metrics.js';
import type { GetNetworkDiagnostics } from '../../../application/diagnostics/get-network-diagnostics.js';
import type { IngestQoeEvents } from '../../../application/diagnostics/ingest-qoe-events.js';
import type { HttpRoute } from '../../../application/ports/http-server.js';
import { handleNetworkDiagnostics } from './diagnostics-network-route.js';
import { handleScrapeQoeMetrics } from './diagnostics-qoe-metrics-route.js';
import { handleIngestQoeEvents } from './diagnostics-qoe-route.js';

export function createDiagnosticsRoutes(deps: {
  readonly ingestQoeEvents: IngestQoeEvents;
  readonly aggregateQoeMetrics: AggregateQoeMetrics;
  readonly getNetworkDiagnostics: GetNetworkDiagnostics;
}): readonly HttpRoute[] {
  return [
    {
      method: 'GET',
      path: '/api/v1/diagnostics/network',
      handler: (request) =>
        handleNetworkDiagnostics(request, deps.getNetworkDiagnostics),
    },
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
