import { Form, Host, HStack, Image, Section, Text } from "@expo/ui/swift-ui";
import { accessibilityAddTraits, disabled, foregroundStyle } from "@expo/ui/swift-ui/modifiers";
import type { GameDetailResponse, ReleaseAlert } from "@repo/contracts";
import { formatReleaseDate } from "@repo/i18n";
import {
  alertablePlatforms,
  canTurnOnAlert,
  gameReleaseDate,
  isOfferedSelection,
  platformReleaseDates,
  type AlertablePlatforms,
  type PlatformLike,
  type ReleaseDate,
} from "@repo/release-dates";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";

import { ROW_SPACING, SECONDARY } from "@/components/grouped/row-styles";
import { ActionRow } from "@/components/grouped/rows";
import { QueryBoundary } from "@/components/query-boundary";
import { platformLabel } from "@/features/game/format";
import { useReleaseAlert } from "@/features/release-alerts/use-release-alert";
import { useGame } from "@/lib/api/hooks";
import { currentLanguage } from "@/lib/i18n/instance";
import { useLocalToday } from "@/lib/use-local-today";
import { Brand } from "@/ui/theme";

type Picks = ReleaseAlert["platforms"];

export function ReleaseAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const game = useGame(Number(id));
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <>
      <Stack.Title>{t("releaseAlerts.sheetTitle")}</Stack.Title>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="xmark"
          accessibilityLabel={t("common.close")}
          onPress={() => router.back()}
        />
      </Stack.Toolbar>
      <QueryBoundary query={game}>
        {/* Keyed by the stored alert, so a refetch that changes it resets the picks. */}
        {(data) => (
          <PlatformPicker key={JSON.stringify(data.backlogEntry?.releaseAlert)} game={data} />
        )}
      </QueryBoundary>
    </>
  );
}

function initialPicks(
  alert: ReleaseAlert | null,
  offered: AlertablePlatforms<PlatformLike>,
): Picks {
  if (alert !== null && alert.platforms !== "any") {
    return alert.platforms.filter((id) => isOfferedSelection(offered, [id]));
  }
  return offered.any ? "any" : [];
}

function samePicks(a: Picks, b: Picks | undefined): boolean {
  return String(a === "any" ? a : a.toSorted()) === String(Array.isArray(b) ? b.toSorted() : b);
}

function PlatformPicker({ game }: { game: GameDetailResponse }) {
  const { t } = useTranslation();
  const router = useRouter();
  const today = useLocalToday();
  const { turnOn, turnOff } = useReleaseAlert(game.id);
  const alert = game.backlogEntry?.releaseAlert ?? null;
  const offered = alertablePlatforms(game, today);
  const [picks, setPicks] = useState(() => initialPicks(alert, offered));

  const toggle = (id: number) => {
    const picked = picks === "any" ? [] : picks;
    setPicks(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);
  };
  const close = () => router.back();
  const save = t(alert === null ? "releaseAlerts.turnOn" : "releaseAlerts.save");

  return (
    <>
      {canTurnOnAlert(offered) ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            variant="prominent"
            tintColor={Brand.tint}
            accessibilityLabel={save}
            disabled={!isOfferedSelection(offered, picks) || samePicks(picks, alert?.platforms)}
            onPress={() => void turnOn(picks, close)}
          >
            {save}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      <Host style={styles.host} seedColor={Brand.tint}>
        <Form>
          <Section title={t("releaseAlerts.follow")}>
            {offered.any ? (
              <PickRow
                title={t("releaseAlerts.any")}
                date={gameReleaseDate(game)}
                picked={picks === "any"}
                onPress={() => setPicks("any")}
              />
            ) : null}
            {platformReleaseDates(game).map(({ platform, date }) => (
              <PickRow
                key={platform.id}
                title={platformLabel(platform)}
                date={date}
                picked={picks !== "any" && picks.includes(platform.id)}
                offered={isOfferedSelection(offered, [platform.id])}
                onPress={() => toggle(platform.id)}
              />
            ))}
          </Section>
          {alert === null ? null : (
            <Section>
              <ActionRow
                title={t("releaseAlerts.turnOff")}
                destructive
                onPress={() => {
                  close();
                  turnOff();
                }}
              />
            </Section>
          )}
        </Form>
      </Host>
    </>
  );
}

function PickRow({
  title,
  date,
  picked,
  offered = true,
  onPress,
}: {
  title: string;
  date: ReleaseDate;
  picked: boolean;
  offered?: boolean;
  onPress: () => void;
}) {
  const value = formatReleaseDate(date, currentLanguage());

  return (
    <ActionRow
      title={title}
      label={`${title}, ${value}`}
      onPress={onPress}
      modifiers={[disabled(!offered), ...(picked ? [accessibilityAddTraits(["isSelected"])] : [])]}
      trailing={
        <HStack spacing={ROW_SPACING}>
          <Text modifiers={[SECONDARY]}>{value}</Text>
          {picked ? (
            <Image systemName="checkmark" modifiers={[foregroundStyle(Brand.tint)]} />
          ) : null}
        </HStack>
      }
    />
  );
}

const styles = StyleSheet.create({
  host: { flex: 1 },
});
