import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

export function useNotificationsDenied(): boolean {
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    const read = () =>
      void Notifications.getPermissionsAsync().then(({ status }) =>
        setDenied(status === Notifications.PermissionStatus.DENIED),
      );
    read();
    // Permission changes in Settings, outside the app.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") read();
    });
    return () => subscription.remove();
  }, []);

  return denied;
}
