import { render, screen } from "@testing-library/react-native";

import { statusSymbol } from "@/features/backlog/status";
import { ONBOARDING_COVERS, ONBOARDING_UPCOMING } from "@/features/onboarding/covers";
import { WidgetMock } from "@/features/onboarding/widget-mock";
import { nativeViews } from "@test/queries";

/** The mock is hidden from VoiceOver, so its text is only reachable this way. */
const hidden = { includeHiddenElements: true } as const;

describe("WidgetMock", () => {
  it("heads both backlog widgets like the real one: the Playing symbol and an uppercase title", async () => {
    await render(<WidgetMock covers={ONBOARDING_COVERS} upcoming={ONBOARDING_UPCOMING} />);

    expect(screen.getAllByText("PLAYING", hidden)).toHaveLength(2);
    const symbols = nativeViews("ViewManagerAdapter_SymbolModule").map((view) => view.props.name);
    expect(symbols.filter((name) => name === statusSymbol("playing"))).toHaveLength(2);
  });

  it("names the small widget's game and the medium widget's four", async () => {
    await render(<WidgetMock covers={ONBOARDING_COVERS} upcoming={ONBOARDING_UPCOMING} />);

    // The first game is on both widgets.
    expect(screen.getAllByText("Grand Theft Auto VI", hidden)).toHaveLength(2);
    for (const cover of ONBOARDING_COVERS.slice(1, 4)) {
      expect(screen.getByText(cover.name, hidden)).toBeOnTheScreen();
    }
    for (const cover of ONBOARDING_COVERS.slice(4)) {
      expect(screen.queryByText(cover.name, hidden)).not.toBeOnTheScreen();
    }
  });

  it("counts down to an upcoming game, worded like the real countdown widget", async () => {
    await render(<WidgetMock covers={ONBOARDING_COVERS} upcoming={ONBOARDING_UPCOMING} />);

    expect(screen.getByText(ONBOARDING_UPCOMING.name, hidden)).toBeOnTheScreen();
    expect(screen.getByText("100 days", hidden)).toBeOnTheScreen();
  });

  it("is decoration only, hidden from VoiceOver", async () => {
    await render(<WidgetMock covers={ONBOARDING_COVERS} upcoming={ONBOARDING_UPCOMING} />);

    expect(screen.root).toHaveProp("accessibilityElementsHidden", true);
    expect(screen.root).toHaveProp("importantForAccessibility", "no-hide-descendants");
  });
});
