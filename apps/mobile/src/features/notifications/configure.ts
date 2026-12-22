import * as Notifications from "expo-notifications";

import { i18n } from "@/lib/i18n/instance";

// iOS takes the hidden-preview placeholder from the category.
const CATEGORIES = ["release-day", "release-update"];

export async function configureNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  // One at a time: concurrent calls overwrite each other's category.
  for (const category of CATEGORIES) {
    await Notifications.setNotificationCategoryAsync(category, [], {
      previewPlaceholder: i18n.t("notifications.previewPlaceholder"),
    }).catch(() => {
      // Only the placeholder is lost.
    });
  }
}
