# Release Alert Delivery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send release alert notifications from the worker (#80), prune dead push tokens (#81) and add the "Start Playing" action (#88).

**Architecture:** A second cron in the worker takes its own Postgres advisory lock, finds users inside their alert window, runs `evaluateAlert` per alert, sends through `expo-server-sdk` and saves each alert's next state once Expo accepts it. #81 stores ticket ids and reads their receipts on a later run. #88 adds one conditional-update endpoint and a notification action that opens the app on the game page and moves the game to Playing.

**Tech Stack:** node-cron, Drizzle + Postgres, `expo-server-sdk`, i18next, Hono, valibot, Vitest + Testcontainers (Docker), Expo SDK 58, Jest.

**Spec:** [release alerts design](../specs/2026-11-13-release-alerts-and-countdowns-design.md), _Scheduler and delivery_ and _Notifications plumbing_; [ADR-0009](../../adr/0009-server-push-release-alerts.md), [ADR-0010](../../adr/0010-release-date-state-functions.md), [ADR-0011](../../adr/0011-shared-translations-package.md).

## Order of work

| Step | What                                    | Branch / PR                     | Needs you             |
| ---- | --------------------------------------- | ------------------------------- | --------------------- |
| 1    | #80 scheduler and delivery (Tasks 1–4)  | `worker/release-alert-delivery` | Copy review in the PR |
| 2    | #81 receipts and token pruning (Task 5) | `worker/prune-push-tokens`      | Nothing               |
| 3    | #88 "Start Playing" (Tasks 6–7)         | `mobile/start-playing-action`   | Device checks         |

**Decided 2026-12-22:** "Start Playing" opens the app on the game page, instead of working in the background as the design and #88 say. The user sees the new status, or an error. A device check before this decision showed that the background version can work (one force-quit tap reached the API with the Clerk session in 1.8 seconds), so this is a product choice and not a technical limit.

One `gh stack`, one PR per ticket. On each PR: tests first, simplify, trim comments, full checks, push. You merge.

## What is needed from you, and when

1. **Any time before enabling:** create `EXPO_ACCESS_TOKEN` in the Expo account that owns the app, preferably for a robot user with the lowest role that can send. Put it in Dokploy only, not in chat or the repo. A missing token does not block merging or deploying: the job is off by default.
2. **After #80 merges:** deploy in Dokploy, with `ALERTS_ENABLED` unset. This also applies migration 0012 if production does not have it yet.
3. **Before enabling:** confirm the backfill in the production database. The closing note on #154 says the production full sync has run and #76 is closed, so this is a check, not a new sync:

   ```sql
   SELECT status, started_at, finished_at, counts FROM sync_runs ORDER BY started_at DESC LIMIT 10;
   SELECT count(*) AS games, count(*) FILTER (WHERE release_date_precision IS NULL) AS unclassified FROM games;
   SELECT count(DISTINCT game_id) AS games_with_platform_dates FROM game_release_dates;
   ```

   Expected: a `success` run whose `counts.games` is close to the whole mirror, few unclassified games, and many games with platform dates. If not, run `worker --full` first (README, _Deploying_).

4. **To enable:** set `ALERTS_ENABLED=true` in Dokploy and redeploy the worker. Send me the first `Release alerts run complete` log line. It will probably say 0 due users, because no App Store build can turn an alert on.
5. **To prove delivery:** install a 1.4.0 TestFlight build that points at production, turn on an alert, and confirm that one notification arrives.
6. **Before #88 merges:** the device checks in Task 7.

**Not in this stack:** #176. Turn on Expo's push security only after item 5 shows production sending with the token, and before 1.4.0 goes to the App Store.

## Global Constraints

- `ALERTS_CRON` defaults to `*/30 * * * *`. Advisory lock separate from `SYNC_LOCK_KEY` (8823001).
- Nothing is sent outside `alertWindow(release_alert_minutes)`: the chosen time to four hours later, never past local midnight.
- The worker holds no date logic; every date question goes to `@repo/release-dates` (100% coverage enforced).
- User-facing copy lives only in `@repo/i18n`, in en, uk, ru, de and es.
- Interruption level `active` for `announced` and `releaseDay`, `passive` for the rest; never `time-sensitive`; no badge.
- `threadId` `release-alerts`; `categoryId` `release-day` or `release-update`; `data` is `{ url: "barklog://notification/game/<id>", gameId, userId }`.
- Alert state changes only after Expo accepts a ticket for at least one device. `release_alerts_run_on` is set only when every notification of the run was accepted.
- Never log push tokens or the access token.
- No native modules in the app. New dependencies must be at least 3 days old: `expo-server-sdk` 8.1.0 came out on 2026-12-21, so lock 8.0.0.

