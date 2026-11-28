import type { QoeDashboardAggregate } from '../../domain/telemetry/qoe-aggregate.js';

/** Prometheus text exposition (Grafana scrape). No third-party client. */
export const QOE_PROMETHEUS_CONTENT_TYPE =
  'text/plain; version=0.0.4; charset=utf-8';

/**
 * Render a QoE snapshot as Prometheus gauges.
 * Series carry app version, device, and network — never session ids.
 */
export function formatQoePrometheus(snapshot: QoeDashboardAggregate): string {
  const lines: string[] = [];
  lines.push(
    '# HELP mi_iptv_qoe_window_hours Aggregation window covered by this scrape',
  );
  lines.push('# TYPE mi_iptv_qoe_window_hours gauge');
  lines.push(`mi_iptv_qoe_window_hours ${snapshot.windowHours}`);

  pushFamily(
    lines,
    'mi_iptv_qoe_samples',
    'QoE samples in the aggregation window',
    snapshot.latency.map((slice) => ({
      labels: latencyLabels(slice),
      value: slice.sampleCount,
    })),
  );
  pushQuantiles(
    lines,
    'mi_iptv_qoe_ttff_ms',
    'Time to first frame in milliseconds (nearest-rank)',
    snapshot.latency.map((slice) => ({
      labels: latencyLabels(slice),
      p50: slice.ttffP50Ms,
      p95: slice.ttffP95Ms,
    })),
  );
  pushQuantiles(
    lines,
    'mi_iptv_qoe_rebuffer_duration_ms',
    'Rebuffer duration in milliseconds (nearest-rank)',
    snapshot.latency.map((slice) => ({
      labels: latencyLabels(slice),
      p50: slice.rebufferDurationP50Ms,
      p95: slice.rebufferDurationP95Ms,
    })),
  );
  pushFamily(
    lines,
    'mi_iptv_qoe_hour_samples',
    'QoE samples in one UTC hour',
    snapshot.hourlyLatency.map((slice) => ({
      labels: hourLabels(slice),
      value: slice.sampleCount,
    })),
  );
  pushQuantiles(
    lines,
    'mi_iptv_qoe_ttff_hour_ms',
    'Hourly time to first frame in milliseconds (nearest-rank)',
    snapshot.hourlyLatency.map((slice) => ({
      labels: hourLabels(slice),
      p50: slice.ttffP50Ms,
      p95: slice.ttffP95Ms,
    })),
  );
  pushQuantiles(
    lines,
    'mi_iptv_qoe_rebuffer_duration_hour_ms',
    'Hourly rebuffer duration in milliseconds (nearest-rank)',
    snapshot.hourlyLatency.map((slice) => ({
      labels: hourLabels(slice),
      p50: slice.rebufferDurationP50Ms,
      p95: slice.rebufferDurationP95Ms,
    })),
  );
  pushFamily(
    lines,
    'mi_iptv_qoe_provider_samples',
    'QoE samples for a source provider',
    snapshot.providerErrors.map((slice) => ({
      labels: { source_provider: slice.sourceProvider },
      value: slice.sampleCount,
    })),
  );
  pushFamily(
    lines,
    'mi_iptv_qoe_provider_stream_errors',
    'Sum of stream_errors_count for a source provider',
    snapshot.providerErrors.map((slice) => ({
      labels: { source_provider: slice.sourceProvider },
      value: slice.streamErrorCount,
    })),
  );
  pushFamily(
    lines,
    'mi_iptv_qoe_provider_error_rate',
    'Fraction of samples with at least one stream error',
    snapshot.providerErrors.map((slice) => ({
      labels: { source_provider: slice.sourceProvider },
      value: slice.errorRate,
    })),
  );

  lines.push('');
  return lines.join('\n');
}

function latencyLabels(slice: {
  readonly appVersion: string;
  readonly deviceModel: string;
  readonly network: string;
}): Readonly<Record<string, string>> {
  return {
    app_version: slice.appVersion,
    device: slice.deviceModel,
    network: slice.network,
  };
}

function hourLabels(slice: {
  readonly hourStart: string;
  readonly appVersion: string;
  readonly deviceModel: string;
  readonly network: string;
}): Readonly<Record<string, string>> {
  return {
    hour: slice.hourStart,
    ...latencyLabels(slice),
  };
}

function pushFamily(
  lines: string[],
  name: string,
  help: string,
  samples: readonly {
    readonly labels: Readonly<Record<string, string>>;
    readonly value: number;
  }[],
): void {
  lines.push(`# HELP ${name} ${help}`);
  lines.push(`# TYPE ${name} gauge`);
  for (const sample of samples) {
    lines.push(formatSample(name, sample.labels, sample.value));
  }
}

function pushQuantiles(
  lines: string[],
  name: string,
  help: string,
  slices: readonly {
    readonly labels: Readonly<Record<string, string>>;
    readonly p50: number | null;
    readonly p95: number | null;
  }[],
): void {
  lines.push(`# HELP ${name} ${help}`);
  lines.push(`# TYPE ${name} gauge`);
  for (const slice of slices) {
    if (slice.p50 !== null) {
      lines.push(
        formatSample(name, { quantile: '0.5', ...slice.labels }, slice.p50),
      );
    }
    if (slice.p95 !== null) {
      lines.push(
        formatSample(name, { quantile: '0.95', ...slice.labels }, slice.p95),
      );
    }
  }
}

function formatSample(
  name: string,
  labels: Readonly<Record<string, string>>,
  value: number,
): string {
  const body = Object.entries(labels)
    .map(([key, label]) => `${key}="${escapeLabel(label)}"`)
    .join(',');
  return `${name}{${body}} ${value}`;
}

function escapeLabel(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}
