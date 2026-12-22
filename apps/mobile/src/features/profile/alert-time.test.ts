import { RELEASE_ALERT_MINUTES_MAX, RELEASE_ALERT_MINUTES_STEP } from "@repo/contracts";

import { ALERT_TIMES, alertWindowText, formatTimeOfDay } from "@/features/profile/alert-time";
import { i18n, LANGUAGES } from "@/lib/i18n/instance";

afterEach(() => i18n.changeLanguage("en"));

it("offers every half hour of the day", () => {
  expect(ALERT_TIMES).toHaveLength(48);
  expect(ALERT_TIMES[1]).toBe(RELEASE_ALERT_MINUTES_STEP);
  expect(ALERT_TIMES.at(-1)).toBe(RELEASE_ALERT_MINUTES_MAX);
});

it("follows the clock format", () => {
  expect(formatTimeOfDay(540, true)).toBe("09:00");
  expect(formatTimeOfDay(1320, true)).toBe("22:00");
  expect(formatTimeOfDay(540, false)).toMatch(/^9:00\sam$/);
  expect(formatTimeOfDay(0, true)).toBe("00:00");
  expect(formatTimeOfDay(0, false)).toMatch(/^12:00\sam$/);
});

it("states the window, and midnight when the day cuts it short", () => {
  expect(alertWindowText(540, true)).toBe("Release alerts arrive between 09:00 and 13:00.");
  expect(alertWindowText(1320, true)).toBe("Release alerts arrive between 22:00 and midnight.");
});

it.each(LANGUAGES)("states both ends of the window in %s", async (language) => {
  await i18n.changeLanguage(language);
  const text = alertWindowText(540, true);

  expect(text).toContain(formatTimeOfDay(540, true));
  expect(text).toContain(formatTimeOfDay(780, true));
});