## Decisions made here (not in the spec)

- **Off switch.** `ALERTS_ENABLED` (`true`/`false`, default `false`). `true` without `EXPO_ACCESS_TOKEN` stops the worker at startup with a clear message. An empty token counts as missing, because compose passes `${EXPO_ACCESS_TOKEN:-}`.
- **Named platforms are the ones that share the alert's date** (`alertRelease().platforms`), not every pick. With PS5 on 15 January and PC undated, naming both would be wrong. If none is listed any more, the copy without platforms is used.
- **Platform names** are IGDB names without a trailing parenthesis, so "PC (Microsoft Windows)" reads "PC" as in #80's example.
- **Release-day notifications expire at local midnight** (`ttl`), so a phone that was off does not show "It's release day!" the next day. Other kinds have no `ttl`.
- **Sound:** `default` for active kinds, none for passive.
- **One Expo request per alert**, saved straight after it. This keeps the resend window after a crash to one alert.
- **A platform change made during a send wins.** The save applies only if the alert's `platforms` are unchanged since it was read.
- **Notification copy is a separate export**, `@repo/i18n/notifications`, like `/landing`, so it stays out of the app bundle.

## Review Focus

1. The only device of a user is dead: every run in the window fails for them. #80 must not block other users; #81 ends it by deleting the token.
2. A stored time zone the worker's ICU rejects: that user is skipped with a warning, and everyone else is still sent to.
3. The user turns the alert off, removes the game or changes platforms between the read and the save: nothing is recreated or overwritten.
4. A long run crosses a user's window end: the clock is read per user, so nothing goes out late.
5. A token is registered again after a send whose receipt says `DeviceNotRegistered`: the fresh registration must survive.

---

## PR 1: #80

### Task 1: Who is due (`packages/release-dates`)

**Files:** Modify `src/day.ts`, `src/alert.ts`, `src/index.ts`, `README.md`; Test `test/day.test.ts`, `test/alert.test.ts`

**Produces:**

- `localMinutes(instant: Date | string, timeZone: string): number`: minutes after local midnight by the wall clock, 0–1439.
- `dueAlertRun(user: { alertMinutes: number; timeZone: string; lastRunOn: CalendarDay | null }, now: Date): { today: CalendarDay; minutesToMidnight: number } | null`

- [ ] **Step 1: Failing tests**
  - `localMinutes`: `2027-01-15T07:30Z` is 510 in `Europe/Berlin`, 795 in `Asia/Kathmandu`, 450 in `UTC`; midnight is 0, not 1440; both sides of the Berlin DST change on 2027-03-28.
  - `dueAlertRun` with 540 in UTC: null at 08:59, due at 09:00 and 12:59, null at 13:00. With 1380: due at 23:59, null at 00:00 the next day.
  - `lastRunOn` today or later gives null; yesterday or null gives due. `minutesToMidnight` at 09:00 is 900. An unknown zone throws `RangeError`.
  - Property: when due, `localMinutes` is inside `alertWindow(alertMinutes)` and `today === localDay(now, timeZone)`.
- [ ] **Step 2:** `pnpm --filter @repo/release-dates test`. Expected: FAIL, functions not exported.
- [ ] **Step 3: Implement** with a cached `Intl.DateTimeFormat` using `hourCycle: "h23"`.
- [ ] **Step 4:** Run again. Expected: PASS at 100% coverage.
- [ ] **Step 5: Commit** `feat(release-dates): decide when a user's alerts are due (#80)`

### Task 2: Notification copy (`packages/i18n`)

**Files:** Create `src/locales/{en,uk,ru,de,es}/notifications.json`, `src/notifications.ts`; Modify `package.json` (export `./notifications`, dependency `i18next` `^27.2.15`); Test `test/copy.test.ts`, `test/notifications.test.ts` (new)

**Produces**, from `@repo/i18n/notifications`:

- `releaseAlertBody(input: { kind: AlertNotification; date: ReleaseDate; platforms: readonly string[] }, language: Language): string`
- `notifications: Record<Language, NotificationCopy>`

English copy; the other four are translated in the PR for your review:

