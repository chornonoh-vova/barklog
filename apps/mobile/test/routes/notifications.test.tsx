import { act, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { gameDetail, gameList } from "@test/fixtures";
import { emitNotificationResponse, notifications } from "@test/mocks/native";

import { fakeServer, markOnboardingSeen, renderApp, requests } from "./app";

const server = () =>
  fakeServer({
    "/api/games/7": gameDetail({ id: 7 }),
    "/api/games/7/similar": gameList(),
    "/api/games/8": gameDetail({ id: 8 }),
    "/api/games/8/similar": gameList(),
    "PUT /api/me/push-devices": undefined,
  });

const tap = (id: number) => ({ url: `barklog://notification/game/${id}`, gameId: id });

const HOME_GAME = ["(tabs)", "(home)", "game", "[id]"];

beforeEach(() => markOnboardingSeen());

describe("tapping a notification", () => {
  it("opens the game on a cold start, with Home underneath", async () => {
    server();
    emitNotificationResponse(tap(7));
    await renderApp("/");

    expect(await screen.findByText("A game about games.")).toBeOnTheScreen();
    expect(screen).toHavePathname("/game/7");
    expect(screen).toHaveSegments(HOME_GAME);

    await act(() => router.back());
    expect(screen).toHaveSegments(["(tabs)", "(home)"]);
  });

  it.each(["/explore", "/search", "/profile"])(
    "opens the game in Home's stack from %s, with Home underneath",
    async (from) => {
      server();
      await renderApp(from);
      await act(async () => emitNotificationResponse(tap(7)));

      expect(screen).toHaveSegments(HOME_GAME);
      expect(screen).toHavePathname("/game/7");

      await act(() => router.back());
      expect(screen).toHaveSegments(["(tabs)", "(home)"]);
    },
  );

  it("opens the game from another game, with Home still underneath", async () => {
    server();
    await renderApp("/");
    await act(() => router.push("/game/7"));
    await act(async () => emitNotificationResponse(tap(8)));

    expect(screen).toHavePathname("/game/8");
    while (router.canGoBack()) await act(() => router.back());
    expect(screen).toHaveSegments(["(tabs)", "(home)"]);
  });

  it("closes an open modal rather than stacking new tabs over it", async () => {
    server();
    const app = await renderApp("/profile");
    await act(() => router.push("/about"));
    await act(async () => emitNotificationResponse(tap(7)));

    expect(screen).toHaveSegments(HOME_GAME);
    const state = app.getRouterState() as { routes: { name: string; state?: typeof state }[] };
    const names = JSON.stringify(state).match(/"name":"(\(tabs\)|about)"/g);
    expect(names).toEqual(['"name":"(tabs)"']);
  });

  it("handles each tap once", async () => {
    server();
    await renderApp("/");
    await act(async () => emitNotificationResponse(tap(7)));

    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });

  it("stays put for an action button, which is not a tap", async () => {
    server();
    await renderApp("/explore");
    await act(async () => emitNotificationResponse(tap(7), "start-playing"));

    expect(screen).toHavePathname("/explore");
  });
});

describe("app start", () => {
  it("asks for no permission and registers nothing without it", async () => {
    const fetchMock = server();
    await renderApp("/");
    await screen.findByText("Your backlog is empty");

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(requests(fetchMock)).not.toContain("PUT /api/me/push-devices");
  });

  it("registers the device when permission exists", async () => {
    notifications.permission.granted = true;
    const fetchMock = server();
    await renderApp("/");
    await screen.findByText("Your backlog is empty");

    expect(requests(fetchMock)).toContain("PUT /api/me/push-devices");
  });
});
