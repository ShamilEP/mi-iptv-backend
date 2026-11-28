import { DomainError } from '../../domain/shared/domain-error.js';
import type { AccountSyncClock } from '../ports/account-sync-clock.js';
import type { SourceRepository } from '../ports/source-repository.js';
import type { NotifySyncStateChanged } from '../sync/notify-sync-state-changed.js';
import { notifySourceStateChange } from '../sync/sync-peer-notify.js';

export class DeleteSource {
  constructor(
    private readonly sources: SourceRepository,
    /** Required so peers observe the tombstone on GET /sync/state (BE-064 / ADR-009). */
    private readonly syncClock: AccountSyncClock,
    private readonly notifyStateChanged: NotifySyncStateChanged | null = null,
  ) {}

  async execute(
    accountId: string,
    sourceId: string,
    context?: { readonly deviceId?: string },
  ): Promise<void> {
    const existing = await this.sources.findById(accountId, sourceId);
    if (existing === null || existing.deletedAt !== null) {
      throw new DomainError('Source not found', 'SOURCE_NOT_FOUND');
    }
    if (existing.kind === 'proprietary') {
      throw new DomainError(
        'Proprietary catalog sources cannot be deleted by the account',
        'SOURCE_NOT_DELETABLE',
      );
    }

    const changeSeq = await this.syncClock.nextChangeSeq(accountId);
    await this.sources.save({
      ...existing,
      // Clear ciphertext on soft-delete — never leave secrets on tombstoned rows.
      credentialsEncrypted: null,
      encKeyId: null,
      enabled: false,
      deletedAt: new Date(),
      syncVersion: existing.syncVersion + 1,
      changeSeq,
      updatedAt: new Date(),
    });
    await notifySourceStateChange(this.notifyStateChanged, {
      accountId,
      deviceId: context?.deviceId,
      changeSeq,
    });
  }
}
