import { serverTimestampNow } from '../../domain/api/server-clock.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import {
  SYNC_DELTA_ENTITIES,
  type SyncDeltaEntity,
} from '../../domain/sync/sync-delta.js';
import { buildStateChangedEventPayload } from '../../domain/sync/state-changed-event.js';
import type { DeviceRepository } from '../ports/device-repository.js';
import type { FanOutDeviceCommand } from '../realtime/fan-out-device-command.js';

export type NotifySyncStateChangedInput = {
  readonly accountId: string;
  readonly originDeviceId: string;
  readonly profileId: string | null;
  readonly changeSeq: number;
  readonly entities: readonly SyncDeltaEntity[];
};

export type NotifySyncStateChangedResult = {
  /** Peers whose open socket received the event (`subscriberCount > 0`). */
  readonly devicesNotified: number;
  /** Peer publishes that failed after the delta was already stored. */
  readonly publishErrors: number;
};

/**
 * Publish `state_changed` on other devices' `dev:{id}` channels (BE-068).
 * The writer is skipped. Delivery uses BE-078 Pub/Sub, so only a node that
 * holds the peer socket receives it. Offline peers pull on their next sync.
 */
export class NotifySyncStateChanged {
  constructor(
    private readonly devices: DeviceRepository,
    private readonly fanOut: FanOutDeviceCommand,
  ) {}

  async execute(
    input: NotifySyncStateChangedInput,
  ): Promise<NotifySyncStateChangedResult> {
    const accountId = requireNonEmpty(input.accountId, 'accountId');
    const originDeviceId = requireNonEmpty(
      input.originDeviceId,
      'originDeviceId',
    );
    const profileId = normalizeProfileId(input.profileId);
    const changeSeq = requireChangeSeq(input.changeSeq);
    const entities = normalizeEntities(input.entities);

    const peers = (await this.devices.listByAccount(accountId)).filter(
      (device) => device.id !== originDeviceId && device.revokedAt === null,
    );

    const payload = buildStateChangedEventPayload({
      originDeviceId,
      profileId,
      changeSeq,
      entities,
      serverTimestamp: serverTimestampNow(),
    });

    let devicesNotified = 0;
    let publishErrors = 0;
    for (const peer of peers) {
      try {
        const result = await this.fanOut.execute({
          targetDeviceId: peer.id,
          payload: {
            type: payload.type,
            originDeviceId: payload.originDeviceId,
            profileId: payload.profileId,
            changeSeq: payload.changeSeq,
            entities: [...payload.entities],
            serverTimestamp: payload.serverTimestamp,
          },
        });
        if (result.subscriberCount > 0) {
          devicesNotified += 1;
        }
      } catch (error: unknown) {
        if (error instanceof DomainError) {
          throw error;
        }
        publishErrors += 1;
      }
    }

    return { devicesNotified, publishErrors };
  }
}

function requireNonEmpty(value: string, field: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new DomainError(
      `${field} is required`,
      'STATE_CHANGED_CONTEXT_INVALID',
    );
  }
  return trimmed;
}

function normalizeProfileId(profileId: string | null): string | null {
  if (profileId === null) {
    return null;
  }
  const trimmed = profileId.trim();
  if (trimmed.length === 0) {
    throw new DomainError(
      'profileId must be a non-empty id or null',
      'STATE_CHANGED_PROFILE_INVALID',
    );
  }
  return trimmed;
}

function requireChangeSeq(changeSeq: number): number {
  if (!Number.isInteger(changeSeq) || changeSeq < 1) {
    throw new DomainError(
      'changeSeq must be a positive integer',
      'STATE_CHANGED_SEQ_INVALID',
    );
  }
  return changeSeq;
}

function normalizeEntities(
  entities: readonly SyncDeltaEntity[],
): readonly SyncDeltaEntity[] {
  const present = new Set<SyncDeltaEntity>();
  for (const entity of entities) {
    if (!isSyncDeltaEntity(entity)) {
      throw new DomainError(
        'entities must be playback_state, favorite, or source',
        'STATE_CHANGED_ENTITIES_INVALID',
      );
    }
    present.add(entity);
  }
  if (present.size === 0) {
    throw new DomainError(
      'entities must include at least one sync delta entity',
      'STATE_CHANGED_ENTITIES_INVALID',
    );
  }
  return SYNC_DELTA_ENTITIES.filter((entity) => present.has(entity));
}

function isSyncDeltaEntity(value: string): value is SyncDeltaEntity {
  return (SYNC_DELTA_ENTITIES as readonly string[]).includes(value);
}
