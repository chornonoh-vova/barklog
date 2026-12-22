import { DATE_PRECISIONS, type DatePrecision } from "@repo/contracts";
import fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  alertablePlatforms,
  alertControl,
  alertRelease,
  alertReleaseDate,
  canTurnOnAlert,
  compareReleaseDates,
  gameReleaseDate,
  isOfferedSelection,
  isUpcoming,
  platformDateBreakdown,
  platformReleaseDates,
  releaseDisplay,
  toCalendarDay,
  toReleaseDate,
  type AlertPlatforms,
  type GameReleases,
} from "../src/index.js";
import { calendarDay, instant, releaseDate } from "./arbitraries.js";

const PC = { id: 6, name: "PC (Microsoft Windows)" };
const PS5 = { id: 167, name: "PlayStation 5" };
const XBOX = { id: 169, name: "Xbox Series X|S" };
const SWITCH = { id: 130, name: "Nintendo Switch" };

const TODAY = toCalendarDay("2026-12-21");

/** Forza Horizon 6: out on PC and Xbox in May 2026, PS5 in January 2027. */
const FORZA: GameReleases = {
  firstReleaseDate: "2026-05-19T00:00:00Z",
  releaseDatePrecision: "day",
  platformReleases: [
    { platform: XBOX, date: "2026-05-19T00:00:00Z", precision: "day" },
    { platform: PS5, date: "2027-01-27T00:00:00Z", precision: "day" },
    { platform: PC, date: "2026-05-19T00:00:00Z", precision: "day" },
  ],
};

/** GTA 6 shaped: consoles out, PC listed but undated. */
const GTA: GameReleases = {
  firstReleaseDate: "2026-11-19T00:00:00Z",
  releaseDatePrecision: "day",
  platformReleases: [
    { platform: PS5, date: "2026-11-19T00:00:00Z", precision: "day" },
    { platform: XBOX, date: "2026-11-19T00:00:00Z", precision: "day" },
    { platform: PC, date: null, precision: "none" },
  ],
};

/** Not out anywhere: PC in Q2 2027 (placeholder 30 June), Switch on 10 June 2027. */
const UPCOMING: GameReleases = {
  firstReleaseDate: "2027-06-10T00:00:00Z",
  releaseDatePrecision: "day",
  platformReleases: [
    { platform: PC, date: "2027-06-30T00:00:00Z", precision: "quarter" },
    { platform: SWITCH, date: "2027-06-10T00:00:00Z", precision: "day" },
    { platform: PS5, date: null, precision: "none" },
  ],
};

const ids = (releases: { platform: { id: number } }[]) => releases.map((r) => r.platform.id);

describe("platformReleaseDates", () => {
  test("earliest first, ties by platform name, undated last", () => {
    expect(ids(platformReleaseDates(FORZA))).toEqual([PC.id, XBOX.id, PS5.id]);
    expect(ids(platformReleaseDates(GTA))).toEqual([PS5.id, XBOX.id, PC.id]);
  });

  test("a precise date comes before a vague one on the same day", () => {
    const game: GameReleases = {
      firstReleaseDate: null,
      platformReleases: [
        { platform: PC, date: "2027-06-01T00:00:00Z", precision: "month" },
        { platform: PS5, date: "2027-06-30T00:00:00Z", precision: "day" },
      ],
    };
    expect(ids(platformReleaseDates(game))).toEqual([PS5.id, PC.id]);
  });

  test("ties are broken by name, then by id, whatever the input order", () => {
    const twin = { id: 7, name: PS5.name };
    const game: GameReleases = {
      firstReleaseDate: null,
      platformReleases: [
        { platform: PS5, date: null, precision: "none" },
        { platform: twin, date: null, precision: "none" },
        { platform: PC, date: null, precision: "none" },
      ],
    };
    expect(ids(platformReleaseDates(game))).toEqual([PC.id, twin.id, PS5.id]);
  });

  test("no platform releases means none", () => {
    expect(platformReleaseDates({ firstReleaseDate: null, platformReleases: [] })).toEqual([]);
  });
});

describe("platformDateBreakdown", () => {
  test("lists the platforms when their dates differ", () => {
    expect(ids(platformDateBreakdown(FORZA) ?? [])).toEqual([PC.id, XBOX.id, PS5.id]);
  });

  test("is null for one shared date or no platforms", () => {
    const shared: GameReleases = {
      firstReleaseDate: null,
      platformReleases: [
        { platform: PC, date: "2026-05-19T00:00:00Z", precision: "day" },
        { platform: PS5, date: "2026-05-19T00:00:00Z", precision: "day" },
      ],
    };
    expect(platformDateBreakdown(shared)).toBeNull();
    expect(platformDateBreakdown({ firstReleaseDate: null, platformReleases: [] })).toBeNull();
  });

  test("the same day at another precision counts as a different date", () => {
    const game: GameReleases = {
      firstReleaseDate: null,
      platformReleases: [
        { platform: PC, date: "2027-06-30T00:00:00Z", precision: "day" },
        { platform: PS5, date: "2027-06-01T00:00:00Z", precision: "month" },
      ],
    };
    expect(platformDateBreakdown(game)).not.toBeNull();
  });
});

