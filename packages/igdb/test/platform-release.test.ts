import { expect, test } from "vitest";

import { platformReleases } from "../src/platform-release.js";

const PC = 6;
const PS5 = 167;
const XBOX = 169;
const day = { format: "YYYYMMDD" };
const FULL = 6;
const EARLY_ACCESS = 3;
const ADVANCED_ACCESS = 34;

test("advanced access never counts: the full release is the platform's date (Forza Horizon 6)", () => {
  const releases = platformReleases(
    [
      { date: 1779148800, date_format: day, platform: XBOX, status: FULL },
      { date: 1778803200, date_format: day, platform: XBOX, status: ADVANCED_ACCESS },
      { date: 1800921600, date_format: day, platform: PS5, status: FULL },
      { date: 1800489600, date_format: day, platform: PS5, status: ADVANCED_ACCESS },
      { date: 1778803200, date_format: day, platform: PC, status: ADVANCED_ACCESS },
      { date: 1779148800, date_format: day, platform: PC, status: FULL },
    ],
    [XBOX, PC, PS5],
  );

  expect(releases).toEqual([
    { platformId: PC, date: 1779148800, precision: "day" },
    { platformId: PS5, date: 1800921600, precision: "day" },
    { platformId: XBOX, date: 1779148800, precision: "day" },
  ]);
});

test("regions collapse to the earliest date", () => {
  expect(
    platformReleases(
      [
        { date: 300, date_format: day, platform: PC },
        { date: 100, date_format: day, platform: PC },
        { date: 200, date_format: day, platform: PC },
      ],
      [PC],
    ),
  ).toEqual([{ platformId: PC, date: 100, precision: "day" }]);
});

test("on the same timestamp the most precise format wins", () => {
  expect(
    platformReleases(
      [
        { date: 100, date_format: { format: "YYYY" }, platform: PC },
        { date: 100, date_format: { format: "YYYYQ2" }, platform: PC },
      ],
      [PC],
    ),
  ).toEqual([{ platformId: PC, date: 100, precision: "quarter" }]);
});

test("a full release wins over an earlier early access", () => {
  expect(
    platformReleases(
      [
        { date: 100, date_format: day, platform: PC, status: EARLY_ACCESS },
        { date: 500, date_format: { format: "YYYYQ3" }, platform: PC, status: FULL },
      ],
      [PC],
    ),
  ).toEqual([{ platformId: PC, date: 500, precision: "quarter" }]);
});

test("early access is the date when no full release is dated", () => {
  expect(
    platformReleases(
      [
        { date: 100, date_format: day, platform: PC, status: EARLY_ACCESS },
        { date_format: { format: "TBD" }, platform: PC, status: FULL },
      ],
      [PC],
    ),
  ).toEqual([{ platformId: PC, date: 100, precision: "day" }]);
});

test("a compatibility re-release counts when nothing else is dated", () => {
  expect(
    platformReleases([{ date: 100, date_format: day, platform: PS5, status: 35 }], [PS5]),
  ).toEqual([{ platformId: PS5, date: 100, precision: "day" }]);
});

test("alpha, beta, advanced access or TBD alone mean the platform has no date yet", () => {
  for (const entry of [
    { date: 100, date_format: day, platform: PC, status: 1 },
    { date: 100, date_format: day, platform: PC, status: 2 },
    { date: 100, date_format: day, platform: PC, status: ADVANCED_ACCESS },
    { date_format: { format: "TBD" }, platform: PC },
    { date: 100, platform: PC },
  ]) {
    expect(platformReleases([entry], [PC])).toEqual([
      { platformId: PC, date: null, precision: "none" },
    ]);
  }
});

test("cancelled or offline entries alone give the platform no row", () => {
  expect(
    platformReleases(
      [
        { date: 100, date_format: day, platform: PC, status: 5 },
        { date: 100, date_format: day, platform: PC, status: 4 },
      ],
      [PC],
    ),
  ).toEqual([]);
});

test("a listed platform without entries, or an entry for an unlisted platform, gives no row", () => {
  expect(platformReleases([{ date: 100, date_format: day, platform: PS5 }], [PC])).toEqual([]);
  expect(platformReleases([{ date: 100, date_format: day }], [PC])).toEqual([]);
  expect(platformReleases(undefined, [PC])).toEqual([]);
});
