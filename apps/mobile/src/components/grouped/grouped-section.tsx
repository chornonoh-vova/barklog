import { Divider, Section, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityAddTraits,
  background,
  font,
  padding,
  shapes,
  type ModifierConfig,
} from "@expo/ui/swift-ui/modifiers";
import { Children, type ReactNode } from "react";
import { PlatformColor } from "react-native";

import { ROW_INSET, SECONDARY, useCards } from "@/components/grouped/row-styles";

/** iOS 26's inset-grouped corner radius. */
const CARD_RADIUS = 26;
/** A card's fill: the grouped one on a grouped background, the plain one on `systemBackground`. */
export type CardColor = "secondarySystemGroupedBackground" | "secondarySystemBackground";

const card = (color: CardColor) => [
  background(PlatformColor(color), shapes.roundedRectangle({ cornerRadius: CARD_RADIUS })),
];
const CAPTION_INSET = padding({ horizontal: 20 });
// A header for VoiceOver, as a `Form` section's title is.
const TITLE = [
  font({ textStyle: "subheadline", weight: "semibold" }),
  SECONDARY,
  CAPTION_INSET,
  accessibilityAddTraits(["isHeader"]),
];
const FOOTER = [font({ textStyle: "footnote" }), SECONDARY, CAPTION_INSET];

function Caption({ modifiers, text }: { modifiers: ModifierConfig[]; text?: string }) {
  return text === undefined ? null : <Text modifiers={modifiers}>{text}</Text>;
}

/**
 * A native `Section` in a `Form`, or a grouped card when `GroupedCards` is on.
 * In a card, separators start `separatorInset` points in: under the title, past
 * any icon, as in Settings.
 */
export function GroupedSection({
  title,
  footer,
  separatorInset = ROW_INSET,
  cardColor = "secondarySystemGroupedBackground",
  children,
}: {
  title?: string;
  footer?: string;
  separatorInset?: number;
  cardColor?: CardColor;
  children: ReactNode;
}) {
  if (!useCards()) {
    return (
      <Section title={title} footer={footer === undefined ? undefined : <Text>{footer}</Text>}>
        {children}
      </Section>
    );
  }

  // `toArray` drops null rows, so they never leave a stray separator.
  const rows = Children.toArray(children);

  return (
    <VStack alignment="leading" spacing={8}>
      <Caption modifiers={TITLE} text={title} />
      <VStack alignment="leading" spacing={0} modifiers={card(cardColor)}>
        {rows.flatMap((row, index) =>
          index === 0
            ? [row]
            : [
                <Divider
                  key={`divider-${index}`}
                  modifiers={[padding({ leading: separatorInset })]}
                />,
                row,
              ],
        )}
      </VStack>
      <Caption modifiers={FOOTER} text={footer} />
    </VStack>
  );
}