describe("alertReleaseDate", () => {
  test('"any" is the game\'s own date', () => {
    expect(alertReleaseDate(FORZA, "any")).toEqual({ day: "2026-05-19", precision: "day" });
  });

  test("Forza Horizon 6 on PS5 follows the PS5 date", () => {
    expect(alertReleaseDate(FORZA, [PS5.id])).toEqual({ day: "2027-01-27", precision: "day" });
  });

  test("several picks follow the earliest", () => {
    expect(alertReleaseDate(FORZA, [PS5.id, PC.id])).toEqual({
      day: "2026-05-19",
      precision: "day",
    });
  });

  test("GTA 6 on PC has no date yet", () => {
    expect(alertReleaseDate(GTA, [PC.id])).toEqual({ day: null, precision: "none" });
  });

  test("a vague pick that ends earlier wins over a later precise one", () => {
    const game: GameReleases = {
      firstReleaseDate: null,
      platformReleases: [
        { platform: PC, date: "2027-04-30T00:00:00Z", precision: "day" },
        { platform: PS5, date: "2027-01-01T00:00:00Z", precision: "quarter" },
      ],
    };
    expect(alertReleaseDate(game, [PC.id, PS5.id])).toEqual({
      day: "2027-03-31",
      precision: "quarter",
    });
  });

  test("undated picks only count when every pick is undated", () => {
    expect(alertReleaseDate(UPCOMING, [PS5.id, PC.id])).toEqual({
      day: "2027-06-30",
      precision: "quarter",
    });
    expect(alertReleaseDate(UPCOMING, [PS5.id])).toEqual({ day: null, precision: "none" });
  });

  test("a picked platform the game no longer lists counts as undated", () => {
    expect(alertReleaseDate(FORZA, [SWITCH.id])).toEqual({ day: null, precision: "none" });
    expect(alertReleaseDate(FORZA, [SWITCH.id, PS5.id])).toEqual({
      day: "2027-01-27",
      precision: "day",
    });
  });
});

describe("alertRelease", () => {
  test("names every picked platform that shares the date, and no later one", () => {
    expect(alertRelease(FORZA, [PS5.id, XBOX.id, PC.id])).toEqual({
      date: { day: "2026-05-19", precision: "day" },
      platforms: [PC, XBOX],
    });
    expect(alertRelease(FORZA, [PS5.id])).toMatchObject({ platforms: [PS5] });
  });

  test('names none for "any" or a platform the game no longer lists', () => {
    expect(alertRelease(FORZA, "any").platforms).toEqual([]);
    expect(alertRelease(FORZA, [SWITCH.id]).platforms).toEqual([]);
  });
});

describe("alertablePlatforms", () => {
  test('a game out somewhere offers only its upcoming platforms, not "any"', () => {
    const forza = alertablePlatforms(FORZA, TODAY);
    expect(forza.any).toBe(false);
    expect(ids(forza.platforms)).toEqual([PS5.id]);

    const gta = alertablePlatforms(GTA, TODAY);
    expect(gta.any).toBe(false);
    expect(ids(gta.platforms)).toEqual([PC.id]);
  });

  test('a game out nowhere offers "any" and every platform', () => {
    const upcoming = alertablePlatforms(UPCOMING, TODAY);
    expect(upcoming.any).toBe(true);
    expect(ids(upcoming.platforms)).toEqual([SWITCH.id, PC.id, PS5.id]);
    expect(canTurnOnAlert(upcoming)).toBe(true);
  });

  test("a game released everywhere offers nothing", () => {
    const old: GameReleases = {
      firstReleaseDate: "2015-05-19T00:00:00Z",
      releaseDatePrecision: "day",
      platformReleases: [{ platform: PC, date: "2015-05-19T00:00:00Z", precision: "day" }],
    };
    expect(canTurnOnAlert(alertablePlatforms(old, TODAY))).toBe(false);
  });

  test('an unannounced game without platform rows still offers "any"', () => {
    const alertable = alertablePlatforms(
      { firstReleaseDate: null, releaseDatePrecision: "none", platformReleases: [] },
      TODAY,
    );
    expect(alertable).toEqual({ any: true, platforms: [] });
  });
});

describe("alertControl", () => {
  const dated = (
    firstReleaseDate: string | null,
    releaseDatePrecision: DatePrecision,
  ): GameReleases => ({ firstReleaseDate, releaseDatePrecision, platformReleases: [] });

  test.each<[string, GameReleases, AlertPlatforms | null, ReturnType<typeof alertControl>]>([
    ["upcoming, off", UPCOMING, null, { on: false, editable: true }],
    ["upcoming, on", UPCOMING, "any", { on: true, editable: true }],
    ["unannounced, off", dated(null, "none"), null, { on: false, editable: true }],
    ["still coming to one platform", FORZA, [PS5.id], { on: true, editable: true }],
    ["released, off", dated("2015-05-19T00:00:00Z", "day"), null, null],
    ["released, on", dated("2015-05-19T00:00:00Z", "day"), "any", null],
    ["lapsed, off", dated("2026-05-01T00:00:00Z", "month"), null, null],
    ["lapsed, on", dated("2026-05-01T00:00:00Z", "month"), "any", { on: true, editable: false }],
    [
      "a pick IGDB dropped from a released game",
      dated("2015-05-19T00:00:00Z", "day"),
      [PS5.id],
      { on: true, editable: false },
    ],
  ])("%s", (_name, game, platforms, expected) => {
    expect(alertControl(game, platforms, TODAY)).toEqual(expected);
  });
});

