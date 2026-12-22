import { BACKLOG_STATUSES, type DatePrecision } from "@repo/contracts";
import { toCalendarDay } from "@repo/release-dates";

import {
  countdownLine,
  platformReleaseRows,
  metaLine,
  ratingButtonLabel,
  ratingButtonSymbol,
  ratingLine,
  ratingLineSpoken,
  ratingSpoken,
  releaseDateRow,
  releaseYear,
  rowSubtitle,
  rowSubtitleSpoken,
  statusButtonLabel,
  statusButtonSymbol,
  statusLabel,
} from "@/features/game/format";

import { backlogEntry, PC, PS5 } from "@test/fixtures";

describe("releaseYear", () => {
  it("extracts the year", () => {
    expect(releaseYear({ firstReleaseDate: "2022-02-22T00:00:00.000Z" })).toBe("2022");
  });

  it("is the year for every precision", () => {
    for (const precision of ["day", "month", "quarter", "year", null] as const) {
      expect(
        releaseYear({
          firstReleaseDate: "2027-07-01T00:00:00.000Z",
          releaseDatePrecision: precision,
        }),
      ).toBe("2027");
    }
  });

  it("says TBA for a malformed date instead of throwing", () => {
    for (const firstReleaseDate of ["2027-07-01", "not a date", "2027-13-45T00:00:00.000Z"]) {
      expect(releaseYear({ firstReleaseDate, releaseDatePrecision: "day" })).toBe("TBA");
    }
  });

  it("says TBA when there is no date", () => {
    expect(releaseYear({ firstReleaseDate: null })).toBe("TBA");
    expect(
      releaseYear({ firstReleaseDate: "2027-07-01T00:00:00.000Z", releaseDatePrecision: "none" }),
    ).toBe("TBA");
  });
});

describe("metaLine", () => {
  it("joins year and genres with a middle dot", () => {
    expect(
      metaLine({
        firstReleaseDate: "2022-02-22T00:00:00.000Z",
        genres: [{ name: "Role-playing (RPG)" }, { name: "Adventure" }],
      }),
    ).toBe("2022 · Role-playing (RPG), Adventure");
  });

  it("says TBA when there is no release date", () => {
    expect(metaLine({ firstReleaseDate: null, genres: [{ name: "Indie" }] })).toBe("TBA · Indie");
  });

  it("omits genres when there are none", () => {
    expect(metaLine({ firstReleaseDate: "1998-11-21T00:00:00.000Z", genres: [] })).toBe("1998");
  });
});

describe("releaseDateRow", () => {
  const today = toCalendarDay("2026-11-18");
  const row = (
    firstReleaseDate: string | null,
    releaseDatePrecision?: DatePrecision | null,
    on = today,
  ) => releaseDateRow({ firstReleaseDate, releaseDatePrecision }, on);

  it.each([
    ["a precise past date", "2020-03-01T00:00:00.000Z", "day", "Released", "1 March 2020"],
    ["release day", "2026-11-18T00:00:00.000Z", "day", "Release date", "18 November 2026"],
    ["a precise future date", "2027-06-05T00:00:00.000Z", "day", "Release date", "5 June 2027"],
    ["a month", "2027-06-01T00:00:00.000Z", "month", "Release date", "June 2027"],
    ["a quarter", "2027-07-01T00:00:00.000Z", "quarter", "Release date", "Q3 2027"],
    ["a year", "2027-12-31T00:00:00.000Z", "year", "Release date", "2027"],
    ["no date", null, null, "Release date", "TBA"],
    ["precision none", "2027-12-31T00:00:00.000Z", "none", "Release date", "TBA"],
  ] as const)("%s", (_, date, precision, label, value) => {
    expect(row(date, precision)).toEqual({ label, value });
  });

  it("keeps Release date on a vague date whose period has passed", () => {
    expect(row("2027-07-01T00:00:00.000Z", "quarter", toCalendarDay("2027-10-01"))).toEqual({
      label: "Release date",
      value: "Q3 2027",
    });
  });

  it("shows TBA for a malformed date instead of throwing", () => {
    expect(row("2027-06-05", "day")).toEqual({ label: "Release date", value: "TBA" });
  });

  it("never shows a placeholder day from a server without precision", () => {
    expect(row("2027-12-31T00:00:00.000Z")).toEqual({ label: "Release date", value: "2027" });
    expect(row("2020-03-01T00:00:00.000Z")).toEqual({ label: "Release date", value: "2020" });
  });
});

