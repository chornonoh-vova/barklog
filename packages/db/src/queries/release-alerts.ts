import { and, eq } from "drizzle-orm";

import type { Queryable } from "../client.js";
import { releaseAlerts } from "../schema/backlog.js";

export type ReleaseAlertPlatforms = "any" | number[];

export type NewReleaseAlert = Pick<
  typeof releaseAlerts.$inferSelect,
  "toldReleaseDate" | "toldPrecision" | "completedAt"
> & { platforms: ReleaseAlertPlatforms };

export async function startReleaseAlert(
  db: Queryable,
  userId: string,
  gameId: number,
  alert: NewReleaseAlert,
): Promise<void> {
  const state = { ...alert, platforms: alert.platforms === "any" ? null : alert.platforms };

  await db
    .insert(releaseAlerts)
    .values({ userId, gameId, ...state })
    .onConflictDoUpdate({
      target: [releaseAlerts.userId, releaseAlerts.gameId],
      set: { ...state, releaseNotifiedAt: null, notifiedOn: null, updatedAt: new Date() },
    });
}

export async function deleteReleaseAlert(
  db: Queryable,
  userId: string,
  gameId: number,
): Promise<void> {
  await db
    .delete(releaseAlerts)
    .where(and(eq(releaseAlerts.userId, userId), eq(releaseAlerts.gameId, gameId)));
}
