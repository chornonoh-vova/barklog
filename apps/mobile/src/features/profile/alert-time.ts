import { RELEASE_ALERT_MINUTES_MAX, RELEASE_ALERT_MINUTES_STEP } from "@repo/contracts";
import { alertWindow } from "@repo/release-dates";

import { formatLocale, i18n } from "@/lib/i18n/instance";

const MIDNIGHT = 24 * 60;

export const ALERT_TIMES = Array.from(
  { length: RELEASE_ALERT_MINUTES_MAX / RELEASE_ALERT_MINUTES_STEP + 1 },
  (_, index) => index * RELEASE_ALERT_MINUTES_STEP,
);

export function formatTimeOfDay(minutes: number, is24Hour: boolean): string {
  return new Date(minutes * 60_000).toLocaleTimeString(formatLocale(), {
    hour: is24Hour ? "2-digit" : "numeric",
    minute: "2-digit",
    hourCycle: is24Hour ? "h23" : "h12",
    timeZone: "UTC",
  });
}

export function alertWindowText(minutes: number, is24Hour: boolean): string {
  const window = alertWindow(minutes);
  const start = formatTimeOfDay(window.start, is24Hour);

  return window.end === MIDNIGHT
    ? i18n.t("releaseAlerts.windowToMidnight", { start })
    : i18n.t("releaseAlerts.window", { start, end: formatTimeOfDay(window.end, is24Hour) });
}
