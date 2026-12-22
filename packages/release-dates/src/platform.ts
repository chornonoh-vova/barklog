import type { DatePrecision } from "@repo/contracts";

import { daysBetween, type CalendarDay } from "./day.js";
import { isUpcoming, releaseDisplay, toReleaseDate, type ReleaseDate } from "./release.js";

export interface PlatformLike {
  id: number;
  name: string;
}

export interface GameReleases<P extends PlatformLike = PlatformLike> {
  firstReleaseDate: Date | string | null;
  releaseDatePrecision?: DatePrecision | null;
  platformReleases: readonly {
    platform: P;
    date: Date | string | null;
    precision: DatePrecision;
  }[];
}

export interface PlatformReleaseDate<P extends PlatformLike = PlatformLike> {
  platform: P;
  date: ReleaseDate;
}

export type AlertPlatforms = "any" | readonly number[];

const PRECISION_RANK: readonly (DatePrecision | null)[] = [
  "day",
  "month",
  "quarter",
  "year",
  "none",
  null,
];

/** By day, undated last; on the same day the more precise date first. */
export function compareReleaseDates(a: ReleaseDate, b: ReleaseDate): number {
  if (a.day !== null && b.day !== null) {
    const days = daysBetween(b.day, a.day);
    if (days !== 0) return days;
  } else if (a.day !== b.day) {
    return a.day === null ? 1 : -1;
  }
  return PRECISION_RANK.indexOf(a.precision) - PRECISION_RANK.indexOf(b.precision);
}

export function gameReleaseDate(game: GameReleases): ReleaseDate {
  return toReleaseDate(game.firstReleaseDate, game.releaseDatePrecision);
}

export function platformReleaseDates<P extends PlatformLike>(
  game: GameReleases<P>,
): PlatformReleaseDate<P>[] {
  return game.platformReleases
    .map((release) => ({
      platform: release.platform,
      date: toReleaseDate(release.date, release.precision),
    }))
    .sort(
      (a, b) =>
        compareReleaseDates(a.date, b.date) ||
        (a.platform.name < b.platform.name ? -1 : a.platform.name > b.platform.name ? 1 : 0) ||
        a.platform.id - b.platform.id,
    );
}

/** {@link platformReleaseDates}, or `null` when every platform shares one date. */
export function platformDateBreakdown<P extends PlatformLike>(
  game: GameReleases<P>,
): PlatformReleaseDate<P>[] | null {
  const releases = platformReleaseDates(game);
  const first = releases[0];
  const last = releases.at(-1);
  if (first === undefined || last === undefined) return null;
  return compareReleaseDates(first.date, last.date) === 0 ? null : releases;
}

const NO_DATE: ReleaseDate = { day: null, precision: "none" };

export interface AlertRelease<P extends PlatformLike> {
  date: ReleaseDate;
  /** The picked platforms out on that date; empty for "any". */
  platforms: P[];
}

/** The earliest picked platform's date; a pick the game no longer lists counts as undated. */
export function alertRelease<P extends PlatformLike>(
  game: GameReleases<P>,
  platforms: AlertPlatforms,
): AlertRelease<P> {
  if (platforms === "any") return { date: gameReleaseDate(game), platforms: [] };
  const picked = platformReleaseDates(game).filter((release) =>
    platforms.includes(release.platform.id),
  );
  const date = picked[0]?.date ?? NO_DATE;
  return {
    date,
    platforms: picked
      .filter((release) => compareReleaseDates(release.date, date) === 0)
      .map((release) => release.platform),
  };
}

export function alertReleaseDate(game: GameReleases, platforms: AlertPlatforms): ReleaseDate {
  return alertRelease(game, platforms).date;
}

export interface AlertablePlatforms<P extends PlatformLike> {
  any: boolean;
  platforms: PlatformReleaseDate<P>[];
}

export function alertablePlatforms<P extends PlatformLike>(
  game: GameReleases<P>,
  today: CalendarDay,
): AlertablePlatforms<P> {
  return {
    any: isUpcoming(releaseDisplay(gameReleaseDate(game), today)),
    platforms: platformReleaseDates(game).filter((release) =>
      isUpcoming(releaseDisplay(release.date, today)),
    ),
  };
}

export function canTurnOnAlert(alertable: AlertablePlatforms<PlatformLike>): boolean {
  return alertable.any || alertable.platforms.length > 0;
}

export function isOfferedSelection(
  alertable: AlertablePlatforms<PlatformLike>,
  platforms: AlertPlatforms,
): boolean {
  if (platforms === "any") return alertable.any;
  if (platforms.length === 0 || new Set(platforms).size !== platforms.length) return false;
  return platforms.every((id) => alertable.platforms.some((release) => release.platform.id === id));
}

export interface AlertControl {
  on: boolean;
  editable: boolean;
}

/** `platforms` is `null` with no alert. The result is `null` when there is nothing to offer. */
export function alertControl(
  game: GameReleases,
  platforms: AlertPlatforms | null,
  today: CalendarDay,
): AlertControl | null {
  const on = platforms !== null;
  if (canTurnOnAlert(alertablePlatforms(game, today))) return { on, editable: true };

  // Until its date is out, an alert can still fire, so it can always be turned off.
  const canFire =
    on && releaseDisplay(alertReleaseDate(game, platforms), today).kind !== "released";
  return canFire ? { on, editable: false } : null;
}
