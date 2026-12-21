import { daysBetween, localDay, releaseDisplay, toReleaseDate } from "@repo/release-dates";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";

import { createDb } from "../src/client.js";
import {
  gameExists,
  gameExpansions,
  gamesBySlug,
  getGameDetail,
  popularGames,
  recentGames,
  searchGames,
  similarGames,
  upcomingGames,
} from "../src/queries/games.js";
import * as schema from "../src/schema/index.js";
import type { DatePrecisionValue } from "../src/schema/mirror.js";
import { truncateAll } from "../src/testing.js";

const { db, close } = createDb(inject("databaseUrl"));

const UPDATED = new Date("2026-01-01T00:00:00Z");

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

interface Fixture {
  id: number;
  name: string;
  count: number;
  /** 0 = Main Game (searchable), 1 = DLC. */
  typeId?: number;
  rating?: number | null;
  releaseDate?: Date | null;
  /** Defaults to `day` for a dated fixture, unclassified otherwise. */
  precision?: DatePrecisionValue | null;
  cover?: string | null;
  /** Override the name-derived slug, to cover slugs that migrated between games. */
  slug?: string;
}

const RANKING_FIXTURES: Fixture[] = [
  { id: 1, name: "The Legend of Zelda: Breath of the Wild", count: 3000 },
  { id: 2, name: "The Legend of Zelda: Ocarina of Time", count: 2000 },
  { id: 3, name: "Zeldas Adventure", count: 3 },
  { id: 4, name: "Super Mario Odyssey", count: 2500 },
  { id: 5, name: "Mario Teaches Typing ROM Hack", count: 1 },
  { id: 6, name: "Dark Souls III", count: 4000 },
  { id: 7, name: "Dark Souls", count: 3500 },
  { id: 8, name: "Dark Souls: Artorias of the Abyss", count: 9000, typeId: 1 },
  { id: 9, name: "Obscure Unrated Platformer", count: 800, rating: 40 },
];

async function seed(fixtures: Fixture[]): Promise<void> {
  await db
    .insert(schema.gameTypes)
    .values([
      { id: 0, name: "Main Game" },
      { id: 1, name: "DLC" },
    ])
    .onConflictDoNothing();

  await db.insert(schema.games).values(
    fixtures.map((fixture) => ({
      id: fixture.id,
      name: fixture.name,
      slug: fixture.slug ?? slugify(fixture.name),
      gameTypeId: fixture.typeId ?? 0,
      totalRating: fixture.rating === undefined ? 85 : fixture.rating,
      totalRatingCount: fixture.count,
      firstReleaseDate: fixture.releaseDate ?? null,
      releaseDatePrecision:
        fixture.precision === undefined ? (fixture.releaseDate ? "day" : null) : fixture.precision,
      coverImageId: fixture.cover === undefined ? `co${fixture.id}` : fixture.cover,
      igdbUpdatedAt: UPDATED,
    })),
  );
}

async function seedSimilar(gameId: number, similarIds: number[]): Promise<void> {
  await db
    .insert(schema.gameSimilar)
    .values(similarIds.map((similarGameId) => ({ gameId, similarGameId })));
}

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await close();
});

test("a four-letter prefix finds the popular Zelda, not the obscure one", async () => {
  await seed(RANKING_FIXTURES);

  const results = await searchGames(db, { query: "zeld", limit: 10, offset: 0 });
  const names = results.map((row) => row.name);

  expect(names[0]).toBe("The Legend of Zelda: Breath of the Wild");
  expect(names).toContain("Zeldas Adventure");
  expect(names.indexOf("Zeldas Adventure")).toBeGreaterThan(1);
});

test("popularity keeps a ROM hack from beating Odyssey on an exact word match", async () => {
  await seed(RANKING_FIXTURES);

  const names = (await searchGames(db, { query: "mario", limit: 10, offset: 0 })).map(
    (row) => row.name,
  );

  expect(names[0]).toBe("Super Mario Odyssey");
  expect(names).toContain("Mario Teaches Typing ROM Hack");
});

