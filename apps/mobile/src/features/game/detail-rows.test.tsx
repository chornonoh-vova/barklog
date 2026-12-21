import { fireEvent, render, screen } from "@testing-library/react-native";

import { DetailRows } from "@/features/game/detail-rows";
import { toCalendarDay } from "@repo/release-dates";

import { gameDetail } from "@test/fixtures";

const TODAY = toCalendarDay("2026-12-21");

describe("DetailRows", () => {
  it("lists the game's facts, platforms by abbreviation", async () => {
    await render(
      <DetailRows
        today={TODAY}
        game={gameDetail({
          gameType: { id: 0, name: "Main Game" },
          genres: [
            { id: 1, name: "Adventure", slug: "adventure" },
            { id: 2, name: "Indie", slug: "indie" },
          ],
          platforms: [
            { id: 1, name: "PlayStation 5", slug: "ps5", abbreviation: "PS5" },
            { id: 2, name: "Nintendo Switch", slug: "switch", abbreviation: null },
          ],
        })}
      />,
    );

    const facts: [string, string][] = [
      ["Released", "1 March 2020"],
      ["Type", "Main Game"],
      ["Genres", "Adventure, Indie"],
      ["Platforms", "PS5, Nintendo Switch"],
      ["Developers", "Studio"],
      ["Publishers", "Publisher"],
    ];
    for (const [label, value] of facts) {
      expect(screen.getByText(label)).toBeOnTheScreen();
      expect(screen.getByText(value)).toBeOnTheScreen();
    }
  });

  it("reads Release date with the vague wording before a game is out", async () => {
    await render(
      <DetailRows
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: "2999-07-01T00:00:00.000Z",
          releaseDatePrecision: "quarter",
        })}
      />,
    );

    expect(screen.getByText("Release date")).toBeOnTheScreen();
    expect(screen.getByText("Q3 2999")).toBeOnTheScreen();
    expect(screen.queryByText("Released")).not.toBeOnTheScreen();
  });

  it("leaves out what IGDB does not know, but says when the date is unannounced", async () => {
    await render(
      <DetailRows
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: null,
          gameType: null,
          genres: [],
          platforms: [],
          developers: [],
          publishers: [],
        })}
      />,
    );

    expect(screen.getByText("Release date")).toBeOnTheScreen();
    expect(screen.getByText("TBA")).toBeOnTheScreen();
    for (const label of ["Type", "Genres", "Platforms", "Developers", "Publishers"]) {
      expect(screen.queryByText(label)).not.toBeOnTheScreen();
    }
  });

  const PC = { id: 6, name: "PC (Microsoft Windows)", slug: "win", abbreviation: "PC" };
  const PS5 = { id: 167, name: "PlayStation 5", slug: "ps5", abbreviation: "PS5" };

  it("expands into each platform's date when the platforms differ", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z") });
    try {
      await render(
        <DetailRows
          today={TODAY}
          game={gameDetail({
            firstReleaseDate: "2026-05-19T00:00:00.000Z",
            releaseDatePrecision: "day",
            platformReleases: [
              { platform: PS5, date: "2027-01-27T00:00:00.000Z", precision: "day" },
              { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
            ],
          })}
        />,
      );

      const toggle = screen.getByRole("button", { name: "Released, 19 May 2026" });
      expect(toggle).toBeCollapsed();
      expect(screen.queryByLabelText("PS5, Release date, 27 January 2027")).not.toBeOnTheScreen();

      await fireEvent.press(toggle);

      expect(toggle).toBeExpanded();
      expect(screen.getByLabelText("PC, Released, 19 May 2026")).toBeOnTheScreen();
      expect(screen.getByLabelText("PS5, Release date, 27 January 2027")).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it("is a plain row when every platform shares one date", async () => {
    await render(
      <DetailRows
        today={TODAY}
        game={gameDetail({
          platformReleases: [
            { platform: PS5, date: "2020-03-01T00:00:00.000Z", precision: "day" },
            { platform: PC, date: "2020-03-01T00:00:00.000Z", precision: "day" },
          ],
        })}
      />,
    );

    expect(screen.getByText("1 March 2020")).toBeOnTheScreen();
    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
  });
});