| Key                   | Any platform                                       | With platforms                                                       |
| --------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| `announced`           | Release date announced: {{date}}.                  | Release date announced for {{platforms}}: {{date}}.                  |
| `delayed`             | Delayed to {{date}}.                               | Delayed on {{platforms}} to {{date}}.                                |
| `movedUp`             | Good news: coming earlier, on {{date}}.            | Good news: coming earlier to {{platforms}}, on {{date}}.             |
| `dateUnconfirmed`     | The release date is no longer confirmed: {{date}}. | The release date for {{platforms}} is no longer confirmed: {{date}}. |
| `dateUnconfirmedNone` | The release date is no longer confirmed.           | The release date for {{platforms}} is no longer confirmed.           |
| `releaseDay`          | It's release day! Enjoy 🎉                         | It's release day on {{platforms}}! Enjoy 🎉                          |

- [ ] **Step 1: Failing tests**
  - Parity: all five languages have the same keys, no empty strings and English's placeholders, as for `landing`.
  - `announced`, 2027-01-15, `["PlayStation 5"]`, en: `Release date announced for PlayStation 5: 15 January 2027.`
  - `releaseDay`, `["PC"]`, en: `It's release day on PC! Enjoy 🎉`; `[]`: `It's release day! Enjoy 🎉`.
  - `delayed` with `["PC", "PlayStation 5"]` joins `PC and PlayStation 5` in en and `PC und PlayStation 5` in de.
  - `dateUnconfirmed` with Q3 2027 ends `no longer confirmed: Q3 2027.`; with precision `none` it ends `no longer confirmed.`
  - A platform name containing `&` or `<` comes out unescaped.
