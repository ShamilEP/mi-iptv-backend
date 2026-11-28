import type { SyncDeltaEntity } from '../../domain/sync/sync-delta.js';
import type {
  NotifySyncStateChanged,
  NotifySyncStateChangedInput,
} from './notify-sync-state-changed.js';

export type SyncPeerNotifyOptions = {
  /**
   * Batch acceptance sets this false and publishes one coalesced event
   * after the whole batch (BE-068).
   */
  readonly notifyPeers?: boolean;
};

/** Source writes are account-scoped (`profileId` null) and skipped without an acting device. */
export async function notifySourceStateChange(
  notifier: NotifySyncStateChanged | null,
  input: {
    readonly accountId: string;
    readonly deviceId: string | undefined;
    readonly changeSeq: number;
  },
): Promise<void> {
  const originDeviceId = input.deviceId?.trim() ?? '';
  if (notifier === null || originDeviceId.length === 0) {
    return;
  }
  await notifier.execute({
    accountId: input.accountId,
    originDeviceId,
    profileId: null,
    changeSeq: input.changeSeq,
    entities: ['source'],
  });
}

export async function notifySyncPeers(
  notifier: NotifySyncStateChanged | null,
  options: SyncPeerNotifyOptions | undefined,
  input: NotifySyncStateChangedInput,
): Promise<void> {
  if (notifier === null || options?.notifyPeers === false) {
    return;
  }
  await notifier.execute(input);
}

export async function notifyCoalescedSyncPeers(
  notifier: NotifySyncStateChanged | null,
  input: {
    readonly accountId: string;
    readonly originDeviceId: string;
    readonly profileId: string;
    readonly published: readonly {
      readonly entity: SyncDeltaEntity;
      readonly changeSeq: number;
    }[];
  },
): Promise<void> {
  if (notifier === null || input.published.length === 0) {
    return;
  }
  let changeSeq = 0;
  const present = new Set<SyncDeltaEntity>();
  for (const row of input.published) {
    if (row.changeSeq > changeSeq) {
      changeSeq = row.changeSeq;
    }
    present.add(row.entity);
  }
  await notifier.execute({
    accountId: input.accountId,
    originDeviceId: input.originDeviceId,
    profileId: input.profileId,
    changeSeq,
    entities: [...present],
  });
}
