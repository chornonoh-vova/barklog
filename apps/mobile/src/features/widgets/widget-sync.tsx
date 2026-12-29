import { useEffect } from "react";

import { useBacklog } from "@/lib/api/hooks";
import { useLocalToday } from "@/lib/use-local-today";

import { pushBacklog } from "./sync";

/** Observes the backlog for the widgets, so they stay fresh — and refetches on
 * invalidation — whether or not Home is mounted. */
export function WidgetSync() {
  const { data } = useBacklog();
  const today = useLocalToday();

  useEffect(() => {
    if (data !== undefined) pushBacklog(data, today);
  }, [data, today]);

  return null;
}
