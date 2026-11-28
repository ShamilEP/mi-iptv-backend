import {
  QOE_AGGREGATE_DEFAULT_WINDOW_HOURS,
  aggregateQoeRecords,
  type QoeDashboardAggregate,
} from '../../domain/telemetry/qoe-aggregate.js';
import type { QoeEventRepository } from '../ports/qoe-event-repository.js';

export type AggregateQoeMetricsInput = {
  readonly now?: Date;
  /** Defaults to {@link QOE_AGGREGATE_DEFAULT_WINDOW_HOURS}. */
  readonly windowHours?: number;
};

/**
 * Roll anonymous QoE samples into P50/P95 and provider error rates (BE-091).
 * Reads metrics only — never returns session or account identifiers.
 */
export class AggregateQoeMetrics {
  constructor(private readonly repository: QoeEventRepository) {}

  async execute(
    input: AggregateQoeMetricsInput = {},
  ): Promise<QoeDashboardAggregate> {
    const now = input.now ?? new Date();
    const windowHours = input.windowHours ?? QOE_AGGREGATE_DEFAULT_WINDOW_HOURS;
    const since = new Date(now.getTime() - windowHours * 60 * 60 * 1000);
    const records = await this.repository.listSince(since);
    return aggregateQoeRecords(records, { now, windowHours });
  }
}
