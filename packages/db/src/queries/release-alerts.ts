import { and, asc, eq, exists, isNotNull, isNull, sql } from "drizzle-orm";

import type { Queryable } from "../client.js";
import { releaseAlerts, users } from "../schema/backlog.js";
import { gameReleaseDates, games } from "../schema/mirror.js";
import { pushDevices } from "../schema/push-devices.js";
import {
  groupPlatformReleases,
  PLATFORM_RELEASE_ORDER,
  selectPlatformReleases,
  type GameReleaseDates,
} from "./games.js";

export type ReleaseAlertPlatforms = "any" | number[];

export type NewReleaseAlert = Pick<
  typeof releaseAlerts.$inferSelect,
  "toldReleaseDate" | "toldPrecision" | "completedAt"
> & { platforms: ReleaseAlertPlatforms };

const storedPlatforms = (platforms: ReleaseAlertPlatforms) =>
  platforms === "any" ? null : platforms;

export async function startReleaseAlert(
  db: Queryable,
  userId: string,
  gameId: number,
  alert: NewReleaseAlert,
): Promise<void> {
  const state = { ...alert, platforms: storedPlatforms(alert.platforms) };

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

export interface AlertUser {
  userId: string;
  alertMinutes: number;
  timeZone: string;
  lastRunOn: string | null;
}

/** Everyone the scheduler could notify: an alert, a device and a known time zone. */
export async function listAlertUsers(db: Queryable): Promise<AlertUser[]> {
  const rows = await db
    .select({
      userId: users.id,
      alertMinutes: users.releaseAlertMinutes,
      timeZone: users.timeZone,
      lastRunOn: users.releaseAlertsRunOn,
    })
    .from(users)
    .where(
      and(
        isNotNull(users.timeZone),
        exists(db.select().from(releaseAlerts).where(eq(releaseAlerts.userId, users.id))),
        exists(db.select().from(pushDevices).where(eq(pushDevices.userId, users.id))),
      ),
    )
    .orderBy(asc(users.id));

  return rows.flatMap(({ timeZone, ...user }) =>
    timeZone === null ? [] : [{ ...user, timeZone }],
  );
}

export interface UserAlert extends Pick<
  typeof releaseAlerts.$inferSelect,
  "gameId" | "toldReleaseDate" | "toldPrecision" | "completedAt" | "notifiedOn"
> {
  gameName: string;
  platforms: ReleaseAlertPlatforms;
  releases: GameReleaseDates;
}

export async function listUserAlerts(db: Queryable, userId: string): Promise<UserAlert[]> {
  const [rows, releaseRows] = await Promise.all([
    db
      .select({
        gameId: releaseAlerts.gameId,
        gameName: games.name,
        platforms: releaseAlerts.platforms,
        toldReleaseDate: releaseAlerts.toldReleaseDate,
        toldPrecision: releaseAlerts.toldPrecision,
        completedAt: releaseAlerts.completedAt,
        notifiedOn: releaseAlerts.notifiedOn,
        firstReleaseDate: games.firstReleaseDate,
        releaseDatePrecision: games.releaseDatePrecision,
      })
      .from(releaseAlerts)
      .innerJoin(games, eq(games.id, releaseAlerts.gameId))
      .where(eq(releaseAlerts.userId, userId))
      .orderBy(asc(releaseAlerts.gameId)),
    selectPlatformReleases(db)
      .innerJoin(releaseAlerts, eq(releaseAlerts.gameId, gameReleaseDates.gameId))
      .where(eq(releaseAlerts.userId, userId))
      .orderBy(PLATFORM_RELEASE_ORDER),
  ]);

  const releasesByGame = groupPlatformReleases(releaseRows);

  return rows.map(({ firstReleaseDate, releaseDatePrecision, platforms, ...alert }) => ({
    ...alert,
    platforms: platforms ?? "any",
    releases: {
      firstReleaseDate,
      releaseDatePrecision,
      platformReleases: releasesByGame.get(alert.gameId) ?? [],
    },
  }));
}

export type AlertStateUpdate = Pick<
  typeof releaseAlerts.$inferSelect,
  "toldReleaseDate" | "toldPrecision" | "notifiedOn"
> & { done: boolean; releaseNotified: boolean };

/**
 * False, changing nothing, when the alert was turned off or moved to other platforms since it
 * was read: that restarted it, and this state belongs to the old one.
 */
export async function saveAlertState(
  db: Queryable,
  alert: { userId: string; gameId: number; platforms: ReleaseAlertPlatforms },
  { done, releaseNotified, ...told }: AlertStateUpdate,
  now: Date,
): Promise<boolean> {
  const platforms = storedPlatforms(alert.platforms);

  const saved = await db
    .update(releaseAlerts)
    .set({
      ...told,
      completedAt: done
        ? sql`coalesce(${releaseAlerts.completedAt}, ${now.toISOString()}::timestamptz)`
        : null,
      ...(releaseNotified && { releaseNotifiedAt: now }),
      updatedAt: now,
    })
    .where(
      and(
        eq(releaseAlerts.userId, alert.userId),
        eq(releaseAlerts.gameId, alert.gameId),
        platforms === null
          ? isNull(releaseAlerts.platforms)
          : eq(releaseAlerts.platforms, platforms),
      ),
    )
    .returning({ gameId: releaseAlerts.gameId });

  return saved.length > 0;
}
