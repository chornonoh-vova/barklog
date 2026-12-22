import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

import type { Endpoints } from "@/lib/api/endpoints";
import { currentLanguage } from "@/lib/i18n/instance";

/** Kept on disk so sign-out can name the token without asking Expo's server for it. */
const TOKEN_KEY = "barklog.push.token";

/** Sign-out waits this long at most, so being offline cannot hold it up. */
const UNREGISTER_TIMEOUT_MS = 3_000;

// One at a time, so an account switch registers last and sign-out removes last.
let queue: Promise<void> = Promise.resolve();
// Sign-out moves this on, which stops registrations that have not been sent yet.
let generation = 0;

function enqueue(job: () => Promise<void>): Promise<void> {
  // Best effort: the next app start registers again.
  queue = queue.then(job).catch(() => undefined);
  return queue;
}

/** Never asks for permission: without it, there is nothing to register. */
export function registerPushDevice(api: Pick<Endpoints, "registerPushDevice">): Promise<void> {
  const started = generation;

  return enqueue(async () => {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted || started !== generation) return;

    const { data: token } = await Notifications.getExpoPushTokenAsync();
    if (started !== generation) return;

    // Saved first: a request that fails here may still have reached the server.
    await AsyncStorage.setItem(TOKEN_KEY, token);
    await api.registerPushDevice({
      token,
      locale: currentLanguage(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });
}

/** Call before the session ends: the request needs it. Never rejects. */
export async function unregisterPushDevice(
  api: Pick<Endpoints, "unregisterPushDevice">,
): Promise<void> {
  generation += 1;

  const removed = enqueue(async () => {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token === null) return;

    await api.unregisterPushDevice(token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, UNREGISTER_TIMEOUT_MS);
  });
  await Promise.race([removed, timeout]);
  clearTimeout(timer);
}
