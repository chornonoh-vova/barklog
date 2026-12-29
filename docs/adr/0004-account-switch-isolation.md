---
status: accepted
---

# Isolate personal data across account switches

Personal device data belongs to a Clerk user id, not merely to a signed-in session. Detect account switches by user id because one signed-in account can replace another without a signed-out interval; a signed-out cold start also needs to clear data left by a revoked session.

The intended rule is that recents, query data and widget data from the previous account must not carry into the next account. Persisted backlog keys are per-account, and persistence has a stop guard for delayed restores and queued saves. Clerk's pending authentication flow must not be mistaken for sign-out.

## Widget work

Widget pushes run in a queue that belongs to one account. Clearing starts a new queue, so the signed-out widgets do not wait for the old account's downloads and a later push cannot replace the clear. A job left in an old queue publishes nothing more; covers it finishes downloading are deleted unless the current account wants them too. Decided and implemented 2026-12-29 (#199).

A native call already made cannot be recalled, and the device can suspend the app before a clear runs; the next launch clears again.

## Evidence

- [Widget design: account-switch clearing](../superpowers/specs/2026-10-21-home-screen-widgets-design.md)
- [Authentication coordination](../../apps/mobile/src/lib/auth/auth-gate.tsx), [persistence guard](../../apps/mobile/src/lib/query/query-persist-policy.ts), [widget queue](../../apps/mobile/src/features/widgets/sync.ts)
- [Authentication tests](../../apps/mobile/src/lib/auth/auth-gate.test.tsx), [widget queue tests](../../apps/mobile/src/features/widgets/sync.test.ts)
