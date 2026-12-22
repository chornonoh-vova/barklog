import type { BacklogStatus } from "@repo/contracts";

import { parseStatusParam } from "@/features/backlog/status-param";
import { appLinkSegments, HOME_ROUTE, homeGameRoute } from "@/lib/app-link";

const BASE = "barklog://widget";

export const WIDGET_APP_URL = `${BASE}/home`;

export function widgetGameUrl(id: number): string {
  return `${BASE}/game/${id}`;
}

export function widgetSectionUrl(status: BacklogStatus): string {
  return `${BASE}/home/${status}`;
}

export function widgetRoute(url: URL): string | null {
  const segments = appLinkSegments(url, "widget");
  if (segments === null) return null;

  const [kind, value] = segments;
  const status = parseStatusParam(value);
  if (kind === "home" && status !== undefined) return `${HOME_ROUTE}?status=${status}`;

  return kind === "game" ? homeGameRoute(value) : HOME_ROUTE;
}
