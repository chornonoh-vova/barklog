import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test } from "vitest";

import { createDb } from "../src/client.js";
import { ensureUser } from "../src/queries/backlog.js";
import { listPushDevices, registerPushDevice } from "../src/queries/push-devices.js";
import {
  listAlertUsers,
  listUserAlerts,
  saveAlertState,
  startReleaseAlert,
  type AlertStateUpdate,
  type ReleaseAlertPlatforms,
} from "../src/queries/release-alerts.js";
import { setAlertsRunOn } from "../src/queries/users.js";
import * as schema from "../src/schema/index.js";
import { truncateAll } from "../src/testing.js";

const { db, close } = createDb(inject("databaseUrl"));

const USER = "user_2alertAAA";
const OTHER = "user_2alertBBB";
const GAME = 1;
const PS5 = 167;
const PC = 6;
const NOW = new Date("2027-06-05T09:00:00Z");
const RELEASE = new Date("2027-08-01T00:00:00Z");

async function addAlert(
  userId: string,
  gameId = GAME,
  platforms: ReleaseAlertPlatforms = "any",
): Promise<void> {
  await db.insert(schema.backlogEntries).values({ userId, gameId, status: "waiting" });
  await startReleaseAlert(db, userId, gameId, {
    platforms,
    toldReleaseDate: null,
    toldPrecision: "none",
    completedAt: null,
  });
}

const addDevice = (userId: string, token: string, locale = "en") =>
  registerPushDevice(db, { token, userId, locale, timeZone: "Europe/Kyiv" });

async function storedAlert(gameId = GAME) {
  const rows = await db
    .select()
    .from(schema.releaseAlerts)
    .where(and(eq(schema.releaseAlerts.userId, USER), eq(schema.releaseAlerts.gameId, gameId)));
  return rows[0];
}

const told: AlertStateUpdate = {
  toldReleaseDate: "2027-08-01",
  toldPrecision: "day",
  done: false,
  notifiedOn: "2027-06-05",
  releaseNotified: false,
};

const save = (state: Partial<AlertStateUpdate>, platforms: ReleaseAlertPlatforms = "any") =>
  saveAlertState(db, { userId: USER, gameId: GAME, platforms }, { ...told, ...state }, NOW);

beforeEach(async () => {
  await truncateAll(db);
  await ensureUser(db, USER);
  await ensureUser(db, OTHER);
  await db.insert(schema.platforms).values([
    { id: PS5, name: "PlayStation 5", slug: "ps5" },
    { id: PC, name: "PC (Microsoft Windows)", slug: "win" },
  ]);
  await db.insert(schema.games).values(
    [GAME, 2].map((id) => ({
      id,
      name: `Game ${id}`,
      slug: `game-${id}`,
      firstReleaseDate: RELEASE,
      releaseDatePrecision: "day" as const,
      igdbUpdatedAt: NOW,
    })),
  );
  await db.insert(schema.gameReleaseDates).values([
    { gameId: GAME, platformId: PS5, releaseDate: RELEASE, precision: "day" },
    { gameId: 2, platformId: PC, releaseDate: null, precision: "none" },
  ]);
});

afterAll(async () => {
  await close();
});

describe("listAlertUsers", () => {
  test("lists a user with an alert, a device and a time zone once", async () => {
    await addAlert(USER);
    await addAlert(USER, 2);
    await addDevice(USER, "token-1");
    await addDevice(USER, "token-2");
    await setAlertsRunOn(db, USER, "2027-06-04");

    expect(await listAlertUsers(db)).toEqual([
      { userId: USER, alertMinutes: 540, timeZone: "Europe/Kyiv", lastRunOn: "2027-06-04" },
    ]);
  });

  test("leaves out users with no alert, no device or no time zone", async () => {
    await addDevice(USER, "token-1");
    await addAlert(OTHER);
    expect(await listAlertUsers(db)).toEqual([]);

    await db.insert(schema.pushDevices).values({ token: "token-2", userId: OTHER, locale: "en" });
    expect(await listAlertUsers(db)).toEqual([]);
  });
});

test("listUserAlerts returns only the user's alerts, each with its game's release dates", async () => {
  await addAlert(USER, 2, [PC]);
  await addAlert(USER);
  await addAlert(OTHER);

  const alerts = await listUserAlerts(db, USER);

  expect(alerts).toMatchObject([
    {
      gameId: GAME,
      gameName: "Game 1",
      platforms: "any",
      toldReleaseDate: null,
      toldPrecision: "none",
      completedAt: null,
      notifiedOn: null,
      releases: {
        firstReleaseDate: RELEASE,
        releaseDatePrecision: "day",
        platformReleases: [{ platform: { id: PS5 }, date: RELEASE, precision: "day" }],
      },
    },
    {
      gameId: 2,
      platforms: [PC],
      releases: { platformReleases: [{ platform: { id: PC }, date: null, precision: "none" }] },
    },
  ]);
});

test("listPushDevices returns the user's devices with their languages", async () => {
  await addDevice(USER, "token-1", "de");
  await addDevice(USER, "token-2");
  await addDevice(OTHER, "token-3");

  expect(await listPushDevices(db, USER)).toEqual([
    { token: "token-1", locale: "de" },
    { token: "token-2", locale: "en" },
  ]);
});

describe("saveAlertState", () => {
  test("stores what the user was told, without touching the backlog entry", async () => {
    await addAlert(USER);
    const [entry] = await db.select().from(schema.backlogEntries);

    expect(await save({})).toBe(true);

    expect(await storedAlert()).toMatchObject({
      toldReleaseDate: "2027-08-01",
      toldPrecision: "day",
      notifiedOn: "2027-06-05",
      completedAt: null,
      releaseNotifiedAt: null,
    });
    expect(await db.select().from(schema.backlogEntries)).toEqual([entry]);
  });

  test("done keeps the first completion time; re-arming clears only that", async () => {
    await addAlert(USER);
    await save({ done: true, releaseNotified: true });
    expect(await storedAlert()).toMatchObject({ completedAt: NOW, releaseNotifiedAt: NOW });

    const later = new Date("2027-06-06T09:00:00Z");
    const alert = { userId: USER, gameId: GAME, platforms: "any" as const };
    await saveAlertState(db, alert, { ...told, done: true }, later);
    expect(await storedAlert()).toMatchObject({ completedAt: NOW, releaseNotifiedAt: NOW });

    await saveAlertState(db, alert, told, later);
    expect(await storedAlert()).toMatchObject({ completedAt: null, releaseNotifiedAt: NOW });
  });

  test("changes nothing when the platforms were changed meanwhile", async () => {
    await addAlert(USER, GAME, [PS5]);

    expect(await save({}, "any")).toBe(false);
    expect(await save({}, [PC])).toBe(false);
    expect(await storedAlert()).toMatchObject({ toldPrecision: "none", notifiedOn: null });

    expect(await save({}, [PS5])).toBe(true);
  });

  test("does not recreate an alert that was turned off", async () => {
    expect(await save({})).toBe(false);
    expect(await storedAlert()).toBeUndefined();
  });
});
