import type { GameSummaryWire } from "@repo/contracts";
import { useCallback } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { GameTile } from "@/components/game-tile";
import { releaseYear } from "@/features/game/format";
import { ShelfTitle } from "@/ui/theme";
import { useShelfInset } from "@/ui/use-shelf-inset";

/** The tile fields a shelf reads; an older server's parent game has only `id` and `name`. */
export type ShelfGame = Pick<GameSummaryWire, "id" | "name"> &
  Partial<Pick<GameSummaryWire, "coverImageId" | "firstReleaseDate" | "releaseDatePrecision">>;

const keyExtractor = (game: ShelfGame) => String(game.id);

/** A titled, horizontally scrolling row of game tiles; nothing when empty. */
export function GameShelf({
  title,
  items,
  onPressGame,
}: {
  title: string;
  items: readonly ShelfGame[];
  onPressGame: (id: number) => void;
}) {
  const inset = useShelfInset();

  const renderItem = useCallback(
    ({ item }: { item: ShelfGame }) => (
      <GameTile
        id={item.id}
        title={item.name}
        subtitle={releaseYear({
          firstReleaseDate: item.firstReleaseDate ?? null,
          releaseDatePrecision: item.releaseDatePrecision,
        })}
        coverImageId={item.coverImageId ?? null}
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
