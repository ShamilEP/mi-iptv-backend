import { DomainError } from '../shared/domain-error.js';
import type { QoeEventRecord } from './qoe-event.js';
import { nearestRankPercentile } from './qoe-percentile.js';

/** Sliding window used when a scrape omits `windowHours` (BE-091). */
export const QOE_AGGREGATE_DEFAULT_WINDOW_HOURS = 24;

/** Upper bound so a scrape cannot scan an unbounded label space. */
export const QOE_AGGREGATE_MAX_WINDOW_HOURS = 168;

/** Grafana label used when the client omitted app version, device, or network. */
export const QOE_UNKNOWN_DIMENSION = 'unknown';

export type QoeLatencyAggregate = {
  readonly appVersion: string;
  readonly deviceModel: string;
  readonly network: string;
  readonly sampleCount: number;
  readonly ttffP50Ms: number | null;
  readonly ttffP95Ms: number | null;
  readonly rebufferDurationP50Ms: number | null;
  readonly rebufferDurationP95Ms: number | null;
};

export type QoeHourlyLatencyAggregate = QoeLatencyAggregate & {
  readonly hourStart: string;
};

export type QoeProviderErrorAggregate = {
  readonly sourceProvider: string;
  readonly sampleCount: number;
  readonly erroredSamples: number;
  readonly streamErrorCount: number;
  readonly errorRate: number;
};

export type QoeDashboardAggregate = {
  readonly generatedAt: string;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly windowHours: number;
  readonly latency: readonly QoeLatencyAggregate[];
  readonly hourlyLatency: readonly QoeHourlyLatencyAggregate[];
  readonly providerErrors: readonly QoeProviderErrorAggregate[];
};

export function assertQoeWindowHours(windowHours: number): number {
  if (
    !Number.isInteger(windowHours) ||
    windowHours < 1 ||
    windowHours > QOE_AGGREGATE_MAX_WINDOW_HOURS
  ) {
    throw new DomainError(
      `windowHours must be an integer from 1 to ${QOE_AGGREGATE_MAX_WINDOW_HOURS}`,
      'QOE_WINDOW_INVALID',
    );
  }
  return windowHours;
}

/**
 * Roll ingested QoE samples into dashboard slices.
 * Output never includes session ids or account ids (SEC-040).
 */
export function aggregateQoeRecords(
  records: readonly QoeEventRecord[],
  input: { readonly now: Date; readonly windowHours: number },
): QoeDashboardAggregate {
  const windowHours = assertQoeWindowHours(input.windowHours);
  const windowMs = windowHours * 60 * 60 * 1000;
  const windowStart = new Date(input.now.getTime() - windowMs);
  const inWindow = records.filter(
    (record) =>
      record.receivedAt.getTime() >= windowStart.getTime() &&
      record.receivedAt.getTime() <= input.now.getTime(),
  );

  const windowBuckets = new Map<string, LatencyBucket>();
  const hourBuckets = new Map<string, LatencyBucket>();
  const providers = new Map<string, ProviderBucket>();

  for (const record of inWindow) {
    const appVersion = dimension(record.appVersion);
    const deviceModel = dimension(record.deviceModel);
    const network = dimension(record.network);
    const hourStart = qoeHourStartIso(record.receivedAt);
    addLatency(windowBuckets, [appVersion, deviceModel, network], record, {
      appVersion,
      deviceModel,
      network,
      hourStart: null,
    });
    addLatency(
      hourBuckets,
      [hourStart, appVersion, deviceModel, network],
      record,
      { appVersion, deviceModel, network, hourStart },
    );
    addProvider(providers, record);
  }

  return {
    generatedAt: input.now.toISOString(),
    windowStart: windowStart.toISOString(),
    windowEnd: input.now.toISOString(),
    windowHours,
    latency: [...windowBuckets.values()]
      .map(toLatencySlice)
      .sort(compareLatency),
    hourlyLatency: [...hourBuckets.values()]
      .map(toHourlySlice)
      .sort(compareHourly),
    providerErrors: [...providers.values()]
      .map(toProviderSlice)
      .sort((left, right) =>
        left.sourceProvider.localeCompare(right.sourceProvider),
      ),
  };
}

