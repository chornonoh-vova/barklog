import { and, asc, desc, eq, gt, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Queryable } from "../client.js";
import {
  companies,
  gameCompanies,
  gameGenres,
  gamePlatforms,
  gameReleaseDates,
  games,
  gameScreenshots,
  gameSimilar,
  gameTypes,
  genres,
  platforms,
  type DatePrecisionValue,
} from "../schema/mirror.js";

/** Main Game, Standalone Expansion, Remake, Remaster, Expanded Game. */
export const SEARCHABLE_GAME_TYPE_IDS = [0, 4, 8, 9, 10] as const;

export const WORD_SIMILARITY_THRESHOLD = 0.3;
export const SIMILARITY_WEIGHT = 0.6;
export const POPULARITY_WEIGHT = 0.4;
export const POPULARITY_CEILING = 500;

export const POPULAR_RATING_FLOOR = 70;

/**
 * Must equal the predicate on `games_popular_idx` in `schema/mirror.ts`, or
 * Postgres cannot use the index and seq-scans instead (45ms versus 0.36ms).
 */
export const POPULAR_RATING_COUNT_FLOOR = 50;

const searchableType = inArray(games.gameTypeId, [...SEARCHABLE_GAME_TYPE_IDS]);

export interface GameSummary {
  id: number;
  name: string;
  slug: string;
  coverImageId: string | null;
  firstReleaseDate: Date | null;
  releaseDatePrecision: DatePrecisionValue | null;
  totalRating: number | null;
  totalRatingCount: number;
}

export interface NamedRef {
  id: number;
  name: string;
  slug: string;
}

export interface PlatformRef extends NamedRef {
  abbreviation: string | null;
}

export interface PlatformRelease {
  platform: PlatformRef;
  date: Date | null;
  precision: DatePrecisionValue;
}

export function selectPlatformReleases(db: Queryable) {
  return db
    .select({
      gameId: gameReleaseDates.gameId,
      platform: {
        id: platforms.id,
        name: platforms.name,
        abbreviation: platforms.abbreviation,
        slug: platforms.slug,
      },
      date: gameReleaseDates.releaseDate,
      precision: gameReleaseDates.precision,
    })
    .from(gameReleaseDates)
    .innerJoin(platforms, eq(gameReleaseDates.platformId, platforms.id))
    .$dynamic();
}

export const PLATFORM_RELEASE_ORDER = asc(platforms.name);

export function groupPlatformReleases(
  rows: readonly (PlatformRelease & { gameId: number })[],
): Map<number, PlatformRelease[]> {
  const releasesByGame = new Map<number, PlatformRelease[]>();
  for (const { gameId, ...release } of rows) {
    const releases = releasesByGame.get(gameId);
    if (releases === undefined) releasesByGame.set(gameId, [release]);
    else releases.push(release);
  }
  return releasesByGame;
}

export interface GameDetail extends GameSummary {
  summary: string | null;
  gameType: { id: number; name: string } | null;
  parentGame: GameSummary | null;
  screenshots: string[];
  genres: NamedRef[];
  platforms: PlatformRef[];
  developers: NamedRef[];
  publishers: NamedRef[];
  platformReleases: PlatformRelease[];
}

export const GAME_SUMMARY_COLUMNS = {
  id: games.id,
  name: games.name,
  slug: games.slug,
  coverImageId: games.coverImageId,
  firstReleaseDate: games.firstReleaseDate,
  releaseDatePrecision: games.releaseDatePrecision,
  totalRating: games.totalRating,
  totalRatingCount: games.totalRatingCount,
};

/**
 * `word_similarity`, not `similarity`: the latter compares whole strings, so
 * `zeld` against `The Legend of Zelda` scores near zero. Its threshold is a GUC,
 * hence the transaction — `SET LOCAL` reverts on commit and leaves the pooled
 * connection clean.
 */
