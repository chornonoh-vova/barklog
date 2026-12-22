import { notificationRoute } from "@/features/notifications/links";

describe("notificationRoute", () => {
  it("opens a game inside the Home stack", () => {
    expect(notificationRoute("barklog://notification/game/42")).toBe("/(tabs)/(home)/game/42");
  });

  it("accepts the triple-slash form", () => {
    expect(notificationRoute("barklog:///notification/game/42")).toBe("/(tabs)/(home)/game/42");
  });

  it("falls back to Home for a notification link it cannot read", () => {
    expect(notificationRoute("barklog://notification/game/abc")).toBe("/(tabs)/(home)");
    expect(notificationRoute("barklog://notification")).toBe("/(tabs)/(home)");
  });

  it.each([
    "barklog://widget/game/42",
    "https://example.com/game/42",
    "nonsense",
    "",
    undefined,
    7,
  ])("ignores %p", (url) => {
    expect(notificationRoute(url)).toBeNull();
  });
});
