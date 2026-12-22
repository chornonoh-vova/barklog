import AsyncStorage from "@react-native-async-storage/async-storage";
import { waitFor } from "@testing-library/react-native";

import {
  registerPushDevice,
  stopPush,
  unregisterPushDevice,
} from "@/features/notifications/push-device";
import { i18n } from "@/lib/i18n/instance";
import { notifications } from "@test/mocks/native";
import { fakeEndpoints } from "@test/render";
import { deferred } from "@test/deferred";

const TOKEN = "ExponentPushToken[test]";

function setup() {
  return fakeEndpoints({
    registerPushDevice: async () => undefined,
    unregisterPushDevice: async () => undefined,
  });
}

beforeEach(() => {
  notifications.permission.status = "granted";
});

// The queue and token outlive a test.
afterEach(async () => {
  jest.useRealTimers();
  await unregisterPushDevice(setup());
});

describe("registerPushDevice", () => {
  it("sends the token with the app's language and the device's time zone", async () => {
    const api = setup();
    await i18n.changeLanguage("uk");
    await registerPushDevice(api);
    await i18n.changeLanguage("en");

    expect(api.registerPushDevice).toHaveBeenCalledWith({
      token: TOKEN,
      locale: "uk",
      timeZone: "America/New_York",
    });
  });

  it("does nothing, and never asks, without permission", async () => {
    notifications.permission.status = "denied";
    const api = setup();
    await registerPushDevice(api);

    expect(api.registerPushDevice).not.toHaveBeenCalled();
    expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("swallows a failure, and the next call tries again", async () => {
    const api = setup();
    notifications.getExpoPushTokenAsync.mockRejectedValueOnce(new Error("offline"));
    await expect(registerPushDevice(api)).resolves.toBeUndefined();
    await registerPushDevice(api);

    expect(api.registerPushDevice).toHaveBeenCalledTimes(1);
  });
});

describe("unregisterPushDevice", () => {
  it("removes the registered token, once", async () => {
    const api = setup();
    await registerPushDevice(api);
    await unregisterPushDevice(api);
    await unregisterPushDevice(api);

    expect(api.unregisterPushDevice).toHaveBeenCalledTimes(1);
    expect(api.unregisterPushDevice).toHaveBeenCalledWith(TOKEN);
  });

  it("removes a token registered on an earlier launch", async () => {
    await AsyncStorage.setItem("barklog.push.token", "ExponentPushToken[earlier]");
    const api = setup();
    await unregisterPushDevice(api);

    expect(api.unregisterPushDevice).toHaveBeenCalledWith("ExponentPushToken[earlier]");
  });

  it("makes no request when nothing was registered", async () => {
    const api = setup();
    await unregisterPushDevice(api);

    expect(api.unregisterPushDevice).not.toHaveBeenCalled();
  });

  it("resolves when the request fails", async () => {
    const api = setup();
    await registerPushDevice(api);
    api.unregisterPushDevice.mockRejectedValueOnce(new Error("offline"));

    await expect(unregisterPushDevice(api)).resolves.toBeUndefined();
  });

  it("stops waiting for a request that hangs", async () => {
    const api = setup();
    await registerPushDevice(api);
    const hung = deferred<void>();
    api.unregisterPushDevice.mockReturnValueOnce(hung.promise);
    jest.useFakeTimers();
    const done = jest.fn();
    void unregisterPushDevice(api).then(done);
    await jest.advanceTimersByTimeAsync(3_000);

    expect(done).toHaveBeenCalled();
    hung.resolve();
  });

  it("stops a registration still waiting for its token", async () => {
    const api = setup();
    const token = deferred<{ type: "expo"; data: string }>();
    notifications.getExpoPushTokenAsync.mockReturnValueOnce(token.promise);
    const registering = registerPushDevice(api);
    await waitFor(() => expect(notifications.getExpoPushTokenAsync).toHaveBeenCalled());
    const unregistering = unregisterPushDevice(api);
    token.resolve({ type: "expo", data: TOKEN });
    await Promise.all([registering, unregistering]);

    expect(api.registerPushDevice).not.toHaveBeenCalled();
  });

  it("removes the token after a registration request already on its way", async () => {
    const api = setup();
    const sent = deferred<void>();
    const order: string[] = [];
    api.registerPushDevice.mockImplementationOnce(async () => {
      await sent.promise;
      order.push("registered");
    });
    api.unregisterPushDevice.mockImplementationOnce(async () => void order.push("removed"));
    const registering = registerPushDevice(api);
    await waitFor(() => expect(api.registerPushDevice).toHaveBeenCalled());
    const unregistering = unregisterPushDevice(api);
    sent.resolve();
    await Promise.all([registering, unregistering]);

    expect(order).toEqual(["registered", "removed"]);
  });
});

describe("stopPush", () => {
  it("turns push off on the device, after any registration under way", async () => {
    const api = setup();
    const token = deferred<{ type: "expo"; data: string }>();
    notifications.getExpoPushTokenAsync.mockReturnValueOnce(token.promise);
    const registering = registerPushDevice(api);
    await waitFor(() => expect(notifications.getExpoPushTokenAsync).toHaveBeenCalled());
    const stopping = stopPush();
    expect(notifications.unregisterForNotificationsAsync).not.toHaveBeenCalled();
    token.resolve({ type: "expo", data: TOKEN });
    await Promise.all([registering, stopping]);

    expect(api.registerPushDevice).not.toHaveBeenCalled();
    expect(notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
  });

  it("lets the next sign-in register again", async () => {
    const api = setup();
    await stopPush();
    await registerPushDevice(api);

    expect(api.registerPushDevice).toHaveBeenCalledTimes(1);
  });
});
