/**
 * A zoneless `YYYY-MM-DD` day: release dates are UTC days, "today" is the user's
 * local day. Build with {@link toCalendarDay} or {@link localDay}, never by slicing.
 */
export type CalendarDay = string & { readonly __calendarDay: unique symbol };

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
export const MINUTES_PER_DAY = 1440;

/** Validates a `YYYY-MM-DD` string (for example a Postgres `date`) as a calendar day. */
export function toCalendarDay(value: string): CalendarDay {
  const match = DAY_PATTERN.exec(value);
  if (match) {
    const [, year, month, day] = match.map(Number) as [number, number, number, number];
    // setUTCFullYear, unlike Date.UTC, does not map years 0–99 onto 1900–1999.
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return value as CalendarDay;
    }
  }
  throw new RangeError(`Not a calendar day: ${JSON.stringify(value)}`);
}

// Offset required: without one `Date` uses the host zone, so server and device would disagree.
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Parses a `Date` or zoned ISO 8601 string; anything else throws `RangeError`. */
export function toInstant(instant: Date | string): Date {
  const date =
    typeof instant === "string"
      ? new Date(INSTANT_PATTERN.test(instant) ? instant : Number.NaN)
      : instant;
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Not an instant: ${JSON.stringify(instant)}`);
  }
  return date;
}

/** The UTC calendar day of an instant. */
export function utcDay(instant: Date): CalendarDay {
  return instant.toISOString().slice(0, 10) as CalendarDay;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    // Gregorian calendar and Latin digits pinned so the device locale cannot change the parts.
    formatter = new Intl.DateTimeFormat("en-CA-u-ca-gregory-nu-latn", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function wallClock(
  instant: Date | string,
  timeZone: string,
): { day: CalendarDay; minutes: number } {
  const fields: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const { type, value } of formatterFor(timeZone).formatToParts(toInstant(instant))) {
    fields[type] = value;
  }
  return {
    day: toCalendarDay(`${fields.year}-${fields.month}-${fields.day}`),
    minutes: Number(fields.hour) * 60 + Number(fields.minute),
  };
}

/** The day an instant falls on in an IANA zone (pass `"UTC"` if unknown); throws `RangeError`. */
export function localDay(instant: Date | string, timeZone: string): CalendarDay {
  return wallClock(instant, timeZone).day;
}

/** The wall-clock time in an IANA zone, as minutes after midnight (0–1439); throws `RangeError`. */
export function localMinutes(instant: Date | string, timeZone: string): number {
  return wallClock(instant, timeZone).minutes;
}

export function addDays(day: CalendarDay, days: number): CalendarDay {
  return utcDay(new Date(Date.parse(day) + days * MS_PER_DAY));
}

/** The first instant of a day in an IANA zone; throws `RangeError` for an unknown one. */
export function dayStart(day: CalendarDay, timeZone: string): Date {
  let start = new Date(day);
  const correct = () => {
    const local = wallClock(start, timeZone);
    const minutes = daysBetween(day, local.day) * MINUTES_PER_DAY + local.minutes;
    start = new Date(start.getTime() - minutes * 60_000);
  };

  correct();
  // Again, in case the clocks changed between the two instants.
  correct();
  // Still the day before: clocks skip this midnight, and the day starts after the gap.
  if (localDay(start, timeZone) !== day) correct();

  return start;
}

/** Whole calendar days from `from` to `to`: positive when `to` is later. */
export function daysBetween(from: CalendarDay, to: CalendarDay): number {
  return (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
}
