import { useAuth } from "@clerk/expo";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";

import { keys } from "@/lib/api/keys";
import { useApi } from "@/lib/api/provider";
import { HOME_ROUTE } from "@/lib/app-link";

import { notificationRoute } from "./links";
import { registerPushDevice } from "./push-device";
import { START_PLAYING_ACTION, useStartPlaying } from "./start-playing";

function refetch(queryClient: QueryClient, { request }: Notifications.Notification): void {
  const gameId = request.content.data?.gameId;

  void queryClient.invalidateQueries({ queryKey: keys.backlog.all });
  if (typeof gameId === "number") {
    void queryClient.invalidateQueries({ queryKey: keys.games.detail(gameId) });
  }
}

/** Inside the auth gate, so a launch tap waits for sign-in. */
export function NotificationSync() {
  const { userId } = useAuth({ treatPendingAsSignedOut: false });
  const api = useApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const startPlaying = useStartPlaying();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (typeof userId === "string") void registerPushDevice(api);
  }, [api, userId]);

  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener((notification) =>
      refetch(queryClient, notification),
    );
    return () => subscription.remove();
  }, [queryClient]);

  useEffect(() => {
    if (!response) return;

    const action = response.actionIdentifier;
    if (action !== Notifications.DEFAULT_ACTION_IDENTIFIER && action !== START_PLAYING_ACTION) {
      return;
    }

    const { data } = response.notification.request.content;
    Notifications.clearLastNotificationResponse();
    refetch(queryClient, response.notification);
    if (action === START_PLAYING_ACTION) void startPlaying(data);

    // Not `Linking.openURL`: every app variant claims `barklog://`, so iOS
    // could open a different one.
    const route = notificationRoute(data?.url);
    if (route === null) return;

    // Over an open modal, `navigate` alone would stack a second set of tabs.
    if (router.canDismiss()) router.dismissTo(HOME_ROUTE);
    router.navigate(route, { withAnchor: true });
  }, [response, queryClient, router, startPlaying]);

  return null;
}
