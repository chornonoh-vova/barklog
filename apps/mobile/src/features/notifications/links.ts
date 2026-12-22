import { appLinkSegments, HOME_ROUTE, homeGameRoute } from "@/lib/app-link";

/** The route a notification's `data.url` opens, or `null` for anything else.
 * `unknown`, because it comes out of a push payload. */
export function notificationRoute(url: unknown) {
  if (typeof url !== "string" || !URL.canParse(url)) return null;

  const segments = appLinkSegments(new URL(url), "notification");
  if (segments === null) return null;

  const [kind, id] = segments;
  return (kind === "game" ? homeGameRoute(id) : null) ?? HOME_ROUTE;
}
