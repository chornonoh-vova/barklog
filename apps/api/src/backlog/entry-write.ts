import { isDeepStrictEqual } from "node:util";

import {
  FREE_ACTIVE_SLOTS,
  SLOT_CONSUMING_STATUSES,
  slotDelta,
  type BacklogUpsert,
} from "@repo/contracts";
import {
  countBacklogEntriesByStatus,
  deleteReleaseAlert,
  gameExists,
  getBacklogEntry,
  getGameReleaseDates,
  getSubscription,
  getUserTimeZone,
  lockUser,
  startReleaseAlert,
  upsertBacklogEntry,
  type BacklogEntry,
  type NewReleaseAlert,
} from "@repo/db";

import { isPremium } from "../entitlement.js";
import type { Db } from "../types.js";
import { newReleaseAlert } from "./release-alert.js";

export type EntryWriteOutcome =
  | { kind: "saved"; entry: BacklogEntry; created: boolean }
  | { kind: "capped"; activeCount: number; toFree: number }
  | { kind: "unknown-game" }
  | { kind: "no-entry" }
  | { kind: "invalid-platforms" };

export async function writeBacklogEntry(
  db: Db,
  input: { userId: string; gameId: number } & BacklogUpsert,
  now: Date,
): Promise<EntryWriteOutcome> {
  const { userId, gameId, rating, releaseAlert } = input;

  const releases = releaseAlert ? await getGameReleaseDates(db, gameId) : null;
  if (releases === null && !(await gameExists(db, gameId))) return { kind: "unknown-game" };

  return db.transaction(async (tx): Promise<EntryWriteOutcome> => {
    // The cap's whole mechanism, and it rests on READ COMMITTED: the row
    // lock serialises the racers, and the per-statement snapshot means the
    // loser's count below sees the winner's committed insert. Under
    // REPEATABLE READ the count would reuse the pre-lock snapshot, both
    // racers would read 9, and the cap would silently stop holding.
    await lockUser(tx, userId);

    const existing = await getBacklogEntry(tx, userId, gameId);
    if (existing === null && input.status === undefined && releaseAlert === false) {
      return { kind: "no-entry" };
    }

    let alert = existing?.releaseAlert ?? null;
    let started: NewReleaseAlert | null = null;
    if (releaseAlert && releases) {
      const { platforms } = releaseAlert;
      const picks = platforms === "any" ? platforms : platforms.toSorted((a, b) => a - b);

      if (!isDeepStrictEqual(alert?.platforms, picks)) {
        started = newReleaseAlert(releases, picks, now, await getUserTimeZone(tx, userId));
        if (started === null) return { kind: "invalid-platforms" };
      }
    }

    const status = input.status ?? existing?.status ?? "waiting";
    const delta = slotDelta(existing?.status ?? null, status);

    // Only a slot-consuming transition can be blocked, so finishing or
    // re-rating a game costs no extra queries.
    if (delta > 0) {
      const subscription = await getSubscription(tx, userId);

      if (!isPremium(subscription, now)) {
        const activeCount = await countBacklogEntriesByStatus(tx, userId, SLOT_CONSUMING_STATUSES);

        if (activeCount + delta > FREE_ACTIVE_SLOTS) {
          // A lapsed subscriber can sit above the cap, where finishing a single
          // game frees nothing usable. Say how many it actually takes.
          return { kind: "capped", activeCount, toFree: activeCount - FREE_ACTIVE_SLOTS + 1 };
        }
      }
    }

    // For an alert alone, an upsert would bump `updatedAt` and reorder Home.
    const { entry, created } =
      existing !== null && input.status === undefined
        ? { entry: existing, created: false }
        : await upsertBacklogEntry(tx, { userId, gameId, status, rating });

    if (started !== null) {
      await startReleaseAlert(tx, userId, gameId, started);
      alert = { platforms: started.platforms };
    } else if (releaseAlert === false) {
      await deleteReleaseAlert(tx, userId, gameId);
      alert = null;
    }

    return { kind: "saved", entry: { ...entry, releaseAlert: alert }, created };
  });
}
