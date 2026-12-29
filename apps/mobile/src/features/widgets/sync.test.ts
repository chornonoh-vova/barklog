import type { BacklogListResponse } from "@repo/contracts";

import type * as CoversModule from "@/features/widgets/covers";
import type * as I18n from "@/lib/i18n/instance";
import type * as SyncModule from "@/features/widgets/sync";
import {
  countdownOptions,
  countdownTimeline,
  signedOutCountdown,
} from "@/features/widgets/countdown-snapshot";
import { deriveSnapshot, signedOutSnapshot } from "@/features/widgets/snapshot";
import { toCalendarDay } from "@repo/release-dates";
import { deferred } from "@test/deferred";
import { backlogItem, backlogList, gameSummary } from "@test/fixtures";

/** Module state (last push, queue) lives for the process, so each test loads fresh. */
type Sync = typeof SyncModule;
type Covers = jest.Mocked<typeof CoversModule>;
type Widget = { updateSnapshot: jest.Mock };
type Countdown = { updateTimeline: jest.Mock; setConfigurationParameterEnum: jest.Mock };

const TODAY = toCalendarDay("2027-06-05");

jest.mock("@/features/widgets/covers", () => ({
  syncCovers: jest.fn(async (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, `file:///covers/${id}.jpg`])),
  ),
  ensureMascot: jest.fn(async () => "file:///mascot.png"),
  pruneCovers: jest.fn(),
  clearCovers: jest.fn(),
}));

function load() {
  let loaded!: { sync: Sync; covers: Covers; widget: Widget; countdown: Countdown };
  jest.isolateModules(() => {
    // A fresh registry has its own i18n instance, not yet set up.
    jest.requireActual<typeof I18n>("@/lib/i18n/instance").initI18n("en");
    loaded = {
      sync: jest.requireActual<Sync>("@/features/widgets/sync"),
      covers: jest.requireMock<Covers>("@/features/widgets/covers"),
      widget: jest.requireActual<{ default: Widget }>("@/features/widgets/backlog-widget").default,
      countdown: jest.requireActual<{ default: Countdown }>("@/features/widgets/countdown-widget")
        .default,
    };
  });
  return loaded;
}

/** Lets the queue run every job it has. */
const drained = () => new Promise((resolve) => setTimeout(resolve, 0));

const backlog = (...ids: number[]): BacklogListResponse =>
  backlogList(...ids.map((id) => backlogItem(id, "playing")));

const covers = (ids: number[]) =>
  Object.fromEntries(ids.map((id) => [`cover${id}`, `file:///covers/cover${id}.jpg`]));

describe("pushBacklog", () => {
  it("pushes the backlog with its covers and mascot, then prunes old covers", async () => {
    const { sync, covers: files, widget } = load();

    sync.pushBacklog(backlog(1, 2), TODAY);
    await drained();

    expect(files.syncCovers).toHaveBeenCalledWith(["cover1", "cover2"]);
    expect(widget.updateSnapshot).toHaveBeenCalledWith(
      deriveSnapshot(backlog(1, 2).items, covers([1, 2]), "file:///mascot.png"),
    );
    expect(files.pruneCovers).toHaveBeenCalledWith(["cover1", "cover2"]);
    // Pruned only after the new snapshot no longer needs the old files.
    expect(widget.updateSnapshot.mock.invocationCallOrder[0]).toBeLessThan(
      files.pruneCovers.mock.invocationCallOrder[0]!,
    );
  });

  it("skips a push identical to the last one", async () => {
    const { sync, widget } = load();

    sync.pushBacklog(backlog(1), TODAY);
    await drained();
    sync.pushBacklog(backlog(1), TODAY);
    await drained();

    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
  });

  it("runs one push at a time and keeps only the latest waiting one", async () => {
    const { sync, covers: files, widget } = load();
    let finishFirst!: () => void;
    files.syncCovers.mockImplementationOnce(
      (ids) =>
        new Promise((resolve) => {
          finishFirst = () => resolve(Object.fromEntries(ids.map((id) => [id, ""])));
        }),
    );

    sync.pushBacklog(backlog(1), TODAY);
    sync.pushBacklog(backlog(2), TODAY);
    sync.pushBacklog(backlog(3), TODAY);
    await drained();
    expect(widget.updateSnapshot).not.toHaveBeenCalled();

    finishFirst();
    await drained();

    const pushed = widget.updateSnapshot.mock.calls.map(
      ([snapshot]) => snapshot.sections.playing.games[0].id,
    );
    expect(pushed).toEqual([1, 3]);
    expect(files.syncCovers).not.toHaveBeenCalledWith(["cover2"]);
  });

  it("keeps the widget's last snapshot when a push fails, and recovers on the next", async () => {
    const { sync, covers: files, widget } = load();
    files.syncCovers.mockRejectedValueOnce(new Error("disk full"));

    sync.pushBacklog(backlog(1), TODAY);
    await drained();
    expect(widget.updateSnapshot).not.toHaveBeenCalled();

    sync.pushBacklog(backlog(1), TODAY);
    await drained();
    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
  });
});

