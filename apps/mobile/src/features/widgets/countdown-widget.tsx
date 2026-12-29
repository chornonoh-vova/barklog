import { HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  aspectRatio,
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  padding,
  resizable,
  widgetAccentedRenderingMode,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { CountdownSnapshot } from "./countdown-snapshot";

type Configuration = { game: string };

/** Runs in the widget's own runtime, like `BacklogWidgetView`: no imports, no
 * module-scope values, no hooks. */
const CountdownWidgetView = (
  props: CountdownSnapshot,
  environment: WidgetEnvironment<Configuration>,
) => {
  "widget";

  // A large number, not Infinity, which does not survive JSON to native.
  const FILL = 1000;
  const root = [
    padding({ all: 12 }),
    frame({ maxWidth: FILL, maxHeight: FILL, alignment: "leading" }),
    containerBackground(environment.colorScheme === "dark" ? "#1C1C1E" : "#FFFFFF", "widget"),
  ];
  const secondary = foregroundStyle({ type: "hierarchical", style: "secondary" });
  const accented =
    environment.widgetRenderingMode === "accented"
      ? [widgetAccentedRenderingMode("accentedDesaturated")]
      : [];

  // Anything but a game id is the default, in whatever language it was saved.
  const picked = environment.configuration?.game ?? "";
  const game = props.games[Number(picked) > 0 ? picked : props.soonest];

  // Clipped before framing: a larger frame would leave the corners square.
  const artwork = [
    aspectRatio({ ratio: 3 / 4, contentMode: "fit" }),
    clipShape("roundedRectangle", 8),
    frame({ maxWidth: 76, alignment: "leading" }),
    layoutPriority(1),
  ];

  const emptyArtwork = (
    <ZStack modifiers={artwork}>
      <RoundedRectangle
        cornerRadius={8}
        modifiers={[foregroundStyle({ type: "hierarchical", style: "quaternary" })]}
      />
      <Image systemName="gamecontroller" modifiers={[secondary]} />
    </ZStack>
  );

  if (game === undefined) {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[...root, widgetURL(props.appUrl)]}>
        {/* Without a mascot this doubles as the system's placeholder, so it keeps the layout. */}
        {props.mascot === "" ? (
          emptyArtwork
        ) : (
          <Image
            uiImage={props.mascot}
            modifiers={[
              resizable(),
              ...accented,
              aspectRatio({ ratio: 1, contentMode: "fit" }),
              frame({ maxHeight: 64 }),
            ]}
          />
        )}
        <Text
          modifiers={[font({ textStyle: "caption", weight: "semibold" }), secondary, lineLimit(3)]}
        >
          {props.message}
        </Text>
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={8} modifiers={[...root, widgetURL(game.url)]}>
      <HStack alignment="top" spacing={8}>
        {game.cover === "" ? (
          emptyArtwork
        ) : (
          <Image uiImage={game.cover} modifiers={[resizable(), ...accented, ...artwork]} />
        )}
        <Text
          modifiers={[
            font({ textStyle: "caption", weight: "semibold" }),
            lineLimit(5),
            frame({ maxWidth: FILL, alignment: "leading" }),
          ]}
        >
          {game.name}
        </Text>
      </HStack>
      <Spacer minLength={0} />
      <Text
        modifiers={[
          font({ textStyle: game.released ? "caption" : "headline", weight: "bold" }),
          lineLimit(2),
          minimumScaleFactor(0.8),
        ]}
      >
        {game.label}
      </Text>
    </VStack>
  );
};

/** Shown before the first push. Inline copy (no i18n yet) and no app imports:
 * this file is also bundled into the widget extension. */
const INITIAL: CountdownSnapshot = {
  message: "Open Barklog to see your backlog.",
  appUrl: "barklog://widget/home",
  mascot: "",
  soonest: "",
  games: {},
};

export default createWidget<CountdownSnapshot, Configuration>(
  "CountdownWidget",
  CountdownWidgetView,
  INITIAL,
);
