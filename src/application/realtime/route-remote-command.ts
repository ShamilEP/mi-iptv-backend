import {
  assertRemoteCommandClientSentAtFresh,
  buildRemoteCommandNackWirePayload,
  buildRemoteCommandWirePayload,
  parseRemoteCommandPayload,
  type RemoteCommandPayload,
} from '../../domain/realtime/remote-command.js';
import { REMOTE_COMMAND_PENDING_TTL_SECONDS } from '../../domain/realtime/remote-command-limits.js';
import { DomainError } from '../../domain/shared/domain-error.js';
import type { DeviceRepository } from '../ports/device-repository.js';
import type { RemoteCommandPendingStore } from '../ports/remote-command-pending-store.js';
import type { FanOutDeviceCommand } from './fan-out-device-command.js';
import type { RemoteCommandRateLimitGuard } from './remote-command-rate-limit-guard.js';
import type { RemoteCommandReplayGuard } from './remote-command-replay-guard.js';

export type RouteRemoteCommandInput = {
  readonly accountId: string;
  readonly senderDeviceId: string;
  readonly rawPayload: unknown;
  /** Optional injectable clock for skew tests (SEC-035). */
  readonly now?: Date;
};

export type RouteRemoteCommandResult =
  | {
      readonly outcome: 'delivered';
      readonly command: RemoteCommandPayload;
      readonly subscriberCount: number;
    }
  | {
      readonly outcome: 'rejected';
      readonly commandId: string | null;
      readonly code: string;
      readonly error: string;
      readonly nackPayload: Readonly<Record<string, unknown>>;
    };

/**
 * Secure companion→TV remote routing (BE-079 / SEC-035):
 * validate → freshness → replay claim → rate limits → AuthZ → fan-out → pending ack.
 */
export class RouteRemoteCommand {
  constructor(
    private readonly devices: DeviceRepository,
    private readonly fanOut: FanOutDeviceCommand,
    private readonly rateLimit: RemoteCommandRateLimitGuard,
    private readonly pending: RemoteCommandPendingStore,
    private readonly replay: RemoteCommandReplayGuard,
    private readonly pendingTtlSeconds: number = REMOTE_COMMAND_PENDING_TTL_SECONDS,
  ) {}

  async execute(
    input: RouteRemoteCommandInput,
  ): Promise<RouteRemoteCommandResult> {
    let command: RemoteCommandPayload;
    try {
      command = parseRemoteCommandPayload(input.rawPayload);
      assertRemoteCommandClientSentAtFresh(command.clientSentAt, input.now);
    } catch (error: unknown) {
      return this.rejectFromError(error, extractCommandId(input.rawPayload));
    }

    try {
      await this.replay.claim(input.accountId, command.commandId);
    } catch (error: unknown) {
      return this.rejectFromError(error, command.commandId);
    }

    try {
      await this.rateLimit.consume(input.accountId, input.senderDeviceId);
      if (command.name === 'text') {
        await this.rateLimit.consumeText(
          input.accountId,
          input.senderDeviceId,
        );
      }
    } catch (error: unknown) {
      return this.rejectFromError(error, command.commandId);
    }

    try {
      await this.assertAuthorized(input, command);
    } catch (error: unknown) {
      return this.rejectFromError(error, command.commandId);
    }

    const wirePayload = buildRemoteCommandWirePayload(command);
    const fanOut = await this.fanOut.execute({
      targetDeviceId: command.targetDeviceId,
      payload: wirePayload,
    });

    if (fanOut.subscriberCount < 1) {
      return this.reject(
        command.commandId,
        'REMOTE_COMMAND_TV_OFFLINE',
        'Target TV has no open realtime socket',
      );
    }

    await this.pending.put(
      {
        accountId: input.accountId,
        senderDeviceId: input.senderDeviceId,
        targetDeviceId: command.targetDeviceId,
        clientSentAt: command.clientSentAt,
        commandId: command.commandId,
      },
      this.pendingTtlSeconds,
    );

    return {
      outcome: 'delivered',
      command,
      subscriberCount: fanOut.subscriberCount,
    };
  }

  private async assertAuthorized(
    input: RouteRemoteCommandInput,
    command: RemoteCommandPayload,
  ): Promise<void> {
    const sender = await this.devices.findById(
      input.accountId,
      input.senderDeviceId,
    );
    if (sender === null || sender.revokedAt !== null) {
      throw new DomainError('Sender device not found', 'DEVICE_NOT_FOUND');
    }
    if (sender.deviceType !== 'companion') {
      throw new DomainError(
        'Only companion devices may send remote commands',
        'REMOTE_COMMAND_SENDER_NOT_COMPANION',
      );
    }

    if (command.targetDeviceId === input.senderDeviceId) {
      throw new DomainError(
        'Remote command cannot target the sender device',
        'REMOTE_COMMAND_TARGET_INVALID',
      );
    }

    // Tenant scope: findById(accountId, …) prevents cross-account IDOR / injection.
    const target = await this.devices.findById(
      input.accountId,
      command.targetDeviceId,
    );
    if (target === null || target.revokedAt !== null) {
      throw new DomainError('Target device not found', 'DEVICE_NOT_FOUND');
    }
    if (target.deviceType !== 'tv') {
      throw new DomainError(
        'targetDeviceId must be a TV device',
        'REMOTE_COMMAND_TARGET_NOT_TV',
      );
    }
  }

  private rejectFromError(
    error: unknown,
    commandId: string | null,
  ): RouteRemoteCommandResult {
    if (error instanceof DomainError) {
      return this.reject(
        commandId ?? '00000000-0000-4000-8000-000000000000',
        error.code,
        error.message,
      );
    }
    return this.reject(
      commandId ?? '00000000-0000-4000-8000-000000000000',
      'REMOTE_COMMAND_INVALID',
      'Invalid remote command',
    );
  }

  private reject(
    commandId: string,
    code: string,
    error: string,
  ): RouteRemoteCommandResult {
    return {
      outcome: 'rejected',
      commandId,
      code,
      error,
      nackPayload: buildRemoteCommandNackWirePayload(commandId, code, error),
    };
  }
}

function extractCommandId(raw: unknown): string | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const value = (raw as Record<string, unknown>)['commandId'];
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim().toLowerCase()
    : null;
}
