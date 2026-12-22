import type { ReleaseAlert } from "@repo/contracts";
import {
  deleteReleaseAlert,
  getUserTimeZone,
  startReleaseAlert,
  type BacklogEntry,
  type GameReleaseDates,
  type Queryable,
} from "@repo/db";
import {
  alertablePlatforms,
  alertReleaseDate,
  initialAlert,
  isOfferedSelection,
  localDay,
} from "@repo/release-dates";

import { toPlatformRelease } from "../serialize.js";

type StoredAlert = BacklogEntry["releaseAlert"];

function samePlatforms(stored: StoredAlert, { platforms }: ReleaseAlert): boolean {
  if (stored === null) return false;
  if (platforms === "any" || stored.platforms === null) {
    return platforms === "any" && stored.platforms === null;
  }
  return (
    platforms.length === stored.platforms.length &&
    stored.platforms.every((id) => platforms.includes(id))
  );
}

/**
 * What a write does to the entry's alert, decided before the entry is written; `null` when
 * the platforms cannot be picked. The same picks again never restart the alert.
 */
export async function planReleaseAlert(
  tx: Queryable,
  input: {
    userId: string;
    gameId: number;
    releases: GameReleaseDates;
    stored: StoredAlert;
    requested: ReleaseAlert | false | undefined;
  },
  now: Date,
): Promise<(() => Promise<void>) | null> {
  const { userId, gameId, releases, stored, requested } = input;

  if (requested === undefined) return async () => {};
  if (requested === false) return () => deleteReleaseAlert(tx, userId, gameId);
  if (samePlatforms(stored, requested)) return async () => {};

  const game = { ...releases, platformReleases: releases.platformReleases.map(toPlatformRelease) };
  const today = localDay(now, (await getUserTimeZone(tx, userId)) ?? "UTC");
  const { platforms } = requested;
  if (!isOfferedSelection(alertablePlatforms(game, today), platforms)) return null;

  const { told, done } = initialAlert(alertReleaseDate(game, platforms), today);

  return () =>
    startReleaseAlert(tx, {
      userId,
      gameId,
      platforms: platforms === "any" ? null : platforms.toSorted((a, b) => a - b),
      toldReleaseDate: told.day,
      toldPrecision: told.precision,
      completedAt: done ? now : null,
    });
}
