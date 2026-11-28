import type { SyncDeltaEntity } from './sync-delta.js';

/**
 * Realtime hint published on peer `dev:{deviceId}` channels (BE-068 / SRS §7).
 * Connected devices pull `GET /sync/state` when their cursor is behind `changeSeq`.
 * The event never carries entity payloads or source credentials.
 */
export type StateChangedEventPayload = {
  readonly type: 'state_changed';
  readonly originDeviceId: string;
  readonly profileId: string | null;
  readonly changeSeq: number;
  readonly entities: readonly SyncDeltaEntity[];
  readonly serverTimestamp: string;
};

export function buildStateChangedEventPayload(input: {
  readonly originDeviceId: string;
  readonly profileId: string | null;
  readonly changeSeq: number;
  readonly entities: readonly SyncDeltaEntity[];
  readonly serverTimestamp: string;
}): StateChangedEventPayload {
  return {
    type: 'state_changed',
    originDeviceId: input.originDeviceId,
    profileId: input.profileId,
    changeSeq: input.changeSeq,
    entities: input.entities,
    serverTimestamp: input.serverTimestamp,
  };
}
