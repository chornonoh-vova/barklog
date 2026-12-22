import { and, asc, avg, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import type { Queryable } from "../client.js";
import {
  BACKLOG_STATUSES,
  backlogEntries,
  releaseAlerts,
  users,
  type BacklogStatusValue,
} from "../schema/backlog.js";
import { gameReleaseDates, games } from "../schema/mirror.js";
import {
  GAME_SUMMARY_COLUMNS,
  PLATFORM_RELEASE_ORDER,
  selectPlatformReleases,
  type GameSummary,
  type PlatformRelease,
} from "./games.js";
import type { ReleaseAlertPlatforms } from "./release-alerts.js";
import { isUserDeleted } from "./users.js";

export const BACKLOG_SORTS = ["updated_at", "added_at", "rating", "name"] as const;
export type BacklogSort = (typeof BACKLOG_SORTS)[number];

export const BACKLOG_SOFT_CAP = 5000;

export interface BacklogEntry {
  gameId: number;
  status: BacklogStatusValue;
  rating: number | null;
  addedAt: Date;
  updatedAt: Date;
  releaseAlert: { platforms: ReleaseAlertPlatforms } | null;
}

export interface BacklogListItem extends BacklogEntry {
  game: GameSummary & { platformReleases: PlatformRelease[] };
}

export interface BacklogStats {
  total: number;
  counts: Record<BacklogStatusValue, number>;
  averageRating: number | null;
}

const ENTRY_COLUMNS = {
  gameId: backlogEntries.gameId,
  status: backlogEntries.status,
  rating: backlogEntries.rating,
  addedAt: backlogEntries.addedAt,
  updatedAt: backlogEntries.updatedAt,
};

// `gameId` is never null, so Drizzle returns null for the whole object when the join misses.
const ALERT_COLUMNS = { gameId: releaseAlerts.gameId, platforms: releaseAlerts.platforms };

const ALERT_OF_ENTRY = and(
  eq(releaseAlerts.userId, backlogEntries.userId),
  eq(releaseAlerts.gameId, backlogEntries.gameId),
);

const toReleaseAlert = (row: { platforms: number[] | null } | null) =>
  row === null ? null : { platforms: row.platforms ?? ("any" as const) };

const ORDER_BY: Record<BacklogSort, SQL> = {
  updated_at: desc(backlogEntries.updatedAt),
  added_at: desc(backlogEntries.addedAt),
  rating: sql`${backlogEntries.rating} DESC NULLS LAST`,
  name: asc(games.name),
};

/**
 * False, creating nothing, for a tombstoned id (ADR-0006). Rechecked after the insert:
 * one racing an uncommitted deletion inserts once it commits, and the recheck removes that row.
 */
export async function ensureUser(db: Queryable, userId: string): Promise<boolean> {
  if (await isUserDeleted(db, userId)) return false;

  await db.insert(users).values({ id: userId }).onConflictDoNothing();

  if (await isUserDeleted(db, userId)) {
    await db.delete(users).where(eq(users.id, userId));
    return false;
  }

  return true;
}

export async function getBacklogEntry(
  db: Queryable,
  userId: string,
  gameId: number,
): Promise<BacklogEntry | null> {
  const rows = await db
    .select({ ...ENTRY_COLUMNS, releaseAlert: ALERT_COLUMNS })
    .from(backlogEntries)
    .leftJoin(releaseAlerts, ALERT_OF_ENTRY)
    .where(and(eq(backlogEntries.userId, userId), eq(backlogEntries.gameId, gameId)))
    .limit(1);

  const row = rows[0];
  return row === undefined ? null : { ...row, releaseAlert: toReleaseAlert(row.releaseAlert) };
}

export async function listBacklog(
  db: Queryable,
  options: { userId: string; status?: BacklogStatusValue; sort?: BacklogSort; limit?: number },
): Promise<BacklogListItem[]> {
  const filters = [eq(backlogEntries.userId, options.userId)];
  if (options.status) filters.push(eq(backlogEntries.status, options.status));

  const [rows, releaseRows] = await Promise.all([
    db
      .select({ ...ENTRY_COLUMNS, releaseAlert: ALERT_COLUMNS, game: GAME_SUMMARY_COLUMNS })
      .from(backlogEntries)
      .innerJoin(games, eq(backlogEntries.gameId, games.id))
      .leftJoin(releaseAlerts, ALERT_OF_ENTRY)
      .where(and(...filters))
      .orderBy(ORDER_BY[options.sort ?? "updated_at"], asc(backlogEntries.gameId))
      .limit(options.limit ?? BACKLOG_SOFT_CAP),
    selectPlatformReleases(db)
      .innerJoin(backlogEntries, eq(backlogEntries.gameId, gameReleaseDates.gameId))
      .where(and(...filters))
      .orderBy(PLATFORM_RELEASE_ORDER),
  ]);

  const releasesByGame = new Map<number, PlatformRelease[]>();
  for (const { gameId, ...release } of releaseRows) {
    const releases = releasesByGame.get(gameId);
    if (releases === undefined) releasesByGame.set(gameId, [release]);
    else releases.push(release);
  }

  return rows.map((row) => ({
    ...row,
    releaseAlert: toReleaseAlert(row.releaseAlert),
    game: { ...row.game, platformReleases: releasesByGame.get(row.game.id) ?? [] },
  }));
}

export async function getBacklogStats(db: Queryable, userId: string): Promise<BacklogStats> {
  const [byStatus, aggregate] = await Promise.all([
    db
      .select({ status: backlogEntries.status, count: count() })
      .from(backlogEntries)
      .where(eq(backlogEntries.userId, userId))
      .groupBy(backlogEntries.status),
    db
      .select({ average: avg(backlogEntries.rating) })
      .from(backlogEntries)
      .where(eq(backlogEntries.userId, userId)),
  ]);

  const counts = Object.fromEntries(BACKLOG_STATUSES.map((status) => [status, 0])) as Record<
    BacklogStatusValue,
    number
  >;

  let total = 0;
  for (const row of byStatus) {
    counts[row.status] = row.count;
    total += row.count;
  }

  // `avg` returns a string, and null when there is nothing to average.
  const average = aggregate[0]?.average ?? null;

  return {
    total,
    counts,
    averageRating: average === null ? null : Math.round(Number(average) * 100) / 100,
  };
}

/** `xmax = 0` distinguishes an insert from an `ON CONFLICT` update — a freshly
 * inserted row has no updating transaction id. It is the 201-vs-200 signal. */
export async function upsertBacklogEntry(
  db: Queryable,
  input: {
    userId: string;
    gameId: number;
    status: BacklogStatusValue;
    /** `undefined` keeps the stored rating; `null` clears it. */
    rating?: number | null;
  },
): Promise<{ entry: Omit<BacklogEntry, "releaseAlert">; created: boolean }> {
  const rows = await db
    .insert(backlogEntries)
    .values({
      userId: input.userId,
      gameId: input.gameId,
      status: input.status,
      rating: input.rating ?? null,
    })
    .onConflictDoUpdate({
      target: [backlogEntries.userId, backlogEntries.gameId],
      set: {
        status: input.status,
        ...(input.rating !== undefined && { rating: input.rating }),
        updatedAt: new Date(),
      },
    })
    .returning({ ...ENTRY_COLUMNS, created: sql<boolean>`(xmax = 0)` });

  const { created, ...entry } = rows[0]!;

  return { entry, created };
}

/**
 * Serialises one user's backlog writes for the rest of the transaction. Without
 * it, two concurrent adds at 9/10 both read 9 and both succeed.
 *
 * Throws when the row is absent: `FOR UPDATE` over zero rows locks nothing and
 * raises nothing, so a caller would get no serialisation and no signal that it
 * had none.
 */
export async function lockUser(db: Queryable, userId: string): Promise<void> {
  const locked = await db.execute(
    sql`SELECT 1 FROM ${users} WHERE ${users.id} = ${userId} FOR UPDATE`,
  );

  if (locked.rowCount === 0) {
    throw new Error(`lockUser found no user ${userId} to lock`);
  }
}

export async function countBacklogEntriesByStatus(
  db: Queryable,
  userId: string,
  statuses: readonly BacklogStatusValue[],
): Promise<number> {
  // Explicit, not incidental: a silent "everything" here would uncap the free tier.
  if (statuses.length === 0) return 0;

  const rows = await db
    .select({ total: count() })
    .from(backlogEntries)
    .where(and(eq(backlogEntries.userId, userId), inArray(backlogEntries.status, [...statuses])));

  return rows[0]?.total ?? 0;
}

export async function deleteBacklogEntry(
  db: Queryable,
  userId: string,
  gameId: number,
): Promise<boolean> {
  const removed = await db
    .delete(backlogEntries)
    .where(and(eq(backlogEntries.userId, userId), eq(backlogEntries.gameId, gameId)))
    .returning({ gameId: backlogEntries.gameId });

  return removed.length > 0;
}
