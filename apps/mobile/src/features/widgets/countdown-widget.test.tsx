import appConfig from "../../../app.json";
import RegisteredWidget from "@/features/widgets/countdown-widget";
import { SOONEST, type CountdownSnapshot } from "@/features/widgets/countdown-snapshot";

const CountdownWidget = RegisteredWidget as unknown as {
  name: string;
  initial: CountdownSnapshot;
};

const widgets = appConfig.expo.plugins.flatMap((plugin) =>
  Array.isArray(plugin) && plugin[0] === "expo-widgets"
    ? (plugin[1] as { widgets: { name: string; ios: object }[] }).widgets
    : [],
);

// Only the registration is testable here, as for the backlog widget.
describe("CountdownWidget", () => {
  it("registers under a name the widget extension knows, defaulting to the soonest game", () => {
    expect(widgets.find(({ name }) => name === CountdownWidget.name)).toMatchObject({
      ios: { configuration: { parameters: { game: { dynamic: true, default: SOONEST } } } },
    });
  });

  it("starts with no games, asking the user to open the app", () => {
    expect(CountdownWidget.initial).toMatchObject({
      message: "Open Barklog to see your backlog.",
      appUrl: "barklog://widget/home",
      games: {},
    });
  });
});
