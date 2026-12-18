# SEC-035: Secure the remote-control channel

- **Status:** Implemented (MVP)
- **Refs:** SRS §9; BE-079; BE-077; SEC-015; ADR-007
- **Task:** SEC-035
- **Date:** 2026-12-18

## Goal

Harden companion→TV live remote commands so every envelope is **authorized**, **validated**, **non-replayable**, **tenant-scoped**, and **text-input rate-limited**.

## Controls

| Threat | Control | Evidence |
| --- | --- | --- |
| Unvalidated / unsupported payload | TV-016 wire allow-list + seek/text field rules | `parseRemoteCommandPayload` |
| Stale / skewed envelope | `clientSentAt` must be ISO-8601 and within ±30s of server clock | `assertRemoteCommandClientSentAtFresh` |
| Replay of captured `commandId` | Redis incr claim `rt:seen:{accountId}:{commandId}` (TTL 60s) | `RemoteCommandReplayGuard` |
| Cross-account injection | Target loaded with sender `accountId` only; foreign TV → `DEVICE_NOT_FOUND` | `RouteRemoteCommand.assertAuthorized` |
| Confused deputy (TV→TV / self) | Sender must be `companion`; target ≠ sender; target must be `tv` | same |
| Keyboard flood | Stricter text budget `10 / 10s` on `rl:remote-text:…` stacked on general `60 / 10s` | `RemoteCommandRateLimitGuard.consumeText` |
| Ack spoof / cross-tenant ack | Pending take requires matching `accountId` + TV `deviceId` | `RouteRemoteCommandAck` (BE-079) |

## Flow

1. WSS pin: companion publishes only on `dev:{ownDeviceId}` (BE-077).
2. Parse + freshness check.
3. Claim `commandId` (nack `REMOTE_COMMAND_REPLAY` on duplicate).
4. Consume general rate limit; if `name === text`, also consume text limit.
5. AuthZ: companion sender + same-account TV target.
6. Fan-out to `dev:{targetDeviceId}`; track pending for ack.

## Verification checklist (DoD)

- [x] Authorize every command (companion → same-account TV)
- [x] Validate payloads (schema + `clientSentAt` freshness)
- [x] Prevent replay (`commandId` dedup window)
- [x] Prevent cross-account injection (tenant-scoped device lookup + negative test)
- [x] Rate-limit text input (stricter stacked budget)

## Residual risks / follow-ups

- Replay TTL (60s) is short; an attacker with a fresh unused UUID still needs a valid JWT + companion device.
- Clock skew window (±30s) assumes reasonably synced client clocks.
- General remote rate limit remains 60/10s for D-pad burst; text is the abuse-sensitive surface.
