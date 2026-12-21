import type { GameSummaryWire } from "@repo/contracts";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { GameTile } from "@/components/game-tile";
import { releaseYear } from "@/features/game/format";
import { useGameExpansions, useSimilarGames } from "@/lib/api/hooks";
import { ShelfTitle } from "@/ui/theme";
import { useShelfInset } from "@/ui/use-shelf-inset";

type ShelfProps = { gameId: number; onPressGame: (id: number) => void };

export function SimilarGames({ gameId, onPressGame }: ShelfProps) {
  const similar = useSimilarGames(gameId);
  const { t } = useTranslation();

  return (
    <Shelf
      title={t("game.similarGames")}
      items={similar.data?.items ?? []}
      onPressGame={onPressGame}
    />
  );
}

export function Expansions({ gameId, onPressGame }: ShelfProps) {
  const expansions = useGameExpansions(gameId);
  const { t } = useTranslation();

  return (
    <Shelf
      title={t("game.expansions")}
      items={expansions.data?.items ?? []}
      onPressGame={onPressGame}
    />
  );
}

export function MainGame({
  game,
  onPressGame,
}: {
  game: GameSummaryWire;
  onPressGame: (id: number) => void;
}) {
  const { t } = useTranslation();

  return <Shelf title={t("game.mainGame")} items={[game]} onPressGame={onPressGame} />;
}

const keyExtractor = (game: GameSummaryWire) => String(game.id);

function Shelf({
  title,
  items,
  onPressGame,
}: {
  title: string;
  items: GameSummaryWire[];
  onPressGame: (id: number) => void;
}) {
  const inset = useShelfInset();

  const renderItem = useCallback(
    ({ item }: { item: GameSummaryWire }) => (
      <GameTile
        id={item.id}
        title={item.name}
        subtitle={releaseYear(item)}
        coverImageId={item.coverImageId}
        onPress={onPressGame}
      />
    ),
    [onPressGame],
  );

  if (items.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[styles.title, inset]} accessibilityRole="header">
        {title}
      </Text>

      <FlatList
        horizontal
        data={items}
        keyExtractor={keyExtractor}
        contentContainerStyle={[styles.row, inset]}
        showsHorizontalScrollIndicator={false}
        renderItem={renderItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, paddingBottom: 32 },
  title: ShelfTitle,
  row: { gap: 12 },
});