test("a misspelled query still ranks the right series first", async () => {
  await seed(RANKING_FIXTURES);

  const names = (await searchGames(db, { query: "dark soules", limit: 10, offset: 0 })).map(
    (row) => row.name,
  );

  expect(names[0]).toBe("Dark Souls III");
  expect(names[1]).toBe("Dark Souls");
});

test("non-searchable game types are excluded however popular they are", async () => {
  await seed(RANKING_FIXTURES);

  const names = (await searchGames(db, { query: "dark souls", limit: 10, offset: 0 })).map(
    (row) => row.name,
  );

  expect(names).not.toContain("Dark Souls: Artorias of the Abyss");
});

test("pagination neither repeats nor skips a row", async () => {
  await seed([
    { id: 20, name: "Same Name Game", count: 100 },
    { id: 21, name: "Same Name Game", count: 100 },
    { id: 22, name: "Same Name Game", count: 100 },
  ]);

  const [first] = await searchGames(db, { query: "same name", limit: 1, offset: 0 });
  const [second] = await searchGames(db, { query: "same name", limit: 1, offset: 1 });
  const [third] = await searchGames(db, { query: "same name", limit: 1, offset: 2 });

  expect([first?.id, second?.id, third?.id]).toEqual([20, 21, 22]);
});

test("a query below the similarity threshold matches nothing", async () => {
  await seed(RANKING_FIXTURES);

  expect(await searchGames(db, { query: "qqqqzzzz", limit: 10, offset: 0 })).toEqual([]);
});

test("popular ranks by rating count behind a rating floor and searchable types", async () => {
  await seed(RANKING_FIXTURES);

  const names = (await popularGames(db, { limit: 10 })).map((row) => row.name);

  expect(names[0]).toBe("Dark Souls III");
  expect(names).not.toContain("Obscure Unrated Platformer");
  expect(names).not.toContain("Dark Souls: Artorias of the Abyss");
});

test("popular excludes a well-rated game that has not been rated enough times", async () => {
  // A count of exactly 50 does not clear POPULAR_RATING_COUNT_FLOOR's `> 50`.
  await seed([
    ...RANKING_FIXTURES,
    { id: 10, name: "Hidden Gem With Few Ratings", count: 50, rating: 95 },
  ]);

  const names = (await popularGames(db, { limit: 10 })).map((row) => row.name);

  expect(names).not.toContain("Hidden Gem With Few Ratings");
});

const NOW = new Date("2026-06-15T12:00:00Z");
const at = (iso: string): Date => new Date(iso);

const RELEASE_FIXTURES: Fixture[] = [
  { id: 30, name: "Ships Next Year", count: 0, releaseDate: at("2027-03-01T00:00:00Z") },
  { id: 31, name: "Ships Next Month", count: 0, releaseDate: at("2026-07-01T00:00:00Z") },
  { id: 32, name: "Ships Today", count: 0, releaseDate: at("2026-06-15T00:00:00Z") },
  {
    id: 33,
    name: "Out Last Week, Talked About",
    count: 900,
    releaseDate: at("2026-06-08T00:00:00Z"),
  },
  { id: 34, name: "Out Last Week, Ignored", count: 4, releaseDate: at("2026-06-09T00:00:00Z") },
  { id: 35, name: "Out Yesterday", count: 50, releaseDate: at("2026-06-14T23:59:59Z") },
  { id: 36, name: "Out Last Year", count: 5000, releaseDate: at("2025-06-15T00:00:00Z") },
];

test("upcoming lists unreleased games soonest first", async () => {
  await seed(RELEASE_FIXTURES);

  const names = (await upcomingGames(db, { limit: 10, now: NOW })).map((row) => row.name);

  expect(names).toEqual(["Ships Today", "Ships Next Month", "Ships Next Year"]);
});

