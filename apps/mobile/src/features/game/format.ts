import {
  RATING_MAX,
  type BacklogStatus,
  type GameDetailWire,
  type GameSummaryWire,
} from "@repo/contracts";
import { formatReleaseDate, formatReleaseYear } from "@repo/i18n";
import {
  compareReleaseDates,
  platformReleaseDates,
  releaseDisplay,
  toReleaseDate,
  type CalendarDay,
  type ReleaseDate,
} from "@repo/release-dates";
import type { SFSymbol } from "sf-symbols-typescript";

import { currentLanguage, i18n } from "@/lib/i18n/instance";

const STATUS_SYMBOLS: Record<BacklogStatus, SFSymbol> = {
  waiting: "clock",
  playing: "gamecontroller",
  completed: "checkmark.seal",
  abandoned: "xmark.bin",
};

const SEPARATOR = " · ";

export function namesLine(refs: { name: string }[]): string | null {
  return refs.length === 0 ? null : refs.map((ref) => ref.name).join(", ");
}

export function platformNames(
  platforms: { name: string; abbreviation: string | null }[],
): string | null {
  return platforms.length === 0 ? null : platforms.map((p) => p.abbreviation ?? p.name).join(", ");
}

/** A server that predates precision omits it. */
type Dated = Pick<GameSummaryWire, "firstReleaseDate" | "releaseDatePrecision">;

/** Read only through `@repo/release-dates` (ADR-0010); a malformed date reads as "TBA"
 * instead of throwing during render. */
function releaseDateOf(game: Dated): ReleaseDate {
  try {
    return toReleaseDate(game.firstReleaseDate, game.releaseDatePrecision);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { day: null, precision: null };
  }
}

export function releaseYear(game: Dated): string {
  return formatReleaseYear(releaseDateOf(game), currentLanguage());
}

export function metaLine(game: Dated & { genres: { name: string }[] }): string {
  const year = releaseYear(game);
  const genres = namesLine(game.genres);

  return genres === null ? year : `${year}${SEPARATOR}${genres}`;
}

/** "Released" only once a precise date has passed; a lapsed "Q3 2027" stays "Release date". */
export function releaseDateRow(game: Dated, today: CalendarDay): { label: string; value: string } {
  const date = releaseDateOf(game);
  const released = releaseDisplay(date, today).kind === "released";

  return {
    label: i18n.t(released ? "game.released" : "game.releaseDate"),
    value: formatReleaseDate(date, currentLanguage()),
  };
}

/** Nothing when there is no date: the release date row already says "TBA". */
export function countdownLine(game: Dated, today: CalendarDay): string | null {
  const date = releaseDateOf(game);
  const display = releaseDisplay(date, today);

  switch (display.kind) {
    case "countdown":
      return i18n.t("game.countdown", { count: display.days });
    case "releaseDay":
      return i18n.t("game.releaseDay");
    case "vague":
      return formatReleaseDate(date, currentLanguage());
    default:
      return null;
  }
}

export interface PlatformReleaseRow {
  platformId: number;
  platform: string;
  value: string;
  released: boolean;
  /** For VoiceOver: "PS5, release date, 27 January 2027". */
  spoken: string;
}

/**
 * One row per platform, earliest first, when the platforms do not all share one
 * date; `null` otherwise (a single date needs no breakdown). A malformed date
 * drops the breakdown rather than throwing during render.
 */
export function platformReleaseRows(
  game: Pick<GameDetailWire, "firstReleaseDate" | "platformReleases">,
  today: CalendarDay,
): PlatformReleaseRow[] | null {
  let releases;
  try {
    releases = platformReleaseDates(game);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }

  const first = releases[0];
  const last = releases.at(-1);
  if (
    first === undefined ||
    last === undefined ||
    compareReleaseDates(first.date, last.date) === 0
  ) {
    return null;
  }

  return releases.map(({ platform, date }) => {
    const released = releaseDisplay(date, today).kind === "released";
    const name = platform.abbreviation ?? platform.name;
    const value = formatReleaseDate(date, currentLanguage());
    const caption = i18n.t(released ? "game.released" : "game.releaseDate");
    return {
      platformId: platform.id,
      platform: name,
      value,
      released,
      spoken: `${name}, ${caption}, ${value}`,
    };
  });
}

/** "12,481 ratings" — shared by the visible and spoken rating lines. */
const ratingsCount = (count: number) => i18n.t("game.ratingsCount", { count });

export function ratingLine(input: {
  totalRating: number | null;
  totalRatingCount: number;
}): string | null {
  if (input.totalRating === null) return null;

  return `★ ${Math.round(input.totalRating)}${SEPARATOR}${ratingsCount(input.totalRatingCount)}`;
}

/** `ratingLine` for VoiceOver: IGDB scores are out of 100, and `★` reads as
 * "black star". */
export function ratingLineSpoken(input: {
  totalRating: number | null;
  totalRatingCount: number;
}): string | null {
  if (input.totalRating === null) return null;

  return i18n.t("game.ratedSpoken", {
    rating: Math.round(input.totalRating),
    ratings: ratingsCount(input.totalRatingCount),
  });
}

export function statusLabel(status: BacklogStatus): string {
  return i18n.t(`status.${status}`);
}

export function statusSymbol(status: BacklogStatus): SFSymbol {
  return STATUS_SYMBOLS[status];
}

export function statusButtonLabel(status: BacklogStatus | null): string {
  return status === null ? i18n.t("game.addToBacklog") : statusLabel(status);
}

export function statusButtonSymbol(status: BacklogStatus | null): SFSymbol {
  return status === null ? "plus" : statusSymbol(status);
}

export function ratingButtonLabel(rating: number | null): string {
  return rating === null ? i18n.t("game.rate") : String(rating);
}

export function ratingButtonSymbol(rating: number | null): SFSymbol {
  return rating === null ? "star" : "star.fill";
}

/** For VoiceOver: the visible label is a bare number beside a star. */
export function ratingSpoken(rating: number | null): string {
  return rating === null
    ? i18n.t("game.rateSpoken")
    : i18n.t("game.ratingSpoken", { rating, max: RATING_MAX });
}

/** `rowSubtitle` without the `★`, which VoiceOver reads as "black star". */
export function rowSubtitleSpoken(entry: { status: BacklogStatus; rating: number | null }): string {
  return entry.rating === null
    ? statusLabel(entry.status)
    : i18n.t("game.statusRatedSpoken", {
        status: statusLabel(entry.status),
        rating: entry.rating,
        max: RATING_MAX,
      });
}

export function rowSubtitle(entry: { status: BacklogStatus; rating: number | null }): string {
  return entry.rating === null
    ? statusLabel(entry.status)
    : `${statusLabel(entry.status)}${SEPARATOR}★${entry.rating}`;
}
