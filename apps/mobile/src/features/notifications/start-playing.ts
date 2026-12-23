import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { gameQuery, reportWriteError, useEntryWrites } from "@/lib/api/hooks";
import { useApi } from "@/lib/api/provider";

import type { ReceivedData } from "./data";

export const START_PLAYING_ACTION = "start-playing";

/** Moves the game a notification is about from Waiting to Playing. */
export function useStartPlaying(): (data: ReceivedData) => Promise<void> {
  const { userId } = useAuth({ treatPendingAsSignedOut: false });
  const api = useApi();
  const queryClient = useQueryClient();
  const { move } = useEntryWrites();

  return useCallback(
    async ({ gameId, userId: sentTo }) => {
      // A notification can outlive the session of the account it was sent to.
      if (typeof gameId !== "number" || typeof userId !== "string" || sentTo !== userId) {
        return;
      }

      try {
        // Through the cache, so the slot check in `move` sees the same entry.
        const game = await queryClient.fetchQuery({ ...gameQuery(api, gameId), staleTime: 0 });
        if (game.backlogEntry?.status === "waiting") await move(gameId, "playing");
      } catch (error) {
        reportWriteError(error);
      }
    },
    [api, queryClient, move, userId],
  );
}