describe("clearWidget", () => {
  it("forgets the last user's games and covers", async () => {
    const { sync, covers: files, widget } = load();
    sync.pushBacklog(backlog(1), TODAY);
    await drained();

    sync.clearWidget();
    await drained();

    expect(files.clearCovers).toHaveBeenCalledTimes(1);
    expect(widget.updateSnapshot).toHaveBeenLastCalledWith(signedOutSnapshot("file:///mascot.png"));
  });

  it("hides the games even when their covers cannot be deleted", async () => {
    const { sync, covers: files, widget } = load();
    files.clearCovers.mockImplementationOnce(() => {
      throw new Error("file in use");
    });

    sync.clearWidget();
    await drained();

    expect(widget.updateSnapshot).toHaveBeenCalledWith(signedOutSnapshot("file:///mascot.png"));
  });

  it("lets the same backlog push again after a sign-out", async () => {
    const { sync, widget } = load();

    sync.pushBacklog(backlog(1), TODAY);
    await drained();
    sync.clearWidget();
    await drained();
    sync.pushBacklog(backlog(1), TODAY);
    await drained();

    expect(widget.updateSnapshot).toHaveBeenCalledTimes(3);
  });
});

describe("a sign-out while covers are downloading", () => {
  const signedOut = signedOutSnapshot("file:///mascot.png");
  const shownGames = ({ updateSnapshot }: Widget) =>
    updateSnapshot.mock.calls.map(([snapshot]) => snapshot.sections?.playing?.games[0]?.id);

  /** Account 1's push, held in its first cover download. */
  async function heldPush() {
    const loaded = load();
    const download = deferred<Record<string, string>>();
    loaded.covers.syncCovers.mockReturnValueOnce(download.promise);
    loaded.sync.pushBacklog(backlog(1), TODAY);
    await drained();
    return { ...loaded, finish: () => download.resolve({}) };
  }

  it("shows the signed-out widgets at once and publishes nothing more of the old account", async () => {
    const { sync, widget, countdown, finish } = await heldPush();

    sync.clearWidget();
    await drained();
    expect(widget.updateSnapshot.mock.calls).toEqual([[signedOut]]);
    expect(countdown.updateTimeline).toHaveBeenCalledTimes(1);

    finish();
    await drained();
    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
    expect(countdown.updateTimeline).toHaveBeenCalledTimes(1);
  });

  it("drops a push that was still waiting", async () => {
    const { sync, widget, finish } = await heldPush();

    sync.pushBacklog(backlog(2), TODAY);
    sync.clearWidget();
    finish();
    await drained();

    expect(widget.updateSnapshot.mock.calls).toEqual([[signedOut]]);
  });

  it("clears before the next account's push, which does not wait for the old one", async () => {
    const { sync, widget } = await heldPush();

    sync.clearWidget();
    sync.pushBacklog(backlog(2), TODAY);
    await drained();

    expect(widget.updateSnapshot).toHaveBeenNthCalledWith(1, signedOut);
    expect(shownGames(widget)).toEqual([undefined, 2]);
  });

  it("deletes covers that land late, but none of the next account's", async () => {
    const { sync, covers: files, finish } = await heldPush();
    sync.clearWidget();
    sync.pushBacklog(backlog(2), TODAY);
    await drained();
    files.pruneCovers.mockClear();

    finish();
    await drained();

    expect(files.pruneCovers).toHaveBeenCalledTimes(1);
    expect(files.pruneCovers).toHaveBeenCalledWith(["cover2"]);
  });

  it("deletes every late cover when nobody has signed in", async () => {
    const { sync, covers: files, finish } = await heldPush();
    sync.clearWidget();
    finish();
    await drained();

    expect(files.pruneCovers.mock.calls).toEqual([[[]]]);
  });
});

describe("the countdown widget", () => {
  const upcoming = (id: number) =>
    backlogItem(id, "waiting", {
      game: {
        ...gameSummary({ id, firstReleaseDate: "2027-06-20T00:00:00.000Z" }),
        platformReleases: [],
      },
    });
  // Five waiting games: the last is on no shelf of the backlog widget.
  const data = backlogList(...[1, 2, 3, 4, 5].map(upcoming));

  it("gets its timeline, its picker options and the covers it alone needs", async () => {
    const { sync, covers: files, countdown } = load();

    sync.pushBacklog(data, TODAY);
    await drained();

    expect(countdown.updateTimeline).toHaveBeenCalledWith(
      countdownTimeline(data.items, covers([1, 2, 3, 4, 5]), "file:///mascot.png", TODAY),
    );
    expect(countdown.setConfigurationParameterEnum).toHaveBeenCalledWith(
      "game",
      countdownOptions(data.items, TODAY),
    );
    const kept = files.pruneCovers.mock.calls[0]![0];
    expect([...new Set(kept)].sort()).toEqual(["cover1", "cover2", "cover3", "cover4", "cover5"]);
  });

  it("is pushed again on a new day, but not for the same data on the same day", async () => {
    const { sync, widget, countdown } = load();

    sync.pushBacklog(data, TODAY);
    await drained();
    sync.pushBacklog(data, TODAY);
    await drained();
    expect(countdown.updateTimeline).toHaveBeenCalledTimes(1);

    sync.pushBacklog(data, toCalendarDay("2027-06-06"));
    await drained();
    expect(countdown.updateTimeline).toHaveBeenCalledTimes(2);
    expect(countdown.setConfigurationParameterEnum).toHaveBeenCalledTimes(1);
    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
  });

  it("forgets the last user's games and options", async () => {
    const { sync, countdown } = load();
    sync.pushBacklog(data, TODAY);
    await drained();

    sync.clearWidget();
    await drained();

    const [entries] = countdown.updateTimeline.mock.lastCall!;
    expect(entries.map((entry: { props: unknown }) => entry.props)).toEqual([
      signedOutCountdown("file:///mascot.png"),
    ]);
    expect(countdown.setConfigurationParameterEnum).toHaveBeenLastCalledWith("game", undefined);
  });
});
