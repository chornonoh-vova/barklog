import * as Notifications from "expo-notifications";

import { i18n } from "@/lib/i18n/instance";

/** iOS takes the hidden-preview placeholder from a category, so notifications
 * without a "Start Playing" action need one too. */
const CATEGORIES = ["release-day", "release-update"];

/** Called from the root layout at import time: until a handler is set, a
 * notification arriving in the open app shows a banner. */
export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  for (const category of CATEGORIES) {
    Notifications.setNotificationCategoryAsync(category, [], {
      previewPlaceholder: i18n.t("notifications.previewPlaceholder"),
    }).catch(() => {
      // Only the placeholder is lost; the next launch tries again.
    });
  }
}
