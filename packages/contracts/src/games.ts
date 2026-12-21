import * as v from "valibot";

import { integerFrom } from "./coerce.js";

export const SEARCH_QUERY_MIN = 2;
export const SEARCH_QUERY_MAX = 100;
export const SEARCH_LIMIT_MAX = 50;
export const SEARCH_OFFSET_MAX = 200;
export const SEARCH_LIMIT_DEFAULT = 20;

/** int4 upper bound; must track the `games.id` column type. */
export const MAX_GAME_ID = 2_147_483_647;

const gameId = integerFrom(1, MAX_GAME_ID);

export const searchQuerySchema = v.object({
  q: v.pipe(v.string(), v.trim(), v.minLength(SEARCH_QUERY_MIN), v.maxLength(SEARCH_QUERY_MAX)),
  limit: v.optional(integerFrom(1, SEARCH_LIMIT_MAX), SEARCH_LIMIT_DEFAULT),
  offset: v.optional(integerFrom(0, SEARCH_OFFSET_MAX), 0),
});
export type SearchQuery = v.InferOutput<typeof searchQuerySchema>;

/** Release-date precision; only `day` is precise. Unclassified is a separate `null`. */
export const DATE_PRECISIONS = ["day", "month", "quarter", "year", "none"] as const;
export type DatePrecision = (typeof DATE_PRECISIONS)[number];

export type GameFeed = "popular" | "upcoming" | "recent";

export const gameFeedQuerySchema = v.object({
  limit: v.optional(integerFrom(1, SEARCH_LIMIT_MAX), SEARCH_LIMIT_DEFAULT),
});

export const gameIdParamSchema = v.object({ id: gameId });

export const gameIdPathSchema = v.object({ gameId });

export const SIMILAR_LIMIT_DEFAULT = 12;

export const EXPANSIONS_LIMIT_DEFAULT = 20;

export const expansionsQuerySchema = v.object({
  limit: v.optional(integerFrom(1, SEARCH_LIMIT_MAX), EXPANSIONS_LIMIT_DEFAULT),
});

export const similarQuerySchema = v.object({
  limit: v.optional(integerFrom(1, SEARCH_LIMIT_MAX), SIMILAR_LIMIT_DEFAULT),
});
