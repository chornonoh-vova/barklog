import {
  createDb,
  registerPushDevice,
  schema,
  startReleaseAlert,
  type DatePrecisionValue,
} from "@repo/db";
import { truncateAll } from "@repo/db/testing";
import { configureLogging, resetLogging } from "@repo/logging";
import { recordingSink } from "@repo/logging/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test } from "vitest";

import { ALERTS_LOCK_KEY, runAlerts } from "../src/alerts/run.js";
import { fakePush, rateLimited, unregistered } from "./fake-push.js";
import { killLockHolder } from "./kill-lock.js";

const { db, pool, close } = createDb(inject("databaseUrl"));

type Dated = readonly [day: string | null, precision: DatePrecisionValue | null];

const USER = "user_1";
const GAME = 1;
const PS5 = 167;
const PC = 6;
const TODAY = "2027-06-05";
const at = (time: string, day = TODAY) => new Date(`${day}T${time}:00Z`);
const instant = (day: string | null) => (day === null ? null : at("00:00", day));

const run = (push: ReturnType<typeof fakePush>, now = at("09:00")) =>
  runAlerts({ db, pool, push, now: () => now });

async function addUser(userId = USER, timeZone = "UTC", tokens = [`${userId}-phone`]) {
  await db.insert(schema.users).values({ id: userId });
  for (const token of tokens) {
    await registerPushDevice(db, { token, userId, locale: "en", timeZone });
  }
}

async function addGame(id: number, [day, precision]: Dated) {
  await db.insert(schema.games).values({
    id,
    name: `Game ${id}`,
    slug: `game-${id}`,
    firstReleaseDate: instant(day),
    releaseDatePrecision: precision,
    igdbUpdatedAt: at("00:00"),
  });
}

const moveGame = (id: number, [day, precision]: Dated) =>
  db
    .update(schema.games)
    .set({ firstReleaseDate: instant(day), releaseDatePrecision: precision })
    .where(eq(schema.games.id, id));

async function addAlert(
  gameId: number,
  [toldReleaseDate, toldPrecision]: Dated,
  { platforms = "any" as "any" | number[], done = false, userId = USER } = {},
) {
  await db.insert(schema.backlogEntries).values({ userId, gameId, status: "waiting" });
  await startReleaseAlert(db, userId, gameId, {
    platforms,
    toldReleaseDate,
    toldPrecision,
    completedAt: done ? at("00:00", "2027-01-01") : null,
  });
}

async function alertOf(gameId = GAME) {
  const rows = await db
    .select()
    .from(schema.releaseAlerts)
    .where(eq(schema.releaseAlerts.gameId, gameId));
  return rows[0];
}

async function ranOn(userId = USER) {
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  return rows[0]?.releaseAlertsRunOn;
}

beforeEach(async () => {
  await truncateAll(db);
  await db.insert(schema.platforms).values([
    { id: PS5, name: "PlayStation 5", abbreviation: "PS5", slug: "ps5" },
    { id: PC, name: "PC (Microsoft Windows)", slug: "win" },
  ]);
});

afterAll(async () => {
  await close();
});