export async function searchGames(
  db: Queryable,
  options: { query: string; limit: number; offset: number },
): Promise<GameSummary[]> {
  const { query, limit, offset } = options;

  return db.transaction(async (tx) => {
    // `SET LOCAL` takes no bind parameter, so this is string-built — safe only
    // because the threshold is a module constant, never caller-supplied.
    await tx.execute(
      sql.raw(`SET LOCAL pg_trgm.word_similarity_threshold = ${WORD_SIMILARITY_THRESHOLD}`),
    );

    return tx
      .select(GAME_SUMMARY_COLUMNS)
      .from(games)
      .where(and(sql`${query} <% ${games.name}`, searchableType))
      .orderBy(
        desc(
          sql`${SIMILARITY_WEIGHT} * word_similarity(${query}, ${games.name})
            + ${POPULARITY_WEIGHT} * LEAST(${games.totalRatingCount}, ${POPULARITY_CEILING})::real
              / ${POPULARITY_CEILING}`,
        ),
        desc(games.totalRatingCount),
        asc(games.id),
      )
      .limit(limit)
      .offset(offset);
  });
}

export async function popularGames(
  db: Queryable,
  options: { limit: number },
): Promise<GameSummary[]> {
  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(games)
    .where(
      and(
        gte(games.totalRating, POPULAR_RATING_FLOOR),
        gt(games.totalRatingCount, POPULAR_RATING_COUNT_FLOOR),
        searchableType,
      ),
    )
    .orderBy(desc(games.totalRatingCount), asc(games.id))
    .limit(options.limit);
}

const RECENT_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Exact (day) dates only: a vague date's placeholder day leaves it neither upcoming nor released
 * (ADR-0010). Must agree with `@repo/release-dates` (tested); "today" is UTC, as feeds are shared.
 */
const releaseFeedFilter = and(
  searchableType,
  isNotNull(games.coverImageId),
  eq(games.releaseDatePrecision, "day"),
);

export async function upcomingGames(
  db: Queryable,
  options: { limit: number; now: Date },
): Promise<GameSummary[]> {
  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(games)
    .where(and(gte(games.firstReleaseDate, startOfUtcDay(options.now)), releaseFeedFilter))
    .orderBy(asc(games.firstReleaseDate), asc(games.id))
    .limit(options.limit);
}

export async function recentGames(
  db: Queryable,
  options: { limit: number; now: Date },
): Promise<GameSummary[]> {
  const today = startOfUtcDay(options.now);
  const from = new Date(today.getTime() - RECENT_WINDOW_DAYS * DAY_MS);

  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(games)
    .where(
      and(gte(games.firstReleaseDate, from), lt(games.firstReleaseDate, today), releaseFeedFilter),
    )
    .orderBy(desc(games.totalRatingCount), asc(games.id))
    .limit(options.limit);
}

export async function gameExists(db: Queryable, gameId: number): Promise<boolean> {
  const rows = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId)).limit(1);
  return rows.length > 0;
}

export type GameReleaseDates = Pick<
  GameDetail,
  "firstReleaseDate" | "releaseDatePrecision" | "platformReleases"
>;

export async function getGameReleaseDates(
  db: Queryable,
  gameId: number,
): Promise<GameReleaseDates | null> {
  const [rows, platformReleases] = await Promise.all([
    db
      .select({
        firstReleaseDate: games.firstReleaseDate,
        releaseDatePrecision: games.releaseDatePrecision,
      })
      .from(games)
      .where(eq(games.id, gameId))
      .limit(1),
    selectPlatformReleases(db).where(eq(gameReleaseDates.gameId, gameId)),
  ]);

  return rows[0] === undefined ? null : { ...rows[0], platformReleases };
}

/**
 * IGDB slugs are indexed but NOT unique — they occasionally migrate between
 * games — so this returns every match, most popular first, and the caller
 * decides. One row is the ordinary case.
 */
export async function gamesBySlug(
  db: Queryable,
  slug: string,
  limit: number,
): Promise<GameSummary[]> {
  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(games)
    .where(eq(games.slug, slug))
    .orderBy(desc(games.totalRatingCount), asc(games.id))
    .limit(limit);
}

