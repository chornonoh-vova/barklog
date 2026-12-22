import type { BacklogEntryWire, GameDetailResponse, ReleaseAlert } from "@repo/contracts";
import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { testRouter } from "expo-router/testing-library";
import { Alert, Linking, Text } from "react-native";

import { ReleaseAlertScreen } from "@/features/release-alerts/release-alert-screen";
import { ApiError } from "@/lib/api/errors";
import { backlogEntry, gameDetail } from "@test/fixtures";
import { notifications } from "@test/mocks/native";
import { navigationBarItem, pressHeaderButton } from "@test/queries";
import { fakeEndpoints, renderRouterWithProviders } from "@test/render";

const PC = { id: 6, name: "PC (Microsoft Windows)", slug: "win", abbreviation: "PC" };
const PS5 = { id: 167, name: "PlayStation 5", slug: "ps5", abbreviation: "PS5" };
const XBOX = { id: 169, name: "Xbox Series X|S", slug: "xbox", abbreviation: null };

const upcoming = (alert: ReleaseAlert | null = null) =>
  gameDetail({
    id: 7,
    firstReleaseDate: "2027-01-27T00:00:00.000Z",
    platformReleases: [
      { platform: PS5, date: "2027-01-27T00:00:00.000Z", precision: "day" },
      { platform: XBOX, date: "2027-03-01T00:00:00.000Z", precision: "day" },
    ],
    backlogEntry: alert && backlogEntry({ gameId: 7, releaseAlert: alert }),
  });

const partlyOut = (alert: ReleaseAlert | null = null) =>
  gameDetail({
    id: 7,
    firstReleaseDate: "2026-05-19T00:00:00.000Z",
    platformReleases: [
      { platform: PC, date: "2026-05-19T00:00:00.000Z", precision: "day" },
      { platform: PS5, date: "2027-01-27T00:00:00.000Z", precision: "day" },
    ],
    backlogEntry: alert && backlogEntry({ gameId: 7, releaseAlert: alert }),
  });

async function openSheet(
  game: GameDetailResponse,
  upsert: () => Promise<BacklogEntryWire> = async () => backlogEntry({ gameId: 7 }),
) {
  const api = fakeEndpoints({
    getGame: async () => game,
    upsertBacklogEntry: upsert,
    registerPushDevice: async () => undefined as never,
  });
  await renderRouterWithProviders(
    {
      _layout: () => <Stack />,
      index: () => <Text>Game page</Text>,
      "release-alert/[id]": ReleaseAlertScreen,
      paywall: () => <Text>Paywall</Text>,
    },
    { api, initialUrl: "/" },
  );
  await testRouter.push("/release-alert/7");
  await screen.findByRole("button", { name: /PS5/ });
  return api;
}

const row = (name: RegExp) => screen.getByRole("button", { name });
const press = (name: RegExp) => userEvent.setup().press(row(name));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-22T12:00:00Z"), doNotFake: ["nextTick"] });
  notifications.permission.status = "granted";
});
afterEach(() => jest.useRealTimers());

describe("picking platforms", () => {
  it("starts on Any platform, with each date as a preview", async () => {
    await openSheet(upcoming());

    expect(row(/^Any platform, 27 January 2027$/)).toBeSelected();
    expect(row(/^PS5, 27 January 2027$/)).not.toBeSelected();
    expect(row(/^Xbox Series X\|S, 1 March 2027$/)).not.toBeSelected();
  });

  it("clears Any platform for a pick, and the picks for Any platform", async () => {
    await openSheet(upcoming());

    await press(/^PS5/);
    await press(/^Xbox/);
    expect(row(/^Any/)).not.toBeSelected();
    expect(row(/^PS5/)).toBeSelected();
    expect(row(/^Xbox/)).toBeSelected();

    await press(/^Any/);
    expect(row(/^PS5/)).not.toBeSelected();
  });

  it("cannot turn on until something is picked", async () => {
    await openSheet(partlyOut());

    expect(screen.queryByRole("button", { name: /^Any/ })).not.toBeOnTheScreen();
    expect(row(/^PC, 19 May 2026$/)).toBeDisabled();
    expect(navigationBarItem("Turn On")?.disabled).toBe(true);

    await press(/^PS5/);
    expect(navigationBarItem("Turn On")?.disabled).toBe(false);

    await press(/^PS5/);
    expect(navigationBarItem("Turn On")?.disabled).toBe(true);
  });
});