describe("scenario table", () => {
  const soon: Dated = ["2027-08-01", "day"];
  const vague: Dated = ["2027-12-31", "year"];
  const none: Dated = [null, "none"];
  const unclassified: Dated = ["2027-12-31", null];
  const onDay: Dated = [TODAY, "day"];
  const past: Dated = ["2027-06-01", "day"];

  test.each<[row: string, told: Dated, mirror: Dated, body: string | null, state: object]>([
    ["2: vague to precise", vague, soon, "Release date announced: 1 August 2027.", {}],
    ["2: none to precise", none, soon, "Release date announced: 1 August 2027.", {}],
    ["3: later", soon, ["2027-09-01", "day"], "Delayed to 1 September 2027.", {}],
    ["4: earlier", soon, ["2027-07-01", "day"], "Good news: coming earlier, on 1 July 2027.", {}],
    ["5: precise to vague", soon, vague, "The release date is no longer confirmed: 2027.", {}],
    ["5: precise to none", soon, none, "The release date is no longer confirmed.", {}],
    [
      "6: release day",
      onDay,
      onDay,
      "It's release day! Enjoy 🎉",
      { completedAt: at("09:00"), releaseNotifiedAt: at("09:00") },
    ],
    [
      "7: shadow drop",
      vague,
      onDay,
      "It's release day! Enjoy 🎉",
      { completedAt: at("09:00"), releaseNotifiedAt: at("09:00") },
    ],
  ])("row %s", async (_, told, mirror, body, state) => {
    await addUser();
    await addGame(GAME, mirror);
    await addAlert(GAME, told);
    const push = fakePush();

    expect(await run(push)).toEqual({
      status: "complete",
      counts: { due: 1, sent: 1, failed: 0 },
    });

    expect(push.bodies()).toEqual([`Game 1: ${body}`]);
    expect(await alertOf()).toMatchObject({
      toldReleaseDate: mirror[0],
      toldPrecision: mirror[1],
      notifiedOn: TODAY,
      completedAt: null,
      releaseNotifiedAt: null,
      ...state,
    });
    expect(await ranOn()).toBe(TODAY);
  });

  test.each<[row: string, told: Dated, mirror: Dated, state: object]>([
    ["nothing changed", soon, soon, { toldReleaseDate: "2027-08-01" }],
    ["8: past, never notified", past, past, { completedAt: at("09:00"), releaseNotifiedAt: null }],
    ["mirror unclassified", soon, unclassified, { toldReleaseDate: "2027-08-01" }],
    [
      "vague to narrower vague",
      vague,
      ["2027-09-30", "quarter"],
      { toldReleaseDate: "2027-09-30", toldPrecision: "quarter" },
    ],
    [
      "last-told unclassified",
      unclassified,
      soon,
      { toldReleaseDate: "2027-08-01", toldPrecision: "day" },
    ],
  ])("row %s sends nothing", async (_, told, mirror, state) => {
    await addUser();
    await addGame(GAME, mirror);
    await addAlert(GAME, told);
    const push = fakePush();

    await run(push);

    expect(push.sent).toEqual([]);
    expect(await alertOf()).toMatchObject({ notifiedOn: null, completedAt: null, ...state });
    expect(await ranOn()).toBe(TODAY);
  });

  test("row 10: a done alert re-arms silently and then fires on the new day", async () => {
    await addUser();
    await addGame(GAME, ["2027-06-06", "day"]);
    await addAlert(GAME, past, { done: true });
    const push = fakePush();

    await run(push);
    expect(push.sent).toEqual([]);
    expect(await alertOf()).toMatchObject({ completedAt: null, toldReleaseDate: "2027-06-06" });

    await run(push, at("09:00", "2027-06-06"));
    expect(push.bodies()).toEqual(["Game 1: It's release day! Enjoy 🎉"]);
  });

  test("a done alert with any other change stays quiet", async () => {
    await addUser();
    await addGame(GAME, vague);
    await addAlert(GAME, past, { done: true });
    const push = fakePush();

    await run(push);

    expect(push.sent).toEqual([]);
    expect(await alertOf()).toMatchObject({ toldReleaseDate: "2027-06-01" });
  });

  test("row 11: one notification per game, in one thread", async () => {
    await addUser();
    for (const id of [1, 2]) {
      await addGame(id, soon);
      await addAlert(id, vague);
    }
    const push = fakePush();

    await run(push);

    expect(push.sent.map(({ title, threadId }) => [title, threadId])).toEqual([
      ["Game 1", "release-alerts"],
      ["Game 2", "release-alerts"],
    ]);
  });

  test("row 13: another status still notifies, a removed game does not", async () => {
    await addUser();
    for (const id of [1, 2]) {
      await addGame(id, soon);
      await addAlert(id, vague);
    }
    await db
      .update(schema.backlogEntries)
      .set({ status: "playing" })
      .where(eq(schema.backlogEntries.gameId, 1));
    await db.delete(schema.backlogEntries).where(eq(schema.backlogEntries.gameId, 2));
    const push = fakePush();

    await run(push);

    expect(push.sent.map(({ title }) => title)).toEqual(["Game 1"]);
  });
});

test("an alert on PS5 for a game already out on PC announces and names only PS5", async () => {
  await addUser();
  await addGame(GAME, ["2027-05-01", "day"]);
  await db.insert(schema.gameReleaseDates).values([
    { gameId: GAME, platformId: PC, releaseDate: at("00:00", "2027-05-01"), precision: "day" },
    { gameId: GAME, platformId: PS5, releaseDate: at("00:00", "2027-09-01"), precision: "day" },
  ]);
  await addAlert(GAME, [null, "none"], { platforms: [PS5] });
  const push = fakePush();

  await run(push);

  expect(push.bodies()).toEqual(["Game 1: Release date announced for PS5: 1 September 2027."]);
});

