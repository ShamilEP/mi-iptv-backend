import type { UserSource } from '../../domain/sources/user-source.js';

export type NewUserSource = Omit<
  UserSource,
  | 'syncVersion'
  | 'createdAt'
  | 'updatedAt'
  | 'deletedAt'
  | 'contentHash'
  | 'itemCount'
  | 'lastIngestedAt'
> & {
  readonly deletedAt?: Date | null;
  readonly contentHash?: string | null;
  readonly itemCount?: number | null;
  readonly lastIngestedAt?: Date | null;
};

export interface SourceRepository {
  listByAccount(accountId: string): Promise<readonly UserSource[]>;
  /** Includes soft-deleted rows for account export (BE-013). */
  listAllByAccount(accountId: string): Promise<readonly UserSource[]>;
  findById(accountId: string, sourceId: string): Promise<UserSource | null>;
  /**
   * Enabled M3U/Xtream rows due for catalog ingest (BE-049 scheduler).
   * Ordered by oldest `lastIngestedAt` first (nulls first).
   */
  listDueForIngest(input: {
    readonly now: Date;
    readonly intervalMs: number;
    readonly limit: number;
  }): Promise<readonly UserSource[]>;
  insert(source: NewUserSource): Promise<UserSource>;
  save(source: UserSource): Promise<UserSource>;
  /** Hard-delete every source for the account (wipes ciphertext). */
  deleteByAccount(accountId: string): Promise<number>;
}
