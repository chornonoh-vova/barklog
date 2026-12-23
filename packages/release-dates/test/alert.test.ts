import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  ALERT_WINDOW_MINUTES,
  alertWindow,
  daysBetween,
  dueAlertRun,
  evaluateAlert,
  initialAlert,
  localDay,
  localMinutes,
  releaseDisplay,
  toCalendarDay,
  type AlertEvaluation,
  type AlertState,
  type CalendarDay,
  type ReleaseDate,
} from "../src/index.js";
import { alertScenario, calendarDay, instant, releaseDateNear, shiftDay } from "./arbitraries.js";

const day = toCalendarDay;
const today = day("2027-06-05");
const yesterday = day("2027-06-04");

const precise = (d: string): ReleaseDate => ({ day: day(d), precision: "day" });
const month = (d: string): ReleaseDate => ({ day: day(d), precision: "month" });
const quarter = (d: string): ReleaseDate => ({ day: day(d), precision: "quarter" });
const year = (d: string): ReleaseDate => ({ day: day(d), precision: "year" });
const none: ReleaseDate = { day: null, precision: "none" };
const unclassified = (d: string | null): ReleaseDate => ({
  day: d === null ? null : day(d),
  precision: null,
});

const alert = (told: ReleaseDate, done = false, notifiedOn: CalendarDay | null = null) => ({
  told,
  done,
  notifiedOn,
});

const isPrecise = (date: ReleaseDate): boolean => date.precision === "day" && date.day !== null;

