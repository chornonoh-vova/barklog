import type { DatePrecision } from "@repo/contracts";

import { formatPrecision, mostPrecise, type ReleaseDateEntry } from "./precision.js";

/** IGDB `release_date_statuses` ids, tiered the way IGDB derives `first_release_date`. */
const RELEASE_TIERS: readonly (readonly (number | undefined)[])[] = [
  [undefined, 6], // Full Release
  [3], // Early Access
  [35, 36], // Digital Compatibility Release, Next-Gen Optimization Patch Release
];
const IGNORED_STATUSES: readonly number[] = [4, 5]; // Offline, Cancelled

export interface PlatformReleaseEntry extends ReleaseDateEntry {
  platform?: number;
  status?: number;
}

export interface PlatformRelease {
  platformId: number;
  date: number | null;
  precision: DatePrecision;
}

/** Platforms without entries get no row, so sparse data never makes an old game look upcoming. */
export function platformReleases(
  entries: readonly PlatformReleaseEntry[] | undefined,
  platformIds: readonly number[],
): PlatformRelease[] {
  const byPlatform = new Map<number, PlatformReleaseEntry[]>();
  for (const entry of entries ?? []) {
    if (entry.platform === undefined || !platformIds.includes(entry.platform)) continue;
    if (entry.status !== undefined && IGNORED_STATUSES.includes(entry.status)) continue;
    const platformEntries = byPlatform.get(entry.platform);
    if (platformEntries === undefined) byPlatform.set(entry.platform, [entry]);
    else platformEntries.push(entry);
  }

  return [...byPlatform]
    .sort(([a], [b]) => a - b)
    .map(([platformId, platformEntries]) => ({ platformId, ...earliestRelease(platformEntries) }));
}

function earliestRelease(
  entries: readonly PlatformReleaseEntry[],
): Omit<PlatformRelease, "platformId"> {
  const dated = entries.flatMap((entry) => {
    const precision = formatPrecision(entry.date_format?.format);
    return entry.date === undefined || precision === undefined
      ? []
      : [{ date: entry.date, precision, status: entry.status }];
  });

  for (const tier of RELEASE_TIERS) {
    const inTier = dated.filter((entry) => tier.includes(entry.status));
    if (inTier.length === 0) continue;

    const date = Math.min(...inTier.map((entry) => entry.date));
    const precision = mostPrecise(
      inTier.filter((entry) => entry.date === date).map((entry) => entry.precision),
    );
    return { date, precision };
  }
  return { date: null, precision: "none" };
}
