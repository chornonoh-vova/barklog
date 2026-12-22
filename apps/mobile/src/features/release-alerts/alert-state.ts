import type { ReleaseAlert } from "@repo/contracts";
import {
  alertControl,
  type AlertControl,
  type CalendarDay,
  type GameReleases,
} from "@repo/release-dates";

export type AlertState = AlertControl | null;

/** `alertControl`, but a malformed date offers nothing instead of throwing during render. */
export function alertState(
  game: GameReleases,
  alert: ReleaseAlert | null,
  today: CalendarDay,
): AlertState {
  try {
    return alertControl(game, alert?.platforms ?? null, today);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}
