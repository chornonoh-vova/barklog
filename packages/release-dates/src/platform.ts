import type { DatePrecision } from "@repo/contracts";

import { daysBetween, type CalendarDay } from "./day.js";
import { isUpcoming, releaseDisplay, toReleaseDate, type ReleaseDate } from "./release.js";

/** The platform fields this package reads; callers keep their own richer type. */
export interface PlatformLike {
  id: number;
  name: string;
}

/** A game's release dates as the wire or database carries them. */
export interface GameReleases<P extends PlatformLike = PlatformLike> {
  firstReleaseDate: Date | string | null;
  /** `undefined` (an older server) is unclassified. */
  releaseDatePrecision?: DatePrecision | null;
  /** `undefined` (an older server) means no platform release dates. */
  platformReleases?: readonly {
    platform: P;
    date: Date | string | null;
    precision: DatePrecision;
  }[];
}

export interface PlatformReleaseDate<P extends PlatformLike = PlatformLike> {
  platform: P;
  date: ReleaseDate;
}

/** "Any platform" follows the game's own release date; a list, the earliest of those platforms. */
export type AlertPlatforms = "any" | readonly number[];

/** Most precise first, unclassified last. */
const PRECISION_RANK: readonly (DatePrecision | null)[] = [
  "day",
  "month",
  "quarter",
  "year",
  "none",
  null,
];

/**
 * Orders release dates by day, undated last; on the same day the more precise
 * date comes first, because a day-precise date really is that day.
 */
export function compareReleaseDates(a: ReleaseDate, b: ReleaseDate): number {
  if (a.day !== null && b.day !== null) {
    const days = daysBetween(b.day, a.day);
    if (days !== 0) return days;
  } else if (a.day !== b.day) {
    return a.day === null ? 1 : -1;
  }
  return PRECISION_RANK.indexOf(a.precision) - PRECISION_RANK.indexOf(b.precision);
}

/** The game's own release date: `first_release_date` and its precision. */
export function gameReleaseDate(game: GameReleases): ReleaseDate {
  return toReleaseDate(game.firstReleaseDate, game.releaseDatePrecision);
}

/** Each platform's release date, earliest first; ties by platform name, then id. */
export function platformReleaseDates<P extends PlatformLike>(
  game: GameReleases<P>,
): PlatformReleaseDate<P>[] {
  return (game.platformReleases ?? [])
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

const NO_DATE: ReleaseDate = { day: null, precision: "none" };

/**
 * The release date an alert follows. With several platforms it is the earliest,
 * so the alert is about the first moment the user can play on any of them. A
 * picked platform the game no longer lists counts as undated.
 */
export function alertReleaseDate(game: GameReleases, platforms: AlertPlatforms): ReleaseDate {
  if (platforms === "any") return gameReleaseDate(game);
  const picked = platformReleaseDates(game).filter((release) =>
    platforms.includes(release.platform.id),
  );
  return picked[0]?.date ?? NO_DATE;
}

export interface AlertablePlatforms<P extends PlatformLike> {
  /** "Any platform" is offered only while the game's own release date is upcoming. */
  any: boolean;
  /** Platforms whose release date is upcoming, in {@link platformReleaseDates} order. */
  platforms: PlatformReleaseDate<P>[];
}

/** What an alert can be turned on for on the user's local `today`; nothing means no control. */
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

/** Whether an alert can be turned on at all. */
export function canTurnOnAlert(alertable: AlertablePlatforms<PlatformLike>): boolean {
  return alertable.any || alertable.platforms.length > 0;
}

/** Whether `platforms` is something {@link alertablePlatforms} offers: the server's validation. */
export function isOfferedSelection(
  alertable: AlertablePlatforms<PlatformLike>,
  platforms: AlertPlatforms,
): boolean {
  if (platforms === "any") return alertable.any;
  if (platforms.length === 0 || new Set(platforms).size !== platforms.length) return false;
  return platforms.every((id) => alertable.platforms.some((release) => release.platform.id === id));
}
