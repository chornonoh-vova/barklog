import { toReleaseDate } from "@repo/release-dates";
import { describe, expect, test } from "vitest";

import { alertMessage } from "../src/alerts/message.js";

const input = {
  userId: "user_1",
  game: { id: 7, name: "Hades II" },
  date: toReleaseDate("2027-06-05T00:00:00Z", "day"),
  platforms: [],
  device: { token: "ExponentPushToken[a]", locale: "de" },
  minutesToMidnight: 900,
};

describe("alertMessage", () => {
  test("release day", () => {
    expect(alertMessage({ ...input, kind: "releaseDay" })).toEqual({
      to: "ExponentPushToken[a]",
      title: "Hades II",
      body: "Heute ist Erscheinungstag! Viel Spaß 🎉",
      sound: "default",
      interruptionLevel: "active",
      // Until local midnight, when it stops being true.
      ttl: 54_000,
      threadId: "release-alerts",
      categoryId: "release-day",
      data: { url: "barklog://notification/game/7", gameId: 7, userId: "user_1" },
    });
  });

  test.each([
    ["announced", "active", "default"],
    ["delayed", "passive", undefined],
    ["movedUp", "passive", undefined],
    ["dateUnconfirmed", "passive", undefined],
  ] as const)("%s is %s and does not expire", (kind, interruptionLevel, sound) => {
    const message = alertMessage({ ...input, kind });

    expect(message).toMatchObject({ interruptionLevel, categoryId: "release-update" });
    expect(message.sound).toBe(sound);
    expect(message).not.toHaveProperty("ttl");
    expect(message).not.toHaveProperty("badge");
  });

  test("a platform name loses its trailing parenthesis", () => {
    const { body } = alertMessage({
      ...input,
      kind: "releaseDay",
      platforms: ["PC (Microsoft Windows)", "PlayStation 5"],
      device: { token: "t", locale: "en" },
    });

    expect(body).toBe("It's release day on PC and PlayStation 5! Enjoy 🎉");
  });

  test("an unknown language falls back to English", () => {
    const device = { token: "t", locale: "fr" };

    expect(alertMessage({ ...input, kind: "releaseDay", device }).body).toBe(
      "It's release day! Enjoy 🎉",
    );
  });
});
