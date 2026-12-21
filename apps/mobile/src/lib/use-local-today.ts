import type { CalendarDay } from "@repo/release-dates";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { localToday } from "@/lib/today";

/** Re-read on foreground, so a screen left open overnight is not a day behind. */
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
