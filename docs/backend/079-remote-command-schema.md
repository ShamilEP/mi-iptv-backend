# BE-079: Remote command schema

- **Status:** Implemented (MVP)
- **Refs:** FR-036; Frontend §3.1; TV-016; ADR-007; BE-077 / BE-078
- **Code:** `remote-command.ts`, `RouteRemoteCommand`, `RouteRemoteCommandAck`, gateway hook

## Supported wire names (TV-016)

| Wire name | Notes |
| --- | --- |
| `dpad.up` `dpad.down` `dpad.left` `dpad.right` | In-app focus step |
| `ok` `back` `home` | Activate / pop / launcher intent |
| `volume.up` `volume.down` `volume.mute` | `STREAM_MUSIC` |
| `transport.play` `transport.pause` | Active player session |
| `transport.seek` | Requires `direction`: `forward` \| `back` (±10s) |
| `text` | Requires non-empty `text` (max 256, control chars stripped) |

Unsupported (rejected): `session.wake`, `system.injectKey`, `system.power`, `system.hdmiCec`.  
Send-to-TV play remains HTTP `POST …/send-to-tv` (`session.open` / BE-080), not this schema.

## Envelope (WSS `event` payload)

Companion publishes on its own `dev:{companionId}` channel:

```json
{
  "v": 1,
  "kind": "command",
  "commandId": "uuid",
  "name": "dpad.up",
  "targetDeviceId": "uuid",
  "clientSentAt": "ISO-8601"
}
```

Server validates, rate-limits, AuthZ (same-account TV), then fans out onto `dev:{targetDeviceId}`.

TV publishes ack on its channel; server routes it back to the companion:

```json
{
  "v": 1,
  "kind": "ack",
  "commandId": "uuid",
  "ackedAt": "ISO-8601",
  "clientSentAt": "ISO-8601"
}
```

Validation / offline / rate-limit failures publish `kind: "nack"` to the companion with `code` + `error`.

## Rate limit

`60` commands / `10` s per `accountId` + sender device (`rl:remote:{accountId}:{senderDeviceId}`).

## Pending ack map

`rt:cmd:{commandId}` (TTL 5s) maps to the companion sender so a TV ack on any BFF node fans out to `dev:{senderDeviceId}`. Stored on the session Redis client (`REDIS_URL` or in-memory stand-in).
