import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";

import { useOnForeground } from "@/lib/use-on-foreground";

async function isDenied(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === Notifications.PermissionStatus.DENIED;
}

export function useNotificationsDenied(): boolean {
  const [denied, setDenied] = useState(false);

  useEffect(() => void isDenied().then(setDenied), []);
  useOnForeground(() => void isDenied().then(setDenied));

  return denied;
}
