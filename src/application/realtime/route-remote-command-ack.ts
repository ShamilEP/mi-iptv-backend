import {
  buildRemoteCommandAckWirePayload,
  parseRemoteCommandAckPayload,
} from '../../domain/realtime/remote-command.js';
import type { RemoteCommandPendingStore } from '../ports/remote-command-pending-store.js';
import type { FanOutDeviceCommand } from './fan-out-device-command.js';

export type RouteRemoteCommandAckInput = {
  readonly accountId: string;
  /** Device that published the ack (expected TV target). */
  readonly deviceId: string;
  readonly rawPayload: unknown;
};

export type RouteRemoteCommandAckResult =
  | {
      readonly outcome: 'routed';
      readonly senderDeviceId: string;
      readonly commandId: string;
    }
  | { readonly outcome: 'ignored' };

/**
 * Route a TV execution ack back onto the companion's `dev:{sender}` channel (BE-079).
 */
export class RouteRemoteCommandAck {
  constructor(
    private readonly pending: RemoteCommandPendingStore,
    private readonly fanOut: FanOutDeviceCommand,
  ) {}

  async execute(
    input: RouteRemoteCommandAckInput,
  ): Promise<RouteRemoteCommandAckResult> {
    let ack;
    try {
      ack = parseRemoteCommandAckPayload(input.rawPayload);
    } catch {
      return { outcome: 'ignored' };
    }

    const pending = await this.pending.take(ack.commandId);
    if (pending === null) {
      return { outcome: 'ignored' };
    }
    if (pending.accountId !== input.accountId) {
      return { outcome: 'ignored' };
    }
    if (pending.targetDeviceId !== input.deviceId) {
      return { outcome: 'ignored' };
    }

    const payload = buildRemoteCommandAckWirePayload({
      ...ack,
      clientSentAt: ack.clientSentAt ?? pending.clientSentAt,
    });
    await this.fanOut.execute({
      targetDeviceId: pending.senderDeviceId,
      payload,
    });

    return {
      outcome: 'routed',
      senderDeviceId: pending.senderDeviceId,
      commandId: ack.commandId,
    };
  }
}
