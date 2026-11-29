import { DomainError } from '../../domain/shared/domain-error.js';
import {
  clampContinueWatchingLimit,
  isContinueWatchingEligible,
} from '../../domain/sync/continue-watching.js';
import type { CatalogItemRepository } from '../ports/catalog-item-repository.js';
import type { PlaybackSyncRepository } from '../ports/playback-sync-repository.js';
import type { ProfileRepository } from '../ports/profile-repository.js';
import { requireOwnedProfile } from '../profiles/require-owned-profile.js';
import {
  toContinueWatchingPublicItem,
  type ContinueWatchingPublicItem,
} from './continue-watching-public-view.js';

export type ListContinueWatchingResult = {
  readonly items: readonly ContinueWatchingPublicItem[];
};

/**
 * GET /api/v1/sync/continue-watching — Home "Continuar viendo" (BE-066 / US-05).
 * Profile-scoped playback rows, filtered like `app.v_continue_watching`,
 * ordered by last played, enriched with catalog metadata.
 */
export class ListContinueWatching {
  constructor(
    private readonly playback: PlaybackSyncRepository,
    private readonly catalog: CatalogItemRepository,
    private readonly profiles: ProfileRepository,
  ) {}

  async execute(
    accountId: string,
    profileId: string,
    limit?: number,
  ): Promise<ListContinueWatchingResult> {
    assertNonEmpty(accountId, 'accountId');
    assertNonEmpty(profileId, 'profileId');
    await requireOwnedProfile(this.profiles, accountId, profileId);

    const capped = clampContinueWatchingLimit(limit);
    const rows = await this.playback.listPlaybackByProfile(
      accountId,
      profileId,
    );

    const items: ContinueWatchingPublicItem[] = [];
    for (const row of rows) {
      if (!isContinueWatchingEligible(row)) {
        continue;
      }
      const catalog = await this.catalog.getById({
        accountId,
        contentId: row.contentId,
      });
      // INNER JOIN semantics of `app.v_continue_watching` — skip missing items.
      if (catalog === null) {
        continue;
      }
      items.push(toContinueWatchingPublicItem(row, catalog));
      if (items.length >= capped) {
        break;
      }
    }

    return { items };
  }
}

function assertNonEmpty(value: string, field: string): void {
  if (value.trim().length === 0) {
    throw new DomainError(`${field} is required`, 'SYNC_CONTEXT_INVALID');
  }
}
