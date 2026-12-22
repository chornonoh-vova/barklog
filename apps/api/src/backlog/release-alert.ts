import type { ReleaseAlert } from "@repo/contracts";
import type { GameReleaseDates, NewReleaseAlert } from "@repo/db";
import {
  alertablePlatforms,
  alertReleaseDate,
  initialAlert,
  isOfferedSelection,
  localDay,
} from "@repo/release-dates";

/** `null` when the platforms cannot be picked. */
export function newReleaseAlert(
  game: GameReleaseDates,
  platforms: ReleaseAlert["platforms"],
  now: Date,
  timeZone: string | null,
): NewReleaseAlert | null {
  const today = localDay(now, timeZone ?? "UTC");
  if (!isOfferedSelection(alertablePlatforms(game, today), platforms)) return null;

  const { told, done } = initialAlert(alertReleaseDate(game, platforms), today);
  return {
    platforms,
    toldReleaseDate: told.day,
    toldPrecision: told.precision,
    completedAt: done ? now : null,
  };
}