test("a platform without an abbreviation keeps its full name", async () => {
  await addUser();
  await addGame(GAME, [TODAY, "day"]);
  await db
    .insert(schema.gameReleaseDates)
    .values({ gameId: GAME, platformId: PC, releaseDate: at("00:00"), precision: "day" });
  await addAlert(GAME, [TODAY, "day"], { platforms: [PC] });
  const push = fakePush();

  await run(push);

  expect(push.bodies()).toEqual(["Game 1: It's release day on PC (Microsoft Windows)! Enjoy 🎉"]);
});

describe("the alert window", () => {
  const changed = async () => {
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"]);
  };

  test("a missed run is caught up later in the window", async () => {
    await addUser();
    await changed();
    const push = fakePush();

    await run(push, at("08:30"));
    expect(push.sent).toEqual([]);
    await run(push, at("11:30"));
    expect(push.sent).toHaveLength(1);
  });

  test("after the window nothing goes out until the next day's", async () => {
    await addUser();
    await changed();
    const push = fakePush();

    for (const now of [at("13:00"), at("23:30"), at("03:00", "2027-06-06")]) await run(push, now);
    expect(push.sent).toEqual([]);
    expect(await ranOn()).toBeNull();

    await run(push, at("09:00", "2027-06-06"));
    expect(push.sent).toHaveLength(1);
  });

  test("is the user's own morning and day", async () => {
    await addUser(USER, "Asia/Tokyo");
    await changed();
    const push = fakePush();

    await run(push, at("09:00"));
    expect(push.sent).toEqual([]);
    await run(push, at("00:00", "2027-06-06"));
    expect(push.sent).toHaveLength(1);
    expect(await ranOn()).toBe("2027-06-06");
  });

  test("is checked per user, so a long run stops at a window's end", async () => {
    await addUser("user_1");
    await addUser("user_2");
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"], { userId: "user_1" });
    await addAlert(GAME, [null, "none"], { userId: "user_2" });
    let now = at("12:59");
    const push = fakePush(() => {
      now = at("13:00");
    });

    await runAlerts({ db, pool, push, now: () => now });

    expect(push.sent.map(({ to }) => to)).toEqual(["user_1-phone"]);
  });
});

describe("failed sends", () => {
  async function twoChanges() {
    await addUser();
    for (const id of [1, 2]) {
      await addGame(id, ["2027-08-01", "day"]);
      await addAlert(id, [null, "none"]);
    }
  }

  test.each([
    ["throws", new Error("fetch failed")],
    ["is rejected", rateLimited],
  ])("one that %s is retried alone, whatever else changed since", async (_, failure) => {
    await twoChanges();
    const failing = fakePush(({ title }) => (title === "Game 2" ? failure : undefined));

    expect(await run(failing)).toMatchObject({ counts: { due: 1, sent: 1, failed: 1 } });
    expect(await alertOf(2)).toMatchObject({ toldPrecision: "none", notifiedOn: null });
    expect(await ranOn()).toBeNull();

    await moveGame(1, ["2027-10-01", "day"]);
    const push = fakePush();
    await run(push, at("09:30"));

    expect(push.bodies()).toEqual(["Game 2: Release date announced: 1 August 2027."]);
    expect(await ranOn()).toBe(TODAY);

    const nextDay = fakePush();
    await run(nextDay, at("09:00", "2027-06-06"));
    expect(nextDay.bodies()).toEqual(["Game 1: Delayed to 1 October 2027."]);
  });

  test("one accepted device is enough", async () => {
    await addUser(USER, "UTC", ["dead", "live"]);
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"]);
    const push = fakePush(({ to }) => (to === "dead" ? unregistered : undefined));

    expect(await run(push)).toMatchObject({ counts: { sent: 1, failed: 0 } });

    expect(push.sent).toHaveLength(2);
    expect(await alertOf()).toMatchObject({ notifiedOn: TODAY });
    expect(await ranOn()).toBe(TODAY);
  });

  test("one user's trouble does not stop the others", async () => {
    await addUser("user_1", "Mars/Olympus");
    await addUser("user_2");
    await addUser("user_3");
    await addGame(GAME, ["2027-08-01", "day"]);
    for (const userId of ["user_1", "user_2", "user_3"]) {
      await addAlert(GAME, [null, "none"], { userId });
    }
    const push = fakePush(({ to }) => (to === "user_2-phone" ? rateLimited : undefined));

    await run(push);

    expect(push.sent.map(({ to }) => to)).toEqual(["user_2-phone", "user_3-phone"]);
    expect(await ranOn("user_3")).toBe(TODAY);
  });

  test("are logged without the push token", async () => {
    await twoChanges();
    const logs = recordingSink();
    await configureLogging({ service: "worker", level: "debug", sink: logs.sink });

    await run(
      fakePush(({ title }) =>
        title === "Game 1" ? unregistered : new Error(unregistered.message),
      ),
    );
    await resetLogging();

    const lines = JSON.stringify(logs.records);
    expect(lines).toContain("DeviceNotRegistered");
    expect(lines).not.toContain("secret");
    expect(lines).toContain("Release alerts run complete");
  });
});

