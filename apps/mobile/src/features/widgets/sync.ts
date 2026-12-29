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

interface Queue {
  // Latest wins, one at a time: a push started on older data must not land after
  // one on newer data.
  pending: (() => Promise<void>) | null;
  running: boolean;
  /** The latest push's covers, downloaded or not. */
  covers: string[];
}

const newQueue = (): Queue => ({ pending: null, running: false, covers: [] });

const lastPushed = new Map<string, string>();
// One per account: a clear starts a new one, and a job left in an old one stops.
let queue = newQueue();

async function drain(own: Queue): Promise<void> {
  if (own.running) return;

  own.running = true;
  while (own.pending !== null) {
    const next = own.pending;
    own.pending = null;
    try {
      await next();
      // A job stopped by a clear may have downloaded covers after it.
      if (own !== queue) pruneCovers(queue.covers);
    } catch {
      // Best-effort: the widget keeps its last snapshot.
    }
  }
  own.running = false;
}

function schedule(job: () => Promise<void>): void {
  queue.pending = job;
  void drain(queue);
}

/** Every push reloads the widget, so an unchanged value is skipped. */
function pushOnce(target: string, value: unknown, push: () => void): void {
  const serialized = JSON.stringify(value) ?? "";
  if (serialized === lastPushed.get(target)) return;

  push();
  lastPushed.set(target, serialized);
}

function pushBacklogWidget(snapshot: WidgetSnapshot): void {
  pushOnce("backlog", snapshot, () => BacklogWidget.updateSnapshot(snapshot));
}

function pushCountdownWidget(
  timeline: WidgetTimelineEntry<CountdownSnapshot>[],
  options: WidgetConfigurationEnum[] | undefined,
): void {
  pushOnce("options", options, () =>
    CountdownWidget.setConfigurationParameterEnum("game", options),
  );
  pushOnce("countdown", timeline, () => CountdownWidget.updateTimeline(timeline));
}

export function pushBacklog({ items }: BacklogListResponse, today: CalendarDay): void {
  const own = queue;

  schedule(async () => {
    const shelfIds = shelfCoverIds(items);
    const countdownIds = countdownCoverIds(items, today);
    const ids = [...shelfIds, ...countdownIds];

    const mascot = await ensureMascot();
    if (own !== queue) return;
    own.covers = ids;

    // First, so its few covers do not wait for the countdown's many.
    const shelfCovers = await syncCovers(shelfIds);
    if (own !== queue) return;
    pushBacklogWidget(deriveSnapshot(items, shelfCovers, mascot));

    const countdownCovers = await syncCovers(countdownIds);
    if (own !== queue) return;
    pushCountdownWidget(
      countdownTimeline(items, countdownCovers, mascot, today),
      countdownOptions(items, today),
    );
    pruneCovers(ids);
  });
}

/** Sign-out or account switch: forget the last user's games entirely. */
export function clearWidget(): void {
  queue.pending = null;
  queue = newQueue();

  schedule(async () => {
    const mascot = await ensureMascot();
    pushBacklogWidget(signedOutSnapshot(mascot));
    pushCountdownWidget([{ date: new Date(), props: signedOutCountdown(mascot) }], undefined);
    // Last: a file that cannot be deleted must not keep the games on screen.
    clearCovers();
  });
}
