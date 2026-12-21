import type { GameDetailResponse } from "@repo/contracts";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PlatformColor, Pressable, StyleSheet, Text, View } from "react-native";

import {
  namesLine,
  platformNames,
  platformReleaseRows,
  releaseDateRow,
  type PlatformReleaseRow,
} from "@/features/game/format";
import { useLocalToday } from "@/lib/use-local-today";
import { Type } from "@/ui/theme";

export function DetailRows({ game }: { game: GameDetailResponse }) {
  const { t } = useTranslation();
  const today = useLocalToday();
  const rows: { label: string; value: string | null }[] = [
    { label: t("game.type"), value: game.gameType?.name ?? null },
    { label: t("game.genres"), value: namesLine(game.genres) },
    { label: t("game.platforms"), value: platformNames(game.platforms) },
    { label: t("game.developers"), value: namesLine(game.developers) },
    { label: t("game.publishers"), value: namesLine(game.publishers) },
  ];

  return (
    <View style={styles.group}>
      <ReleaseDateRows
        row={releaseDateRow(game, today)}
        platforms={platformReleaseRows(game, today)}
      />
      {rows.flatMap((row) =>
        row.value === null
          ? []
          : [
              <View key={row.label} style={styles.row}>
                <Text style={styles.label}>{row.label}</Text>
                <Text style={styles.value}>{row.value}</Text>
              </View>,
            ],
      )}
    </View>
  );
}

/** The game's release date; a disclosure into per-platform dates when they differ. */
function ReleaseDateRows({
  row,
  platforms,
}: {
  row: { label: string; value: string };
  platforms: PlatformReleaseRow[] | null;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  if (platforms === null) {
    return (
      <View style={styles.row}>
        <Text style={styles.label}>{row.label}</Text>
        <Text style={styles.value}>{row.value}</Text>
      </View>
    );
  }

  return (
    <>
      <Pressable
        style={styles.row}
        onPress={() => setExpanded((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={`${row.label}, ${row.value}`}
        accessibilityHint={t("game.releaseDatesByPlatform")}
        accessibilityState={{ expanded }}
      >
        <Text style={styles.label}>{row.label}</Text>
        <Text style={styles.value}>{row.value}</Text>
        <SymbolView
          name={expanded ? "chevron.up" : "chevron.down"}
          size={13}
          tintColor={PlatformColor("tertiaryLabel")}
          style={styles.chevron}
        />
      </Pressable>
      {expanded
        ? platforms.map((platform) => (
            <View
              key={platform.platformId}
              style={[styles.row, styles.platformRow]}
              accessible
              accessibilityLabel={platform.spoken}
            >
              <Text style={styles.platform}>{platform.platform}</Text>
              <Text style={[styles.value, platform.released && styles.released]}>
                {platform.value}
              </Text>
            </View>
          ))
        : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: {
    marginHorizontal: 8,
    marginBottom: 32,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: PlatformColor("secondarySystemGroupedBackground"),
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PlatformColor("separator"),
  },
  platformRow: { paddingLeft: 32 },
  label: { ...Type.body, color: PlatformColor("secondaryLabel"), width: 96 },
  platform: { ...Type.subheadline, color: PlatformColor("secondaryLabel"), flex: 1 },
  value: { ...Type.body, color: PlatformColor("label"), flex: 1, textAlign: "right" },
  released: { color: PlatformColor("secondaryLabel") },
  chevron: { width: 13, height: 13 },
});