test("recent covers the ninety days before today, ranked by rating count", async () => {
  await seed(RELEASE_FIXTURES);

  const names = (await recentGames(db, { limit: 10, now: NOW })).map((row) => row.name);

  expect(names).toEqual(["Out Last Week, Talked About", "Out Yesterday", "Out Last Week, Ignored"]);
});

test("the two release feeds partition at today, sharing nothing", async () => {
  await seed(RELEASE_FIXTURES);

  const upcoming = await upcomingGames(db, { limit: 50, now: NOW });
  const recent = await recentGames(db, { limit: 50, now: NOW });
  const shared = upcoming.filter((game) => recent.some((other) => other.id === game.id));

  expect(shared).toEqual([]);
});

test("a game with no release date reaches neither feed", async () => {
  await seed([...RELEASE_FIXTURES, ...RANKING_FIXTURES]);

  const names = [
    ...(await upcomingGames(db, { limit: 50, now: NOW })),
    ...(await recentGames(db, { limit: 50, now: NOW })),
  ].map((row) => row.name);

  expect(names).not.toContain("Dark Souls III");
});

test("both release feeds skip non-searchable types and games with no cover art", async () => {
  await seed([
    ...RELEASE_FIXTURES,
    { id: 40, name: "Upcoming DLC", count: 0, typeId: 1, releaseDate: at("2026-07-02T00:00:00Z") },
    {
      id: 41,
      name: "Released DLC",
      count: 800,
      typeId: 1,
      releaseDate: at("2026-06-10T00:00:00Z"),
    },
    {
      id: 42,
      name: "Upcoming Placeholder",
      count: 0,
      cover: null,
      releaseDate: at("2026-07-03T00:00:00Z"),
    },
    {
      id: 43,
      name: "Released Placeholder",
      count: 700,
      cover: null,
      releaseDate: at("2026-06-11T00:00:00Z"),
    },
  ]);

  const names = [
    ...(await upcomingGames(db, { limit: 50, now: NOW })),
    ...(await recentGames(db, { limit: 50, now: NOW })),
  ].map((row) => row.name);

  expect(names).not.toContain("Upcoming DLC");
  expect(names).not.toContain("Released DLC");
  expect(names).not.toContain("Upcoming Placeholder");
  expect(names).not.toContain("Released Placeholder");
});

test("recently released lists only exact dates, not a passed placeholder", async () => {
  await seed([
    // Q1 2026's placeholder, 31 March, has passed: the game is not out.
    {
      id: 50,
      name: "Lapsed Q1",
      count: 900,
      releaseDate: at("2026-03-31T00:00:00Z"),
      precision: "quarter",
    },
    {
      id: 51,
      name: "Unclassified Past",
      count: 800,
      releaseDate: at("2026-06-01T00:00:00Z"),
      precision: null,
    },
    {
      id: 52,
      name: "No Date",
      count: 700,
      releaseDate: at("2026-06-01T00:00:00Z"),
      precision: "none",
    },
    { id: 53, name: "Precise Past", count: 10, releaseDate: at("2026-06-01T00:00:00Z") },
  ]);

  const recent = (await recentGames(db, { limit: 10, now: NOW })).map((row) => row.name);
  const upcoming = (await upcomingGames(db, { limit: 10, now: NOW })).map((row) => row.name);

  expect(recent).toEqual(["Precise Past"]);
  expect(upcoming).toEqual([]);
});

test("a vague game reaches Upcoming once its exact day is announced", async () => {
  await seed([
    {
      id: 60,
      name: "Q3 Game",
      count: 0,
      releaseDate: at("2026-09-30T00:00:00Z"),
      precision: "quarter",
    },
  ]);

  const before = await upcomingGames(db, { limit: 10, now: NOW });
  await db
    .update(schema.games)
    .set({ firstReleaseDate: at("2026-08-20T00:00:00Z"), releaseDatePrecision: "day" })
    .where(eq(schema.games.id, 60));
  const after = await upcomingGames(db, { limit: 10, now: NOW });

  expect(before).toEqual([]);
  expect(after.map((row) => row.name)).toEqual(["Q3 Game"]);
});

