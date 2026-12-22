import { FREE_ACTIVE_SLOTS, type BacklogEntryWire, type DatePrecision } from "@repo/contracts";
import { schema } from "@repo/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";

import { writeBacklogEntry } from "../src/backlog/entry-write.js";
import { callApi, createTestApp, OTHER_USER, seedGame, TEST_USER } from "./helpers.js";

const harness = createTestApp();

const PS5 = 167;
const PC = 6;
const SWITCH = 130;

const DAY_MS = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
const utcDay = (date: Date) => date.toISOString().slice(0, 10);

const SOON = daysFromNow(30);
const PAST = daysFromNow(-30);

const UPCOMING = 1;
const PARTLY_OUT = 2;
const OUT = 3;

async function seedPlatformDates(
  gameId: number,
  dates: [platformId: number, date: Date | null, precision: DatePrecision][],
) {
  await harness.db.insert(schema.gameReleaseDates).values(
    dates.map(([platformId, releaseDate, precision]) => ({
      gameId,
      platformId,
      releaseDate,
      precision,
    })),
  );
}

function put(gameId: number, body: unknown) {
  return callApi(harness.app, `/api/backlog/${gameId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const turnOn = (gameId: number, platforms: "any" | number[] = "any") =>
  put(gameId, { releaseAlert: { platforms } });
const turnOff = (gameId: number) => put(gameId, { releaseAlert: false });

const entryOf = async (response: Response) => (await response.json()) as BacklogEntryWire;
const alerts = () => harness.db.select().from(schema.releaseAlerts);
const entries = () => harness.db.select().from(schema.backlogEntries);

beforeEach(async () => {
  await harness.reset();
  await harness.db.insert(schema.platforms).values([
    { id: PS5, name: "PlayStation 5", slug: "ps5" },
    { id: PC, name: "PC", slug: "win" },
    { id: SWITCH, name: "Switch", slug: "switch" },
  ]);

  const day = { releaseDatePrecision: "day" } as const;
  await seedGame(harness.db, { id: UPCOMING, name: "Upcoming", firstReleaseDate: SOON, ...day });
  await seedGame(harness.db, { id: PARTLY_OUT, name: "Partly", firstReleaseDate: PAST, ...day });
  await seedGame(harness.db, { id: OUT, name: "Out", firstReleaseDate: PAST, ...day });
  await seedPlatformDates(UPCOMING, [
    [PS5, SOON, "day"],
    [PC, daysFromNow(60), "day"],
  ]);
  await seedPlatformDates(PARTLY_OUT, [
    [PC, PAST, "day"],
    [PS5, SOON, "day"],
    [SWITCH, null, "none"],
  ]);
  await seedPlatformDates(OUT, [[PC, PAST, "day"]]);
});

afterAll(async () => {
  await harness.close();
});

describe("turning an alert on", () => {
  test("stores what the user knows now, and returns the picks", async () => {
    await put(UPCOMING, { status: "playing" });
    const response = await turnOn(UPCOMING);

    expect(response.status).toBe(200);
    expect((await entryOf(response)).releaseAlert).toEqual({ platforms: "any" });
    expect(await alerts()).toMatchObject([
      {
        userId: TEST_USER,
        gameId: UPCOMING,
        platforms: null,
        toldReleaseDate: utcDay(SOON),
        toldPrecision: "day",
        completedAt: null,
        releaseNotifiedAt: null,
        notifiedOn: null,
      },
    ]);
  });

  test("follows the earliest picked platform", async () => {
    await turnOn(PARTLY_OUT, [SWITCH, PS5]);

    expect(await alerts()).toMatchObject([
      { platforms: [SWITCH, PS5].sort((a, b) => a - b), toldReleaseDate: utcDay(SOON) },
    ]);
  });

  test("adds a game that is not in the backlog as Waiting", async () => {
    const response = await turnOn(UPCOMING);

    expect(response.status).toBe(201);
    expect(await entryOf(response)).toMatchObject({
      status: "waiting",
      rating: null,
      releaseAlert: { platforms: "any" },
    });
  });

  test("on a full free account answers 402 and creates nothing", async () => {
    for (let id = 100; id < 100 + FREE_ACTIVE_SLOTS; id++) {
      await seedGame(harness.db, { id, name: `Game ${id}` });
      await put(id, { status: "waiting" });
    }
    const response = await turnOn(UPCOMING);

    expect(response.status).toBe(402);
    expect(await entries()).toHaveLength(FREE_ACTIVE_SLOTS);
    expect(await alerts()).toHaveLength(0);
  });

  test("skips the slot check for an entry already there", async () => {
    await put(UPCOMING, { status: "completed" });
    for (let id = 100; id < 100 + FREE_ACTIVE_SLOTS; id++) {
      await seedGame(harness.db, { id, name: `Game ${id}` });
      await put(id, { status: "waiting" });
    }

    expect((await turnOn(UPCOMING)).status).toBe(200);
  });

  test("on the release day starts done", async () => {
    const now = new Date();
    const midnight = new Date(`${utcDay(now)}T00:00:00Z`);
    await seedGame(harness.db, {
      id: 50,
      name: "Today",
      firstReleaseDate: midnight,
      releaseDatePrecision: "day",
    });
    await turnOn(50);

    const [alert] = await alerts();
    expect(alert?.completedAt).toBeInstanceOf(Date);
    expect(alert?.releaseNotifiedAt).toBeNull();
  });

  test("goes by the user's own day, not UTC", async () => {
    const releaseDay = new Date("2027-03-02T00:00:00Z");
    await harness.db
      .update(schema.games)
      .set({ firstReleaseDate: releaseDay })
      .where(eq(schema.games.id, UPCOMING));
    await harness.db.delete(schema.gameReleaseDates);
    await harness.db.insert(schema.users).values([
      { id: TEST_USER, timeZone: "Pacific/Auckland" },
      { id: OTHER_USER, timeZone: null },
    ]);

    const now = new Date("2027-03-01T20:00:00Z");
    for (const userId of [TEST_USER, OTHER_USER]) {
      await writeBacklogEntry(
        harness.db,
        { userId, gameId: UPCOMING, releaseAlert: { platforms: "any" } },
        now,
      );
    }

    const done = Object.fromEntries((await alerts()).map((a) => [a.userId, a.completedAt]));
    expect(done).toEqual({ [TEST_USER]: now, [OTHER_USER]: null });
  });

  test("works together with a status change", async () => {
    const response = await put(UPCOMING, {
      status: "playing",
      releaseAlert: { platforms: [PS5] },
    });

    expect(await entryOf(response)).toMatchObject({
      status: "playing",
      releaseAlert: { platforms: [PS5] },
    });
  });

  test("for a game outside the mirror is 404", async () => {
    expect((await turnOn(999)).status).toBe(404);
  });
});

describe("an alert-only write", () => {
  test.each(["waiting", "playing", "completed", "abandoned"] as const)(
    "leaves a %s entry's status, rating and updatedAt alone",
    async (status) => {
      const before = await entryOf(await put(UPCOMING, { status, rating: 7 }));
      const on = await entryOf(await turnOn(UPCOMING));
      const off = await entryOf(await turnOff(UPCOMING));

      expect(on).toEqual({ ...before, releaseAlert: { platforms: "any" } });
      expect(off).toEqual({ ...before, releaseAlert: null });
    },
  );
});

describe("turning an alert off", () => {
  test("deletes it, and turning it on again starts fresh", async () => {
    await turnOn(UPCOMING);
    await harness.db
      .update(schema.releaseAlerts)
      .set({ toldReleaseDate: "2020-01-01", notifiedOn: "2020-01-01" });
    await turnOff(UPCOMING);
    expect(await alerts()).toHaveLength(0);

    await turnOn(UPCOMING);
    expect(await alerts()).toMatchObject([{ toldReleaseDate: utcDay(SOON), notifiedOn: null }]);
  });

  test("is always allowed, even once the game is out", async () => {
    await turnOn(UPCOMING);
    await harness.db.update(schema.games).set({ firstReleaseDate: PAST });

    expect((await turnOff(UPCOMING)).status).toBe(200);
  });

  test("without an entry is 404 and creates nothing", async () => {
    const response = await turnOff(UPCOMING);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "backlog_entry_not_found" });
    expect(await entries()).toHaveLength(0);
  });
});

describe("changing the platforms", () => {
  test("restarts the alert", async () => {
    await turnOn(UPCOMING, [PC]);
    await harness.db.update(schema.releaseAlerts).set({ notifiedOn: "2020-01-01" });
    await turnOn(UPCOMING, [PS5]);

    expect(await alerts()).toMatchObject([
      { platforms: [PS5], toldReleaseDate: utcDay(SOON), notifiedOn: null },
    ]);
  });

  test("to the same ones, in any order, changes nothing", async () => {
    await turnOn(UPCOMING, [PC, PS5]);
    await harness.db.update(schema.releaseAlerts).set({ notifiedOn: "2020-01-01" });
    const response = await turnOn(UPCOMING, [PS5, PC]);

    expect(response.status).toBe(200);
    expect(await alerts()).toMatchObject([{ notifiedOn: "2020-01-01" }]);
  });

  test("keeps a picked platform that IGDB later drops", async () => {
    await turnOn(UPCOMING, [PS5]);
    await harness.db.delete(schema.gameReleaseDates);

    const response = await callApi(harness.app, "/api/backlog");
    const { items } = (await response.json()) as { items: BacklogEntryWire[] };
    expect(items[0]?.releaseAlert).toEqual({ platforms: [PS5] });
  });
});

describe("platforms that cannot be picked", () => {
  test.each([
    ["any platform, for a game already out somewhere", PARTLY_OUT, "any"],
    ["a released platform", PARTLY_OUT, [PC]],
    ["a released platform among upcoming ones", PARTLY_OUT, [PS5, PC]],
    ["a platform the game does not list", UPCOMING, [SWITCH]],
    ["an empty list", UPCOMING, []],
    ["a duplicate", UPCOMING, [PS5, PS5]],
    ["any platform, for a released game", OUT, "any"],
  ] as const)("%s", async (_name, gameId, platforms) => {
    const response = await put(gameId, { releaseAlert: { platforms } });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "release_alert_platforms_invalid" });
    expect(await entries()).toHaveLength(0);
  });
});

describe("other writes", () => {
  test("a move keeps the alert", async () => {
    await turnOn(UPCOMING);
    const moved = await entryOf(await put(UPCOMING, { status: "completed" }));

    expect(moved.releaseAlert).toEqual({ platforms: "any" });
  });

  test("removing the entry deletes the alert", async () => {
    await turnOn(UPCOMING);
    await callApi(harness.app, `/api/backlog/${UPCOMING}`, { method: "DELETE" });

    expect(await alerts()).toHaveLength(0);
  });

  test("an entry without an alert says so, in the list and the game", async () => {
    await put(UPCOMING, { status: "waiting" });
    const list = await callApi(harness.app, "/api/backlog");
    const game = await callApi(harness.app, `/api/games/${UPCOMING}`);

    expect(await list.json()).toMatchObject({ items: [{ releaseAlert: null }] });
    expect(await game.json()).toMatchObject({ backlogEntry: { releaseAlert: null } });
  });
});
