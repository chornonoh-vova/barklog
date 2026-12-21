import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Must match `DATE_PRECISIONS` in `@repo/contracts` (enforced by a parity test). */
export const DATE_PRECISIONS = ["day", "month", "quarter", "year", "none"] as const;
export type DatePrecisionValue = (typeof DATE_PRECISIONS)[number];

export const datePrecision = pgEnum("date_precision", DATE_PRECISIONS);

export const gameTypes = pgTable("game_types", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
});

export const genres = pgTable("genres", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
});

export const platforms = pgTable("platforms", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  abbreviation: text("abbreviation"),
  slug: text("slug").notNull(),
});

export const companies = pgTable("companies", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
});

export const games = pgTable(
  "games",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    // Not unique: IGDB slugs occasionally migrate between games.
    slug: text("slug").notNull(),
    summary: text("summary"),
    firstReleaseDate: timestamp("first_release_date", { withTimezone: true }),
    // Null is unclassified (not yet synced, or unexplained by IGDB); `none` means no date.
    releaseDatePrecision: datePrecision("release_date_precision"),
    gameTypeId: integer("game_type_id").references(() => gameTypes.id),
    // Deliberately no foreign key: the target may not be mirrored yet.
    parentGameId: integer("parent_game_id"),
    totalRating: real("total_rating"),
    totalRatingCount: integer("total_rating_count").notNull().default(0),
    coverImageId: text("cover_image_id"),
    igdbUpdatedAt: timestamp("igdb_updated_at", { withTimezone: true }).notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("games_slug_idx").on(t.slug),
    index("games_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
    index("games_popular_idx")
      .on(sql`${t.totalRatingCount} DESC`)
      .where(sql`${t.totalRatingCount} > 50`),
    index("games_parent_game_idx")
      .on(t.parentGameId)
      .where(sql`${t.parentGameId} is not null`),
    index("games_release_date_idx")
      .on(t.firstReleaseDate)
      .where(sql`${t.firstReleaseDate} is not null`),
  ],
);

export const gameScreenshots = pgTable(
  "game_screenshots",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    imageId: text("image_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.imageId] })],
);

export const gameGenres = pgTable(
  "game_genres",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    genreId: integer("genre_id")
      .notNull()
      .references(() => genres.id),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.genreId] })],
);

export const gamePlatforms = pgTable(
  "game_platforms",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    platformId: integer("platform_id")
      .notNull()
      .references(() => platforms.id),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.platformId] })],
);

export const gameReleaseDates = pgTable(
  "game_release_dates",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    platformId: integer("platform_id")
      .notNull()
      .references(() => platforms.id),
    releaseDate: timestamp("release_date", { withTimezone: true }),
    precision: datePrecision("precision").notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.platformId] })],
);

export const gameCompanies = pgTable(
  "game_companies",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    isDeveloper: boolean("is_developer").notNull().default(false),
    isPublisher: boolean("is_publisher").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.companyId] })],
);

export const gameSimilar = pgTable(
  "game_similar",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    // Deliberately no foreign key: the sync walks ids ascending, so a page
    // routinely names a game not yet inserted. Dangling ids are dropped on read.
    similarGameId: integer("similar_game_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.similarGameId] })],
);