describe("evaluateAlert", () => {
  // Rows 11–13 (thread id, re-enabling, status changes) belong to the worker and the database.
  const cases: {
    name: string;
    alert: AlertState;
    mirror: ReleaseDate;
    expected: AlertEvaluation;
  }[] = [
    {
      name: "2: vague → precise in the future announces the date",
      alert: alert(quarter("2027-09-30"), false, yesterday),
      mirror: precise("2027-08-01"),
      expected: { notification: "announced", next: alert(precise("2027-08-01"), false, today) },
    },
    {
      name: "2: none → precise in the future announces the date",
      alert: alert(none),
      mirror: precise("2027-06-06"),
      expected: { notification: "announced", next: alert(precise("2027-06-06"), false, today) },
    },
    {
      name: "3: precise → later precise is a delay",
      alert: alert(precise("2027-07-01")),
      mirror: precise("2027-08-01"),
      expected: { notification: "delayed", next: alert(precise("2027-08-01"), false, today) },
    },
    {
      name: "4: precise → earlier precise is moved up",
      alert: alert(precise("2027-08-01")),
      mirror: precise("2027-07-01"),
      expected: { notification: "movedUp", next: alert(precise("2027-07-01"), false, today) },
    },
    {
      name: "5: precise → vague is no longer confirmed, even when the period ends earlier",
      alert: alert(precise("2027-08-15")),
      mirror: month("2027-07-31"),
      expected: { notification: "dateUnconfirmed", next: alert(month("2027-07-31"), false, today) },
    },
    {
      name: "5: precise → none is no longer confirmed",
      alert: alert(precise("2027-08-15")),
      mirror: none,
      expected: { notification: "dateUnconfirmed", next: alert(none, false, today) },
    },
    {
      name: "6: precise date is today: release day, then done",
      alert: alert(precise("2027-06-05"), false, yesterday),
      mirror: precise("2027-06-05"),
      expected: { notification: "releaseDay", next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "6: precise date moved to today: release day rather than moved up",
      alert: alert(precise("2027-06-20")),
      mirror: precise("2027-06-05"),
      expected: { notification: "releaseDay", next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "7: shadow drop from vague: release day only, not announced",
      alert: alert(year("2027-12-31")),
      mirror: precise("2027-06-05"),
      expected: { notification: "releaseDay", next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "7: shadow drop from none",
      alert: alert(none),
      mirror: precise("2027-06-05"),
      expected: { notification: "releaseDay", next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "7: shadow drop from unclassified",
      alert: alert(unclassified("2027-09-01")),
      mirror: precise("2027-06-05"),
      expected: { notification: "releaseDay", next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "8: precise date in the past, never notified: done silently, last-told kept",
      alert: alert(precise("2027-06-01"), false, day("2027-05-20")),
      mirror: precise("2027-06-03"),
      expected: { notification: null, next: alert(precise("2027-06-01"), true, day("2027-05-20")) },
    },
    {
      name: "8: vague → precise in the past: done silently, not announced",
      alert: alert(month("2027-06-30")),
      mirror: precise("2027-06-04"),
      expected: { notification: null, next: alert(month("2027-06-30"), true) },
    },
    {
      name: "10: done, mirror now precise and after today: re-arm silently",
      alert: alert(precise("2027-06-01"), true, day("2027-06-01")),
      mirror: precise("2027-06-06"),
      expected: {
        notification: null,
        next: alert(precise("2027-06-06"), false, day("2027-06-01")),
      },
    },
    {
      name: "10: re-arming comes before already notified today",
      alert: alert(precise("2027-06-05"), true, today),
      mirror: precise("2027-07-01"),
      expected: { notification: null, next: alert(precise("2027-07-01"), false, today) },
    },
    {
      name: "done, mirror precise today: nothing",
      alert: alert(precise("2027-06-05"), true, today),
      mirror: precise("2027-06-05"),
      expected: { notification: null, next: alert(precise("2027-06-05"), true, today) },
    },
    {
      name: "done, mirror precise in the past: nothing",
      alert: alert(precise("2027-06-01"), true),
      mirror: precise("2027-05-01"),
      expected: { notification: null, next: alert(precise("2027-06-01"), true) },
    },
    {
      name: "done, mirror vague in the future: nothing",
      alert: alert(precise("2027-06-01"), true),
      mirror: quarter("2027-09-30"),
      expected: { notification: null, next: alert(precise("2027-06-01"), true) },
    },
    {
      name: "done, mirror unclassified in the future: nothing",
      alert: alert(precise("2027-06-01"), true),
      mirror: unclassified("2027-09-30"),
      expected: { notification: null, next: alert(precise("2027-06-01"), true) },
    },
    {
      name: "14: already notified today: nothing, state unchanged",
      alert: alert(precise("2027-07-01"), false, today),
      mirror: precise("2027-08-01"),
      expected: { notification: null, next: alert(precise("2027-07-01"), false, today) },
    },
    {
      name: "14: already notified today holds back a same-day shadow drop",
      alert: alert(precise("2027-07-01"), false, today),
      mirror: precise("2027-06-05"),
      expected: { notification: null, next: alert(precise("2027-07-01"), false, today) },
    },
    {
      name: "unclassified mirror: nothing, last-told unchanged",
      alert: alert(precise("2027-07-01")),
      mirror: unclassified("2027-06-05"),
      expected: { notification: null, next: alert(precise("2027-07-01")) },
    },
    {
      name: "unclassified mirror without a date: nothing, last-told unchanged",
      alert: alert(month("2027-07-31")),
      mirror: unclassified(null),
      expected: { notification: null, next: alert(month("2027-07-31")) },
    },
    {
      name: "vague → narrower vague: last-told updated silently",
      alert: alert(year("2027-12-31")),
      mirror: quarter("2027-09-30"),
      expected: { notification: null, next: alert(quarter("2027-09-30")) },
    },
    {
      name: "vague → none: last-told updated silently",
      alert: alert(year("2027-12-31")),
      mirror: none,
      expected: { notification: null, next: alert(none) },
    },
    {
      name: "last-told unclassified: adopt a precise future date silently",
      alert: alert(unclassified("2027-07-01")),
      mirror: precise("2027-07-01"),
      expected: { notification: null, next: alert(precise("2027-07-01")) },
    },
    {
      name: "last-told unclassified: adopt a vague date silently",
      alert: alert(unclassified(null)),
      mirror: month("2027-07-31"),
      expected: { notification: null, next: alert(month("2027-07-31")) },
    },
    {
      name: "unchanged precise date in the future: nothing",
      alert: alert(precise("2027-07-01"), false, yesterday),
      mirror: precise("2027-07-01"),
      expected: { notification: null, next: alert(precise("2027-07-01"), false, yesterday) },
    },
  ];

  it.each(cases)("$name", ({ alert, mirror, expected }) => {
    expect(evaluateAlert(alert, mirror, today)).toEqual(expected);
  });
});

describe("initialAlert", () => {
  it.each([
    ["1: opt-in before a precise date starts armed", precise("2027-06-06"), false],
    ["1: opt-in on a vague date starts armed", month("2027-06-30"), false],
    ["1: opt-in on an unclassified date starts armed", unclassified("2027-06-01"), false],
    ["1: opt-in with no date starts armed", none, false],
    ["9: opt-in on the precise release day starts done", precise("2027-06-05"), true],
    ["9: opt-in after the precise release day starts done", precise("2027-06-01"), true],
  ] as const)("%s", (_, mirror, done) => {
    expect(initialAlert(mirror, today)).toEqual({ told: mirror, done, notifiedOn: null });
    expect(evaluateAlert(initialAlert(mirror, today), mirror, today).notification).toBeNull();
  });
});

describe("evaluateAlert properties", () => {
  it("is idempotent: the returned state on the same mirror and day never notifies", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const { next } = evaluateAlert(alert, mirror, today);
        expect(evaluateAlert(next, mirror, today)).toEqual({ notification: null, next });
      }),
    );
  });

  it("never notifies once done, and re-arms exactly on a precise date after today", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const done = { ...alert, done: true };
        const result = evaluateAlert(done, mirror, today);
        expect(result.notification).toBeNull();
        const rearm = isPrecise(mirror) && daysBetween(today, mirror.day!) > 0;
        expect(result.next).toEqual(rearm ? { ...done, told: mirror, done: false } : done);
      }),
    );
  });

  it("notifies at most once per local day, whatever the mirror does next", () => {
    fc.assert(
      fc.property(
        alertScenario.chain((s) => fc.tuple(fc.constant(s), releaseDateNear(s.today))),
        ([{ alert, mirror, today }, later]) => {
          const first = evaluateAlert(alert, mirror, today);
          if (first.notification === null) return;
          expect(first.next.notifiedOn).toBe(today);
          expect(evaluateAlert(first.next, later, today).notification).toBeNull();
        },
      ),
    );
  });

  it("never notifies on an unclassified mirror nor changes last-told", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const unknown: ReleaseDate = { day: mirror.day, precision: null };
        const result = evaluateAlert(alert, unknown, today);
        expect(result.notification).toBeNull();
        expect(result.next.told).toEqual(alert.told);
      }),
    );
  });

  it("requires a precise mirror for every notification but dateUnconfirmed", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const { notification } = evaluateAlert(alert, mirror, today);
        if (notification === "dateUnconfirmed") {
          expect(isPrecise(alert.told) && !isPrecise(mirror)).toBe(true);
        } else if (notification !== null) {
          expect(isPrecise(mirror)).toBe(true);
        }
      }),
    );
  });

  it("never notifies on a change between vague or missing dates", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        if (isPrecise(alert.told) || isPrecise(mirror)) return;
        expect(evaluateAlert(alert, mirror, today).notification).toBeNull();
      }),
    );
  });

  it("says releaseDay only on a precise day today, and always then unless done or notified today", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const releaseDay = evaluateAlert(alert, mirror, today).notification === "releaseDay";
        const isToday = isPrecise(mirror) && mirror.day === today;
        if (releaseDay) expect(!alert.done && isToday).toBe(true);
        if (!alert.done && alert.notifiedOn !== today && isToday) expect(releaseDay).toBe(true);
      }),
    );
  });

  it("agrees with releaseDisplay", () => {
    fc.assert(
      fc.property(alertScenario, ({ alert, mirror, today }) => {
        const { notification } = evaluateAlert(alert, mirror, today);
        const { kind } = releaseDisplay(mirror, today);
        if (notification === "releaseDay") expect(kind).toBe("releaseDay");
        if (
          notification === "announced" ||
          notification === "delayed" ||
          notification === "movedUp"
        ) {
          expect(kind).toBe("countdown");
        }
      }),
    );
  });
});

