import {
  createDb,
  listPushTickets,
  registerPushDevice,
  savePushTickets,
  schema,
  startReleaseAlert,
} from "@repo/db";
import { truncateAll } from "@repo/db/testing";
import { configureLogging, resetLogging } from "@repo/logging";
import { recordingSink } from "@repo/logging/testing";
import type { ExpoPushReceipt } from "expo-server-sdk";
import { afterAll, beforeEach, expect, inject, test } from "vitest";

import { checkReceipts } from "../src/alerts/receipts.js";
import { runAlerts } from "../src/alerts/run.js";
import { fakePush, rateLimited, unregistered } from "./fake-push.js";

const { db, pool, close } = createDb(inject("databaseUrl"));

const USER = "user_1";
const PHONE = "ExponentPushToken[phone]";
const TABLET = "ExponentPushToken[tablet]";
const SENT = new Date("2027-06-05T09:00:00Z");
const after = (minutes: number) => new Date(SENT.getTime() + minutes * 60_000);

const answering = (receipts: Record<string, ExpoPushReceipt>) =>
  fakePush(undefined, () => receipts);
const check = (push: ReturnType<typeof fakePush>, minutes = 30) =>
  checkReceipts({ db, push, now: () => after(minutes) });

const tokens = async () =>
  (await db.select().from(schema.pushDevices)).map(({ token }) => token).sort();
const ticketIds = async () => (await listPushTickets(db, after(10_000))).map(({ id }) => id);

beforeEach(async () => {
  await truncateAll(db);
  await db.insert(schema.users).values({ id: USER });
  for (const token of [PHONE, TABLET]) {
    await registerPushDevice(db, { token, userId: USER, locale: "en", timeZone: "UTC" });
  }
});

afterAll(async () => {
  await close();
});

test("an unregistered device is deleted, one that got its notification is not", async () => {
  await savePushTickets(
    db,
    [
      { id: "a", token: PHONE },
      { id: "b", token: TABLET },
    ],
    SENT,
  );

  expect(await check(answering({ a: unregistered, b: { status: "ok" } }))).toEqual({
    checked: 2,
    pruned: 1,
  });

  expect(await tokens()).toEqual([TABLET]);
  expect(await ticketIds()).toEqual([]);
});

test("another error is logged without the token, and the device stays", async () => {
  await savePushTickets(db, [{ id: "a", token: PHONE }], SENT);
  const logs = recordingSink();
  await configureLogging({ service: "worker", level: "debug", sink: logs.sink });

  await check(answering({ a: rateLimited }));
  await resetLogging();

  expect(await tokens()).toEqual([PHONE, TABLET]);
  expect(await ticketIds()).toEqual([]);
  expect(JSON.stringify(logs.records)).toContain("MessageRateExceeded");
  expect(JSON.stringify(logs.records)).not.toContain("secret");
});

test("a device that registered again after the send stays", async () => {
  await savePushTickets(db, [{ id: "a", token: PHONE }], SENT);
  await db.update(schema.pushDevices).set({ updatedAt: after(5) });

  expect(await check(answering({ a: unregistered }))).toEqual({ checked: 1, pruned: 0 });

  expect(await tokens()).toEqual([PHONE, TABLET]);
});

test("a receipt is asked for after 15 minutes, and until a day has passed", async () => {
  await savePushTickets(db, [{ id: "a", token: PHONE }], SENT);
  const push = answering({});

  await check(push, 14);
  expect(push.asked).toEqual([]);

  await check(push, 15);
  await check(push, 23 * 60);
  expect(push.asked).toEqual([["a"], ["a"]]);
  expect(await ticketIds()).toEqual(["a"]);

  await check(push, 24 * 60);
  expect(await ticketIds()).toEqual([]);
});

test("receipts are asked for 300 at a time, and one failed request spares the rest", async () => {
  await savePushTickets(
    db,
    Array.from({ length: 301 }, (_, i) => ({ id: `t${String(i).padStart(3, "0")}`, token: PHONE })),
    SENT,
  );
  const push = fakePush(undefined, (ids) => {
    if (ids.length === 300) throw new Error("fetch failed");
    return { t300: { status: "ok" } };
  });

  expect(await check(push)).toEqual({ checked: 1, pruned: 0 });

  expect(push.asked.map(({ length }) => length)).toEqual([300, 1]);
  expect(await ticketIds()).toHaveLength(300);
});

async function addChangedGame() {
  await db.insert(schema.games).values({
    id: 1,
    name: "Game 1",
    slug: "game-1",
    firstReleaseDate: new Date("2027-08-01T00:00:00Z"),
    releaseDatePrecision: "day",
    igdbUpdatedAt: SENT,
  });
  await db.insert(schema.backlogEntries).values({ userId: USER, gameId: 1, status: "waiting" });
  await startReleaseAlert(db, USER, 1, {
    platforms: "any",
    toldReleaseDate: null,
    toldPrecision: "none",
    completedAt: null,
  });
}

const run = (push: ReturnType<typeof fakePush>, minutes = 0) =>
  runAlerts({ db, pool, push, now: () => after(minutes) });

test("a send's receipts are checked by a later run, not its own", async () => {
  await addChangedGame();
  const push = fakePush(undefined, (ids) =>
    Object.fromEntries(ids.map((id) => [id, unregistered])),
  );

  await run(push);
  expect(push.sent).toHaveLength(2);
  expect(push.asked).toEqual([]);

  await run(push, 30);
  expect(push.asked.flat()).toHaveLength(2);
  expect(await tokens()).toEqual([]);
});

test("a device rejected while sending is deleted at once", async () => {
  await addChangedGame();

  await run(fakePush(({ to }) => (to === PHONE ? unregistered : undefined)));

  expect(await tokens()).toEqual([TABLET]);
  expect(await ticketIds()).toHaveLength(1);
});

test("a receipt outage does not hold up sending", async () => {
  await addChangedGame();
  await savePushTickets(db, [{ id: "a", token: PHONE }], after(-30));
  const push = fakePush(undefined, () => {
    throw new Error("fetch failed");
  });

  expect(await run(push)).toMatchObject({ counts: { sent: 1, failed: 0 } });
});

test("a ticket that cannot be saved does not send the notification again", async () => {
  await addChangedGame();
  const push = fakePush(async () => {
    await db.delete(schema.pushDevices);
  });

  expect(await run(push)).toMatchObject({ counts: { sent: 1, failed: 0 } });
  expect((await db.select().from(schema.releaseAlerts))[0]?.toldPrecision).toBe("day");
});
