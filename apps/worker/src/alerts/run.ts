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
  toCalendarDay,
  type AlertState,
  type ReleaseDate,
} from "@repo/release-dates";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExpoPushMessage } from "expo-server-sdk";
import type pg from "pg";

import { withAdvisoryLock } from "../lock.js";
import type { PushClient } from "./expo.js";
import { alertMessage } from "./message.js";

const log = getLogger(["worker", "alerts"]);

export const ALERTS_LOCK_KEY = 8823002;

export interface AlertDeps {
  db: NodePgDatabase<typeof schema>;
  pool: pg.Pool;
  push: PushClient;
  now: () => Date;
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
    const run = await withAdvisoryLock(deps.pool, ALERTS_LOCK_KEY, () => notifyDueUsers(deps));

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

async function notifyDueUsers(deps: AlertDeps): Promise<AlertCounts> {
  const counts: AlertCounts = { due: 0, sent: 0, failed: 0 };

  for (const user of await listAlertUsers(deps.db)) {
    try {
      await notifyUser(deps, user, counts);
    } catch (error) {
      log.error("Release alerts for {userId} failed: {message}", {
        userId: user.userId,
        message: messageOf(error),
      });
    }
  }

  return counts;
}

async function notifyUser(deps: AlertDeps, user: AlertUser, counts: AlertCounts): Promise<void> {
  const { db, now } = deps;
  const { userId } = user;
  const lastRunOn = user.lastRunOn === null ? null : toCalendarDay(user.lastRunOn);

  // The clock is read per user, so a long run never sends after a window ends.
  const due = dueAlertRun({ ...user, lastRunOn }, now());
  if (due === null) return;
  counts.due += 1;

  const [alerts, devices] = await Promise.all([
    listUserAlerts(db, userId),
    listPushDevices(db, userId),
  ]);
  let allAccepted = true;

  for (const alert of alerts) {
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
          platforms: platforms.map(({ name }) => name),
          device,
          minutesToMidnight: due.minutesToMidnight,
        }),
      );

      if (!(await anyAccepted(deps.push, messages))) {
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

function alertState(alert: UserAlert): AlertState {
  const day = alert.toldReleaseDate === null ? null : toCalendarDay(alert.toldReleaseDate);

  return {
    told: { day, precision: alert.toldPrecision } as ReleaseDate,
    done: alert.completedAt !== null,
    notifiedOn: alert.notifiedOn === null ? null : toCalendarDay(alert.notifiedOn),
  };
}

/** One device is enough: the others miss this one rather than all getting it twice. */
async function anyAccepted(push: PushClient, messages: ExpoPushMessage[]): Promise<boolean> {
  try {
    const tickets = await push.send(messages);

    for (const ticket of tickets) {
      if (ticket.status === "error") {
        log.warn("Expo rejected a notification: {error}", {
          error: ticket.details?.error ?? messageOf(ticket),
        });
      }
    }
    return tickets.some(({ status }) => status === "ok");
  } catch (error) {
    log.warn("Sending a notification failed: {message}", { message: messageOf(error) });
    return false;
  }
}

/** Expo quotes push tokens in its messages; they must stay out of the logs. */
function messageOf(error: unknown): string {
  const { message } = error as { message: string };
  return message.replace(/Expo(nent)?PushToken\[[^\]]*\]/g, "[push token]");
}
