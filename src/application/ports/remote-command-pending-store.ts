export type RemoteCommandPending = {
  readonly accountId: string;
  readonly senderDeviceId: string;
  readonly targetDeviceId: string;
  readonly clientSentAt: string;
  readonly commandId: string;
};

/**
 * Short-lived commandId → sender mapping so TV acks route back to the companion.
 */
export interface RemoteCommandPendingStore {
  put(
    pending: RemoteCommandPending,
    ttlSeconds: number,
  ): Promise<void>;
  take(commandId: string): Promise<RemoteCommandPending | null>;
}
