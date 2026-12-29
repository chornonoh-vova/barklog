import type { BacklogListItemWire } from "@repo/contracts";
import { formatReleaseDate } from "@repo/i18n";
import {
  addDays,
  alertReleaseDate,
  compareReleaseDates,
  isUpcoming,
  releaseDisplay,
  type CalendarDay,
  type ReleaseDate,
} from "@repo/release-dates";
import type { WidgetConfigurationEnum, WidgetTimelineEntry } from "expo-widgets";

import { currentLanguage, i18n } from "@/lib/i18n/instance";
import { localMidnight } from "@/lib/today";
import { unlessMalformed } from "@/lib/unless-malformed";

import { WIDGET_APP_URL, widgetGameUrl } from "./links";
import { coverFile, type CoverFiles } from "./snapshot";

export const COUNTDOWN_MAX_DAYS = 60;
const MIN_DAYS = 7;
// Every entry carries every game, and iOS refuses UserDefaults values from 4 MB.
const MAX_GAME_DAYS = 5000;
/** The app cannot see which game a widget has picked, so past ones stay for a while. */
const KEEP_PAST_DAYS = 30;

/** No `null` anywhere, as in `WidgetGame`. */
export interface CountdownGame {
  name: string;
  cover: string;
  url: string;
  released: boolean;
  label: string;
}

export interface CountdownSnapshot {
  message: string;
  appUrl: string;
  mascot: string;
  /** A key of `games`, or `""` when nothing is upcoming. */
  soonest: string;
  games: Record<string, CountdownGame>;
}

interface Dated {
  item: BacklogListItemWire;
  date: ReleaseDate;
}

function datedGames(items: BacklogListItemWire[]): Dated[] {
  return items
    .flatMap((item) => {
      const date = unlessMalformed(() =>
        alertReleaseDate(item.game, item.releaseAlert?.platforms ?? "any"),
      );
      return date === null ? [] : [{ item, date }];
    })
    .sort((a, b) => compareReleaseDates(a.date, b.date));
}

const upcomingOn = (date: ReleaseDate, today: CalendarDay) =>
  isUpcoming(releaseDisplay(date, today));

const upcomingGames = (items: BacklogListItemWire[], day: CalendarDay) =>
  datedGames(items).filter(({ date }) => upcomingOn(date, day));

const shownGames = (items: BacklogListItemWire[], today: CalendarDay) =>
  upcomingGames(items, addDays(today, -KEEP_PAST_DAYS));

const dateLabel = (date: ReleaseDate) => formatReleaseDate(date, currentLanguage());

function emptyCountdown(mascot: string, message: string): CountdownSnapshot {
  return { message, appUrl: WIDGET_APP_URL, mascot, soonest: "", games: {} };
}

/** One entry per local midnight on which something changes. */
export function countdownTimeline(
  items: BacklogListItemWire[],
  covers: CoverFiles,
  mascot: string,
  today: CalendarDay,
): WidgetTimelineEntry<CountdownSnapshot>[] {
  const empty = emptyCountdown(mascot, i18n.t("widget.countdown.pick"));
  const releaseDay = i18n.t("game.releaseDay");
  const released = i18n.t("widget.countdown.released");
  const dayLabels = new Map<number, string>();
  const daysLabel = (count: number) => {
    const label = dayLabels.get(count) ?? i18n.t("widget.countdown.days", { count });
    dayLabels.set(count, label);
    return label;
  };

  // Formatting is slow on Hermes, so what no day changes is built once.
  const shown = shownGames(items, today).map(({ item: { gameId, game }, date }) => ({
    id: String(gameId),
    date,
    game: {
      name: game.name,
      cover: coverFile(covers, game.coverImageId),
      url: widgetGameUrl(gameId),
      released: false,
      label: dateLabel(date),
    },
  }));
  const days = Math.min(
    COUNTDOWN_MAX_DAYS,
    Math.max(MIN_DAYS, Math.floor(MAX_GAME_DAYS / Math.max(shown.length, 1))),
  );

  const gameOn = (
    { date, game }: (typeof shown)[number],
    day: CalendarDay,
    isLast: boolean,
  ): CountdownGame => {
    const display = releaseDisplay(date, day);
    if (display.kind === "releaseDay") return { ...game, label: releaseDay };
    if (display.kind === "released") return { ...game, released: true, label: released };
    // The last entry stays until the app next runs, so it must not count days.
    if (display.kind !== "countdown" || isLast) return game;
    return { ...game, label: daysLabel(display.days) };
  };

  const entries: WidgetTimelineEntry<CountdownSnapshot>[] = [];
  let previous = "";

  for (let index = 0; index < days; index += 1) {
    const day = addDays(today, index);
    const props = {
      ...empty,
      soonest: shown.find(({ date }) => upcomingOn(date, day))?.id ?? "",
      games: Object.fromEntries(
        shown.map((entry) => [entry.id, gameOn(entry, day, index === days - 1)]),
      ),
    };

    const serialized = JSON.stringify(props);
    if (serialized !== previous) entries.push({ date: localMidnight(day), props });
    previous = serialized;
  }

  return entries;
}

export function signedOutCountdown(mascot: string): CountdownSnapshot {
  return emptyCountdown(mascot, i18n.t("widget.signedOut"));
}

export function countdownOptions(
  items: BacklogListItemWire[],
  today: CalendarDay,
): WidgetConfigurationEnum[] {
  const soonest = i18n.t("widget.countdown.soonest");

  return [
    { name: soonest, value: soonest },
    ...upcomingGames(items, today).map(({ item, date }) => ({
      name: item.game.name,
      value: String(item.gameId),
      subtitle: dateLabel(date),
    })),
  ];
}

export function countdownCoverIds(items: BacklogListItemWire[], today: CalendarDay): string[] {
  return shownGames(items, today).flatMap(({ item }) => item.game.coverImageId ?? []);
}
