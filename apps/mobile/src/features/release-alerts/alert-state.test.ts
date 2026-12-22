import { toCalendarDay } from "@repo/release-dates";

import { alertState } from "@/features/release-alerts/alert-state";

const TODAY = toCalendarDay("2026-12-22");

const game = (firstReleaseDate: string) => ({
  firstReleaseDate,
  releaseDatePrecision: "day" as const,
  platformReleases: [],
});

it("reads the alert's platforms", () => {
  const upcoming = game("2027-01-27T00:00:00.000Z");

  expect(alertState(upcoming, null, TODAY)).toEqual({ on: false, editable: true });
  expect(alertState(upcoming, { platforms: "any" }, TODAY)).toEqual({ on: true, editable: true });
});

it("offers nothing for a malformed date", () => {
  expect(alertState(game("soon"), null, TODAY)).toBeNull();
});
