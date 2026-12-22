import { act, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Alert, AppState, Linking } from "react-native";

import { ReleaseAlertsSection } from "@/features/profile/release-alerts-section";
import { playDecisionHaptic } from "@/lib/haptics/play";
import { deferred } from "@test/deferred";
import { me } from "@test/fixtures";
import { notifications } from "@test/mocks/native";
import { fakeEndpoints, renderWithProviders } from "@test/render";

jest.mock("@/lib/haptics/play");

function setup(releaseAlertMinutes: number | undefined = 540) {
  let minutes = releaseAlertMinutes;
  const api = fakeEndpoints({
    getMe: async () => ({ ...me(), releaseAlertMinutes: minutes }),
    updateSettings: async (settings) => {
      minutes = settings.releaseAlertMinutes;
      return settings;
    },
  });
  return renderWithProviders(<ReleaseAlertsSection />, { api });
}

const time = (name: string) => screen.findByRole("radio", { name });

describe("alert time", () => {
  it("shows the saved time and its window", async () => {
    await setup();

    expect(await time("09:00")).toBeSelected();
    expect(screen.getByLabelText("Alert time")).toBeOnTheScreen();
    expect(screen.getByText("Release alerts arrive between 09:00 and 13:00.")).toBeOnTheScreen();
  });

  it("saves a new time, then reads it back", async () => {
    const { api } = await setup();
    await userEvent.setup().press(await time("22:00"));

    expect(api.updateSettings).toHaveBeenCalledWith({ releaseAlertMinutes: 1320 });
    await waitFor(() => expect(api.getMe).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText("Release alerts arrive between 22:00 and midnight."),
    ).toBeOnTheScreen();
  });

  it("keeps the picked time on screen while it saves", async () => {
    const { api } = await setup();
    const saving = deferred<{ releaseAlertMinutes: number }>();
    api.updateSettings.mockReturnValueOnce(saving.promise);
    await userEvent.setup().press(await time("10:00"));

    expect(await time("10:00")).toBeSelected();
    await act(async () => saving.resolve({ releaseAlertMinutes: 600 }));
  });

  it("goes back to the saved time and says so when saving fails", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { api } = await setup();
    api.updateSettings.mockRejectedValueOnce(new Error("boom"));
    await userEvent.setup().press(await time("10:00"));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(playDecisionHaptic).toHaveBeenCalledWith({ kind: "writeFailed" });
    expect(await time("09:00")).toBeSelected();
  });

  it("stays hidden until the time is known", async () => {
    const api = fakeEndpoints({ getMe: () => new Promise(() => {}) });
    await renderWithProviders(<ReleaseAlertsSection />, { api });

    expect(screen.queryByText("Release alerts")).not.toBeOnTheScreen();
  });
});

describe("when notifications are denied", () => {
  const row = () => screen.queryByRole("button", { name: "Notifications are off, Open Settings" });

  it("links to Settings", async () => {
    notifications.permission.status = "denied";
    const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await setup();
    await waitFor(() => expect(row()).toBeOnTheScreen());
    await userEvent.setup().press(row()!);

    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it.each(["undetermined", "granted"])("says nothing when permission is %s", async (status) => {
    notifications.permission.status = status;
    await setup();
    await time("09:00");

    expect(row()).not.toBeOnTheScreen();
  });

  it("notices a change made in Settings on return", async () => {
    notifications.permission.status = "denied";
    const listen = jest.spyOn(AppState, "addEventListener");
    await setup();
    await waitFor(() => expect(row()).toBeOnTheScreen());

    notifications.permission.status = "granted";
    await act(async () => {
      for (const [, listener] of listen.mock.calls) listener("active");
    });

    expect(row()).not.toBeOnTheScreen();
  });
});
