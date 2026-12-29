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

  const picked = environment.configuration?.game || "soonest";
  const game = props.games[picked === "soonest" ? props.soonest : picked];

  // Clipped before framing: a larger frame would leave the corners square.
  const artworkShape = [
    aspectRatio({ ratio: 3 / 4, contentMode: "fit" }),
    clipShape("roundedRectangle", 8),
  ];
  const artworkPlacement = [frame({ maxWidth: 66 }), layoutPriority(1)];

  const emptyArtwork = (
    <ZStack modifiers={[...artworkShape, ...artworkPlacement]}>
      <RoundedRectangle
        cornerRadius={8}
        modifiers={[foregroundStyle({ type: "hierarchical", style: "quaternary" })]}
      />
      <Image systemName="gamecontroller" modifiers={[secondary]} />
    </ZStack>
  );

  const mascot = (height: number) =>
    props.mascot === "" ? null : (
      <Image
        uiImage={props.mascot}
        modifiers={[
          resizable(),
          ...accented,
          aspectRatio({ ratio: 1, contentMode: "fit" }),
          frame({ maxHeight: height }),
        ]}
      />
    );

  if (game === undefined) {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[...root, widgetURL(props.appUrl)]}>
        {/* Without a mascot this doubles as the system's placeholder, so it keeps the layout. */}
        {mascot(64) ?? emptyArtwork}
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
          <Image
            uiImage={game.cover}
            modifiers={[resizable(), ...accented, ...artworkShape, ...artworkPlacement]}
          />
        )}
        <VStack
          alignment="leading"
          spacing={4}
          modifiers={[frame({ maxWidth: FILL, alignment: "leading" })]}
        >
          <Text
            modifiers={[
              font({ textStyle: "caption", weight: "semibold" }),
              lineLimit(game.state === "releaseDay" ? 2 : 5),
            ]}
          >
            {game.name}
          </Text>
          {game.state === "releaseDay" ? mascot(44) : null}
        </VStack>
      </HStack>
      <Spacer minLength={0} />
      <Text
        modifiers={[
          font({ textStyle: game.state === "released" ? "caption" : "headline", weight: "bold" }),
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
