import type { BacklogListItemWire, BacklogStatus } from "@repo/contracts";
import { toCalendarDay } from "@repo/release-dates";

import {
  COUNTDOWN_MAX_DAYS,
  countdownCoverIds,
  countdownOptions,
  countdownTimeline,
  signedOutCountdown,
} from "@/features/widgets/countdown-snapshot";
import { backlogItem, gameSummary, PC, PS5 } from "@test/fixtures";

const MASCOT = "file:///group/ExpoWidgets/mascot.png";
const TODAY = toCalendarDay("2027-06-05");

type Precision = NonNullable<BacklogListItemWire["game"]["releaseDatePrecision"]>;

function game(
  id: number,
  date: string | null,
  precision: Precision = "day",
  overrides: Partial<BacklogListItemWire> = {},
  status: BacklogStatus = "waiting",
): BacklogListItemWire {
  return backlogItem(id, status, {
    game: {
      ...gameSummary({
        id,
        firstReleaseDate: date === null ? null : `${date}T00:00:00.000Z`,
        releaseDatePrecision: precision,
      }),
      platformReleases: [],
    },
    ...overrides,
  });
}

const timeline = (items: BacklogListItemWire[]) => countdownTimeline(items, {}, MASCOT, TODAY);
const labels = (items: BacklogListItemWire[], id: number) =>
  timeline(items).map(({ props }) => props.games[id]?.label);

function leaves(value: unknown): unknown[] {
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(leaves);
  return [value];
}

describe("countdownTimeline", () => {
  it("has an entry per local midnight up to release day plus the day after", () => {
    const entries = timeline([game(1, "2027-06-07")]);

    // jest-expo's device is in New York: midnight is 04:00 UTC in June.
    expect(entries.map(({ date }) => date.toISOString())).toEqual([
      "2027-06-05T04:00:00.000Z",
      "2027-06-06T04:00:00.000Z",
      "2027-06-07T04:00:00.000Z",
      "2027-06-08T04:00:00.000Z",
    ]);
    expect(entries.map(({ props }) => [props.games[1]?.state, props.games[1]?.label])).toEqual([
      ["waiting", "2 days"],
      ["waiting", "1 day"],
      ["releaseDay", "Release day 🎉"],
      ["released", "Released already, let's play it 🎮"],
    ]);
  });

  it("shows a vague date as its period, with no entry for days that change nothing", () => {
    expect(labels([game(1, "2027-07-01", "quarter")], 1)).toEqual(["Q3 2027"]);
    expect(labels([game(1, null, "none")], 1)).toEqual(["TBA"]);
  });

  it("keeps the label of a vague date whose period has just passed", () => {
    expect(labels([game(1, "2027-05-01", "month")], 1)).toEqual(["May 2027"]);
  });

  it("ends a countdown too long to spell out on the date itself, which never goes stale", () => {
    const shown = labels([game(1, "2028-06-05")], 1);

    expect(shown).toHaveLength(COUNTDOWN_MAX_DAYS);
    expect(shown[0]).toBe("366 days");
    expect(shown.at(-1)).toBe("5 June 2028");
  });

  it("covers fewer days for a huge backlog, to stay within UserDefaults", () => {
    const many = Array.from({ length: 500 }, (_, i) => game(i + 1, "2028-06-05"));

    expect(timeline(many).length).toBeLessThan(COUNTDOWN_MAX_DAYS);
    expect(timeline(many).length).toBeGreaterThanOrEqual(7);
  });

  it("follows the alert's platforms rather than the game's own date", () => {
    const out = game(1, "2027-01-01", "day", { releaseAlert: { platforms: [PS5.id] } });
    out.game.platformReleases = [
      { platform: PC, date: "2027-01-01T00:00:00.000Z", precision: "day" },
      { platform: PS5, date: "2027-06-06T00:00:00.000Z", precision: "day" },
    ];

    expect(labels([out], 1)[0]).toBe("1 day");
    expect(countdownOptions([out], TODAY).map(({ value }) => value)).toEqual(["soonest", "1"]);
  });

  it("moves the soonest game on once it is out", () => {
    const items = [
      game(1, null, "none"),
      game(2, "2027-06-01", "month"),
      game(3, "2027-06-30"),
      game(4, "2027-06-06"),
    ];

    const soonest = timeline(items).map(({ props }) => props.soonest);

    // The precise 30 June comes before the vague June, whose last day is the same.
    expect(soonest.slice(0, 4)).toEqual(["4", "4", "3", "3"]);
    expect(soonest.at(-1)).toBe("1");
  });

  it("keeps a picked game for a month after its release, then lets it go", () => {
    const entries = timeline([game(1, "2027-05-06"), game(2, "2027-05-05")]);

    expect(Object.keys(entries[0]!.props.games)).toEqual(["1"]);
    expect(entries[0]!.props.soonest).toBe("");
  });

  it("asks to pick a game when nothing is upcoming", () => {
    const [entry, ...rest] = timeline([]);

    expect(rest).toEqual([]);
    expect(entry!.props).toEqual({
      message: "Pick an upcoming game",
      appUrl: "barklog://widget/home",
      mascot: MASCOT,
      soonest: "",
      games: {},
    });
  });

  it("links each game and uses its cover when there is one on disk", () => {
    const items = [game(1, "2027-06-07"), game(2, "2027-06-07")];

    const { games } = countdownTimeline(items, { cover1: "file:///1.jpg" }, MASCOT, TODAY)[0]!
      .props;

    expect(games[1]).toMatchObject({
      name: "Game 1",
      cover: "file:///1.jpg",
      url: "barklog://widget/game/1",
    });
    expect(games[2]?.cover).toBe("");
  });

  it("leaves out a game with a malformed date", () => {
    const bad = game(1, "2027-06-07");
    bad.game.firstReleaseDate = "soon";

    expect(timeline([bad])[0]!.props.games).toEqual({});
  });

  // The native side stores props in UserDefaults, which throws on NSNull.
  it("contains no null or undefined anywhere", () => {
    const item = game(1, null, "none");
    item.game.coverImageId = null;

    expect(leaves(timeline([item])).filter((v) => v == null)).toEqual([]);
  });
});

describe("countdownOptions", () => {
  it("offers every upcoming game of any status, soonest first, after the default", () => {
    const items = [
      game(1, "2027-08-01"),
      game(2, "2027-07-01", "quarter", {}, "playing"),
      game(3, "2027-06-05", "day", {}, "abandoned"),
      game(4, "2027-06-04"),
    ];

    expect(countdownOptions(items, TODAY)).toEqual([
      { name: "Soonest upcoming", value: "soonest" },
      { name: "Game 3", value: "3", subtitle: "5 June 2027" },
      { name: "Game 1", value: "1", subtitle: "1 August 2027" },
      { name: "Game 2", value: "2", subtitle: "Q3 2027" },
    ]);
  });
});

describe("countdownCoverIds", () => {
  it("needs only the covers of the games it can show", () => {
    const bare = game(3, "2027-08-01");
    bare.game.coverImageId = null;

    expect(countdownCoverIds([game(1, "2027-08-01"), game(2, "2020-01-01"), bare], TODAY)).toEqual([
      "cover1",
    ]);
  });
});

describe("signedOutCountdown", () => {
  it("asks to open the app and holds no games", () => {
    expect(signedOutCountdown(MASCOT)).toMatchObject({
      message: "Open Barklog to see your backlog.",
      soonest: "",
      games: {},
    });
  });
});