test("the release feeds agree with @repo/release-dates on the same day", async () => {
  const precisions = ["day", "month", "quarter", "year", "none", null] as const;
  const offsets = [-400, -91, -90, -89, -1, 0, 1, 30, 400];
  const fixtures: Fixture[] = precisions.flatMap((precision, p) =>
    offsets.map((offset, o) => ({
      id: 1000 + p * offsets.length + o,
      name: `${precision ?? "unclassified"} ${offset}`,
      count: 0,
      releaseDate: new Date(Date.parse("2026-06-15T00:00:00Z") + offset * 86_400_000),
      precision,
    })),
  );
  await seed(fixtures);

  const today = localDay(NOW, "UTC");
  type Dated = { firstReleaseDate: Date | null; releaseDatePrecision: DatePrecisionValue | null };
  const dateOf = (game: Dated) => toReleaseDate(game.firstReleaseDate, game.releaseDatePrecision);
  const kindOf = (game: Dated) => releaseDisplay(dateOf(game), today).kind;

  const upcoming = await upcomingGames(db, { limit: 500, now: NOW });
  const recent = await recentGames(db, { limit: 500, now: NOW });

  for (const game of upcoming) expect(["countdown", "releaseDay"]).toContain(kindOf(game));
  for (const game of recent) expect(kindOf(game)).toBe("released");

  // Nor does either feed miss a game the package would put on it.
  const rows = fixtures.map((fixture) => ({
    id: fixture.id,
    firstReleaseDate: fixture.releaseDate ?? null,
    releaseDatePrecision: fixture.precision ?? null,
  }));
  const ids = (games: { id: number }[]) => games.map((game) => game.id).sort();
  const inRecentWindow = (game: Dated) => {
    const { day } = dateOf(game);
    return day !== null && daysBetween(day, today) <= 90;
  };

  expect(ids(upcoming)).toEqual(
    ids(rows.filter((row) => ["countdown", "releaseDay"].includes(kindOf(row)))),
  );
  expect(ids(recent)).toEqual(
    ids(rows.filter((row) => kindOf(row) === "released" && inRecentWindow(row))),
  );
});

test("game details gather every child collection and split the companies", async () => {
  await seed([{ id: 1942, name: "The Witcher 3: Wild Hunt", count: 4021 }]);

  await db.insert(schema.genres).values({ id: 12, name: "Role-playing (RPG)", slug: "rpg" });
  await db
    .insert(schema.platforms)
    .values({ id: 6, name: "PC (Microsoft Windows)", abbreviation: "PC", slug: "win" });
  await db.insert(schema.companies).values([
    { id: 908, name: "CD Projekt RED", slug: "cd-projekt-red" },
    { id: 42, name: "Bandai Namco", slug: "bandai-namco" },
  ]);
  await db.insert(schema.gameGenres).values({ gameId: 1942, genreId: 12 });
  await db.insert(schema.gamePlatforms).values({ gameId: 1942, platformId: 6 });
  await db.insert(schema.gameReleaseDates).values({
    gameId: 1942,
    platformId: 6,
    releaseDate: new Date("2015-05-19T00:00:00.000Z"),
    precision: "day",
  });
  await db.insert(schema.gameCompanies).values([
    { gameId: 1942, companyId: 908, isDeveloper: true, isPublisher: true },
    { gameId: 1942, companyId: 42, isDeveloper: false, isPublisher: true },
  ]);
  await db.insert(schema.gameScreenshots).values([
    { gameId: 1942, imageId: "sc6l7z" },
    { gameId: 1942, imageId: "sc6l80" },
  ]);

  const detail = await getGameDetail(db, 1942);

  expect(detail).not.toBeNull();
  expect(detail?.name).toBe("The Witcher 3: Wild Hunt");
  expect(detail?.gameType).toEqual({ id: 0, name: "Main Game" });
  expect(detail?.genres).toEqual([{ id: 12, name: "Role-playing (RPG)", slug: "rpg" }]);
  expect(detail?.platforms).toEqual([
    { id: 6, name: "PC (Microsoft Windows)", abbreviation: "PC", slug: "win" },
  ]);
  expect(detail?.screenshots).toEqual(["sc6l7z", "sc6l80"]);
  expect(detail?.developers.map((company) => company.id)).toEqual([908]);
  expect(detail?.publishers.map((company) => company.id)).toEqual([42, 908]);
  expect(detail?.parentGame).toBeNull();
  expect(detail?.platformReleases).toEqual([
    {
      platform: { id: 6, name: "PC (Microsoft Windows)", abbreviation: "PC", slug: "win" },
      releaseDate: new Date("2015-05-19T00:00:00.000Z"),
      precision: "day",
    },
  ]);
});

