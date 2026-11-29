import type { SourceRepository } from '../ports/source-repository.js';
import { DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS } from './source-catalog-ingest-limits.js';
import {
  toSourcePublicView,
  type SourcePublicView,
} from './source-public-view.js';

export class ListSources {
  constructor(
    private readonly sources: SourceRepository,
    private readonly staleAfterMs: number = DEFAULT_SOURCE_CATALOG_STALE_AFTER_MS,
  ) {}

  async execute(accountId: string): Promise<readonly SourcePublicView[]> {
    const rows = await this.sources.listByAccount(accountId);
    const now = new Date();
    return rows.map((row) =>
      toSourcePublicView(row, { now, staleAfterMs: this.staleAfterMs }),
    );
  }
}
