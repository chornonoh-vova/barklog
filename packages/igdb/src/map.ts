import * as v from "valibot";

import type { DatePrecision } from "@repo/contracts";

import { EROTIC_THEME_ID } from "./erotic-theme.js";
import { platformReleases } from "./platform-release.js";
import { classifyReleaseDate } from "./precision.js";
import { igdbGameIdSchema, igdbGameSchema } from "./schemas.js";

export interface MappedPage {
  gameTypes: { id: number; name: string }[];
  genres: { id: number; name: string; slug: string }[];
  platforms: { id: number; name: string; abbreviation: string | null; slug: string }[];
  companies: { id: number; name: string; slug: string }[];
  games: {
    id: number;
    name: string;
    slug: string;
    summary: string | null;
    firstReleaseDate: Date | null;
    /** `null` is unclassified: a date no IGDB release-date entry explains. */
    releaseDatePrecision: DatePrecision | null;
    gameTypeId: number | null;
    parentGameId: number | null;
    totalRating: number | null;
    totalRatingCount: number;
    coverImageId: string | null;
    igdbUpdatedAt: Date;
  }[];
  screenshots: { gameId: number; imageId: string }[];
  gameGenres: { gameId: number; genreId: number }[];
  gamePlatforms: { gameId: number; platformId: number }[];
  /** One per platform with a release; `releaseDate` null means not dated yet. */
  gameReleaseDates: {
    gameId: number;
    platformId: number;
    releaseDate: Date | null;
    precision: DatePrecision;
  }[];
  gameSimilar: { gameId: number; similarGameId: number }[];
  gameCompanies: {
    gameId: number;
    companyId: number;
    isDeveloper: boolean;
    isPublisher: boolean;
  }[];
}

const seconds = (value: number) => new Date(value * 1000);

export function mapGames(raw: unknown[]): MappedPage {
  const games = raw.map((row) => v.parse(igdbGameSchema, row));

  // Deduplicated by id: a repeat in one statement raises "ON CONFLICT DO
  // UPDATE command cannot affect row a second time".
  const gameTypes = new Map<number, MappedPage["gameTypes"][number]>();
  const genres = new Map<number, MappedPage["genres"][number]>();
  const platforms = new Map<number, MappedPage["platforms"][number]>();
  const companies = new Map<number, MappedPage["companies"][number]>();
  const gameCompanies = new Map<string, MappedPage["gameCompanies"][number]>();
  const seenSimilar = new Set<string>();

  const page: MappedPage = {
    gameTypes: [],
    genres: [],
    platforms: [],
    companies: [],
    games: [],
    screenshots: [],
    gameGenres: [],
    gamePlatforms: [],
    gameReleaseDates: [],
    gameSimilar: [],
    gameCompanies: [],
  };

  for (const game of games) {
    if (game.game_type) {
      gameTypes.set(game.game_type.id, { id: game.game_type.id, name: game.game_type.type });
    }

    page.games.push({
      id: game.id,
      name: game.name,
      slug: game.slug,
      summary: game.summary ?? null,
      firstReleaseDate: game.first_release_date ? seconds(game.first_release_date) : null,
      releaseDatePrecision: classifyReleaseDate(
        game.first_release_date || undefined,
        game.release_dates,
      ),
      gameTypeId: game.game_type?.id ?? null,
      parentGameId: game.parent_game ?? null,
      totalRating: game.total_rating ?? null,
      totalRatingCount: game.total_rating_count ?? 0,
      coverImageId: game.cover?.image_id ?? null,
      igdbUpdatedAt: seconds(game.updated_at),
    });

    if (!game.themes?.includes(EROTIC_THEME_ID)) {
      for (const shot of game.screenshots ?? []) {
        page.screenshots.push({ gameId: game.id, imageId: shot.image_id });
      }
    }

    for (const similarId of game.similar_games ?? []) {
      if (similarId === game.id) continue;

      const key = `${game.id}:${similarId}`;
      if (seenSimilar.has(key)) continue;
      seenSimilar.add(key);

      page.gameSimilar.push({ gameId: game.id, similarGameId: similarId });
    }

    for (const genre of game.genres ?? []) {
      genres.set(genre.id, { id: genre.id, name: genre.name, slug: genre.slug });
      page.gameGenres.push({ gameId: game.id, genreId: genre.id });
    }

    for (const platform of game.platforms ?? []) {
      platforms.set(platform.id, {
        id: platform.id,
        name: platform.name,
        abbreviation: platform.abbreviation ?? null,
        slug: platform.slug,
      });
      page.gamePlatforms.push({ gameId: game.id, platformId: platform.id });
    }

    const platformIds = (game.platforms ?? []).map((platform) => platform.id);
    for (const release of platformReleases(game.release_dates, platformIds)) {
      page.gameReleaseDates.push({
        gameId: game.id,
        platformId: release.platformId,
        releaseDate: release.date === null ? null : seconds(release.date),
        precision: release.precision,
      });
    }

    for (const involved of game.involved_companies ?? []) {
      const { company } = involved;
      companies.set(company.id, { id: company.id, name: company.name, slug: company.slug });

      const key = `${game.id}:${company.id}`;
      const existing = gameCompanies.get(key);
      gameCompanies.set(key, {
        gameId: game.id,
        companyId: company.id,
        isDeveloper: (existing?.isDeveloper ?? false) || (involved.developer ?? false),
        isPublisher: (existing?.isPublisher ?? false) || (involved.publisher ?? false),
      });
    }
  }

  page.gameTypes = [...gameTypes.values()];
  page.genres = [...genres.values()];
  page.platforms = [...platforms.values()];
  page.companies = [...companies.values()];
  page.gameCompanies = [...gameCompanies.values()];

  return page;
}

/** The sweep's pages: `fields id;` rows, validated rather than cast. */
export function mapGameIds(raw: unknown[]): number[] {
  return raw.map((row) => v.parse(igdbGameIdSchema, row).id);
}