test("a parent_game_id pointing at a game we have not mirrored resolves to null", async () => {
  await seed([{ id: 30, name: "Some Expansion", count: 10 }]);
  await db.update(schema.games).set({ parentGameId: 999_999 }).where(eq(schema.games.id, 30));

  const detail = await getGameDetail(db, 30);

  expect(detail?.parentGame).toBeNull();
});

test("details for an unmirrored id are null, and gameExists agrees", async () => {
  await seed([{ id: 40, name: "Hades", count: 500 }]);

  expect(await getGameDetail(db, 999_999)).toBeNull();
  expect(await gameExists(db, 40)).toBe(true);
  expect(await gameExists(db, 999_999)).toBe(false);
});

test("similar games come back most-rated first", async () => {
  await seed(RANKING_FIXTURES);
  await seedSimilar(1, [2, 4, 6]);

  const rows = await similarGames(db, { gameId: 1, limit: 12 });

  // 6 = Dark Souls III (4000), 4 = Odyssey (2500), 2 = Ocarina (2000).
  expect(rows.map((row) => row.id)).toEqual([6, 4, 2]);
});

test("a similar id missing from the mirror is dropped", async () => {
  await seed(RANKING_FIXTURES);
  await seedSimilar(1, [2, 999_999]);

  const rows = await similarGames(db, { gameId: 1, limit: 12 });

  expect(rows.map((row) => row.id)).toEqual([2]);
});

test("DLC is filtered out of similar games however popular it is", async () => {
  await seed(RANKING_FIXTURES);
  // 8 is DLC with a rating count of 9000 — it would otherwise sort first.
  await seedSimilar(6, [7, 8]);

  const rows = await similarGames(db, { gameId: 6, limit: 12 });

  expect(rows.map((row) => row.id)).toEqual([7]);
});

test("the similar games relation is directional", async () => {
  await seed(RANKING_FIXTURES);
  await seedSimilar(1, [2]);

  expect(await similarGames(db, { gameId: 2, limit: 12 })).toEqual([]);
});

test("the similar games limit is respected", async () => {
  await seed(RANKING_FIXTURES);
  await seedSimilar(1, [2, 4, 6, 7]);

  const rows = await similarGames(db, { gameId: 1, limit: 2 });

  expect(rows.map((row) => row.id)).toEqual([6, 7]);
});

test("a game with no suggestions returns an empty list, not an error", async () => {
  await seed(RANKING_FIXTURES);

  expect(await similarGames(db, { gameId: 1, limit: 12 })).toEqual([]);
});

test("similar games carry the same projection as every other list", async () => {
  await seed(RANKING_FIXTURES);
  await seedSimilar(1, [2]);

  const [row] = await similarGames(db, { gameId: 1, limit: 12 });

  expect(Object.keys(row!).sort()).toEqual([
    "coverImageId",
    "firstReleaseDate",
    "id",
    "name",
    "releaseDatePrecision",
    "slug",
    "totalRating",
    "totalRatingCount",
  ]);
});

