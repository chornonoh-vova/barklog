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

  it.each(["release-day", "release-update"])("hides %s content behind a placeholder", (id) => {
    configureNotifications();

    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(id, [], {
      previewPlaceholder: "Release update",
    });
  });

  it("survives a failed category registration", async () => {
    notifications.setNotificationCategoryAsync.mockRejectedValueOnce(new Error("native"));
    configureNotifications();
    await Promise.resolve();
  });

  it("never asks for permission", () => {
    configureNotifications();

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});