describe("turning on", () => {
  it("closes, saves the picks and registers the device", async () => {
    const api = await openSheet(upcoming());
    await press(/^PS5/);
    await pressHeaderButton("Turn On");

    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(api.upsertBacklogEntry).toHaveBeenCalledWith(7, { releaseAlert: { platforms: [167] } });
    await waitFor(() => expect(api.registerPushDevice).toHaveBeenCalled());
  });

  it("saves even when notifications are denied, then points to Settings", async () => {
    notifications.permission.status = "denied";
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    const api = await openSheet(upcoming());
    await pressHeaderButton("Turn On");

    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(api.upsertBacklogEntry).toHaveBeenCalledWith(7, { releaseAlert: { platforms: "any" } });
    expect(api.registerPushDevice).not.toHaveBeenCalled();
    const [title, message, buttons] = alert.mock.calls[0]!;
    expect(title).toBe("Notifications Are Off");
    expect(message).toBe(
      "Turn on notifications for Barklog in Settings to hear about release dates.",
    );
    expect(buttons?.map((button) => button.text)).toEqual(["Cancel", "Open Settings"]);
    buttons?.[1]?.onPress?.();
    expect(openSettings).toHaveBeenCalled();
  });

  it("closes the sheet, then opens the paywall when the backlog is full", async () => {
    notifications.permission.status = "denied";
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await openSheet(upcoming(), async () => {
      throw new ApiError({ status: 402, type: "about:blank", title: "Full" });
    });
    await pressHeaderButton("Turn On");

    expect(await screen.findByText("Paywall")).toBeOnTheScreen();
    expect(alert).not.toHaveBeenCalled();
    await testRouter.back();
    expect(screen).toHavePathname("/");
  });
});

describe("with the alert on", () => {
  it("shows the picks, and saves only a change", async () => {
    const api = await openSheet(upcoming({ platforms: [167] }));

    expect(row(/^PS5/)).toBeSelected();
    expect(navigationBarItem("Save")?.disabled).toBe(true);

    await press(/^Xbox/);
    await pressHeaderButton("Save");

    await waitFor(() =>
      expect(api.upsertBacklogEntry).toHaveBeenCalledWith(7, {
        releaseAlert: { platforms: [167, 169] },
      }),
    );
  });

  it("turns off without asking for anything", async () => {
    const api = await openSheet(upcoming({ platforms: "any" }));
    await press(/^Turn Off Release Alert$/);

    await waitFor(() => expect(screen).toHavePathname("/"));
    expect(api.upsertBacklogEntry).toHaveBeenCalledWith(7, { releaseAlert: false });
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("drops a pick that is already out", async () => {
    await openSheet(partlyOut({ platforms: [6, 167] }));

    expect(row(/^PC/)).not.toBeSelected();
    expect(row(/^PS5/)).toBeSelected();
  });

  it("offers only turning off once nothing can be picked", async () => {
    await openSheet(
      gameDetail({
        id: 7,
        firstReleaseDate: "2026-05-01T00:00:00.000Z",
        releaseDatePrecision: "month",
        platformReleases: [{ platform: PS5, date: "2026-05-01T00:00:00.000Z", precision: "month" }],
        backlogEntry: backlogEntry({ gameId: 7, releaseAlert: { platforms: "any" } }),
      }),
    );

    expect(row(/^PS5/)).toBeDisabled();
    expect(navigationBarItem("Save")).toBeUndefined();
    expect(row(/^Turn Off Release Alert$/)).toBeOnTheScreen();
  });
});

it("closes without saving", async () => {
  const api = await openSheet(upcoming());
  await pressHeaderButton("Close");

  await waitFor(() => expect(screen).toHavePathname("/"));
  expect(api.upsertBacklogEntry).not.toHaveBeenCalled();
});
