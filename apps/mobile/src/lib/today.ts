import { dayStart, localDay, type CalendarDay } from "@repo/release-dates";
import { getCalendars } from "expo-localization";

export function deviceTimeZone(): string {
  return getCalendars()[0].timeZone ?? "UTC";
}

/** A zone newer than Hermes' tz data falls back to UTC instead of throwing. */
function inDeviceZone<T>(read: (timeZone: string) => T): T {
  try {
    return read(deviceTimeZone());
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return read("UTC");
  }
}

export function localToday(now: Date = new Date()): CalendarDay {
  return inDeviceZone((timeZone) => localDay(now, timeZone));
}

export function localMidnight(day: CalendarDay): Date {
  return inDeviceZone((timeZone) => dayStart(day, timeZone));
}
