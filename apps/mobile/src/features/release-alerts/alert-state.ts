import type { ReleaseAlert } from "@repo/contracts";
import {
  alertablePlatforms,
  alertReleaseDate,
  canTurnOnAlert,
  releaseDisplay,
  type CalendarDay,
  type GameReleases,
} from "@repo/release-dates";

export type AlertState = "hidden" | "off" | "on";

export function alertState(
  game: GameReleases,
  alert: ReleaseAlert | null,
  today: CalendarDay,
): AlertState {
  try {
    if (canTurnOnAlert(alertablePlatforms(game, today))) return alert === null ? "off" : "on";
    if (alert === null) return "hidden";

    // Until its date is out, an alert can still fire, so it stays reachable.
    const display = releaseDisplay(alertReleaseDate(game, alert.platforms), today);
    return display.kind === "released" ? "hidden" : "on";
  } catch (error) {
    // A malformed date must not take the whole screen down.
    if (!(error instanceof RangeError)) throw error;
    return "hidden";
  }
}
