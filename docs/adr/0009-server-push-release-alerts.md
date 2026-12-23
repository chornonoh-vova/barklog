---
status: accepted
---

# Deliver release alerts as server push

Agreed on 2026-11-13; partially implemented: device registration, alerts, scheduling and delivery exist; removing devices Expo reports as unregistered (#81) and the "Start Playing" action (#88) do not. Delivery is off until `ALERTS_ENABLED` is set in the deployment.

Release alerts are delivered by the server through the Expo Push Service, not scheduled as local notifications on the device. A "date announced", "delayed" or "moved up" alert is an observation of the mirror changing during a sync; a device that stays closed cannot see it, and local schedules would keep a stale date. Server delivery also keeps one authority for whether an alert exists, consistent with [server-authoritative backlog writes](0002-server-authoritative-backlog-writes.md).

A release alert belongs to a backlog entry and is deleted with it, so only backlog games can produce notifications. Each alert records what the user was last told; a scheduler compares the mirror against that record inside the user's alert window (the chosen local time to four hours later, never past midnight), rather than diffing consecutive syncs. Missed runs and failed sends retry within the window, several changes between runs produce one notification about the final state, a game is notified at most once per local day, and nothing is sent at night. A finished alert re-arms silently when the game gets a precise date in the future again, so a delay after release day is still covered. Only a precise (day) release date is ever announced or counted down; vague dates are never presented as a day.

Amended on 2026-12-21 ([#157](https://github.com/chornonoh-vova/barklog/issues/157)): an alert follows either the game's release date ("Any platform", the default) or the earliest release date of the platforms the user picked, because a game can be out on some platforms and still upcoming on others. The scheduler compares that date against last-told exactly as before; platforms never enter the transition rules. Regions are not distinguished, and a platform IGDB does not list for the game cannot be picked.

Amended on 2026-12-22 ([#88](https://github.com/chornonoh-vova/barklog/issues/88)): a notification action that changes the backlog opens the app and shows the result there; it is not a silent background write. "Start Playing" on a release-day notification opens the game page and moves the game from Waiting to Playing. It uses the ordinary backlog write, after checking that the notification was sent to the signed-in account and that the server still has the game as Waiting.

Push device registrations belong to a user and are reassigned when another account registers the same token; the app registers whenever the signed-in user changes. Sign-out removes the registration on a best-effort basis before the session ends, extending the [account-switch isolation](0004-account-switch-isolation.md) rule to notifications. Whenever the app finds itself signed out, however that happened, it also turns push off on the device, which needs no session.

## Rejected alternatives

- Local notifications scheduled on the device: no way to learn date changes while the app is closed, and the 64 pending-notification limit.
- Diffing each sync's changes into notification events: couples the sync to delivery and loses changes when a send fails.
- One alert per platform: a user on two platforms would get two notifications about the same game; following the earliest picked platform answers "when can I play it" once.
- Always following the game's first release: useless for a player whose platform comes later.
- "Start Playing" as a background action that leaves the app closed: a device check showed it can work, but the user would not see whether the game moved, and a failure would be silent. It would also need its own endpoint for the account and status checks.

## Known limits

- A release-day notification that cannot be delivered for the whole alert window (an outage of about four hours) is not sent later; the next day the game is past release and the alert completes silently. The same happens when the game was already notified earlier that day about a change. Change notifications are not lost: they go out in the next day's window.
- Delivery is at least once: if the worker stops after Expo accepted a notification but before the alert's new state is saved, the next run sends it again.
- A session revoked while the app is closed leaves the device registered: the previous account's alerts can still arrive until the app is next opened. The server row stays until the token is reassigned or reported unregistered.
- Notification copy is rendered on the server per device language, because Expo push does not carry iOS localization keys.

## Evidence

- [Release alerts design](../superpowers/specs/2026-11-13-release-alerts-and-countdowns-design.md)
