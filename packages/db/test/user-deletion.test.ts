import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";

import { createDb } from "../src/client.js";
import { ensureUser } from "../src/queries/backlog.js";
import { registerPushDevice, savePushTickets } from "../src/queries/push-devices.js";
import {
  deleteUser,
  isUserDeleted,
  recordUserDeletion,
  scrubSubscriptionEvents,
  setReleaseAlertMinutes,
} from "../src/queries/users.js";
import * as schema from "../src/schema/index.js";
import { truncateAll } from "../src/testing.js";

const { db, close } = createDb(inject("databaseUrl"));

const USER = "user_2deleteAAA";

const rawEvent = {
  id: "rc_event_1",
  type: "INITIAL_PURCHASE",
  app_user_id: USER,
  event_timestamp_ms: 2_000,
  product_id: "gg.barklog.app.premium.yearly",
  store: "APP_STORE",
  period_type: "TRIAL",
  purchased_at_ms: 1_000,
  expiration_at_ms: 5_000,
  environment: "PRODUCTION",
  aliases: [USER, "anon_123"],
  subscriber_attributes: { $email: { value: "someone@example.com" } },
  transaction_id: "2000000123456789",
};

async function seed(): Promise<void> {
  await ensureUser(db, USER);
  await db.insert(schema.gameTypes).values({ id: 0, name: "Main Game" });
  await db.insert(schema.games).values({
    id: 1,
    name: "Hollow Knight",
    slug: "hollow-knight",
    gameTypeId: 0,
    totalRatingCount: 100,
    igdbUpdatedAt: new Date("2026-01-01T00:00:00Z"),
  });
  await db.insert(schema.backlogEntries).values({ userId: USER, gameId: 1, status: "playing" });
  await db.insert(schema.subscriptions).values({
    userId: USER,
    productId: "gg.barklog.app.premium.yearly",
    store: "app_store",
    periodType: "trial",
    purchasedAt: new Date(1_000),
    expiresAt: new Date(5_000),
    willRenew: true,
    sandbox: false,
    lastEventAtMs: 2_000,
  });
  await db.insert(schema.subscriptionEvents).values({
    id: "rc_event_1",
    userId: USER,
    type: "INITIAL_PURCHASE",
    payload: rawEvent,
  });
  await registerPushDevice(db, {
    token: "ExponentPushToken[delete-me]",
    userId: USER,
    locale: "en",
    timeZone: "Europe/London",
  });
  await savePushTickets(db, [{ id: "ticket", token: "ExponentPushToken[delete-me]" }], new Date());
  await setReleaseAlertMinutes(db, USER, 600);
}

beforeEach(async () => {
  await truncateAll(db);
  await seed();
});

afterAll(async () => {
  await close();
});

test("deleteUser cascades the backlog, the subscription and the push devices", async () => {
  await expect(deleteUser(db, USER)).resolves.toBe(true);

  expect(await db.select().from(schema.users)).toHaveLength(0);
  expect(await db.select().from(schema.backlogEntries)).toHaveLength(0);
  expect(await db.select().from(schema.subscriptions)).toHaveLength(0);
  // The alert time and time zone live on the `users` row, gone above.
  expect(await db.select().from(schema.pushDevices)).toHaveLength(0);
  expect(await db.select().from(schema.pushTickets)).toHaveLength(0);
});

test("deleteUser is idempotent for an absent user", async () => {
  await expect(deleteUser(db, "user_2nobody")).resolves.toBe(false);
  expect(await db.select().from(schema.users)).toHaveLength(1);
});

test("scrubSubscriptionEvents keeps the row, drops the identifiers", async () => {
  await expect(scrubSubscriptionEvents(db, USER)).resolves.toBe(1);

  const rows = await db
    .select()
    .from(schema.subscriptionEvents)
    .where(eq(schema.subscriptionEvents.id, "rc_event_1"));

  expect(rows).toHaveLength(1);
  expect(rows[0].userId).toBeNull();
  // The row still identifies the product and the period, which is what
  // revenue queries group by.
  expect(rows[0].payload).toEqual({
    product_id: "gg.barklog.app.premium.yearly",
    store: "APP_STORE",
    period_type: "TRIAL",
    purchased_at_ms: 1_000,
    expiration_at_ms: 5_000,
    environment: "PRODUCTION",
  });
});