test("gamesBySlug finds the game an igdb slug names", async () => {
  await seed([{ id: 900, name: "Marvel's Wolverine", count: 900 }]);

  const rows = await gamesBySlug(db, "marvel-s-wolverine", 15);

  expect(rows.map((r) => r.id)).toEqual([900]);
});

test("gamesBySlug returns every claimant of a migrated slug, most popular first", async () => {
  await seed([
    { id: 901, name: "Old Claimant", slug: "shared-slug", count: 10 },
    { id: 902, name: "New Claimant", slug: "shared-slug", count: 5000 },
    { id: 903, name: "Unrelated", count: 4000 },
  ]);

  const rows = await gamesBySlug(db, "shared-slug", 15);

  expect(rows.map((r) => r.id)).toEqual([902, 901]);
});

test("gamesBySlug honours the limit and returns nothing for an unmirrored slug", async () => {
  await seed([
    { id: 904, name: "A", slug: "same", count: 3 },
    { id: 905, name: "B", slug: "same", count: 2 },
  ]);

  expect(await gamesBySlug(db, "same", 1)).toHaveLength(1);
  expect(await gamesBySlug(db, "never-mirrored", 15)).toEqual([]);
});

test("details carry the base game as a summary", async () => {
  await seed([
    {
      id: 1942,
      name: "The Witcher 3: Wild Hunt",
      count: 4021,
      releaseDate: new Date("2015-05-19T00:00:00Z"),
    },
    { id: 12503, name: "Blood and Wine", count: 900, typeId: 1 },
  ]);
  await db.update(schema.games).set({ parentGameId: 1942 }).where(eq(schema.games.id, 12503));

  const detail = await getGameDetail(db, 12503);

  expect(detail?.parentGame).toEqual({
    id: 1942,
    name: "The Witcher 3: Wild Hunt",
    slug: "the-witcher-3-wild-hunt",
    coverImageId: "co1942",
    firstReleaseDate: new Date("2015-05-19T00:00:00Z"),
    releaseDatePrecision: "day",
    totalRating: 85,
    totalRatingCount: 4021,
  });
});

test("expansions are a game's DLC and expansions only, oldest first, undated last", async () => {
  await db
    .insert(schema.gameTypes)
    .values([
      { id: 2, name: "Expansion" },
      { id: 5, name: "Mod" },
      { id: 14, name: "Update" },
    ])
    .onConflictDoNothing();
  await seed([
    { id: 1942, name: "The Witcher 3: Wild Hunt", count: 4021 },
    {
      id: 1,
      name: "Blood and Wine",
      count: 900,
      typeId: 2,
      releaseDate: new Date("2016-05-31T00:00:00Z"),
    },
    {
      id: 2,
      name: "Hearts of Stone",
      count: 900,
      typeId: 2,
      releaseDate: new Date("2015-10-13T00:00:00Z"),
    },
    { id: 3, name: "New Quest Contract", count: 10, typeId: 1 },
    { id: 4, name: "Redux", count: 50, typeId: 5 },
    { id: 5, name: "Next-Gen Update", count: 50, typeId: 14 },
    { id: 6, name: "Someone Else's DLC", count: 50, typeId: 1 },
  ]);
  await db
    .update(schema.games)
    .set({ parentGameId: 1942 })
    .where(sql`${schema.games.id} in (1, 2, 3, 4, 5)`);

  const expansions = await gameExpansions(db, { gameId: 1942, limit: 10 });
  expect(expansions.map((game) => game.name)).toEqual([
    "Hearts of Stone",
    "Blood and Wine",
    "New Quest Contract",
  ]);
  expect(await gameExpansions(db, { gameId: 1942, limit: 1 })).toHaveLength(1);
});
