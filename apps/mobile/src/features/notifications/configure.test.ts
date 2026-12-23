import { configureNotifications } from "@/features/notifications/configure";
import { notifications } from "@test/mocks/native";

describe("configureNotifications", () => {
  it("shows no banner and plays no sound while the app is open", async () => {
    configureNotifications();
    const [handler] = notifications.setNotificationHandler.mock.calls[0]!;

    await expect(handler.handleNotification()).resolves.toEqual({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it("hides both categories' content behind a placeholder", async () => {
    await configureNotifications();

    for (const id of ["release-day", "release-update"]) {
      expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(
        id,
        expect.anything(),
        { previewPlaceholder: "Release update" },
      );
    }
  });

  it("offers Start Playing, which opens the app, on release day only", async () => {
    await configureNotifications();

    const actions = Object.fromEntries(
      notifications.setNotificationCategoryAsync.mock.calls.map(([id, list]) => [id, list]),
    );
    expect(actions).toEqual({
      "release-day": [
        {
          identifier: "start-playing",
          buttonTitle: "Start Playing",
          options: { opensAppToForeground: true },
        },
      ],
      "release-update": [],
    });
  });

  it("registers a category only after the previous one, even if that failed", async () => {
    let fail = (_: Error) => {};
    notifications.setNotificationCategoryAsync.mockImplementationOnce(
      () => new Promise((_, reject) => (fail = reject)),
    );

    const configured = configureNotifications();
    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(1);

    fail(new Error("no"));
    await configured;
    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(2);
  });
});
