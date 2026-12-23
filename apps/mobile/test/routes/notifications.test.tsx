import { FREE_ACTIVE_SLOTS, type BacklogStatus } from "@repo/contracts";
import { act, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert } from "react-native";

import { backlogEntry, backlogItem, backlogList, gameDetail, gameList } from "@test/fixtures";
import { emitNotificationResponse, notifications } from "@test/mocks/native";

import { fakeServer, markOnboardingSeen, renderApp, requests, type ServerRoutes } from "./app";

const server = () =>
  fakeServer({
    "/api/games/7": gameDetail({ id: 7 }),
    "/api/games/7/similar": gameList(),
    "/api/games/8": gameDetail({ id: 8 }),
    "/api/games/8/similar": gameList(),
    "PUT /api/me/push-devices": undefined,
  });

const tap = (id: number) => ({
  url: `barklog://notification/game/${id}`,
  gameId: id,
  userId: "user_1",
});

const WRITE = "PUT /api/backlog/7";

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
    const names = JSON.stringify(app.getRouterState()).match(/"name":"(\(tabs\)|about)"/g);
    expect(names).toEqual(['"name":"(tabs)"']);
  });

  it("handles each tap once", async () => {
    server();
    await renderApp("/");
    await act(async () => emitNotificationResponse(tap(7)));

    expect(notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });

  it("stays put for an action it does not know", async () => {
    server();
    await renderApp("/explore");
    await act(async () => emitNotificationResponse(tap(7), "something-else"));

    expect(screen).toHavePathname("/explore");
  });
});

describe("the Start Playing action", () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  const start = (data: Record<string, unknown> = tap(7)) =>
    emitNotificationResponse(data, "start-playing");

  /** Holds game 7 as Waiting until it is written. */
  function waitingServer(routes: ServerRoutes = {}) {
    let entry = backlogEntry({ gameId: 7, status: "waiting" });
    return fakeServer({
      "/api/games/7": () => gameDetail({ id: 7, backlogEntry: entry }),
      "/api/games/7/similar": gameList(),
      [WRITE]: () => (entry = backlogEntry({ gameId: 7, status: "playing" })),
      ...routes,
    });
  }

  const writes = (fetchMock: jest.SpyInstance) =>
    fetchMock.mock.calls
      .filter((_, i) => requests(fetchMock)[i] === WRITE)
      .map(([, init]) => JSON.parse(init.body));

  const settle = () => act(() => jest.advanceTimersByTimeAsync(50));

  it("opens the game on a cold start and moves it from Waiting to Playing", async () => {
    const fetchMock = waitingServer();
    start();
    await renderApp("/");

    expect(await screen.findByText("A game about games.")).toBeOnTheScreen();
    expect(screen).toHaveSegments(HOME_GAME);
    await waitFor(() => expect(writes(fetchMock)).toEqual([{ status: "playing" }]));
    await settle();
    expect(writes(fetchMock)).toHaveLength(1);
    expect(alert).not.toHaveBeenCalled();

    await act(() => router.back());
    expect(screen).toHaveSegments(["(tabs)", "(home)"]);
  });

  it("does the same from another tab", async () => {
    const fetchMock = waitingServer();
    await renderApp("/explore");
    await act(async () => start());

    expect(screen).toHaveSegments(HOME_GAME);
    await waitFor(() => expect(writes(fetchMock)).toEqual([{ status: "playing" }]));
  });

  it.each(["playing", "completed", "abandoned", null] as const)(
    "leaves a game that is now %s alone, though the app last saw it Waiting",
    async (status) => {
      let current: BacklogStatus | null = "waiting";
      const fetchMock = waitingServer({
        "/api/games/7": () =>
          gameDetail({
            id: 7,
            backlogEntry: current && backlogEntry({ gameId: 7, status: current }),
          }),
      });
      await renderApp("/game/7");
      await screen.findByText("A game about games.");
      current = status;
      await act(async () => start());
      await settle();

      expect(screen).toHavePathname("/game/7");
      expect(writes(fetchMock)).toEqual([]);
      expect(alert).not.toHaveBeenCalled();
    },
  );

  it("is not run by a plain tap", async () => {
    const fetchMock = waitingServer();
    await renderApp("/");
    await act(async () => emitNotificationResponse(tap(7)));
    await settle();

    expect(screen).toHavePathname("/game/7");
    expect(writes(fetchMock)).toEqual([]);
  });

  it("starts a game the app has not seen in a full backlog", async () => {
    const full = backlogList(
      ...Array.from({ length: FREE_ACTIVE_SLOTS }, (_, i) => backlogItem(i + 100)),
    );
    const fetchMock = waitingServer({ "/api/backlog": full });
    await renderApp("/");
    await act(async () => start());

    await waitFor(() => expect(writes(fetchMock)).toEqual([{ status: "playing" }]));
    expect(screen).toHavePathname("/game/7");
  });

  it.each([
    ["another account's notification", { ...tap(7), userId: "user_2" }],
    ["one that names no account", { ...tap(7), userId: undefined }],
    ["one with a malformed game id", { ...tap(7), gameId: "7" }],
  ])("opens the game but changes nothing for %s", async (_, data) => {
    const fetchMock = waitingServer();
    await renderApp("/explore");
    await act(async () => start(data));
    await settle();

    expect(screen).toHavePathname("/game/7");
    expect(writes(fetchMock)).toEqual([]);
  });

  it("shows one alert when the game cannot be loaded, and writes nothing", async () => {
    const fetchMock = fakeServer();
    await renderApp("/");
    await act(async () => start());

    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await settle();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(writes(fetchMock)).toEqual([]);
  });

  it("shows one alert when the status cannot be saved", async () => {
    waitingServer({ [WRITE]: undefined });
    await renderApp("/");
    await act(async () => start());

    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await settle();
    expect(alert).toHaveBeenCalledTimes(1);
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
    notifications.permission.status = "granted";
    const fetchMock = server();
    await renderApp("/");
    await screen.findByText("Your backlog is empty");

    expect(requests(fetchMock)).toContain("PUT /api/me/push-devices");
  });
});
