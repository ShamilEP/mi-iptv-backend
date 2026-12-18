/**
 * CloudWatch Embedded Metric Format helpers (INF-012).
 * Emits JSON lines that CloudWatch Logs extracts into metrics — no AWS SDK.
 *
 * Must match Terraform autoscaling dimensions in `modules/ecs_fargate_api`.
 */

export const REALTIME_METRIC_NAMESPACE = 'MiIPTV/Realtime';
export const ACTIVE_WEBSOCKET_CONNECTIONS_METRIC = 'ActiveWebSocketConnections';

export type WebsocketLoadMetricInput = {
  readonly environment: string;
  readonly clusterName: string;
  readonly serviceName: string;
  readonly activeConnections: number;
  readonly timestampMs?: number;
};

/**
 * Build a single EMF document for ActiveWebSocketConnections (per-task count).
 */
export function buildActiveWebsocketConnectionsEmf(
  input: WebsocketLoadMetricInput,
): string {
  const timestamp = input.timestampMs ?? Date.now();
  const document = {
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: REALTIME_METRIC_NAMESPACE,
          Dimensions: [['Environment', 'ClusterName', 'ServiceName']],
          Metrics: [
            {
              Name: ACTIVE_WEBSOCKET_CONNECTIONS_METRIC,
              Unit: 'Count',
            },
          ],
        },
      ],
    },
    Environment: input.environment,
    ClusterName: input.clusterName,
    ServiceName: input.serviceName,
    [ACTIVE_WEBSOCKET_CONNECTIONS_METRIC]: input.activeConnections,
  };
  return JSON.stringify(document);
}

export type WebsocketMetricPublisherEnv = {
  readonly APP_ENV?: string;
  readonly ECS_CLUSTER_NAME?: string;
  readonly ECS_SERVICE_NAME?: string;
};

export function resolveWebsocketMetricDimensions(
  env: WebsocketMetricPublisherEnv,
): {
  readonly environment: string;
  readonly clusterName: string;
  readonly serviceName: string;
} | null {
  const environment = env.APP_ENV?.trim();
  const clusterName = env.ECS_CLUSTER_NAME?.trim();
  const serviceName = env.ECS_SERVICE_NAME?.trim();
  if (
    environment === undefined ||
    environment === '' ||
    clusterName === undefined ||
    clusterName === '' ||
    serviceName === undefined ||
    serviceName === ''
  ) {
    return null;
  }
  return { environment, clusterName, serviceName };
}
