import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  SEARCH_LIMIT_DEFAULT,
  SEARCH_QUERY_MIN,
  EXPANSIONS_LIMIT_DEFAULT,
  SIMILAR_LIMIT_DEFAULT,
  type BacklogListResponse,
  type BacklogStatus,
  type BacklogUpsert,
  type GameDetailResponse,
  type GameFeed,
  type GameListResponse,
  type MeResponse,
  type ShareIdentifyResponse,
} from "@repo/contracts";
import { useMemo } from "react";
import { Alert } from "react-native";

import {
  createEntryWrites,
  type EntryWriteEffects,
  type EntryWrites,
} from "@/features/backlog/entry-writes";
import { openPaywall } from "@/features/paywall/open-paywall";
import { playDecisionHaptic, playHaptic } from "@/lib/haptics/play";

import type { Endpoints } from "./endpoints";
import { errorCopy } from "./error-copy";
import { keys } from "./keys";
import { useApi } from "./provider";

function alertOnMutationError(error: unknown): void {
  const { title, description } = errorCopy(error);
  Alert.alert(title, description);
}

/** The haptic and alert of a failed write, for a failure outside `createEntryWrites`. */
export function reportWriteError(error: unknown): void {
  playDecisionHaptic({ kind: "writeFailed" });
  alertOnMutationError(error);
}

/** The whole backlog: Home filters it on the device, so a filter switch
 * never fetches. */
export function useBacklog(): UseQueryResult<BacklogListResponse> {
  const api = useApi();

  return useQuery({ queryKey: keys.backlog.list(), queryFn: () => api.listBacklog() });
}

export function useGameFeed(
  feed: GameFeed,
  limit = SEARCH_LIMIT_DEFAULT,
): UseQueryResult<GameListResponse> {
  const api = useApi();

  return useQuery({
    queryKey: keys.games.feed(feed, limit),
    queryFn: () => api.gameFeed(feed, { limit }),
  });
}

export function useSearchGames(
  q: string,
  limit = SEARCH_LIMIT_DEFAULT,
): UseQueryResult<GameListResponse> {
  const api = useApi();

  return useQuery({
    queryKey: keys.games.search(q, limit, 0),
    queryFn: () => api.searchGames({ q, limit }),
    enabled: q.length >= SEARCH_QUERY_MIN,
    placeholderData: keepPreviousData,
  });
}

export const gameQuery = (api: Endpoints, id: number) =>
  queryOptions({ queryKey: keys.games.detail(id), queryFn: () => api.getGame(id) });

export function useGame(id: number): UseQueryResult<GameDetailResponse> {
  const api = useApi();

  return useQuery(gameQuery(api, id));
}

export function useSimilarGames(
  id: number,
  limit = SIMILAR_LIMIT_DEFAULT,
): UseQueryResult<GameListResponse> {
  const api = useApi();

  return useQuery({
    queryKey: keys.games.similar(id, limit),
    queryFn: () => api.similarGames(id, { limit }),
  });
}

export function useGameExpansions(
  id: number,
  limit = EXPANSIONS_LIMIT_DEFAULT,
): UseQueryResult<GameListResponse> {
  const api = useApi();

  return useQuery({
    queryKey: keys.games.expansions(id, limit),
    queryFn: () => api.gameExpansions(id, { limit }),
  });
}

export function useIdentifyShare(url: string | null): UseQueryResult<ShareIdentifyResponse> {
  const api = useApi();

  return useQuery({
    // `??` and `enabled` together: the key must be stable, and the query must
    // not run before a payload has resolved.
    queryKey: keys.games.identify(url ?? ""),
    queryFn: () => api.identifyShare({ url: url ?? "" }),
    enabled: url !== null,
    // The server's answer for a given video is immutable for the life of its
    // cache, and the `identify` rate limit is 10/min, so a refetch on focus
    // would spend a request to learn nothing.
    staleTime: Infinity,
  });
}

const ENTRY_WRITE_EFFECTS: EntryWriteEffects = {
  openPaywall,
  alertError: alertOnMutationError,
  playHaptic,
};

export function useEntryWrites(): EntryWrites {
  const queryClient = useQueryClient();
  const api = useApi();

  return useMemo(
    () => createEntryWrites(queryClient, api, ENTRY_WRITE_EFFECTS),
    [queryClient, api],
  );
}

/** Backlog entry writes for one game; see `createEntryWrites`. */
export function useBacklogEntry(gameId: number): {
  move: (status: BacklogStatus) => void;
  rate: (status: BacklogStatus, rating: number | null) => void;
  remove: () => void;
  setReleaseAlert: (releaseAlert: NonNullable<BacklogUpsert["releaseAlert"]>) => Promise<boolean>;
} {
  const writes = useEntryWrites();

  return useMemo(
    () => ({
      move: (status) => void writes.move(gameId, status),
      rate: (status, rating) => void writes.rate(gameId, status, rating),
      remove: () => void writes.remove(gameId),
      setReleaseAlert: (releaseAlert) => writes.setReleaseAlert(gameId, releaseAlert),
    }),
    [writes, gameId],
  );
}

export function useMe(): UseQueryResult<MeResponse> {
  const api = useApi();

  return useQuery({ queryKey: keys.me(), queryFn: () => api.getMe() });
}

export function useReleaseAlertTime(): {
  minutes: number | undefined;
  save: (minutes: number) => void;
} {
  const api = useApi();
  const queryClient = useQueryClient();
  const saved = useMe().data?.releaseAlertMinutes;
  const { mutate, isPending, variables } = useMutation({
    mutationFn: (releaseAlertMinutes: number) => api.updateSettings({ releaseAlertMinutes }),
    // Serializes quick changes.
    scope: { id: "release-alert-time" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.me() }),
    onError: reportWriteError,
  });

  return { minutes: isPending ? variables : saved, save: mutate };
}

/**
 * From the API, not `customerInfo`: the UI must agree with the enforcer.
 * `undefined` is "not known yet", and it stays that way for the life of a
 * screen if `/me` 4xxs — `query-client.ts` never retries those, so one 401
 * during a Clerk token refresh is enough. A gating decision must therefore
 * carry the unknown through rather than collapse it; see `wouldExceedSlots`.
 */
export function usePremium(): boolean | undefined {
  return useMe().data?.premium;
}

/** Display only — an unknown entitlement shows the free-tier hint, which is
 * wrong on screen but never refuses an action. Gating uses `usePremium`. */
export function useIsPremium(): boolean {
  return usePremium() ?? false;
}
