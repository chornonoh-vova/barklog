import type { BacklogStatus } from "@repo/contracts";
import { render, screen, userEvent, within } from "@testing-library/react-native";

import type { AlertState } from "@/features/release-alerts/alert-state";
import { BacklogRowMenu } from "@/features/backlog/backlog-row-menu";

async function renderMenu(status: BacklogStatus = "playing", alert: AlertState = null) {
  const handlers = {
    onStatus: jest.fn(),
    onEditAlert: jest.fn(),
    onTurnOffAlert: jest.fn(),
    onShare: jest.fn(),
    onRemove: jest.fn(),
  };
  await render(<BacklogRowMenu name="Hades" status={status} alert={alert} {...handlers} />);
  return handlers;
}

describe("BacklogRowMenu", () => {
  it("is a menu named for its game, so VoiceOver tells one row's … from another's", async () => {
    await renderMenu();

    expect(screen.getByRole("menu", { name: "More, Hades" })).toBeOnTheScreen();
  });

  it("offers every status under Status, with the game's own selected", async () => {
    await renderMenu("completed");

    const statusMenu = screen.getByRole("menu", { name: "Status" });
    for (const name of ["Playing", "Waiting", "Completed", "Abandoned"]) {
      expect(within(statusMenu).getByRole("radio", { name })).toBeOnTheScreen();
    }
    expect(within(statusMenu).getByRole("radio", { name: "Completed" })).toBeSelected();
    expect(within(statusMenu).getByRole("radio", { name: "Playing" })).not.toBeSelected();
  });

  it("reports the status picked", async () => {
    const { onStatus } = await renderMenu("waiting");

    await userEvent.setup().press(screen.getByRole("radio", { name: "Abandoned" }));

    expect(onStatus).toHaveBeenCalledWith("abandoned");
  });

  it("shares the game", async () => {
    const { onShare, onRemove } = await renderMenu();

    await userEvent.setup().press(screen.getByRole("button", { name: "Share" }));

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("offers removal as a destructive action", async () => {
    const { onRemove, onShare } = await renderMenu();

    const remove = screen.getByRole("button", { name: "Remove from Backlog…" });
    expect(remove).toHaveProp("accessibilityHint", "destructive");

    await userEvent.setup().press(remove);

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onShare).not.toHaveBeenCalled();
  });

  const TURN_ON = "Turn On Release Alert…";
  const EDIT = "Edit Release Alert…";
  const TURN_OFF = "Turn Off Release Alert";

  it.each<[string, AlertState, string[]]>([
    ["nothing for a released game", null, []],
    ["turning on", { on: false, editable: true }, [TURN_ON]],
    ["editing and turning off", { on: true, editable: true }, [EDIT, TURN_OFF]],
    ["only turning off once the date has lapsed", { on: true, editable: false }, [TURN_OFF]],
  ])("offers %s", async (_name, alert, offered) => {
    await renderMenu("waiting", alert);

    for (const name of [TURN_ON, EDIT, TURN_OFF]) {
      expect(screen.queryAllByRole("button", { name })).toHaveLength(
        offered.includes(name) ? 1 : 0,
      );
    }
  });

  it("reports an edit and a turn-off", async () => {
    const { onEditAlert, onTurnOffAlert } = await renderMenu("waiting", {
      on: true,
      editable: true,
    });
    const user = userEvent.setup();

    await user.press(screen.getByRole("button", { name: EDIT }));
    expect(onEditAlert).toHaveBeenCalledTimes(1);
    expect(onTurnOffAlert).not.toHaveBeenCalled();

    await user.press(screen.getByRole("button", { name: TURN_OFF }));
    expect(onTurnOffAlert).toHaveBeenCalledTimes(1);
  });
});