describe("initialAlert properties", () => {
  it("starts done exactly on or after a precise release day, and never notifies the same day", () => {
    fc.assert(
      fc.property(
        calendarDay.chain((d) => fc.tuple(fc.constant(d), releaseDateNear(d))),
        ([now, mirror]) => {
          const fresh = initialAlert(mirror, now);
          expect(fresh.done).toBe(isPrecise(mirror) && daysBetween(now, mirror.day!) <= 0);
          expect(fresh).toMatchObject({ told: mirror, notifiedOn: null });
          expect(evaluateAlert(fresh, mirror, now).notification).toBeNull();
        },
      ),
    );
  });

  it("starts armed the day before a precise release day", () => {
    fc.assert(
      fc.property(calendarDay, (released) => {
        const mirror: ReleaseDate = { day: released, precision: "day" };
        expect(initialAlert(mirror, shiftDay(released, -1)).done).toBe(false);
      }),
    );
  });
});

describe("alertWindow", () => {
  it.each([
    ["midnight", 0, { start: 0, end: 240 }],
    ["the 09:00 default", 540, { start: 540, end: 780 }],
    ["exactly four hours before midnight", 1200, { start: 1200, end: 1440 }],
    ["the latest choice, cut at midnight", 1410, { start: 1410, end: 1440 }],
  ] as const)("starts at %s", (_, minutes, expected) => {
    expect(alertWindow(minutes)).toEqual(expected);
  });

  it("is four hours long", () => {
    expect(ALERT_WINDOW_MINUTES).toBe(240);
  });

  it.each([-30, 1440, 540.5, Number.NaN])("rejects %s", (minutes) => {
    expect(() => alertWindow(minutes)).toThrow(RangeError);
  });

  it("starts at the chosen time and never ends past local midnight", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (minutes) => {
        const { start, end } = alertWindow(minutes);
        expect(start).toBe(minutes);
        expect(end).toBeGreaterThan(start);
        expect(end).toBeLessThanOrEqual(1440);
        expect(end - start).toBe(Math.min(ALERT_WINDOW_MINUTES, 1440 - start));
      }),
    );
  });
});

