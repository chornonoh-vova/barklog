import { DATE_PRECISIONS, type DatePrecision } from "@repo/contracts";
import fc from "fast-check";

import {
  localDay,
  toReleaseDate,
  type AlertState,
  type CalendarDay,
  type ReleaseDate,
} from "../src/index.js";

/** Instants in 2000–2099 (Pacific/Kiritimati was UTC−10 until 1995). */
export const instant = fc
  .integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2099, 11, 31) })
  .map((ms) => new Date(ms));

export const calendarDay = instant.map((at) => localDay(at, "UTC"));

export const precision = fc.constantFrom<DatePrecision | null>(...DATE_PRECISIONS, null);

/** Any wire/DB pair, normalised the way every caller must. */
export const releaseDate = fc
  .tuple(fc.option(instant, { nil: null }), precision)
  .map(([at, p]) => toReleaseDate(at, p));

const MS_PER_DAY = 86_400_000;

/** The day `offset` days after `day`. */
export function shiftDay(day: CalendarDay, offset: number): CalendarDay {
  return localDay(new Date(Date.parse(day) + offset * MS_PER_DAY), "UTC");
}

/** Any precision, with a timestamp within a few days of `today` so the edges come up often. */
export function releaseDateNear(today: CalendarDay): fc.Arbitrary<ReleaseDate> {
  return fc
    .tuple(fc.option(fc.integer({ min: -3, max: 3 }), { nil: null }), precision)
    .map(([offset, p]) =>
      toReleaseDate(offset === null ? null : new Date(Date.parse(shiftDay(today, offset))), p),
    );
}

/** Any alert state on `today`, last notified recently if at all. */
export function alertStateNear(today: CalendarDay): fc.Arbitrary<AlertState> {
  return fc.record({
    told: releaseDateNear(today),
    done: fc.boolean(),
    notifiedOn: fc.option(
      fc.integer({ min: -2, max: 0 }).map((offset) => shiftDay(today, offset)),
      { nil: null },
    ),
  });
}

/** A local day with an alert and a mirror close to it. */
export const alertScenario: fc.Arbitrary<{
  today: CalendarDay;
  alert: AlertState;
  mirror: ReleaseDate;
}> = calendarDay.chain((today) =>
  fc.record({
    today: fc.constant(today),
    alert: alertStateNear(today),
    mirror: releaseDateNear(today),
  }),
);
