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

/** What a notification announces has already changed on the server. */
function refetch(queryClient: QueryClient, { request }: Notifications.Notification): void {
  const gameId = request.content.data?.gameId;

  void queryClient.invalidateQueries({ queryKey: keys.backlog.all });
  if (typeof gameId === "number") {
    void queryClient.invalidateQueries({ queryKey: keys.games.detail(gameId) });
  }
}

/** Mounted inside the auth gate, so a tap that launches the app waits for sign-in. */
export function NotificationSync() {
  const { userId } = useAuth({ treatPendingAsSignedOut: false });
  const api = useApi();
  const queryClient = useQueryClient();
  const router = useRouter();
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
    if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    Notifications.clearLastNotificationResponse();
    refetch(queryClient, response.notification);

    // Not `Linking.openURL`: every app variant claims `barklog://`, so iOS
    // could open a different one.
    const route = notificationRoute(response.notification.request.content.data?.url);
    if (route === null) return;

    // Over an open modal, `navigate` alone would stack a second set of tabs.
    if (router.canDismiss()) router.dismissTo(HOME_ROUTE);
    router.navigate(route, { withAnchor: true });
  }, [response, queryClient, router]);

  return null;
}
