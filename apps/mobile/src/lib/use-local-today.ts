import type { CalendarDay } from "@repo/release-dates";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { localToday } from "@/lib/today";

/**
 * The device's local day, re-read whenever the app returns to the foreground, so
 * a screen left open overnight does not keep counting down from yesterday.
 */
export function useLocalToday(): CalendarDay {
  const [today, setToday] = useState(() => localToday());

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setToday(localToday());
    });
    return () => subscription.remove();
  }, []);

  return today;
}
