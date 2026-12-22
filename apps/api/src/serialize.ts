import type {
  BacklogEntryWire,
  BacklogListItemWire,
  EntitlementWire,
  GameDetailWire,
  GameSummaryWire,
  PlatformReleaseWire,
} from "@repo/contracts";
import type {
  BacklogEntry,
  BacklogListItem,
  GameDetail,
  GameSummary,
  PlatformRelease,
  SubscriptionRow,
} from "@repo/db";

export type {
  BacklogEntryWire,
  BacklogListItemWire,
  GameDetailWire,
  GameSummaryWire,
} from "@repo/contracts";

// Rows are converted before anything is cached or hashed, or a hit and a miss
// would hand the route different types and shift the ETag.
const iso = (value: Date | null): string | null => (value === null ? null : value.toISOString());

export function toGameSummary(row: GameSummary): GameSummaryWire {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    coverImageId: row.coverImageId,
    firstReleaseDate: iso(row.firstReleaseDate),
    releaseDatePrecision: row.releaseDatePrecision,
    totalRating: row.totalRating,
    totalRatingCount: row.totalRatingCount,
  };
}

export function toPlatformRelease(row: PlatformRelease): PlatformReleaseWire {
  return { platform: row.platform, date: iso(row.releaseDate), precision: row.precision };
}

export function toGameDetail(row: GameDetail): GameDetailWire {
  return {
    ...toGameSummary(row),
    summary: row.summary,
    gameType: row.gameType,
    parentGame: row.parentGame === null ? null : toGameSummary(row.parentGame),
    screenshots: row.screenshots,
    genres: row.genres,
    platforms: row.platforms,
    developers: row.developers,
    publishers: row.publishers,
    platformReleases: row.platformReleases.map(toPlatformRelease),
  };
}

export function toBacklogEntry(entry: BacklogEntry): BacklogEntryWire {
  return {
    gameId: entry.gameId,
    status: entry.status,
    rating: entry.rating,
    addedAt: entry.addedAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    releaseAlert:
      entry.releaseAlert === null ? null : { platforms: entry.releaseAlert.platforms ?? "any" },
  };
}

export function toBacklogListItem(item: BacklogListItem): BacklogListItemWire {
  return {
    ...toBacklogEntry(item),
    game: {
      ...toGameSummary(item.game),
      platformReleases: item.game.platformReleases.map(toPlatformRelease),
    },
  };
}

export function toEntitlement(row: SubscriptionRow): EntitlementWire {
  return {
    productId: row.productId,
    store: row.store,
    periodType: row.periodType,
    expiresAt: row.expiresAt === null ? null : row.expiresAt.toISOString(),
    willRenew: row.willRenew,
  };
}