describe("ratingLine", () => {
  it("rounds the rating and groups the count", () => {
    expect(ratingLine({ totalRating: 95.6231, totalRatingCount: 12481 })).toBe(
      "★ 96 · 12,481 ratings",
    );
  });

  it("says rating for a single rating", () => {
    expect(ratingLine({ totalRating: 80, totalRatingCount: 1 })).toBe("★ 80 · 1 rating");
  });

  it("returns null for an unrated game", () => {
    expect(ratingLine({ totalRating: null, totalRatingCount: 0 })).toBeNull();
  });
});

describe("statusLabel", () => {
  it("titlecases every status", () => {
    expect(statusLabel("waiting")).toBe("Waiting");
    expect(statusLabel("playing")).toBe("Playing");
    expect(statusLabel("completed")).toBe("Completed");
    expect(statusLabel("abandoned")).toBe("Abandoned");
  });

  it("has a label for every status in the enum", () => {
    for (const status of BACKLOG_STATUSES) {
      expect(statusLabel(status)).not.toBe("");
    }
  });
});

describe("statusButtonLabel", () => {
  it("prompts to add when the game is untracked", () => {
    expect(statusButtonLabel(null)).toBe("Add to Backlog");
  });

  it("shows the current status when tracked", () => {
    expect(statusButtonLabel("playing")).toBe("Playing");
  });
});

describe("statusButtonSymbol", () => {
  it("shows the add affordance when the game is untracked", () => {
    expect(statusButtonSymbol(null)).toBe("plus");
  });

  it("pins the symbol for each status", () => {
    expect(statusButtonSymbol("waiting")).toBe("clock");
    expect(statusButtonSymbol("playing")).toBe("gamecontroller");
    expect(statusButtonSymbol("completed")).toBe("checkmark.seal");
    expect(statusButtonSymbol("abandoned")).toBe("xmark.bin");
  });

  it("gives every status in the enum its own symbol", () => {
    const symbols = BACKLOG_STATUSES.map((status) => statusButtonSymbol(status));

    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols).not.toContain("plus");
  });
});

describe("ratingButtonLabel", () => {
  it("shows the rating when set", () => {
    expect(ratingButtonLabel(8)).toBe("8");
  });

  it("invites a rating when unrated", () => {
    expect(ratingButtonLabel(null)).toBe("Rate");
  });
});

describe("rowSubtitle", () => {
  it("combines status and rating", () => {
    expect(rowSubtitle({ status: "playing", rating: 9 })).toBe("Playing · ★9");
  });

  it("shows only the status when unrated", () => {
    expect(rowSubtitle({ status: "waiting", rating: null })).toBe("Waiting");
  });
});

describe("ratingButtonSymbol", () => {
  it("is an outline star when unrated", () => {
    expect(ratingButtonSymbol(null)).toBe("star");
  });

  it("is a filled star when rated", () => {
    expect(ratingButtonSymbol(7)).toBe("star.fill");
  });
});

describe("ratingSpoken", () => {
  it("reads the rating out of the maximum", () => {
    expect(ratingSpoken(9)).toBe("Rating, 9 out of 10");
  });

  it("invites a rating when unrated", () => {
    expect(ratingSpoken(null)).toBe("Rate this game");
  });
});

describe("rowSubtitleSpoken", () => {
  it("never contains the star glyph", () => {
    expect(rowSubtitleSpoken({ status: "playing", rating: 9 }, false)).toBe(
      "Playing, rated 9 out of 10",
    );
  });

  it("is the status alone when unrated", () => {
    expect(rowSubtitleSpoken({ status: "waiting", rating: null }, false)).toBe("Waiting");
  });
});

describe("ratingLineSpoken", () => {
  it("reads the IGDB score out of 100 with its count", () => {
    expect(ratingLineSpoken({ totalRating: 95.6231, totalRatingCount: 12481 })).toBe(
      "Rated 96 out of 100, from 12,481 ratings",
    );
  });

  it("says rating for a single rating", () => {
    expect(ratingLineSpoken({ totalRating: 80, totalRatingCount: 1 })).toBe(
      "Rated 80 out of 100, from 1 rating",
    );
  });

  it("returns null for an unrated game", () => {
    expect(ratingLineSpoken({ totalRating: null, totalRatingCount: 0 })).toBeNull();
  });
});

