import { render, screen, userEvent } from "@testing-library/react-native";

import { GameFacts } from "@/features/game/game-facts";
import { toCalendarDay } from "@repo/release-dates";

import { backlogEntry, gameDetail } from "@test/fixtures";

const PC = { id: 6, name: "PC (Microsoft Windows)", slug: "win", abbreviation: "PC" };
const PS5 = { id: 167, name: "PlayStation 5", slug: "ps5", abbreviation: "PS5" };

const TODAY = toCalendarDay("2026-12-21");

describe("GameFacts", () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z") }));
  afterEach(() => jest.useRealTimers());

  it("groups the release and the details into titled sections", async () => {
    await render(
      <GameFacts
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

    expect(screen.getByRole("header", { name: "Release" })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Details" })).toBeOnTheScreen();
    for (const fact of [
      "Released, 1 March 2020",
      "Platforms, PS5, Nintendo Switch",
      "Type, Main Game",
      "Genres, Adventure, Indie",
      "Developers, Studio",
      "Publishers, Publisher",
    ]) {
      expect(screen.getByLabelText(fact)).toBeOnTheScreen();
    }
    expect(screen.queryByRole("header", { name: "Your Backlog" })).not.toBeOnTheScreen();
  });

  it("discloses each platform's date when they differ", async () => {
    await render(
      <GameFacts
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: "2026-05-19T00:00:00.000Z",
          releaseDatePrecision: "day",
          platforms: [PC, PS5],
          platformReleases: [
            { platform: PS5, date: "2027-01-27T00:00:00.000Z", precision: "day" },
            { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
          ],
        })}
      />,
    );

    const platforms = screen.getByRole("button", { name: /Platforms/ });
    expect(platforms).toBeCollapsed();
    expect(screen.queryByLabelText("PS5, Release date, 27 January 2027")).not.toBeOnTheScreen();

    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(platforms);

    expect(platforms).toBeExpanded();
    expect(screen.getByLabelText("PC, Released, 19 May 2026")).toBeOnTheScreen();
    expect(screen.getByLabelText("PS5, Release date, 27 January 2027")).toBeOnTheScreen();
  });

  it("marks the upcoming platforms an alert follows", async () => {
    await render(
      <GameFacts
        today={TODAY}
        game={gameDetail({
          platforms: [PC, PS5],
          platformReleases: [
            { platform: PS5, date: "2027-01-27T00:00:00.000Z", precision: "day" },
            { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
          ],
          backlogEntry: backlogEntry({ releaseAlert: { platforms: [PC.id, PS5.id] } }),
        })}
      />,
    );
    await userEvent
      .setup({ advanceTimers: jest.advanceTimersByTime })
      .press(screen.getByRole("button", { name: /Platforms/ }));

    expect(
      screen.getByLabelText("PS5, Release date, 27 January 2027, release alert on"),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("PC, Released, 19 May 2026")).toBeOnTheScreen();
    expect(screen.getAllByTestId("symbol-bell.fill")).toHaveLength(1);
  });

  it("keeps platforms a plain row when they share one date", async () => {
    await render(
      <GameFacts
        today={TODAY}
        game={gameDetail({
          platforms: [PC, PS5],
          platformReleases: [
            { platform: PS5, date: "2020-03-01T00:00:00.000Z", precision: "day" },
            { platform: PC, date: "2020-03-01T00:00:00.000Z", precision: "day" },
          ],
        })}
      />,
    );

    expect(screen.getByLabelText("Platforms, PC, PS5")).toBeOnTheScreen();
    expect(screen.queryByRole("button")).not.toBeOnTheScreen();
  });

  it("shows when a backlog game was added and last changed", async () => {
    await render(
      <GameFacts
        today={TODAY}
        game={gameDetail({
          backlogEntry: backlogEntry({
            addedAt: "2025-03-03T10:00:00.000Z",
            updatedAt: "2026-12-20T10:00:00.000Z",
          }),
        })}
      />,
    );

    expect(screen.getByRole("header", { name: "Your Backlog" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Added, 3 March 2025")).toBeOnTheScreen();
    expect(screen.getByLabelText("Last changed, 20 December 2026")).toBeOnTheScreen();
  });

  it("leaves out the details section when IGDB knows none of them", async () => {
    await render(
      <GameFacts
        today={TODAY}
        game={gameDetail({ gameType: null, genres: [], developers: [], publishers: [] })}
      />,
    );

    expect(screen.queryByRole("header", { name: "Details" })).not.toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "Release" })).toBeOnTheScreen();
  });
});