export async function getGameDetail(db: Queryable, gameId: number): Promise<GameDetail | null> {
  const parent = alias(games, "parent");

  const rows = await db
    .select({
      ...GAME_SUMMARY_COLUMNS,
      summary: games.summary,
      gameTypeId: gameTypes.id,
      gameTypeName: gameTypes.name,
      parentGame: {
        id: parent.id,
        name: parent.name,
        slug: parent.slug,
        coverImageId: parent.coverImageId,
        firstReleaseDate: parent.firstReleaseDate,
        releaseDatePrecision: parent.releaseDatePrecision,
        totalRating: parent.totalRating,
        totalRatingCount: parent.totalRatingCount,
      },
    })
    .from(games)
    .leftJoin(gameTypes, eq(games.gameTypeId, gameTypes.id))
    .leftJoin(parent, eq(games.parentGameId, parent.id))
    .where(eq(games.id, gameId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const [screenshotRows, genreRows, platformRows, companyRows, releaseRows] = await Promise.all([
    db
      .select({ imageId: gameScreenshots.imageId })
      .from(gameScreenshots)
      .where(eq(gameScreenshots.gameId, gameId))
      .orderBy(asc(gameScreenshots.imageId)),
    db
      .select({ id: genres.id, name: genres.name, slug: genres.slug })
      .from(gameGenres)
      .innerJoin(genres, eq(gameGenres.genreId, genres.id))
      .where(eq(gameGenres.gameId, gameId))
      .orderBy(asc(genres.name)),
    db
      .select({
        id: platforms.id,
        name: platforms.name,
        abbreviation: platforms.abbreviation,
        slug: platforms.slug,
      })
      .from(gamePlatforms)
      .innerJoin(platforms, eq(gamePlatforms.platformId, platforms.id))
      .where(eq(gamePlatforms.gameId, gameId))
      .orderBy(asc(platforms.name)),
    db
      .select({
        id: companies.id,
        name: companies.name,
        slug: companies.slug,
        isDeveloper: gameCompanies.isDeveloper,
        isPublisher: gameCompanies.isPublisher,
      })
      .from(gameCompanies)
      .innerJoin(companies, eq(gameCompanies.companyId, companies.id))
      .where(eq(gameCompanies.gameId, gameId))
      .orderBy(asc(companies.name)),
    selectPlatformReleases(db)
      .where(eq(gameReleaseDates.gameId, gameId))
      .orderBy(PLATFORM_RELEASE_ORDER),
  ]);

  const toRef = (company: (typeof companyRows)[number]): NamedRef => ({
    id: company.id,
    name: company.name,
    slug: company.slug,
  });

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    summary: row.summary,
    coverImageId: row.coverImageId,
    firstReleaseDate: row.firstReleaseDate,
    releaseDatePrecision: row.releaseDatePrecision,
    totalRating: row.totalRating,
    totalRatingCount: row.totalRatingCount,
    gameType:
      row.gameTypeId === null || row.gameTypeName === null
        ? null
        : { id: row.gameTypeId, name: row.gameTypeName },
    parentGame: row.parentGame,
    screenshots: screenshotRows.map((screenshot) => screenshot.imageId),
    genres: genreRows,
    platforms: platformRows,
    developers: companyRows.filter((company) => company.isDeveloper).map(toRef),
    publishers: companyRows.filter((company) => company.isPublisher).map(toRef),
    platformReleases: releaseRows.map(({ gameId: _gameId, ...release }) => release),
  };
}

/** DLC, Expansion, Standalone Expansion, Episode, Season, Expanded Game, Pack / Addon; not mods or updates. */
export const ADD_ON_GAME_TYPE_IDS = [1, 2, 4, 6, 7, 10, 13] as const;

export async function gameExpansions(
  db: Queryable,
  options: { gameId: number; limit: number },
): Promise<GameSummary[]> {
  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(games)
    .where(
      and(
        eq(games.parentGameId, options.gameId),
        inArray(games.gameTypeId, [...ADD_ON_GAME_TYPE_IDS]),
      ),
    )
    .orderBy(sql`${games.firstReleaseDate} ASC NULLS LAST`, asc(games.id))
    .limit(options.limit);
}

export async function similarGames(
  db: Queryable,
  options: { gameId: number; limit: number },
): Promise<GameSummary[]> {
  return db
    .select(GAME_SUMMARY_COLUMNS)
    .from(gameSimilar)
    .innerJoin(games, eq(gameSimilar.similarGameId, games.id))
    .where(and(eq(gameSimilar.gameId, options.gameId), searchableType))
    .orderBy(desc(games.totalRatingCount), asc(games.id))
    .limit(options.limit);
}
