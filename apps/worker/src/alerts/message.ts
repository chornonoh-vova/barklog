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

/** IGDB's "PC (Microsoft Windows)" reads better as "PC". */
const shortPlatformName = (name: string) => name.replace(/\s*\([^)]*\)$/, "");

export function alertMessage(input: {
  userId: string;
  game: { id: number; name: string };
  kind: AlertNotification;
  date: ReleaseDate;
  /** Names to mention; empty for "Any platform". */
  platforms: readonly string[];
  device: { token: string; locale: string };
  minutesToMidnight: number;
}): ExpoPushMessage {
  const { userId, game, kind, date, device } = input;
  const interruptionLevel = INTERRUPTION[kind];
  const platforms = input.platforms.map(shortPlatformName);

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
    categoryId: kind === "releaseDay" ? "release-day" : "release-update",
    data: { url: `barklog://notification/game/${game.id}`, gameId: game.id, userId },
  };
}
