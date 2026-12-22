import type { ReleaseAlert } from "@repo/contracts";
import * as Notifications from "expo-notifications";
import { Alert, Linking } from "react-native";

import { registerPushDevice } from "@/features/notifications/push-device";
import { useBacklogEntry } from "@/lib/api/hooks";
import { useApi } from "@/lib/api/provider";
import { i18n } from "@/lib/i18n/instance";

function alertNotificationsOff(): void {
  Alert.alert(i18n.t("releaseAlerts.deniedTitle"), i18n.t("releaseAlerts.deniedMessage"), [
    { text: i18n.t("common.cancel"), style: "cancel" },
    {
      text: i18n.t("releaseAlerts.openSettings"),
      isPreferred: true,
      onPress: () => void Linking.openSettings(),
    },
  ]);
}

export function useReleaseAlert(gameId: number): {
  /** `onAsked` runs once iOS has its permission answer, before the write. */
  turnOn: (platforms: ReleaseAlert["platforms"], onAsked: () => void) => Promise<void>;
  turnOff: () => void;
} {
  const api = useApi();
  const { setReleaseAlert } = useBacklogEntry(gameId);

  return {
    turnOn: async (platforms, onAsked) => {
      // Prompts only the first time; after that it answers with the current permission.
      const { granted } = await Notifications.requestPermissionsAsync();
      if (granted) void registerPushDevice(api);
      onAsked();

      const saved = await setReleaseAlert({ platforms });
      if (saved && !granted) alertNotificationsOff();
    },
    turnOff: () => void setReleaseAlert(false),
  };
}
