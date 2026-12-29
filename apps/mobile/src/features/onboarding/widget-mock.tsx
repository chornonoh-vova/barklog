import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import { PlatformColor, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Cover } from "@/components/cover";
import { statusLabel, statusSymbol } from "@/features/backlog/status";
import { COVER_ASPECT } from "@/ui/theme";

import type { OnboardingCover } from "./covers";

const PADDING = 12;
const GAP = 8;
const SHELF = 4;
const HEADER = 14;

/** A picture of `backlog-widget.tsx` and `countdown-widget.tsx`: a new user's would be empty. */
export function WidgetMock({
  covers,
  upcoming,
}: {
  covers: readonly OnboardingCover[];
  upcoming: OnboardingCover;
}) {
  const { t, i18n } = useTranslation();
  const window = useWindowDimensions();
  const medium = Math.min(window.width - 64, 340);
  const small = Math.round(medium * 0.47);
  const column = (medium - PADDING * 2 - GAP * (SHELF - 1)) / SHELF;
  const shelf = covers.slice(0, SHELF);
  const first = covers[0];
  const countdownCoverWidth = Math.round(small * 0.46);
  const smallCoverHeight = small - PADDING * 2 - HEADER - GAP;
  const smallCoverWidth = Math.round(Math.min(smallCoverHeight * COVER_ASPECT, small * 0.5));

  const header = (count?: number) => (
    <View style={styles.header}>
      <SymbolView
        name={statusSymbol("playing")}
        size={11}
        weight="bold"
        tintColor={PlatformColor("secondaryLabel")}
      />
      <Text style={[styles.headerText, styles.headerTitle]}>
        {statusLabel("playing").toLocaleUpperCase(i18n.language)}
      </Text>
      {count === undefined ? null : <Text style={styles.headerText}>{count}</Text>}
    </View>
  );

  return (
    <View
      style={styles.stack}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <View style={[styles.pair, { width: medium }]}>
        {first === undefined ? null : (
          <View style={[styles.widget, { width: small, height: small }]}>
            {header()}
            <View style={styles.smallRow}>
              <Cover imageId={first.coverImageId} size="big" width={smallCoverWidth} />
              <Text style={styles.smallName} numberOfLines={4}>
                {first.name}
              </Text>
            </View>
          </View>
        )}
        <View style={[styles.widget, styles.countdown, { width: small, height: small }]}>
          <View style={styles.smallRow}>
            <Cover imageId={upcoming.coverImageId} size="big" width={countdownCoverWidth} />
            <Text style={styles.countdownName} numberOfLines={4}>
              {upcoming.name}
            </Text>
          </View>
          <Text style={styles.days} numberOfLines={1} adjustsFontSizeToFit>
            {t("widget.countdown.days", { count: 100 })}
          </Text>
        </View>
      </View>
      <View style={[styles.widget, { width: medium }]}>
        {header(shelf.length)}
        <View style={styles.shelf}>
          {shelf.map((cover) => (
            <View key={cover.coverImageId} style={{ width: column }}>
              <Cover imageId={cover.coverImageId} size="big" width={column} />
              <Text style={styles.name} numberOfLines={1}>
                {cover.name}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, alignItems: "center" },
  pair: { flexDirection: "row", justifyContent: "space-between" },
  widget: {
    padding: PADDING,
    gap: 8,
    borderRadius: 20,
    borderCurve: "continuous",
    backgroundColor: PlatformColor("secondarySystemBackground"),
  },
  header: { flexDirection: "row", alignItems: "center", gap: 4, height: HEADER },
  headerTitle: { flex: 1 },
  headerText: {
    fontSize: 11,
    fontWeight: "700",
    color: PlatformColor("secondaryLabel"),
    fontVariant: ["tabular-nums"],
  },
  smallRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  smallName: { flex: 1, fontSize: 15, fontWeight: "600", color: PlatformColor("label") },
  countdown: { justifyContent: "space-between" },
  countdownName: { flex: 1, fontSize: 12, fontWeight: "600", color: PlatformColor("label") },
  days: { fontSize: 17, fontWeight: "700", color: PlatformColor("label") },
  shelf: { flexDirection: "row", gap: GAP },
  name: { fontSize: 11, fontWeight: "600", color: PlatformColor("label"), marginTop: 4 },
});