test("scrubSubscriptionEvents drops fields RevenueCat adds later", async () => {
  await db.insert(schema.subscriptionEvents).values({
    id: "rc_event_2",
    userId: USER,
    type: "RENEWAL",
    payload: { ...rawEvent, id: "rc_event_2", some_future_field: "leaks-if-droplist" },
  });

  await expect(scrubSubscriptionEvents(db, USER)).resolves.toBe(2);

  const rows = await db
    .select()
    .from(schema.subscriptionEvents)
    .where(eq(schema.subscriptionEvents.id, "rc_event_2"));

  expect(rows[0].payload).not.toHaveProperty("some_future_field");
  expect(rows[0].payload).not.toHaveProperty("transaction_id");
});

test("scrubSubscriptionEvents drops a kept field that was never sent", async () => {
  // A lifetime purchase carries no `expiration_at_ms` at all, which is the
  // case `jsonb_strip_nulls` is there for: the key must be absent, not null.
  const lifetime: Record<string, unknown> = { ...rawEvent, id: "rc_event_lifetime" };
  delete lifetime.expiration_at_ms;

  await db.insert(schema.subscriptionEvents).values({
    id: "rc_event_lifetime",
    userId: USER,
    type: "INITIAL_PURCHASE",
    payload: lifetime,
  });

  await scrubSubscriptionEvents(db, USER);

  const rows = await db
    .select()
    .from(schema.subscriptionEvents)
    .where(eq(schema.subscriptionEvents.id, "rc_event_lifetime"));

  expect(rows[0].payload).not.toHaveProperty("expiration_at_ms");
  expect(rows[0].payload).toHaveProperty("purchased_at_ms", 1_000);
});

test("scrubSubscriptionEvents leaves other users alone", async () => {
  await ensureUser(db, "user_2otherBBB");
  await db.insert(schema.subscriptionEvents).values({
    id: "rc_event_other",
    userId: "user_2otherBBB",
    type: "RENEWAL",
    payload: rawEvent,
  });

  await expect(scrubSubscriptionEvents(db, USER)).resolves.toBe(1);

  const rows = await db
    .select()
    .from(schema.subscriptionEvents)
    .where(eq(schema.subscriptionEvents.id, "rc_event_other"));

  expect(rows[0].userId).toBe("user_2otherBBB");
});

test("recordUserDeletion tombstones the id, and says so afterwards", async () => {
  await expect(isUserDeleted(db, USER)).resolves.toBe(false);

  await recordUserDeletion(db, USER);

  await expect(isUserDeleted(db, USER)).resolves.toBe(true);
  await expect(isUserDeleted(db, "user_2otherBBB")).resolves.toBe(false);
});

test("recordUserDeletion survives a redelivery", async () => {
  await recordUserDeletion(db, USER);

  await expect(recordUserDeletion(db, USER)).resolves.toBeUndefined();
  expect(await db.select().from(schema.deletedUsers)).toHaveLength(1);
});

test("ensureUser returns true for a live id, new or existing", async () => {
  await expect(ensureUser(db, USER)).resolves.toBe(true);
  await expect(ensureUser(db, "user_2freshCCC")).resolves.toBe(true);
});

test("ensureUser refuses a tombstoned id and creates nothing", async () => {
  await db.transaction(async (tx) => {
    await recordUserDeletion(tx, USER);
    await deleteUser(tx, USER);
  });

  await expect(ensureUser(db, USER)).resolves.toBe(false);
  expect(await db.select().from(schema.users)).toHaveLength(0);
});

test("ensureUser racing an uncommitted deletion does not recreate the account", async () => {
  let commit!: () => void;
  const released = new Promise<void>((resolve) => (commit = resolve));
  let deleted!: () => void;
  const deletedYet = new Promise<void>((resolve) => (deleted = resolve));

  // As the webhook does: tombstone written and row deleted, uncommitted.
  const deletion = db.transaction(async (tx) => {
    await recordUserDeletion(tx, USER);
    await deleteUser(tx, USER);
    deleted();
    await released;
  });

  await deletedYet;
  // Sees no tombstone yet, then its insert waits on the deleted row's lock.
  const write = ensureUser(db, USER);
  await new Promise((resolve) => setTimeout(resolve, 200));
  commit();
  await deletion;

  await expect(write).resolves.toBe(false);
  expect(await db.select().from(schema.users).where(eq(schema.users.id, USER))).toHaveLength(0);
});
