import { screen, userEvent } from "@testing-library/react-native";
import { testRouter } from "expo-router/testing-library";

import { gameDetail } from "@test/fixtures";
import { pressHeaderButton } from "@test/queries";

import { fakeServer, markOnboardingSeen, renderApp } from "./app";

beforeEach(() => markOnboardingSeen());

it("opens from a game's bell as a sheet over the tabs, and closes back to the game", async () => {
  fakeServer({
    "/api/games/7": gameDetail({ id: 7, firstReleaseDate: null }),
    "/api/games/7/similar": { items: [] },
  });
  await renderApp("/");
  await screen.findByText("Your backlog is empty");
  await testRouter.push("/game/7");

  await userEvent.setup().press(await screen.findByRole("button", { name: "Release alert" }));
  expect(await screen.findByRole("button", { name: /^Any platform/ })).toBeSelected();
  expect(screen).toHaveSegments(["release-alert", "[id]"]);

  await pressHeaderButton("Close");
  expect(screen).toHavePathname("/game/7");
});
