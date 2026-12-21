import type { BacklogStatus } from "./backlog.js";
import type { DatePrecision } from "./games.js";
import type { PeriodType, SubscriptionStore } from "./subscription.js";

export interface NamedRef {
  id: number;
  name: string;
  slug: string;
}

export interface PlatformRef extends NamedRef {
  abbreviation: string | null;
}

export interface GameSummaryWire {
  id: number;
  name: string;
  slug: string;
  coverImageId: string | null;
  firstReleaseDate: string | null;
  /** `null` is unclassified; optional for older servers. Interpret via `@repo/release-dates`. */
  releaseDatePrecision?: DatePrecision | null;
  totalRating: number | null;
  totalRatingCount: number;
}

/** A game's release on one platform; interpret via `@repo/release-dates`. */
export interface PlatformReleaseWire {
  platform: PlatformRef;
  /** `null` when the platform is not dated yet (precision `none`). */
  date: string | null;
  precision: DatePrecision;
}

export interface GameDetailWire extends GameSummaryWire {
  summary: string | null;
  gameType: { id: number; name: string } | null;
  parentGame: { id: number; name: string } | null;
  screenshots: string[];
  genres: NamedRef[];
  platforms: PlatformRef[];
  developers: NamedRef[];
  publishers: NamedRef[];
  /** Optional for older servers. */
  platformReleases?: PlatformReleaseWire[];
}

export interface BacklogEntryWire {
  gameId: number;
  status: BacklogStatus;
  rating: number | null;
  addedAt: string;
  updatedAt: string;
}

export interface BacklogGameWire extends GameSummaryWire {
  /** Optional for older servers. */
  platformReleases?: PlatformReleaseWire[];
}

export interface BacklogListItemWire extends BacklogEntryWire {
  game: BacklogGameWire;
}

export interface GameListResponse {
  items: GameSummaryWire[];
}

export interface GameDetailResponse extends GameDetailWire {
  backlogEntry: BacklogEntryWire | null;
}

export interface BacklogListResponse {
  items: BacklogListItemWire[];
}

/**
 * Stable, machine-readable reasons a client can look up in its own copy. The
 * `title` and `detail` beside them stay English and stay sent, for builds that
 * predate the code.
 */
export const PROBLEM_CODES = [
  "unauthorized",
  "game_not_found",
  "backlog_entry_not_found",
  "backlog_cap_reached",
  "share_invalid_url",
  "share_source_gone",
  "share_source_blocked",
  "share_source_unreadable",
  "share_fetch_failed",
] as const;

export type ProblemCode = (typeof PROBLEM_CODES)[number];

export interface ProblemDocument {
  type: string;
  title: string;
  status: number;
  code?: ProblemCode;
  detail?: string;
  /** `backlog_cap_reached`: how many games to finish to free one spot. */
  toFree?: number;
  instance?: string;
  traceId?: string;
  errors?: { field: string; message: string }[];
}

export interface EntitlementWire {
  productId: string;
  store: SubscriptionStore;
  periodType: PeriodType;
  expiresAt: string | null;
  willRenew: boolean;
}

export interface MeResponse {
  premium: boolean;
  entitlement: EntitlementWire | null;
  /** Minutes after local midnight; only `GET /me` sends it, optional for older servers. */
  releaseAlertMinutes?: number;
}
