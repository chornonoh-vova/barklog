import type { DatePrecision } from "@repo/contracts";

/**
 * IGDB `date_formats.format` values (checked 2026-11-18), matched by name so an id
 * renumbering cannot reclassify every game. `TBD` is omitted: those entries have no date.
 */
const FORMAT_PRECISION: Readonly<Record<string, Exclude<DatePrecision, "none">>> = {
  YYYYMMDD: "day",
  YYYYMM: "month",
  YYYYQ1: "quarter",
  YYYYQ2: "quarter",
  YYYYQ3: "quarter",
  YYYYQ4: "quarter",
  YYYY: "year",
};

/** Most precise first; resolves conflicting matches. */
const RANK: readonly DatePrecision[] = ["day", "month", "quarter", "year"];

/** The precision an IGDB date format means; `undefined` for `TBD` and unknown formats. */
export function formatPrecision(format: string | undefined): DatePrecision | undefined {
  return FORMAT_PRECISION[format ?? ""];
}

/** The most precise of `precisions`, which must not be empty. */
export function mostPrecise(precisions: readonly DatePrecision[]): DatePrecision {
  return precisions.reduce((best, precision) =>
    RANK.indexOf(precision) < RANK.indexOf(best) ? precision : best,
  );
}

export interface ReleaseDateEntry {
  date?: number;
  date_format?: { format?: string };
}

/**
 * Precision of `first_release_date`, from the entry with the same timestamp: no date
 * is `none`, no matching known entry is `null` (never guessed). On conflict the most
 * precise wins, since a day entry means some platform launches that day.
 */
export function classifyReleaseDate(
  firstReleaseDate: number | undefined,
  entries: readonly ReleaseDateEntry[] | undefined,
): DatePrecision | null {
  if (firstReleaseDate === undefined) return "none";

  const matches = (entries ?? [])
    .filter((entry) => entry.date === firstReleaseDate)
    .map((entry) => formatPrecision(entry.date_format?.format))
    .filter((precision) => precision !== undefined);
  return matches.length === 0 ? null : mostPrecise(matches);
}
