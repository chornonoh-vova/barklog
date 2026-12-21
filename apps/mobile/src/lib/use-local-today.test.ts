import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { useLocalToday } from "@/lib/use-local-today";

describe("useLocalToday", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("re-reads the day when the app comes back to the foreground", async () => {
    let listener: ((state: AppStateStatus) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
      listener = handler;
      return { remove };
    });
    jest.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z") });

    const { result, unmount } = await renderHook(() => useLocalToday());
    expect(result.current).toBe("2026-12-21");

    jest.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    await act(() => listener?.("background"));
    expect(result.current).toBe("2026-12-21");

    await act(() => listener?.("active"));
    expect(result.current).toBe("2026-12-23");

    await unmount();
    expect(remove).toHaveBeenCalled();
  });
});
