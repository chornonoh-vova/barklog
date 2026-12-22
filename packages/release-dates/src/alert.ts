import { daysBetween, localDay, localMinutes, type CalendarDay } from "./day.js";
import type { ReleaseDate } from "./release.js";

/**
 * What a release alert last told its user. Platform-unaware: the caller picks
 * which release date the alert follows and passes it as the mirror.
 */
export interface AlertState {
  /** The release date the user was last told about (or opted in on). */
  told: ReleaseDate;
  /** Release day is behind the alert; only a later precise date re-arms it. */
  done: boolean;
  /** The user's local day of the last accepted notification. */
  notifiedOn: CalendarDay | null;
}

export type AlertNotification =
  "announced" | "delayed" | "movedUp" | "dateUnconfirmed" | "releaseDay";

/** `next` is persisted once `notification` is accepted, or straight away when it is `null`. */
export interface AlertEvaluation {
  notification: AlertNotification | null;
  next: AlertState;
}

/** Minutes after the chosen time during which the worker may send. */
export const ALERT_WINDOW_MINUTES = 240;

const MINUTES_PER_DAY = 1440;

/** The day of a precise date, or `null` for vague, `none` or unclassified. */
function preciseDay(date: ReleaseDate): CalendarDay | null {
  return date.precision === "day" ? date.day : null;
}

/** The state a new alert starts in: done when the precise release day is today or earlier. */
export function initialAlert(mirror: ReleaseDate, today: CalendarDay): AlertState {
  const day = preciseDay(mirror);
  return { told: mirror, done: day !== null && daysBetween(today, day) <= 0, notifiedOn: null };
}

/**
 * The release-alert transition: the design's scenario table, checked in its
 * order (done, notified today, unclassified mirror, release day or past,
 * unclassified last-told, then changes).
 */
export function evaluateAlert(
  alert: AlertState,
  mirror: ReleaseDate,
  today: CalendarDay,
): AlertEvaluation {
  const silent = (next: AlertState): AlertEvaluation => ({ notification: null, next });
  const notify = (notification: AlertNotification, done = false): AlertEvaluation => ({
    notification,
    next: { told: mirror, done, notifiedOn: today },
  });

  const mirrorDay = preciseDay(mirror);
  const daysToMirror = mirrorDay === null ? null : daysBetween(today, mirrorDay);

  // Row 10: re-arm silently on a precise future date; otherwise a done alert stays quiet.
  if (alert.done) {
    if (daysToMirror !== null && daysToMirror > 0)
      return silent({ ...alert, told: mirror, done: false });
    return silent(alert);
  }
  // Row 14: at most one notification per local day.
  if (alert.notifiedOn === today) return silent(alert);
  // An unclassified mirror is never trusted, so a day → null → day glitch loses nothing.
  if (mirror.precision === null) return silent(alert);
  // Rows 6 and 7: release day, whatever was told before. Row 8: past and never notified.
  if (daysToMirror === 0) return notify("releaseDay", true);
  if (daysToMirror !== null && daysToMirror < 0) return silent({ ...alert, done: true });
  // Opted in before classification: adopt the first classified state silently.
  if (alert.told.precision === null) return silent({ ...alert, told: mirror });

  const toldDay = preciseDay(alert.told);
  if (toldDay === null) {
    // Row 2; vague or none to another vague or none only updates last-told.
    return mirrorDay === null ? silent({ ...alert, told: mirror }) : notify("announced");
  }
  // Row 5.
  if (mirrorDay === null) return notify("dateUnconfirmed");
  // Rows 3 and 4.
  const shift = daysBetween(toldDay, mirrorDay);
  if (shift === 0) return silent(alert);
  return notify(shift > 0 ? "delayed" : "movedUp");
}

/**
 * The daily send window in minutes after local midnight: from the chosen time
 * for {@link ALERT_WINDOW_MINUTES}, never past midnight. Throws `RangeError`
 * for a time that is not a whole minute of the day.
 */
export function alertWindow(alertMinutes: number): { start: number; end: number } {
  if (!Number.isInteger(alertMinutes) || alertMinutes < 0 || alertMinutes >= MINUTES_PER_DAY) {
    throw new RangeError(`Not a time of day in minutes: ${alertMinutes}`);
  }
  return {
    start: alertMinutes,
    end: Math.min(alertMinutes + ALERT_WINDOW_MINUTES, MINUTES_PER_DAY),
  };
}

/**
 * The user's local day when their alerts should run now: inside the alert window and not yet
 * run that day. `null` otherwise. Throws `RangeError` for an unknown time zone.
 */
export function dueAlertRun(
  user: { alertMinutes: number; timeZone: string; lastRunOn: CalendarDay | null },
  now: Date,
): { today: CalendarDay; minutesToMidnight: number } | null {
  const today = localDay(now, user.timeZone);
  if (user.lastRunOn !== null && daysBetween(user.lastRunOn, today) <= 0) return null;

  const minutes = localMinutes(now, user.timeZone);
  const { start, end } = alertWindow(user.alertMinutes);
  if (minutes < start || minutes >= end) return null;

  return { today, minutesToMidnight: MINUTES_PER_DAY - minutes };
}
