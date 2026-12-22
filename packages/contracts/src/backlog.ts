import * as v from "valibot";

export const BACKLOG_STATUSES = ["waiting", "playing", "completed", "abandoned"] as const;
export type BacklogStatus = (typeof BACKLOG_STATUSES)[number];

export const backlogStatusSchema = v.picklist(BACKLOG_STATUSES);

export const BACKLOG_SORTS = ["updated_at", "added_at", "rating", "name"] as const;
export type BacklogSort = (typeof BACKLOG_SORTS)[number];

export const RATING_MIN = 1;
export const RATING_MAX = 10;

export const backlogListQuerySchema = v.object({
  status: v.optional(backlogStatusSchema),
  sort: v.optional(v.picklist(BACKLOG_SORTS), "updated_at"),
});
export type BacklogListQuery = v.InferOutput<typeof backlogListQuerySchema>;

export const releaseAlertSchema = v.strictObject({
  platforms: v.union([v.literal("any"), v.array(v.pipe(v.number(), v.integer()))]),
});
export type ReleaseAlert = v.InferOutput<typeof releaseAlertSchema>;

/**
 * `rating` or `releaseAlert` left out keeps the stored one; `null` clears the rating and
 * `false` turns the alert off. `status` may be left out only when `releaseAlert` is alone.
 */
export const backlogUpsertSchema = v.pipe(
  v.strictObject({
    status: v.optional(backlogStatusSchema),
    rating: v.optional(
      v.nullable(v.pipe(v.number(), v.integer(), v.minValue(RATING_MIN), v.maxValue(RATING_MAX))),
    ),
    releaseAlert: v.optional(v.union([v.literal(false), releaseAlertSchema])),
  }),
  v.forward(
    v.check(
      ({ status, rating, releaseAlert }) =>
        status !== undefined || (releaseAlert !== undefined && rating === undefined),
      "Required unless the body is only a release alert.",
    ),
    ["status"],
  ),
);
export type BacklogUpsert = v.InferOutput<typeof backlogUpsertSchema>;
