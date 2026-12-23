import { toReleaseDate, type ReleaseDate } from "@repo/release-dates";
import { describe, expect, it } from "vitest";

import { releaseAlertBody } from "../src/notifications.js";

const precise = toReleaseDate("2027-01-15T00:00:00Z", "day");
const quarter = toReleaseDate("2027-09-30T00:00:00Z", "quarter");
const none: ReleaseDate = { day: null, precision: "none" };

describe("releaseAlertBody", () => {
  it.each([
    ["announced", precise, "Release date announced: 15 January 2027."],
    ["delayed", precise, "Delayed to 15 January 2027."],
    ["movedUp", precise, "Good news: coming earlier, on 15 January 2027."],
    ["dateUnconfirmed", quarter, "The release date is no longer confirmed: Q3 2027."],
    ["dateUnconfirmed", none, "The release date is no longer confirmed."],
    ["releaseDay", precise, "It's release day! Enjoy 🎉"],
  ] as const)("words %s", (kind, date, body) => {
    expect(releaseAlertBody({ kind, date, platforms: [] }, "en")).toBe(body);
  });

  it.each([
    ["announced", precise, "Release date announced for PC: 15 January 2027."],
    ["delayed", precise, "Delayed on PC to 15 January 2027."],
    ["movedUp", precise, "Good news: coming earlier to PC, on 15 January 2027."],
    ["dateUnconfirmed", quarter, "The release date for PC is no longer confirmed: Q3 2027."],
    ["dateUnconfirmed", none, "The release date for PC is no longer confirmed."],
    ["releaseDay", precise, "It's release day on PC! Enjoy 🎉"],
  ] as const)("names the platform in %s", (kind, date, body) => {
    expect(releaseAlertBody({ kind, date, platforms: ["PC"] }, "en")).toBe(body);
  });

  it("joins platforms the way the language does", () => {
    const input = {
      kind: "releaseDay",
      date: precise,
      platforms: ["PC", "PlayStation 5"],
    } as const;

    expect(releaseAlertBody(input, "en")).toContain("PC and PlayStation 5");
    expect(releaseAlertBody(input, "de")).toContain("PC und PlayStation 5");
  });

  it.each([
    ["PC (Microsoft Windows)", "PC"],
    ["Nintendo Switch 2", "Nintendo Switch 2"],
    ["Odd (name) here", "Odd (name) here"],
    ["(all of it)", "(all of it)"],
  ])("names %s as %s", (platform, name) => {
    expect(
      releaseAlertBody({ kind: "releaseDay", date: precise, platforms: [platform] }, "en"),
    ).toBe(`It's release day on ${name}! Enjoy 🎉`);
  });

  it("leaves special characters in names alone", () => {
    const input = { kind: "releaseDay", date: precise, platforms: ["A & <B>"] } as const;

    expect(releaseAlertBody(input, "en")).toContain("A & <B>!");
  });

  // Their long dates end in an abbreviated "year" with its own full stop.
  it.each(["uk", "ru"] as const)("ends with one full stop in %s", (lng) => {
    const body = releaseAlertBody({ kind: "announced", date: precise, platforms: [] }, lng);

    expect(body).toMatch(/[^.]\.$/);
  });
});