describe("isOfferedSelection", () => {
  const forza = alertablePlatforms(FORZA, TODAY);
  const upcoming = alertablePlatforms(UPCOMING, TODAY);

  test.each([
    ["any on a game out nowhere", upcoming, "any", true],
    ["any on a game out somewhere", forza, "any", false],
    ["an upcoming platform", forza, [PS5.id], true],
    ["a released platform", forza, [PC.id], false],
    ["an upcoming and a released platform", forza, [PS5.id, PC.id], false],
    ["an unknown platform", forza, [SWITCH.id], false],
    ["no platforms", forza, [], false],
    ["a duplicate", forza, [PS5.id, PS5.id], false],
    ["several upcoming platforms", upcoming, [PC.id, SWITCH.id], true],
  ] as const)("%s", (_, alertable, platforms, expected) => {
    expect(isOfferedSelection(alertable, platforms)).toBe(expected);
  });
});

const PLATFORMS = [PC, PS5, XBOX, SWITCH];
const platformPrecision = fc.constantFrom<DatePrecision>(...DATE_PRECISIONS);

/** Any game with a random subset of platforms, each dated or not. */
const game = fc
  .record({
    first: fc.option(instant, { nil: null }),
    precision: fc.option(platformPrecision, { nil: null }),
    releases: fc.subarray(PLATFORMS).chain((platforms) =>
      fc.tuple(
        ...platforms.map((platform) =>
          fc.record({
            platform: fc.constant(platform),
            date: fc.option(instant, { nil: null }),
            precision: platformPrecision,
          }),
        ),
      ),
    ),
  })
  .map(({ first, precision, releases }): GameReleases => ({
    firstReleaseDate: first,
    releaseDatePrecision: precision,
    platformReleases: releases,
  }));

const picks = fc.subarray(
  PLATFORMS.map((p) => p.id),
  { minLength: 1 },
);

describe("properties", () => {
  test('"any" equals the game\'s own normalised date', () => {
    fc.assert(
      fc.property(game, (g) => {
        expect(alertReleaseDate(g, "any")).toEqual(gameReleaseDate(g));
        expect(gameReleaseDate(g)).toEqual(
          toReleaseDate(g.firstReleaseDate, g.releaseDatePrecision),
        );
      }),
    );
  });

  test("one listed pick is that platform's normalised date", () => {
    fc.assert(
      fc.property(game, (g) => {
        for (const release of g.platformReleases ?? []) {
          expect(alertReleaseDate(g, [release.platform.id])).toEqual(
            toReleaseDate(release.date, release.precision),
          );
        }
      }),
    );
  });

  test("adding a pick never makes the alert's date later", () => {
    fc.assert(
      fc.property(game, picks, fc.constantFrom(...PLATFORMS.map((p) => p.id)), (g, ids, extra) => {
        const before = alertReleaseDate(g, ids);
        const after = alertReleaseDate(g, [...new Set([...ids, extra])]);
        expect(compareReleaseDates(after, before)).toBeLessThanOrEqual(0);
      }),
    );
  });

  test("every offered platform is upcoming, and every upcoming platform is offered", () => {
    fc.assert(
      fc.property(game, calendarDay, (g, today) => {
        const offered = ids(alertablePlatforms(g, today).platforms);
        const upcoming = platformReleaseDates(g)
          .filter((release) => isUpcoming(releaseDisplay(release.date, today)))
          .map((release) => release.platform.id);
        expect(offered).toEqual(upcoming);
      }),
    );
  });

  test("an offered selection follows an upcoming or undated date", () => {
    fc.assert(
      fc.property(game, calendarDay, picks, (g, today, ids) => {
        const alertable = alertablePlatforms(g, today);
        fc.pre(isOfferedSelection(alertable, ids));
        expect(isUpcoming(releaseDisplay(alertReleaseDate(g, ids), today))).toBe(true);
      }),
    );
  });

  test("compareReleaseDates is a total order: antisymmetric and transitive", () => {
    fc.assert(
      fc.property(releaseDate, releaseDate, releaseDate, (a, b, c) => {
        expect(Math.sign(compareReleaseDates(a, b)) + Math.sign(compareReleaseDates(b, a))).toBe(0);
        if (compareReleaseDates(a, b) <= 0 && compareReleaseDates(b, c) <= 0) {
          expect(compareReleaseDates(a, c)).toBeLessThanOrEqual(0);
        }
      }),
    );
  });
});
