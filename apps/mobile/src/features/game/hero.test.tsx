import { render, screen } from "@testing-library/react-native";

import { Hero } from "@/features/game/hero";
import { toCalendarDay } from "@repo/release-dates";

import { backlogEntry, gameDetail, PC, PS5 } from "@test/fixtures";
import { setWindow } from "@test/window";

const TODAY = toCalendarDay("2026-12-21");

describe("Hero", () => {
  it("shows the name, lead developer, year and genres, and rating", async () => {
    await render(
      <Hero
        today={TODAY}
        game={gameDetail({
          name: "Hades",
          developers: [
            { id: 1, name: "Supergiant Games", slug: "supergiant" },
            { id: 2, name: "Other Studio", slug: "other" },
          ],
          totalRating: 92.6,
          totalRatingCount: 1500,
        })}
      />,
    );

    expect(screen.getByText("Hades")).toBeOnTheScreen();
    expect(screen.getByText("Supergiant Games")).toBeOnTheScreen();
    expect(screen.queryByText("Other Studio")).not.toBeOnTheScreen();
    expect(screen.getByText("2020 · Adventure")).toBeOnTheScreen();
    expect(screen.getByText("★ 93 · 1,500 ratings")).toBeOnTheScreen();
  });

  it("reads the rating out of 100 instead of the star glyph", async () => {
    await render(
      <Hero today={TODAY} game={gameDetail({ totalRating: 85, totalRatingCount: 1 })} />,
    );

    expect(screen.getByLabelText("Rated 85 out of 100, from 1 rating")).toBeOnTheScreen();
  });

  it("leaves out the lines IGDB has nothing for, and says TBA for no date", async () => {
    await render(
      <Hero
        today={TODAY}
        game={gameDetail({
          name: "Mystery",
          developers: [],
          firstReleaseDate: null,
          genres: [],
          totalRating: null,
        })}
      />,
    );

    expect(screen.getByText("Mystery")).toBeOnTheScreen();
    expect(screen.queryByText("Studio")).not.toBeOnTheScreen();
    expect(screen.getByText("TBA")).toBeOnTheScreen();
    expect(screen.queryByText(/★/)).not.toBeOnTheScreen();
  });

  it("puts the cover above the text at accessibility sizes", async () => {
    await setWindow({ fontScale: 2 });
    await render(<Hero today={TODAY} game={gameDetail({ name: "Hades" })} />);

    const name = screen.getByText("Hades");
    // Name → info column → the cover-and-info row.
    expect(name.parent?.parent).toHaveStyle({ flexDirection: "column" });
  });

  it("counts down to a precise future date and says nothing once released", async () => {
    await render(
      <Hero
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: "2027-01-27T00:00:00.000Z",
          releaseDatePrecision: "day",
        })}
      />,
    );
    expect(screen.getByText("In 37 days")).toBeOnTheScreen();

    await render(
      <Hero
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: "2020-09-17T00:00:00.000Z",
          releaseDatePrecision: "day",
        })}
      />,
    );
    expect(screen.queryByText(/^In \d+ days?$/)).not.toBeOnTheScreen();
  });

  it("counts down to the platform an alert follows on a game already out", async () => {
    await render(
      <Hero
        today={TODAY}
        game={gameDetail({
          firstReleaseDate: "2026-05-19T00:00:00.000Z",
          platformReleases: [
            { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
            { platform: PS5, date: "2027-01-16T00:00:00.000Z", precision: "day" },
          ],
          backlogEntry: backlogEntry({ releaseAlert: { platforms: [PS5.id] } }),
        })}
      />,
    );
    expect(screen.getByText("In 26 days on PS5")).toBeOnTheScreen();
  });
});
