import {
  DisclosureGroup,
  Host,
  HStack,
  Image,
  LabeledContent,
  Spacer,
  Text,
  VStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityElement,
  accessibilityLabel,
  foregroundStyle,
  imageScale,
  lineLimit,
  multilineTextAlignment,
  padding,
} from "@expo/ui/swift-ui/modifiers";
import type { GameDetailResponse } from "@repo/contracts";
import type { CalendarDay } from "@repo/release-dates";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PlatformColor, StyleSheet } from "react-native";

import { GroupedSection } from "@/components/grouped/grouped-section";
import { GroupedCards, ROW_INSET, SECONDARY, useRowShape } from "@/components/grouped/row-styles";
import {
  backlogDateRows,
  namesLine,
  platformNames,
  platformReleaseRows,
  releaseDateRow,
  type PlatformReleaseRow,
} from "@/features/game/format";

const SECTION_SPACING = 24;
/** SwiftUI draws the disclosure label as a button, which tints hierarchical styles. */
const LABEL = foregroundStyle(PlatformColor("label"));
const SECONDARY_LABEL = foregroundStyle(PlatformColor("secondaryLabel"));
const CARD_COLOR = "secondarySystemBackground";

/** Cards, not a `Form`: a `Form` scrolls by itself and cannot sit in the screen's scroll view. */
export function GameFacts({ game, today }: { game: GameDetailResponse; today: CalendarDay }) {
  const { t } = useTranslation();
  const release = releaseDateRow(game, today);
  const byPlatform = platformReleaseRows(game, today);
  const platforms = platformNames(game.platforms);
  const details = [
    { label: t("game.type"), value: game.gameType?.name ?? null },
    { label: t("game.genres"), value: namesLine(game.genres) },
    { label: t("game.developers"), value: namesLine(game.developers) },
    { label: t("game.publishers"), value: namesLine(game.publishers) },
  ].filter((row): row is { label: string; value: string } => row.value !== null);
  const backlog = game.backlogEntry === null ? [] : backlogDateRows(game.backlogEntry);

  return (
    <Host style={styles.host} matchContents={{ vertical: true }}>
      <GroupedCards value>
        <VStack alignment="leading" spacing={SECTION_SPACING}>
          <GroupedSection title={t("game.releaseSection")} cardColor={CARD_COLOR}>
            <Fact label={release.label} value={release.value} />
            {byPlatform !== null ? (
              <PlatformDates title={t("game.platforms")} names={platforms} rows={byPlatform} />
            ) : platforms === null ? null : (
              <Fact label={t("game.platforms")} value={platforms} />
            )}
          </GroupedSection>

          {details.length === 0 ? null : (
            <GroupedSection title={t("game.detailsSection")} cardColor={CARD_COLOR}>
              {details.map((row) => (
                <Fact key={row.label} label={row.label} value={row.value} />
              ))}
            </GroupedSection>
          )}

          {backlog.length === 0 ? null : (
            <GroupedSection title={t("game.backlogSection")} cardColor={CARD_COLOR}>
              {backlog.map((row) => (
                <Fact key={row.label} label={row.label} value={row.value} />
              ))}
            </GroupedSection>
          )}
        </VStack>
      </GroupedCards>
    </Host>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const rowShape = useRowShape();

  return (
    <LabeledContent
      label={label}
      modifiers={[
        ...rowShape,
        accessibilityElement("combine"),
        accessibilityLabel(`${label}, ${value}`),
      ]}
    >
      <Text modifiers={[SECONDARY, multilineTextAlignment("trailing")]}>{value}</Text>
    </LabeledContent>
  );
}

function PlatformDates({
  title,
  names,
  rows,
}: {
  title: string;
  names: string | null;
  rows: PlatformReleaseRow[];
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <DisclosureGroup
      isExpanded={expanded}
      onIsExpandedChange={setExpanded}
      modifiers={[padding({ horizontal: ROW_INSET, vertical: 11 })]}
    >
      <DisclosureGroup.Label>
        <HStack>
          <Text modifiers={[LABEL]}>{title}</Text>
          <Spacer />
          {names === null || expanded ? null : (
            <Text modifiers={[SECONDARY_LABEL, lineLimit(1)]}>{names}</Text>
          )}
        </HStack>
      </DisclosureGroup.Label>
      {rows.map((row) => (
        <LabeledContent
          key={row.platformId}
          label={row.platform}
          modifiers={[
            padding({ top: 8 }),
            accessibilityElement("combine"),
            accessibilityLabel(row.spoken),
          ]}
        >
          <HStack spacing={6}>
            {row.alertOn ? (
              <Image systemName="bell.fill" modifiers={[imageScale("small"), SECONDARY]} />
            ) : null}
            <Text modifiers={[SECONDARY]}>{row.value}</Text>
          </HStack>
        </LabeledContent>
      ))}
    </DisclosureGroup>
  );
}

const styles = StyleSheet.create({
  host: { marginHorizontal: 16, marginBottom: 32 },
});
