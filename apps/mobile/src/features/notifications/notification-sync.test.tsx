import { act, waitFor } from "@testing-library/react-native";

import { NotificationSync } from "@/features/notifications/notification-sync";
import { registerPushDevice } from "@/features/notifications/push-device";
import { keys } from "@/lib/api/keys";
import { clerk, emitNotification } from "@test/mocks/native";
import { renderRouterWithProviders } from "@test/render";

jest.mock("@/features/notifications/push-device", () => ({ registerPushDevice: jest.fn() }));

const setup = () => renderRouterWithProviders({ index: () => <NotificationSync /> });

describe("NotificationSync", () => {
  it("registers the device on start", async () => {
    const { api } = await setup();

    expect(registerPushDevice).toHaveBeenCalledTimes(1);
    expect(registerPushDevice).toHaveBeenCalledWith(api);
  });

  it("registers again when another account takes over", async () => {
    const { rerender } = await setup();
    await act(async () => {
      clerk.userId = "user_2";
      emitNotification({ gameId: 1 });
    });
    await rerender(<NotificationSync />);

    expect(registerPushDevice).toHaveBeenCalledTimes(2);
  });

  it("refetches the backlog and the game when a notification arrives", async () => {
    const { queryClient } = await setup();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    await act(async () => emitNotification({ gameId: 42 }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.backlog.all }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.games.detail(42) });
  });

  it("refetches only the backlog when the payload names no game", async () => {
    const { queryClient } = await setup();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    await act(async () => emitNotification({ gameId: "42" }));

    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.backlog.all });
  });
});
