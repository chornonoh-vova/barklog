import * as v from "valibot";

const int = v.pipe(v.number(), v.integer());

const referenceSchema = v.object({
  id: int,
  name: v.string(),
  slug: v.string(),
});

/** The sweep asks for `fields id;` only. */
export const igdbGameIdSchema = v.object({ id: int });

export const igdbGameSchema = v.object({
  id: int,
  name: v.string(),
  slug: v.string(),
  summary: v.optional(v.string()),
  first_release_date: v.optional(int),
  updated_at: int,
  total_rating: v.optional(v.number()),
  total_rating_count: v.optional(int),
  parent_game: v.optional(int),
  similar_games: v.optional(v.array(int)),
  themes: v.optional(v.array(int)),
  // `category` is deprecated in favour of `date_format`; TBD entries have no `date`.
  release_dates: v.optional(
    v.array(
      v.object({
        id: int,
        date: v.optional(int),
        date_format: v.optional(v.object({ id: int, format: v.string() })),
        platform: v.optional(int),
        status: v.optional(int),
      }),
    ),
  ),
  game_type: v.optional(v.object({ id: int, type: v.string() })),
  cover: v.optional(v.object({ id: int, image_id: v.string() })),
  screenshots: v.optional(v.array(v.object({ id: int, image_id: v.string() }))),
  genres: v.optional(v.array(referenceSchema)),
  platforms: v.optional(
    v.array(
      v.object({
        id: int,
        name: v.string(),
        abbreviation: v.optional(v.string()),
        slug: v.string(),
      }),
    ),
  ),
  involved_companies: v.optional(
    v.array(
      v.object({
        id: int,
        company: referenceSchema,
        developer: v.optional(v.boolean()),
        publisher: v.optional(v.boolean()),
      }),
    ),
  ),
});

export type IgdbGame = v.InferOutput<typeof igdbGameSchema>;
