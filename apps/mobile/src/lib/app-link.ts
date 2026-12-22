/**
 * The path segments of a `barklog://<host>/...` url, or `null` when it belongs
 * to another host. iOS can hand it over as `barklog:///<host>/...`, so both
 * spellings count.
 */
export function appLinkSegments(url: URL, host: string): string[] | null {
  if (url.protocol !== "barklog:") return null;

  const segments = url.pathname.split("/").filter(Boolean);
  if (url.hostname === host) return segments;
  if (url.hostname !== "" || segments[0] !== host) return null;

  return segments.slice(1);
}

export const HOME_ROUTE = "/(tabs)/(home)";

/** Named in full: Explore and Search each have a `game/[id]` of their own. */
export function homeGameRoute(
  id: string | undefined,
): `${typeof HOME_ROUTE}/game/${string}` | null {
  return id !== undefined && /^\d+$/.test(id) ? `${HOME_ROUTE}/game/${id}` : null;
}
