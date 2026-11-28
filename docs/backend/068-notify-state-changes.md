# BE-068: Notify other devices of state changes

- **Status:** Implemented (MVP)
- **Refs:** SRS §7; BE-062; BE-078; ADR-007
- **Code:** `NotifySyncStateChanged`, `state-changed-event`

## Goal

After a sync delta is stored, publish a `state_changed` hint on every other
non-revoked device channel so a connected peer pulls `GET /sync/state`
immediately. The event does not carry row payloads or source credentials.

## When it fires

| Write | Notify |
| --- | --- |
| Accepted playback or favorite (new `change_seq`) | Yes, `profileId` set |
| Idempotent replay or rejected playback | No |
| `POST /sync/events` batch | One coalesced event (max `changeSeq`, entity set) |
| Settings-only batch | No (settings are not a `/sync/state` entity) |
| Source create / update / delete | Yes, `profileId` null |
| Source connectivity test | No (does not allocate `change_seq`) |

The writing device is excluded. Revoked devices are excluded. Pub/Sub
(`dev:{deviceId}`, BE-078) delivers only to the node that holds that socket.
`devicesNotified` counts peers with `subscriberCount > 0`.

## Wire shape

Inner `payload` of the BE-077 `{ type: "event", channel, payload }` frame:

```json
{
  "type": "state_changed",
  "originDeviceId": "{uuid}",
  "profileId": "{uuid-or-null}",
  "changeSeq": 12,
  "entities": ["playback_state", "favorite"],
  "serverTimestamp": "2026-11-28T00:00:00.000Z"
}
```

`entities` is a subset of `playback_state` | `favorite` | `source`, in that order.

## Client pull

If the device's stored cursor is less than `changeSeq`, call
`GET /api/v1/sync/state?cursor={storedCursor}`. Use the stored cursor, not
`changeSeq - 1`, so missed hints are still covered. Offline devices keep
using the same pull on their next sync. This task does not send push.
