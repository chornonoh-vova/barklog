import type { ReleaseAlert } from "@repo/contracts";
import { toCalendarDay } from "@repo/release-dates";

import { alertState } from "@/features/release-alerts/alert-state";

const TODAY = toCalendarDay("2026-12-22");
const PC = { id: 6, name: "PC", slug: "win", abbreviation: "PC" };
const PS5 = { id: 167, name: "PlayStation 5", slug: "ps5", abbreviation: "PS5" };

const PAST = "2026-05-19T00:00:00.000Z";
const FUTURE = "2027-01-27T00:00:00.000Z";
const ANY: ReleaseAlert = { platforms: "any" };

const game = (firstReleaseDate: string | null, releaseDatePrecision: "day" | "month" = "day") => ({
  firstReleaseDate,
  releaseDatePrecision,
  platformReleases: [],
});

describe("alertState", () => {
  it.each([
    ["an upcoming game", game(FUTURE)],
    ["an undated game", game(null)],
    [
      "a game still coming to one platform",
      {
        ...game(PAST),
        platformReleases: [
          { platform: PC, date: PAST, precision: "day" as const },
          { platform: PS5, date: FUTURE, precision: "day" as const },
        ],
      },
    ],
  ])("offers %s", (_name, dates) => {
    expect(alertState(dates, null, TODAY)).toBe("off");
    expect(alertState(dates, ANY, TODAY)).toBe("on");
  });

  it("hides once the game is out, alert or not", () => {
    expect(alertState(game(PAST), null, TODAY)).toBe("hidden");
    expect(alertState(game(PAST), ANY, TODAY)).toBe("hidden");
  });

  it("keeps an alert on a lapsed date reachable, but offers no new one", () => {
    expect(alertState(game(PAST, "month"), ANY, TODAY)).toBe("on");
    expect(alertState(game(PAST, "month"), null, TODAY)).toBe("hidden");
  });

  it("keeps an alert reachable when IGDB drops its platform", () => {
    expect(alertState(game(PAST), { platforms: [PS5.id] }, TODAY)).toBe("on");
  });

  it("hides on a malformed date instead of throwing", () => {
    expect(alertState(game("soon"), null, TODAY)).toBe("hidden");
  });
});
