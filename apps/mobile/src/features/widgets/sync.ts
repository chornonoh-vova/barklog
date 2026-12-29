import type { BacklogListResponse } from "@repo/contracts";
import type { CalendarDay } from "@repo/release-dates";
import type { WidgetConfigurationEnum, WidgetTimelineEntry } from "expo-widgets";

import BacklogWidget from "./backlog-widget";
import {
  countdownCoverIds,
  countdownOptions,
  countdownTimeline,
  signedOutCountdown,
  type CountdownSnapshot,
} from "./countdown-snapshot";
import CountdownWidget from "./countdown-widget";
import { clearCovers, ensureMascot, pruneCovers, syncCovers } from "./covers";
import { deriveSnapshot, shelfCoverIds, signedOutSnapshot, type WidgetSnapshot } from "./snapshot";

const lastPushed = new Map<string, string>();
// Latest wins, one at a time: a push started on older data must not land after
// one on newer data.
let pending: (() => Promise<void>) | null = null;
let running = false;

async function drain(): Promise<void> {
  if (running) return;

  running = true;
  while (pending !== null) {
    const next = pending;
    pending = null;
    try {
      await next();
    } catch {
      // Best-effort: the widget keeps its last snapshot.
    }
  }
  running = false;
}

function schedule(job: () => Promise<void>): void {
  pending = job;
  void drain();
}

/** Every push reloads the widget, so an unchanged value is skipped. */
function pushOnce<T>(target: string, value: T, push: (value: T) => void): void {
  const serialized = JSON.stringify(value) ?? "";
  if (serialized === lastPushed.get(target)) return;

  push(value);
  lastPushed.set(target, serialized);
}

function pushBacklogWidget(snapshot: WidgetSnapshot): void {
  pushOnce("backlog", snapshot, (value) => BacklogWidget.updateSnapshot(value));
}

function pushCountdownWidget(
  timeline: WidgetTimelineEntry<CountdownSnapshot>[],
  options: WidgetConfigurationEnum[] | undefined,
): void {
  pushOnce("countdown options", options, (value) =>
    CountdownWidget.setConfigurationParameterEnum("game", value),
  );
  pushOnce("countdown", timeline, (value) => CountdownWidget.updateTimeline(value));
}

export function pushBacklog(data: BacklogListResponse, today: CalendarDay): void {
  schedule(async () => {
    const { items } = data;
    const ids = [...new Set([...shelfCoverIds(items), ...countdownCoverIds(items, today)])];
    const [covers, mascot] = await Promise.all([syncCovers(ids), ensureMascot()]);
    pushBacklogWidget(deriveSnapshot(items, covers, mascot));
    pushCountdownWidget(
      countdownTimeline(items, covers, mascot, today),
      countdownOptions(items, today),
    );
    pruneCovers(ids);
  });
}

/** Sign-out or account switch: forget the last user's games entirely. */
export function clearWidget(): void {
  schedule(async () => {
    clearCovers();
    const mascot = await ensureMascot();
    pushBacklogWidget(signedOutSnapshot(mascot));
    pushCountdownWidget([{ date: new Date(), props: signedOutCountdown(mascot) }], undefined);
  });
}
