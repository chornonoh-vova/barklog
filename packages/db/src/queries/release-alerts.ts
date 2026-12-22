import { and, eq } from "drizzle-orm";

import type { Queryable } from "../client.js";
import { releaseAlerts, users } from "../schema/backlog.js";
import type { DatePrecisionValue } from "../schema/mirror.js";

/** Starts the alert, or restarts one already there. */
export async function startReleaseAlert(
  db: Queryable,
  alert: {
    userId: string;
    gameId: number;
    platforms: number[] | null;
    toldReleaseDate: string | null;
    toldPrecision: DatePrecisionValue | null;
    completedAt: Date | null;
  },
): Promise<void> {
  await db
    .insert(releaseAlerts)
    .values(alert)
    .onConflictDoUpdate({
      target: [releaseAlerts.userId, releaseAlerts.gameId],
      set: { ...alert, releaseNotifiedAt: null, notifiedOn: null, updatedAt: new Date() },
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

/** Null until a device registers. */
export async function getUserTimeZone(db: Queryable, userId: string): Promise<string | null> {
  const rows = await db
    .select({ timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return rows[0]?.timeZone ?? null;
}