describe("dueAlertRun", () => {
  const user = { alertMinutes: 540, timeZone: "UTC", lastRunOn: null };
  const at = (time: string) => new Date(`2027-06-05T${time}:00Z`);

  it.each([
    ["08:59", false],
    ["09:00", true],
    ["12:59", true],
    ["13:00", false],
  ])("at %s with a 09:00 alert time: %s", (time, due) => {
    expect(dueAlertRun(user, at(time)) !== null).toBe(due);
  });

  it("stops at local midnight for a late alert time", () => {
    const late = { ...user, alertMinutes: 1380 };
    expect(dueAlertRun(late, at("23:59"))).toEqual({ today, minutesToMidnight: 1 });
    expect(dueAlertRun(late, new Date("2027-06-06T00:00:00Z"))).toBeNull();
  });

  it.each([
    ["never", null, true],
    ["yesterday", yesterday, true],
    ["today", today, false],
    ["tomorrow, after flying west over the date line", day("2027-06-06"), false],
  ])("last run %s", (_, lastRunOn, due) => {
    expect(dueAlertRun({ ...user, lastRunOn }, at("09:00")) !== null).toBe(due);
  });

  it("gives the user's day and the minutes left in it", () => {
    expect(dueAlertRun(user, at("09:00"))).toEqual({ today, minutesToMidnight: 900 });
    expect(
      dueAlertRun({ ...user, timeZone: "Pacific/Kiritimati" }, new Date("2027-06-04T19:00:00Z")),
    ).toEqual({ today, minutesToMidnight: 900 });
  });

  it("rejects an unknown zone", () => {
    expect(() => dueAlertRun({ ...user, timeZone: "Mars/Olympus" }, at("09:00"))).toThrow(
      RangeError,
    );
  });

  it("is due only inside the alert window, on the user's local day", () => {
    fc.assert(
      fc.property(
        instant,
        fc.integer({ min: 0, max: 47 }),
        fc.constantFrom("UTC", "Asia/Kathmandu", "America/New_York", "Pacific/Kiritimati"),
        (now, slot, timeZone) => {
          const alertMinutes = slot * 30;
          const minutes = localMinutes(now, timeZone);
          const { start, end } = alertWindow(alertMinutes);
          const run = dueAlertRun({ alertMinutes, timeZone, lastRunOn: null }, now);

          expect(run !== null).toBe(minutes >= start && minutes < end);
          if (run !== null) expect(run.today).toBe(localDay(now, timeZone));
        },
      ),
    );
  });
});
