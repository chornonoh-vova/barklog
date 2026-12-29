import * as Localization from "expo-localization";

import { toCalendarDay } from "@repo/release-dates";

import { deviceTimeZone, localMidnight, localToday } from "@/lib/today";

describe("localToday", () => {
  it("is the calendar day in the device's time zone", () => {
    // jest-expo's expo-localization reports America/New_York.
    expect(localToday(new Date("2026-11-19T03:00:00.000Z"))).toBe("2026-11-18");
  });

  it("falls back to UTC when the device's time zone is unknown to Intl", () => {
    const [calendar] = Localization.getCalendars();
    jest
      .spyOn(Localization, "getCalendars")
      .mockReturnValueOnce([{ ...calendar, timeZone: "Not/A_Zone" }]);

    expect(localToday(new Date("2026-11-19T03:00:00.000Z"))).toBe("2026-11-19");
  });
});

describe("deviceTimeZone", () => {
  it("falls back to UTC when iOS reports no time zone", () => {
    const [calendar] = Localization.getCalendars();
    jest.spyOn(Localization, "getCalendars").mockReturnValueOnce([{ ...calendar, timeZone: null }]);

    expect(deviceTimeZone()).toBe("UTC");
  });
});

describe("localMidnight", () => {
  const day = toCalendarDay("2026-11-19");

  it("is when the day starts in the device's time zone", () => {
    expect(localMidnight(day).toISOString()).toBe("2026-11-19T05:00:00.000Z");
  });

  it("falls back to UTC when the device's time zone is unknown to Intl", () => {
    const [calendar] = Localization.getCalendars();
    jest
      .spyOn(Localization, "getCalendars")
      .mockReturnValueOnce([{ ...calendar, timeZone: "Not/A_Zone" }]);

    expect(localMidnight(day).toISOString()).toBe("2026-11-19T00:00:00.000Z");
  });
});
