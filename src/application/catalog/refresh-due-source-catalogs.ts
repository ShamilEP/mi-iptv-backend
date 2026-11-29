import type { SourceRepository } from '../ports/source-repository.js';
import {
  RefreshSourceCatalog,
  type RefreshSourceCatalogResult,
} from './refresh-source-catalog.js';

export type RefreshDueSourceCatalogsInput = {
  readonly now?: Date;
  readonly intervalMs: number;
  readonly limit: number;
};

export type RefreshDueSourceCatalogsResult = {
  readonly attempted: number;
  readonly refreshed: number;
  readonly unchanged: number;
  readonly failed: number;
  readonly results: readonly {
    readonly accountId: string;
    readonly sourceId: string;
    readonly outcome: RefreshSourceCatalogResult;
  }[];
};

/**
 * Scheduled catalog ingest: refresh enabled sources whose last ingest is due (BE-049).
 */
export class RefreshDueSourceCatalogs {
  constructor(
    private readonly sources: SourceRepository,
    private readonly refreshSourceCatalog: RefreshSourceCatalog,
  ) {}

  async execute(
    input: RefreshDueSourceCatalogsInput,
  ): Promise<RefreshDueSourceCatalogsResult> {
    const now = input.now ?? new Date();
    const due = await this.sources.listDueForIngest({
      now,
      intervalMs: input.intervalMs,
      limit: input.limit,
    });

    const results: RefreshDueSourceCatalogsResult['results'][number][] = [];
    let refreshed = 0;
    let unchanged = 0;
    let failed = 0;

    for (const source of due) {
      const outcome = await this.refreshSourceCatalog.execute({
        accountId: source.accountId,
        sourceId: source.id,
        now,
      });
      results.push({
        accountId: source.accountId,
        sourceId: source.id,
        outcome,
      });
      if (outcome.source.status === 'error') {
        failed += 1;
      } else if (outcome.unchanged) {
        unchanged += 1;
      } else if (outcome.refreshed) {
        refreshed += 1;
      }
    }

    return {
      attempted: due.length,
      refreshed,
      unchanged,
      failed,
      results,
    };
  }
}
