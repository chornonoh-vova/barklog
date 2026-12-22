import type { ReleaseAlert } from "@repo/contracts";
import {
  alertControl,
  type AlertControl,
  type CalendarDay,
  type GameReleases,
} from "@repo/release-dates";

import { unlessMalformed } from "@/lib/unless-malformed";

export type AlertState = AlertControl | null;

export function alertState(
  game: GameReleases,
  alert: ReleaseAlert | null,
  today: CalendarDay,
): AlertState {
  return unlessMalformed(() => alertControl(game, alert?.platforms ?? null, today));
}