- [ ] **Step 2:** `pnpm --filter @repo/i18n test`. Expected: FAIL.
- [ ] **Step 3: Implement** with an i18next instance created in this module (`escapeValue: false`), `formatReleaseDate`, and `Intl.ListFormat(formatLocale(language), { type: "conjunction" })`.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(i18n): release alert notification copy (#80)`

### Task 3: Queries (`packages/db`)

**Files:** Modify `src/queries/release-alerts.ts`, `src/queries/push-devices.ts`, `src/queries/users.ts`; Test `test/release-alerts-queries.test.ts` (new)

**Produces:**

- `listAlertUsers(db): Promise<{ userId: string; alertMinutes: number; timeZone: string; lastRunOn: string | null }[]>`: users with a time zone, at least one alert and at least one device.
- `listUserAlerts(db, userId): Promise<UserAlert[]>`, where `UserAlert = { gameId; gameName; platforms: ReleaseAlertPlatforms; toldReleaseDate; toldPrecision; completedAt; notifiedOn; releases: GameReleaseDates }`, ordered by `gameId`.
- `listPushDevices(db, userId): Promise<{ token: string; locale: string }[]>`
- `saveAlertState(db, alert: { userId; gameId; platforms: ReleaseAlertPlatforms }, state: { toldReleaseDate; toldPrecision; done: boolean; notifiedOn; releaseNotified: boolean }, now: Date): Promise<boolean>`
- `setAlertsRunOn(db, userId, day: string): Promise<void>`

- [ ] **Step 1: Failing tests**
  - `listAlertUsers` leaves out a user with no zone, no device or no alert, and lists a user with two devices once.
  - `listUserAlerts` returns platform releases for each game and `"any"` for null platforms.
  - `saveAlertState`: `done` sets `completed_at` and keeps an existing value; not done clears it and keeps `release_notified_at`; `releaseNotified` sets `release_notified_at`.
  - `saveAlertState` returns false and changes nothing when the platforms differ or the alert is gone. It never changes the entry's `updated_at`.
- [ ] **Step 2:** `pnpm --filter @repo/db test`. Expected: FAIL.
- [ ] **Step 3: Implement**, guarding with `platforms IS NOT DISTINCT FROM`. No migration.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): queries for the release alert run (#80)`

### Task 4: The job (`apps/worker`)

**Files:**

- Create: `src/lock.ts` (moved out of `sync.ts`), `src/alerts/run.ts`, `src/alerts/message.ts`, `src/alerts/expo.ts`
- Modify: `src/sync.ts`, `src/env.ts`, `src/context.ts`, `src/index.ts`, `package.json`, `.env.example`, `compose.yaml`, `turbo.json`, `README.md`, ADR-0009, ADR-0011, the design's status
- Test: `test/alerts.test.ts`, `test/alert-message.test.ts`, `test/env.test.ts`

**Produces:**

- `withAdvisoryLock<T>(pool: pg.Pool, key: number, job: () => Promise<T>): Promise<{ locked: false } | { locked: true; value: T }>`
- `ALERTS_LOCK_KEY = 8823002`
- `interface PushClient { send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> }`
- `runAlerts(deps: { db; pool; push: PushClient; now: () => Date }): Promise<{ status: "skipped" } | { status: "complete"; counts: { due: number; sent: number; failed: number } }>`
- `alertMessage(input: { userId; alert: UserAlert; kind: AlertNotification; date: ReleaseDate; platforms: string[]; device: { token; locale }; minutesToMidnight: number }): ExpoPushMessage`

- [ ] **Step 1: Failing message tests:** exact payload for a German device on release day (title is the game name, `active`, `sound: "default"`, `ttl`, category, thread, `data`); `delayed` is `passive` with no sound or `ttl`; no message has a badge; an unknown locale falls back to English; "PC (Microsoft Windows)" reads "PC".
- [ ] **Step 2: Failing run tests** with a fake `PushClient`, a fixed clock and real Postgres:
  - One case per scenario row 2–8, 10, 14 and the unnumbered rows: what was sent, and the stored state.
  - Row 11: two games send two messages with one thread id. Row 13: a Playing entry still notifies; a removed one does not.
  - Forza Horizon 6 shape (PC and Xbox out, PS5 in the future, alert on PS5): announces the PS5 date and names only PlayStation 5.
  - A run missed at 09:00 is caught up at 11:30. At 13:00 nothing is sent; the change goes out the next day at 09:00.
  - One of two alerts fails: its state is unchanged and `release_alerts_run_on` stays null. The run 30 minutes later sends only that one, even after the other alert's mirror changed.
  - One device accepted and one rejected: the state advances and the run counts as complete.
  - Two `runAlerts` at once, and one straight after another, send each notification once.
  - Review Focus 1–4, one test each. For 3, change the alert inside the fake `send`.
- [ ] **Step 3: Failing env tests:** alerts are off by default; `ALERTS_ENABLED=true` with a missing or empty token throws and names `EXPO_ACCESS_TOKEN`; an empty token with alerts off is accepted.
- [ ] **Step 4:** `pnpm --filter worker test`. Expected: FAIL.
- [ ] **Step 5: Implement.** For each user: `dueAlertRun` with a fresh `now()`, then for each alert `evaluateAlert(state, alertRelease(releases, platforms).date, today)`. A null notification saves `next` only if it changed. Otherwise send to all devices, and save if any ticket is `ok`. A thrown send or all-error tickets count as failed and are logged with the Expo error code. Catch errors per user. Log `Release alerts run complete` with the counts on every run, including zero.
- [ ] **Step 6: Wire it up.** Schedule only when enabled; stop both tasks on shutdown; add the three variables to `compose.yaml`, `turbo.json` and `.env.example`. The README gets the variables and the enabling steps.
- [ ] **Step 7:** Run worker, db, i18n, release-dates and api tests, plus lint, check-types and `docker build --target worker --build-arg APP=worker .`. Expected: PASS.
- [ ] **Step 8: Register categories one at a time** in `apps/mobile/src/features/notifications/configure.ts`. Concurrent `setNotificationCategoryAsync` calls overwrite each other, so `release-day` can lose its hidden-preview text (seen on a device). Failing test first: the second category is registered only after the first resolves, and still is if the first rejects. Commit `fix(mobile): register notification categories one at a time (#80)`.
- [ ] **Step 9: Commit** `feat(worker): send release alert notifications on a schedule (#80)`, simplify, push, open the PR. The production criterion in #80 stays unticked until you enable the job.

---

## PR 2: #81

### Task 5: Receipts and pruning

**Files:** Modify `packages/db/src/schema/push-devices.ts`, `src/queries/push-devices.ts`, `src/testing.ts`; Generate `packages/db/drizzle/0013_*.sql`; Create `apps/worker/src/alerts/receipts.ts`; Modify `src/alerts/run.ts`, `src/alerts/expo.ts`; Test `apps/worker/test/receipts.test.ts`, `packages/db/test/push-devices-queries.test.ts`

**Produces:**

- Table `push_tickets`: `id` text PK (Expo receipt id), `token` text FK to `push_devices` `ON DELETE CASCADE`, `created_at`.
- `deleteStalePushDevice(db, token: string, sentAt: Date): Promise<boolean>`: deletes only if `updated_at` is before `sentAt`.
- `PushClient` gains `receipts(ids: string[]): Promise<Record<string, ExpoPushReceipt>>`.
- `checkReceipts(deps: { db; push; now: () => Date }): Promise<{ checked: number; pruned: number }>`

Runs at the start of each alerts run, inside the lock, for tickets at least 15 minutes old. Tickets with no receipt are kept until 24 hours old, then dropped, because Expo keeps receipts for about a day.

- [ ] **Step 1: Failing tests**
  - A ticket from this run is not checked in the same run; one from 30 minutes ago is.
  - `DeviceNotRegistered` deletes the token and its tickets. `MessageRateExceeded` is logged, and the token stays.
  - `DeviceNotRegistered` on the **ticket** itself also deletes the token.
  - A token registered again after the send survives (Review Focus 5).
  - A missing receipt is retried, then dropped after 24 hours.
  - If fetching receipts throws, notifications are still sent.
  - Deleting a user removes their tickets.
- [ ] **Step 2:** Run db and worker tests. Expected: FAIL.
- [ ] **Step 3: Implement**, asking for at most 300 receipts per request. Generate the migration and check that it only adds.
- [ ] **Step 4:** Run again with lint and check-types. Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): prune push tokens Expo reports as unregistered (#81)`, simplify, push, open the PR.

---

## PR 3: #88

### Task 6: `POST /backlog/:gameId/start-playing`

**Files:** Modify `packages/contracts/src/backlog.ts`, `src/wire.ts`, `packages/db/src/queries/backlog.ts`, `apps/api/src/problems.ts`, `src/routes/backlog.ts`; Test `apps/api/test/start-playing.test.ts` (new)

**Produces:**

- `startPlayingSchema = v.strictObject({ forUser: v.pipe(v.string(), v.minLength(1)) })`
- `interface StartPlayingResponse { result: "moved" | "unchanged" }`
- `startPlaying(db, userId: string, gameId: number): Promise<boolean>`: one `UPDATE … WHERE status = 'waiting'` that also sets `updated_at`.
- Problem `ACCOUNT_MISMATCH: definition(409)` with client code `account_mismatch`, added to `PROBLEM_CODES`.

- [ ] **Step 1: Failing tests:** Waiting gives 200 `moved`, and rating and alert are kept; Playing, Completed and Abandoned give `unchanged` with `updated_at` untouched; a removed entry gives `unchanged` and is not recreated; another account's `forUser` gives 409 and changes neither backlog; a full free account can still move; a missing `forUser` gets the usual validation error.
- [ ] **Step 2:** `pnpm --filter api test`. Expected: FAIL.
- [ ] **Step 3: Implement**, comparing `forUser` before any query.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): start playing from a notification (#88)`

### Task 7: The action in the app

**Files:** Create `apps/mobile/src/features/notifications/start-playing.ts` and its test; Modify `configure.ts`, `notification-sync.tsx`, `src/lib/api/endpoints.ts`, `packages/i18n/src/locales/*/app.json` (`notifications.startPlaying`, "Start Playing", and the `account_mismatch` error copy), `CONTEXT.md` if needed, ADR-0009, the design; Test `configure.test.ts`, `endpoints.test.ts`, `test/routes/notifications.test.tsx`

**Produces:**

- `START_PLAYING_ACTION = "start-playing"`
- Endpoint `startPlaying(gameId: number, forUser: string): Promise<StartPlayingResponse>`
- `startPlayingFrom(data: unknown, api: Pick<Endpoints, "startPlaying">): Promise<StartPlayingResponse["result"] | null>`: null for malformed data; request errors are thrown to the caller.

**Behaviour:** the action opens the game page exactly like tapping the notification, sends one request, then refetches the backlog and the game. `moved` plays the success haptic, as any confirmed status change does. `unchanged` shows nothing extra: the page shows the true status. An error shows the app's usual error alert with the error haptic. On a cold start it waits for sign-in, as taps already do.

**Known gap:** `expo-notifications` cannot set an action icon, so `play.fill` would need native code. This ships text only, and the design is updated to say so.

- [ ] **Step 1: Failing tests:** `release-day` registers the action with `opensAppToForeground: true`, and `release-update` has none; the action opens the game page on a cold start and from another tab, with Home underneath; it sends the payload's `userId` as `forUser` exactly once; a plain tap sends no such request; a 409 and a network failure each show an alert; malformed data sends nothing.
- [ ] **Step 2:** `pnpm --filter mobile test`. Expected: FAIL.
- [ ] **Step 3: Implement** in `NotificationSync`, next to the existing tap handling.
- [ ] **Step 4:** Run again with lint and check-types. Expected: PASS.
- [ ] **Step 5: Commit** `feat(mobile): start playing from a release-day notification (#88)`, simplify, push, open the PR.
- [ ] **Step 6: Your device checks before merging**, on a build that talks to an API with Task 6:
  - App killed, then app in the background: the app opens on the game page and a Waiting game becomes Playing.
  - A game already Completed stays Completed.
  - A notification for account A, tapped while B is signed in, leaves B's backlog unchanged.
