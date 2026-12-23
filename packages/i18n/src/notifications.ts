import type { AlertNotification, ReleaseDate } from "@repo/release-dates";
import { createInstance } from "i18next";

import de from "./locales/de/notifications.json" with { type: "json" };
import en from "./locales/en/notifications.json" with { type: "json" };
import es from "./locales/es/notifications.json" with { type: "json" };
import ru from "./locales/ru/notifications.json" with { type: "json" };
import uk from "./locales/uk/notifications.json" with { type: "json" };
import { formatLocale, LANGUAGES, type Language } from "./locales.js";
import { formatReleaseDate } from "./release-date.js";

export type NotificationCopy = typeof en;

/** Exported only from `@repo/i18n/notifications`, so the app's bundle never carries server copy. */
export const notifications: Record<Language, NotificationCopy> = { en, uk, ru, de, es };

const i18n = createInstance();

void i18n.init({
  resources: Object.fromEntries(
    LANGUAGES.map((language) => [language, { notifications: notifications[language] }]),
  ),
  defaultNS: "notifications",
  fallbackLng: "en",
  initAsync: false,
  interpolation: { escapeValue: false },
});

/** IGDB's "PC (Microsoft Windows)" reads better as "PC". */
function shortPlatformName(name: string): string {
  const parenthesis = name.lastIndexOf(" (");
  return parenthesis > 0 && name.endsWith(")") ? name.slice(0, parenthesis) : name;
}

/** `platforms` are the IGDB names to mention; empty for "Any platform". */
export function releaseAlertBody(
  {
    kind,
    date,
    platforms,
  }: { kind: AlertNotification; date: ReleaseDate; platforms: readonly string[] },
  language: Language,
): string {
  const variant = platforms.length === 0 ? "any" : "platforms";
  const key = kind === "dateUnconfirmed" && date.day === null ? "dateUnconfirmedNone" : kind;

  const body = i18n.t(`${variant}.${key}`, {
    lng: language,
    date: formatReleaseDate(date, language),
    platforms: new Intl.ListFormat(formatLocale(language), { type: "conjunction" }).format(
      platforms.map(shortPlatformName),
    ),
  });

  // Ukrainian and Russian dates end in an abbreviation with its own full stop.
  return body.replace(/\.\.$/, ".");
}
