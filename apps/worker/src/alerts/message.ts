import { NOTIFICATION_CATEGORIES, type NotificationData } from "@repo/contracts";
import { isLanguage } from "@repo/i18n";
import { releaseAlertBody } from "@repo/i18n/notifications";
import type { AlertNotification, ReleaseDate } from "@repo/release-dates";
import type { ExpoPushMessage } from "expo-server-sdk";

const INTERRUPTION = {
  announced: "active",
  delayed: "passive",
  movedUp: "passive",
  dateUnconfirmed: "passive",
  releaseDay: "active",
} as const satisfies Record<AlertNotification, ExpoPushMessage["interruptionLevel"]>;

export type DeviceMessage = ExpoPushMessage & { to: string };

export function alertMessage(input: {
  userId: string;
  game: { id: number; name: string };
  kind: AlertNotification;
  date: ReleaseDate;
  /** Names to mention; empty for "Any platform". */
  platforms: readonly string[];
  device: { token: string; locale: string };
  minutesToMidnight: number;
}): DeviceMessage {
  const { userId, game, kind, date, platforms, device } = input;
  const interruptionLevel = INTERRUPTION[kind];

  return {
    to: device.token,
    title: game.name,
    body: releaseAlertBody(
      { kind, date, platforms },
      isLanguage(device.locale) ? device.locale : "en",
    ),
    interruptionLevel,
    ...(interruptionLevel === "active" && { sound: "default" }),
    // A phone that was off must not say "release day" the day after.
    ...(kind === "releaseDay" && { ttl: input.minutesToMidnight * 60 }),
    threadId: "release-alerts",
    categoryId: NOTIFICATION_CATEGORIES[kind === "releaseDay" ? "releaseDay" : "releaseUpdate"],
    data: {
      url: `barklog://notification/game/${game.id}`,
      gameId: game.id,
      userId,
    } satisfies NotificationData,
  };
}
