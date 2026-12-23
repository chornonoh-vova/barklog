import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";

import type { Queryable } from "../client.js";
import { users } from "../schema/backlog.js";
import { pushDevices, pushTickets } from "../schema/push-devices.js";

export interface PushDeviceRegistration {
  token: string;
  userId: string;
  locale: string;
  timeZone: string;
}

/**
 * Upserts by token so an account switch moves the device rather than leaving the
 * previous account's alerts arriving. Two statements; pass a transaction.
 */
export async function registerPushDevice(
  db: Queryable,
  device: PushDeviceRegistration,
): Promise<void> {
  await db
    .insert(pushDevices)
    .values({ token: device.token, userId: device.userId, locale: device.locale })
    .onConflictDoUpdate({
      target: pushDevices.token,
      set: { userId: device.userId, locale: device.locale, updatedAt: sql`now()` },
    });

  await db.update(users).set({ timeZone: device.timeZone }).where(eq(users.id, device.userId));
}

/** Only the caller's token: a late sign-out must not unregister another account's phone. */
export async function unregisterPushDevice(
  db: Queryable,
  userId: string,
  token: string,
): Promise<boolean> {
  const deleted = await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.token, token), eq(pushDevices.userId, userId)))
    .returning({ token: pushDevices.token });

  return deleted.length > 0;
}

export async function listPushDevices(
  db: Queryable,
  userId: string,
): Promise<{ token: string; locale: string }[]> {
  return db
    .select({ token: pushDevices.token, locale: pushDevices.locale })
    .from(pushDevices)
    .where(eq(pushDevices.userId, userId))
    .orderBy(asc(pushDevices.token));
}

/** Spares a device that registered again after `sentAt`: its token is live after all. */
export async function deleteStalePushDevice(
  db: Queryable,
  token: string,
  sentAt: Date,
): Promise<boolean> {
  const deleted = await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.token, token), lt(pushDevices.updatedAt, sentAt)))
    .returning({ token: pushDevices.token });

  return deleted.length > 0;
}

export type PushTicket = typeof pushTickets.$inferSelect;

export async function savePushTickets(
  db: Queryable,
  tickets: { id: string; token: string }[],
  sentAt: Date,
): Promise<void> {
  if (tickets.length === 0) return;
  await db.insert(pushTickets).values(tickets.map((ticket) => ({ ...ticket, createdAt: sentAt })));
}

export async function listPushTickets(db: Queryable, sentBy: Date): Promise<PushTicket[]> {
  return db
    .select()
    .from(pushTickets)
    .where(lte(pushTickets.createdAt, sentBy))
    .orderBy(asc(pushTickets.createdAt), asc(pushTickets.id));
}

export async function deletePushTickets(db: Queryable, ids: string[]): Promise<void> {
  await db.delete(pushTickets).where(inArray(pushTickets.id, ids));
}
