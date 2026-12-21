import type { DatePrecision } from "@repo/contracts";

import { formatPrecision, mostPrecise } from "./precision.js";

/**
 * IGDB `release_date_statuses` ids (checked 2026-12-21). The tiers reproduce how
 * IGDB derives `first_release_date` (1,194 of 1,196 sampled games): a full release
 * or an entry with no status first, then early access, then re-releases on newer
 * hardware. Alpha, beta and advanced access are never a release; cancelled and
 * offline entries say nothing about when the game comes out.
 */
const RELEASE_TIERS: readonly (readonly (number | undefined)[])[] = [
  [undefined, 6], // Full Release
  [3], // Early Access
  [35, 36], // Digital Compatibility Release, Next-Gen Optimization Patch Release
];
const IGNORED_STATUSES: readonly number[] = [4, 5]; // Offline, Cancelled

export interface PlatformReleaseEntry {
  date?: number;
  date_format?: { format?: string };
  platform?: number;
  status?: number;
}

export interface PlatformRelease {
  platformId: number;
  /** Unix seconds; `null` with precision `none` when the platform has no date yet. */
  date: number | null;
  precision: DatePrecision;
}

/**
 * One release date per platform in `platformIds`, from the earliest region. A
 * platform with only non-release or `TBD` entries has no date yet; one with only
 * cancelled or offline entries, or none at all, gets no row, so sparse data never
 * makes an old game look upcoming. Entries for platforms outside `platformIds`
 * are dropped: the mirror has no row to name them.
 */
export function platformReleases(
  entries: readonly PlatformReleaseEntry[] | undefined,
  platformIds: readonly number[],
): PlatformRelease[] {
  const byPlatform = new Map<number, PlatformReleaseEntry[]>();
  for (const entry of entries ?? []) {
    if (entry.platform === undefined || !platformIds.includes(entry.platform)) continue;
    if (entry.status !== undefined && IGNORED_STATUSES.includes(entry.status)) continue;
    byPlatform.set(entry.platform, [...(byPlatform.get(entry.platform) ?? []), entry]);
  }

  return [...byPlatform]
    .sort(([a], [b]) => a - b)
    .map(([platformId, platformEntries]) => ({ platformId, ...earliestRelease(platformEntries) }));
}

function earliestRelease(
  entries: readonly PlatformReleaseEntry[],
): Omit<PlatformRelease, "platformId"> {
  for (const tier of RELEASE_TIERS) {
    const dated = entries.filter(
      (entry) =>
        tier.includes(entry.status) &&
        entry.date !== undefined &&
        formatPrecision(entry.date_format?.format) !== undefined,
    );
    if (dated.length === 0) continue;

    const date = Math.min(...dated.map((entry) => entry.date as number));
    const precision = mostPrecise(
      dated
        .filter((entry) => entry.date === date)
        .map((entry) => formatPrecision(entry.date_format?.format) as DatePrecision),
    );
    return { date, precision };
  }
  return { date: null, precision: "none" };
}
