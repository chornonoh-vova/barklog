import { appLinkSegments, HOME_ROUTE, homeGameRoute } from "@/lib/app-link";

export function notificationRoute(url: unknown) {
  if (typeof url !== "string" || !URL.canParse(url)) return null;

  const segments = appLinkSegments(new URL(url), "notification");
  if (segments === null) return null;

  const [kind, id] = segments;
  return kind === "game" ? homeGameRoute(id) : HOME_ROUTE;
}
