import type { RefreshDueSourceCatalogs } from '../../application/catalog/refresh-due-source-catalogs.js';

/**
 * In-process timer that invokes due catalog refreshes (BE-049).
 * Production may replace this with a worker / queue adapter behind the same use case.
 */
export class IntervalSourceCatalogRefreshScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly refreshDue: RefreshDueSourceCatalogs,
    private readonly schedulerIntervalMs: number,
    private readonly ingestIntervalMs: number,
    private readonly batchLimit: number,
  ) {}

  start(): void {
    if (this.schedulerIntervalMs <= 0 || this.timer !== null) {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, this.schedulerIntervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  stop(): void {
    if (this.timer === null) {
      return;
    }
    clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now: Date = new Date()): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.refreshDue.execute({
        now,
        intervalMs: this.ingestIntervalMs,
        limit: this.batchLimit,
      });
    } finally {
      this.running = false;
    }
  }
}