describe("countdownLine", () => {
  const today = toCalendarDay("2026-12-21");
  const line = (firstReleaseDate: string | null, releaseDatePrecision?: DatePrecision | null) =>
    countdownLine(
      { firstReleaseDate, releaseDatePrecision, platformReleases: [], backlogEntry: null },
      today,
    );

  it.each([
    ["a precise date tomorrow", "2026-12-22T00:00:00.000Z", "day", "In 1 day"],
    ["a precise date in 37 days", "2027-01-27T00:00:00.000Z", "day", "In 37 days"],
    ["release day", "2026-12-21T00:00:00.000Z", "day", "Release day 🎉"],
    ["a quarter", "2027-07-01T00:00:00.000Z", "quarter", "Q3 2027"],
    ["a year", "2027-12-31T00:00:00.000Z", "year", "2027"],
    ["an unclassified future date", "2027-06-05T00:00:00.000Z", null, "2027"],
  ] as const)("%s", (_, date, precision, expected) => {
    expect(line(date, precision)).toBe(expected);
  });

  it.each([
    ["released", "2020-03-01T00:00:00.000Z", "day"],
    ["lapsed", "2026-07-01T00:00:00.000Z", "quarter"],
    ["no date", null, null],
    ["precision none", "2027-12-31T00:00:00.000Z", "none"],
  ] as const)("is empty when %s", (_, date, precision) => {
    expect(line(date, precision)).toBeNull();
  });

  describe("with a release alert, on a game already out on PC", () => {
    const SWITCH = { id: 130, name: "Nintendo Switch", slug: "switch", abbreviation: null };
    const followed = (
      platforms: "any" | number[],
      ps5: { date: string | null; precision: DatePrecision },
      other = ps5,
    ) =>
      countdownLine(
        {
          firstReleaseDate: "2026-05-19T00:00:00.000Z",
          releaseDatePrecision: "day",
          platformReleases: [
            { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
            { platform: PS5, ...ps5 },
            { platform: SWITCH, ...other },
          ],
          backlogEntry: backlogEntry({ releaseAlert: { platforms } }),
        },
        today,
      );
    const IN_26_DAYS = { date: "2027-01-16T00:00:00.000Z", precision: "day" } as const;
    const Q3 = { date: "2027-07-01T00:00:00.000Z", precision: "quarter" } as const;

    it.each([
      ["a precise date", IN_26_DAYS, "In 26 days on PS5"],
      [
        "release day",
        { date: "2026-12-21T00:00:00.000Z", precision: "day" },
        "Release day on PS5 🎉",
      ],
      ["a quarter", Q3, "Q3 2027 on PS5"],
    ] as const)("names the platform for %s", (_, date, expected) => {
      expect(followed([PS5.id], date)).toBe(expected);
    });

    it("names every followed platform out that day, and no later one", () => {
      expect(followed([PS5.id, SWITCH.id], IN_26_DAYS)).toBe("In 26 days on Nintendo Switch, PS5");
      expect(followed([PS5.id, SWITCH.id], IN_26_DAYS, Q3)).toBe("In 26 days on PS5");
    });

    it("follows the game's own date for any platform", () => {
      expect(followed("any", IN_26_DAYS)).toBeNull();
    });

    it.each([
      ["undated", { date: null, precision: "none" }],
      ["malformed", { date: "soon", precision: "day" }],
    ] as const)("is empty when the date is %s", (_, date) => {
      expect(followed([PS5.id], date)).toBeNull();
    });
  });
});

describe("platformReleaseRows", () => {
  const today = toCalendarDay("2026-12-21");
  const PC = { id: 6, name: "PC (Microsoft Windows)", slug: "win", abbreviation: "PC" };
  const SWITCH = { id: 130, name: "Nintendo Switch", slug: "switch", abbreviation: null };

  it("lists each platform earliest first, by abbreviation, worded per precision", () => {
    expect(
      platformReleaseRows(
        {
          backlogEntry: null,
          firstReleaseDate: "2026-05-19T00:00:00.000Z",
          platformReleases: [
            { platform: SWITCH, date: "2027-07-01T00:00:00.000Z", precision: "quarter" },
            { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
          ],
        },
        today,
      ),
    ).toEqual([
      {
        platformId: 6,
        platform: "PC",
        value: "19 May 2026",
        spoken: "PC, Released, 19 May 2026",
        alertOn: false,
      },
      {
        platformId: 130,
        platform: "Nintendo Switch",
        value: "Q3 2027",
        spoken: "Nintendo Switch, Release date, Q3 2027",
        alertOn: false,
      },
    ]);
  });

  it("is null for one shared date, no platforms or a malformed date", () => {
    const shared = { date: "2026-05-19T00:00:00.000Z", precision: "day" } as const;
    expect(
      platformReleaseRows(
        {
          backlogEntry: null,
          firstReleaseDate: null,
          platformReleases: [
            { platform: PC, ...shared },
            { platform: SWITCH, ...shared },
          ],
        },
        today,
      ),
    ).toBeNull();
    expect(
      platformReleaseRows(
        { backlogEntry: null, firstReleaseDate: null, platformReleases: [] },
        today,
      ),
    ).toBeNull();
    expect(
      platformReleaseRows(
        {
          backlogEntry: null,
          firstReleaseDate: null,
          platformReleases: [{ platform: PC, date: "soon", precision: "day" }],
        },
        today,
      ),
    ).toBeNull();
  });
});
