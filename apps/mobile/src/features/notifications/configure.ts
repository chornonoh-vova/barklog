import * as Notifications from "expo-notifications";

import { i18n } from "@/lib/i18n/instance";

import { START_PLAYING_ACTION } from "./start-playing";

// iOS takes the hidden-preview placeholder from the category.
const RELEASE_DAY = "release-day";
const CATEGORIES = [RELEASE_DAY, "release-update"];

export async function configureNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  const startPlaying: Notifications.NotificationAction = {
    identifier: START_PLAYING_ACTION,
    buttonTitle: i18n.t("notifications.startPlaying"),
    options: { opensAppToForeground: true },
  };

  // One at a time: concurrent calls overwrite each other's category.
  for (const category of CATEGORIES) {
    await Notifications.setNotificationCategoryAsync(
      category,
      category === RELEASE_DAY ? [startPlaying] : [],
      {
        previewPlaceholder: i18n.t("notifications.previewPlaceholder"),
      },
    ).catch(() => {
      // The placeholder and the action are lost; tapping still works.
    });
  }
}
