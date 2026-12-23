import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { reportWriteError, useEntryWrites } from "@/lib/api/hooks";
import { keys } from "@/lib/api/keys";
import { useApi } from "@/lib/api/provider";

export const START_PLAYING_ACTION = "start-playing";

/** Moves the game a notification is about from Waiting to Playing. */
export function useStartPlaying(): (data: Record<string, unknown> | undefined) => Promise<void> {
  const { userId } = useAuth({ treatPendingAsSignedOut: false });
  const api = useApi();
  const queryClient = useQueryClient();
  const { move } = useEntryWrites();

  return useCallback(
    async (data) => {
      const gameId = data?.gameId;
      // A notification can outlive the session of the account it was sent to.
      if (typeof gameId !== "number" || typeof userId !== "string" || data?.userId !== userId) {
        return;
      }

      try {
        // Through the cache, so the slot check in `move` sees the same entry.
        const game = await queryClient.fetchQuery({
          queryKey: keys.games.detail(gameId),
          queryFn: () => api.getGame(gameId),
          staleTime: 0,
        });
        if (game.backlogEntry?.status !== "waiting") return;
      } catch (error) {
        reportWriteError(error);
        return;
      }

      await move(gameId, "playing");
    },
    [api, queryClient, move, userId],
  );
}
