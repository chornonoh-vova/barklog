---
status: accepted
---

# Serve games from a local mirror

Game requests read the Postgres mirror rather than calling IGDB. A separate worker owns sync runs, keeping IGDB credentials, throttling and ingestion off the request path and allowing searches to use local ranking and indexes.

Page writes are transactional and replay-safe; a failed run leaves the successful watermark unchanged so its range can be fetched again. Incremental reads overlap the watermark to account for IGDB's second-resolution timestamps. A session-scoped advisory lock prevents concurrent runs; a successful run records its watermark before requesting a search-cache version bump. Cache availability is best-effort, so successful ingestion does not require Valkey to acknowledge that bump.

## Losing the lock

The lock lives on one connection. If that connection drops, Postgres frees the lock and another worker may start, so the running job is told to stop: a sync stops before its next page and is recorded as failed, and a release alerts run stops before its next alert. Work already in flight finishes, so a short overlap is possible; page writes are replay-safe and alert delivery is at least once ([ADR-0009](0009-server-push-release-alerts.md)).

A shutdown stops a run at the same points: the worker waits up to 25 seconds for it before closing its connections.

The connection is released on every path. When unlocking fails it is closed instead of reused, which frees the lock.

## Evidence

- [Original mirror plan](../superpowers/plans/2026-08-25-barklog-mirror-foundation.md)
- [Game request and cache design](../superpowers/specs/2026-08-25-barklog-api-design.md)
- [Sync orchestration](../../apps/worker/src/sync.ts), [page persistence](../../apps/worker/src/persist.ts), [watermark queries](../../packages/db/src/queries/sync-runs.ts)
- [Sync tests](../../apps/worker/test/sync.test.ts), [replay tests](../../apps/worker/test/persist.test.ts), [lock tests](../../apps/worker/test/lock.test.ts)
