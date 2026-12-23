import { NOTIFICATION_CATEGORIES } from "@repo/contracts";
import * as Notifications from "expo-notifications";

import { i18n } from "@/lib/i18n/instance";

import { START_PLAYING_ACTION } from "./start-playing";

export async function configureNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  const categories: Record<string, Notifications.NotificationAction[]> = {
    [NOTIFICATION_CATEGORIES.releaseDay]: [
      {
        identifier: START_PLAYING_ACTION,
        buttonTitle: i18n.t("notifications.startPlaying"),
        options: { opensAppToForeground: true },
      },
    ],
    [NOTIFICATION_CATEGORIES.releaseUpdate]: [],
  };

  // One at a time: concurrent calls overwrite each other's category.
  for (const [category, actions] of Object.entries(categories)) {
    await Notifications.setNotificationCategoryAsync(category, actions, {
      // iOS takes the hidden-preview placeholder from the category.
      previewPlaceholder: i18n.t("notifications.previewPlaceholder"),
    }).catch(() => {
      // The placeholder and the action are lost; tapping still works.
    });
  }
}