export function qoeHourStartIso(receivedAt: Date): string {
  const hour = new Date(receivedAt.getTime());
  hour.setUTCMinutes(0, 0, 0);
  return hour.toISOString();
}

type LatencyBucket = {
  readonly appVersion: string;
  readonly deviceModel: string;
  readonly network: string;
  readonly hourStart: string | null;
  sampleCount: number;
  ttff: number[];
  rebufferDuration: number[];
};

type ProviderBucket = {
  readonly sourceProvider: string;
  sampleCount: number;
  erroredSamples: number;
  streamErrorCount: number;
};

function dimension(value: string | null): string {
  if (value === null || value.trim() === '') {
    return QOE_UNKNOWN_DIMENSION;
  }
  return value;
}

function addLatency(
  buckets: Map<string, LatencyBucket>,
  keyParts: readonly string[],
  record: QoeEventRecord,
  identity: Omit<LatencyBucket, 'sampleCount' | 'ttff' | 'rebufferDuration'>,
): void {
  const key = keyParts.join('\u0000');
  const bucket = buckets.get(key) ?? {
    ...identity,
    sampleCount: 0,
    ttff: [],
    rebufferDuration: [],
  };
  bucket.sampleCount += 1;
  if (record.timeToFirstFrameMs !== null) {
    bucket.ttff.push(record.timeToFirstFrameMs);
  }
  if (record.rebufferDurationMs !== null) {
    bucket.rebufferDuration.push(record.rebufferDurationMs);
  }
  buckets.set(key, bucket);
}

function addProvider(
  buckets: Map<string, ProviderBucket>,
  record: QoeEventRecord,
): void {
  const bucket = buckets.get(record.sourceProvider) ?? {
    sourceProvider: record.sourceProvider,
    sampleCount: 0,
    erroredSamples: 0,
    streamErrorCount: 0,
  };
  const errors = record.streamErrorsCount ?? 0;
  bucket.sampleCount += 1;
  bucket.streamErrorCount += errors;
  if (errors > 0) {
    bucket.erroredSamples += 1;
  }
  buckets.set(record.sourceProvider, bucket);
}

function toLatencySlice(bucket: LatencyBucket): QoeLatencyAggregate {
  return {
    appVersion: bucket.appVersion,
    deviceModel: bucket.deviceModel,
    network: bucket.network,
    sampleCount: bucket.sampleCount,
    ttffP50Ms: nearestRankPercentile(bucket.ttff, 50),
    ttffP95Ms: nearestRankPercentile(bucket.ttff, 95),
    rebufferDurationP50Ms: nearestRankPercentile(bucket.rebufferDuration, 50),
    rebufferDurationP95Ms: nearestRankPercentile(bucket.rebufferDuration, 95),
  };
}

function toHourlySlice(bucket: LatencyBucket): QoeHourlyLatencyAggregate {
  return {
    ...toLatencySlice(bucket),
    hourStart: bucket.hourStart ?? '',
  };
}

function toProviderSlice(bucket: ProviderBucket): QoeProviderErrorAggregate {
  return {
    sourceProvider: bucket.sourceProvider,
    sampleCount: bucket.sampleCount,
    erroredSamples: bucket.erroredSamples,
    streamErrorCount: bucket.streamErrorCount,
    errorRate: ratio(bucket.erroredSamples, bucket.sampleCount),
  };
}

function ratio(numerator: number, denominator: number): number {
  if (denominator === 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 1_000_000) / 1_000_000;
}

function compareLatency(
  left: QoeLatencyAggregate,
  right: QoeLatencyAggregate,
): number {
  return (
    left.appVersion.localeCompare(right.appVersion) ||
    left.deviceModel.localeCompare(right.deviceModel) ||
    left.network.localeCompare(right.network)
  );
}

function compareHourly(
  left: QoeHourlyLatencyAggregate,
  right: QoeHourlyLatencyAggregate,
): number {
  return (
    left.hourStart.localeCompare(right.hourStart) || compareLatency(left, right)
  );
}
