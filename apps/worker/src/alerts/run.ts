import { isDeepStrictEqual } from "node:util";

import { getLogger } from "@logtape/logtape";
import {
  listAlertUsers,
  listPushDevices,
  listUserAlerts,
  saveAlertState,
  setAlertsRunOn,
  type AlertUser,
  type schema,
  type UserAlert,
} from "@repo/db";
import {
  alertRelease,
  dueAlertRun,
  evaluateAlert,
  storedReleaseDate,
  toCalendarDay,
  type AlertState,
} from "@repo/release-dates";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type pg from "pg";

import { withAdvisoryLock } from "../lock.js";
import { messageOf, type PushClient } from "./expo.js";
import { alertMessage, type DeviceMessage } from "./message.js";
import { checkReceipts, recordTickets } from "./receipts.js";

const log = getLogger(["worker", "alerts"]);

export const ALERTS_LOCK_KEY = 8823002;

export interface AlertDeps {
  db: NodePgDatabase<typeof schema>;
  pool: pg.Pool;
  push: PushClient;
  now: () => Date;
  signal?: AbortSignal;
}

/** `due` counts users; `sent` and `failed` count notifications. */
export interface AlertCounts {
  due: number;
  sent: number;
  failed: number;
}

export type AlertRunResult =
  { status: "skipped" } | { status: "complete"; counts: AlertCounts } | { status: "failed" };

export async function runAlerts(deps: AlertDeps): Promise<AlertRunResult> {
  try {
    const run = await withAdvisoryLock(
      deps.pool,
      ALERTS_LOCK_KEY,
      async (signal) => {
        await checkReceipts(deps).catch((error: unknown) => {
          log.error("Checking push receipts failed: {message}", { message: messageOf(error) });
        });
        return notifyDueUsers({ ...deps, signal });
      },
      deps.signal,
    );

    if (!run.locked) {
      log.info("Another release alerts run holds the lock; skipping.");
      return { status: "skipped" };
    }

    log.info("Release alerts run complete: {sent} sent, {failed} failed, {due} users due.", {
      ...run.value,
    });
    return { status: "complete", counts: run.value };
  } catch (error) {
    log.error("Release alerts run failed: {message}", { message: messageOf(error) });
    return { status: "failed" };
  }
}

type RunDeps = AlertDeps & { signal: AbortSignal };

async function notifyDueUsers(deps: RunDeps): Promise<AlertCounts> {
  const counts: AlertCounts = { due: 0, sent: 0, failed: 0 };

  for (const user of await listAlertUsers(deps.db)) {
    deps.signal.throwIfAborted();
    try {
      await notifyUser(deps, user, counts);
    } catch (error) {
      log.error("Release alerts for {userId} failed: {message}", {
        userId: user.userId,
        message: messageOf(error),
      });
    }
  }

  deps.signal.throwIfAborted();
  return counts;
}

async function notifyUser(deps: RunDeps, user: AlertUser, counts: AlertCounts): Promise<void> {
  const { db, now, signal } = deps;
  const { userId } = user;

  // The clock is read per user, so a long run never sends after a window ends.
  const due = dueAlertRun({ ...user, lastRunOn: dayOrNull(user.lastRunOn) }, now());
  if (due === null) return;
  counts.due += 1;

  const [alerts, devices] = await Promise.all([
    listUserAlerts(db, userId),
    listPushDevices(db, userId),
  ]);
  let allAccepted = true;

  for (const alert of alerts) {
    // Not marked as run for the day, so the next run does the rest.
    if (signal.aborted) return;

    const state = alertState(alert);
    const { date, platforms } = alertRelease(alert.releases, alert.platforms);
    const { notification: kind, next } = evaluateAlert(state, date, due.today);

    if (kind !== null) {
      const messages = devices.map((device) =>
        alertMessage({
          userId,
          game: { id: alert.gameId, name: alert.gameName },
          kind,
          date,
          platforms: platforms.map(({ abbreviation, name }) => abbreviation ?? name),
          device,
          minutesToMidnight: due.minutesToMidnight,
        }),
      );

      if (!(await anyAccepted(deps, messages))) {
        counts.failed += 1;
        allAccepted = false;
        continue;
      }
      counts.sent += 1;
    } else if (isDeepStrictEqual(next, state)) {
      continue;
    }

    await saveAlertState(
      db,
      { userId, gameId: alert.gameId, platforms: alert.platforms },
      {
        toldReleaseDate: next.told.day,
        toldPrecision: next.told.precision,
        done: next.done,
        notifiedOn: next.notifiedOn,
        releaseNotified: kind === "releaseDay",
      },
      now(),
    );
  }

  if (allAccepted) await setAlertsRunOn(db, userId, due.today);
}

const dayOrNull = (day: string | null) => (day === null ? null : toCalendarDay(day));

function alertState(alert: UserAlert): AlertState {
  return {
    told: storedReleaseDate(alert.toldReleaseDate, alert.toldPrecision),
    done: alert.completedAt !== null,
    notifiedOn: dayOrNull(alert.notifiedOn),
  };
}

/** One device is enough: the others miss this one rather than all getting it twice. */
async function anyAccepted(deps: AlertDeps, messages: DeviceMessage[]): Promise<boolean> {
  const sentAt = deps.now();

  try {
    const tickets = await deps.push.send(messages);

    await recordTickets(
      deps.db,
      tickets.map((ticket, i) => ({ token: messages[i]!.to, ticket })),
      sentAt,
    );
    return tickets.some(({ status }) => status === "ok");
  } catch (error) {
    log.warn("Sending a notification failed: {message}", { message: messageOf(error) });
    return false;
  }
}
