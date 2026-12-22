import type { CalendarDay } from "@repo/release-dates";
import { useState } from "react";

import { localToday } from "@/lib/today";
import { useOnForeground } from "@/lib/use-on-foreground";

/** Re-read on foreground, so a screen left open overnight is not a day behind. */
export function useLocalToday(): CalendarDay {
  const [today, setToday] = useState(() => localToday());
  useOnForeground(() => setToday(localToday()));

  return today;
}