describe("a change the user makes during a send wins", () => {
  async function runWhile(change: () => Promise<unknown>) {
    await addUser();
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"]);
    await run(
      fakePush(async () => {
        await change();
      }),
    );
  }

  test("other platforms", async () => {
    await runWhile(() =>
      startReleaseAlert(db, USER, GAME, {
        platforms: [PS5],
        toldReleaseDate: "2027-09-01",
        toldPrecision: "day",
        completedAt: null,
      }),
    );

    expect(await alertOf()).toMatchObject({ toldReleaseDate: "2027-09-01", notifiedOn: null });
  });

  test("a removed game", async () => {
    await runWhile(() => db.delete(schema.backlogEntries));

    expect(await alertOf()).toBeUndefined();
  });
});

describe("two instances", () => {
  test("at once: one sends, the other skips", async () => {
    await addUser();
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"]);
    let second: Awaited<ReturnType<typeof run>> | undefined;
    const other = fakePush();
    const push = fakePush(async () => {
      second = await run(other);
    });

    await run(push);

    expect(second).toEqual({ status: "skipped" });
    expect([push.sent.length, other.sent.length]).toEqual([1, 0]);
  });

  test("one after the other: the second has nobody due", async () => {
    await addUser();
    await addGame(GAME, ["2027-08-01", "day"]);
    await addAlert(GAME, [null, "none"]);
    const push = fakePush();

    await run(push);
    expect(await run(push)).toEqual({
      status: "complete",
      counts: { due: 0, sent: 0, failed: 0 },
    });

    expect(push.sent).toHaveLength(1);
  });
});

test("a run that loses its lock saves the alert it sent and leaves the rest to the next run", async () => {
  await addUser();
  await addUser("user_2");
  for (const id of [1, 2]) {
    await addGame(id, ["2027-08-01", "day"]);
    await addAlert(id, [null, "none"]);
    await addAlert(id, [null, "none"], { userId: "user_2" });
  }
  const interrupted = fakePush(() => killLockHolder(pool, ALERTS_LOCK_KEY));

  expect(await run(interrupted)).toEqual({ status: "failed" });
  expect(interrupted.sent).toHaveLength(1);
  expect(await ranOn()).toBeNull();

  const next = fakePush();
  await run(next, at("09:30"));
  expect(next.sent).toHaveLength(3);
});

test("a run told to stop saves the alert being sent, and the next run sends only the rest", async () => {
  await addUser();
  for (const id of [1, 2]) {
    await addGame(id, ["2027-08-01", "day"]);
    await addAlert(id, [null, "none"]);
  }
  const stop = new AbortController();
  const push = fakePush(async () => stop.abort(new Error("shutting down")));

  const stopped = await runAlerts({
    db,
    pool,
    push,
    now: () => at("09:00"),
    signal: stop.signal,
  });
  expect(stopped).toEqual({ status: "failed" });
  expect(push.sent).toHaveLength(1);

  const next = fakePush();
  await run(next, at("09:30"));
  expect(next.sent).toHaveLength(1);
  expect(next.sent[0]!.title).not.toBe(push.sent[0]!.title);
});
